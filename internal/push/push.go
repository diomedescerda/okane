// Package push sends Web Push notifications (RFC 8030 / 8291, VAPID) to the
// browsers and home-screen apps a user subscribed. iOS 16.4+ delivers them to
// okane when it is installed on the home screen.
package push

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrDisabled is returned when VAPID keys are not configured.
var ErrDisabled = errors.New("push notifications are not configured")

// ErrInvalidSubscription rejects endpoints that are not a known push service.
var ErrInvalidSubscription = errors.New("invalid push subscription")

// Config holds the VAPID identity. Subject is a mailto: or https: URL that
// push services can use to contact the sender (Apple requires a real one).
type Config struct {
	PublicKey  string
	PrivateKey string
	Subject    string
}

// Message is the JSON the service worker receives.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag,omitempty"`
	// Badge is the number shown on the app icon; nil leaves it alone.
	Badge *int `json:"badge,omitempty"`
}

// Service stores subscriptions and delivers messages.
type Service struct {
	pool   *pgxpool.Pool
	cfg    Config
	client *http.Client
}

func NewService(pool *pgxpool.Pool, cfg Config) *Service {
	// webpush-go adds "mailto:" to anything that is not an https URL.
	cfg.Subject = strings.TrimPrefix(strings.TrimSpace(cfg.Subject), "mailto:")
	return &Service{pool: pool, cfg: cfg, client: &http.Client{Timeout: 15 * time.Second}}
}

// Enabled reports whether VAPID keys are configured.
func (s *Service) Enabled() bool { return s.cfg.PublicKey != "" && s.cfg.PrivateKey != "" }

// PublicKey is the application server key the browser subscribes with.
func (s *Service) PublicKey() string { return s.cfg.PublicKey }

// Subject is the VAPID contact, without a "mailto:" prefix.
func (s *Service) Subject() string { return s.cfg.Subject }

// ValidSubject reports whether subject can identify the sender to push
// services: an e-mail address (with or without "mailto:") or an https URL.
// Anything else ends up as an invalid VAPID "sub" claim, which Apple rejects.
func ValidSubject(subject string) bool {
	subject = strings.TrimPrefix(strings.TrimSpace(subject), "mailto:")
	if u, err := url.Parse(subject); err == nil && u.Scheme == "https" && u.Hostname() != "" {
		return true
	}
	at := strings.Index(subject, "@")
	return at > 0 && at < len(subject)-1 &&
		!strings.Contains(subject, "://") && !strings.ContainsAny(subject, " \t<>")
}

// GenerateKeys creates a new VAPID key pair (base64url, as browsers expect).
func GenerateKeys() (privateKey, publicKey string, err error) {
	return webpush.GenerateVAPIDKeys()
}

// pushHosts are the push services browsers hand out endpoints for. Anything
// else is refused so the server cannot be pointed at arbitrary URLs.
var pushHosts = []string{
	"web.push.apple.com",
	"fcm.googleapis.com",
	"android.googleapis.com",
	"updates.push.services.mozilla.com",
	"push.services.mozilla.com",
	"notify.windows.com",
}

func validEndpoint(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || len(raw) > 2048 {
		return false
	}
	host := strings.ToLower(u.Hostname())
	for _, h := range pushHosts {
		if host == h || strings.HasSuffix(host, "."+h) {
			return true
		}
	}
	return false
}

// Subscribe saves (or takes over) a device subscription for the user.
func (s *Service) Subscribe(ctx context.Context, userID uuid.UUID, endpoint, p256dh, auth, userAgent string) error {
	endpoint, p256dh, auth = strings.TrimSpace(endpoint), strings.TrimSpace(p256dh), strings.TrimSpace(auth)
	if !validEndpoint(endpoint) || p256dh == "" || auth == "" || len(p256dh) > 200 || len(auth) > 100 {
		return ErrInvalidSubscription
	}
	if len(userAgent) > 300 {
		userAgent = userAgent[:300]
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (endpoint) DO UPDATE SET
			user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
			user_agent = excluded.user_agent, failures = 0, updated_at = now()`,
		userID, endpoint, p256dh, auth, userAgent)
	if err != nil {
		return fmt.Errorf("save push subscription: %w", err)
	}
	return nil
}

// Unsubscribe removes a device subscription of the user.
func (s *Service) Unsubscribe(ctx context.Context, userID uuid.UUID, endpoint string) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2`, userID, strings.TrimSpace(endpoint))
	if err != nil {
		return fmt.Errorf("delete push subscription: %w", err)
	}
	return nil
}

// Subscribed reports whether the endpoint belongs to the user (so the UI can
// tell a stale browser subscription from an active one).
func (s *Service) Subscribed(ctx context.Context, userID uuid.UUID, endpoint string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2)`,
		userID, strings.TrimSpace(endpoint)).Scan(&ok)
	return ok, err
}

// maxFailures drops a device after this many consecutive failed deliveries.
const maxFailures = 5

type subscription struct {
	id                     uuid.UUID
	endpoint, p256dh, auth string
}

// Notify sends msg to every device of the user and returns how many accepted
// it. Expired subscriptions (404/410) are deleted; devices that keep failing
// are dropped after a few attempts.
func (s *Service) Notify(ctx context.Context, userID uuid.UUID, msg Message) (int, error) {
	if !s.Enabled() {
		return 0, ErrDisabled
	}
	rows, err := s.pool.Query(ctx,
		`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1`, userID)
	if err != nil {
		return 0, fmt.Errorf("list push subscriptions: %w", err)
	}
	subs, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (subscription, error) {
		var sub subscription
		err := row.Scan(&sub.id, &sub.endpoint, &sub.p256dh, &sub.auth)
		return sub, err
	})
	if err != nil {
		return 0, fmt.Errorf("scan push subscriptions: %w", err)
	}

	payload, err := json.Marshal(msg)
	if err != nil {
		return 0, err
	}
	sent := 0
	for _, sub := range subs {
		status, err := s.send(ctx, sub, payload, msg.Tag)
		switch {
		case err == nil && status >= 200 && status < 300:
			sent++
			_, _ = s.pool.Exec(ctx,
				`UPDATE push_subscriptions SET failures = 0, last_success_at = now() WHERE id = $1`, sub.id)
		case status == http.StatusNotFound || status == http.StatusGone:
			_, _ = s.pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE id = $1`, sub.id)
		default:
			slog.WarnContext(ctx, "push_send_failed", "subscription", sub.id, "status", status, "error", err)
			// Two statements: Postgres applies only one change per row in a
			// single statement, so an UPDATE+DELETE CTE would never delete.
			var failures int
			if err := s.pool.QueryRow(ctx,
				`UPDATE push_subscriptions SET failures = failures + 1 WHERE id = $1 RETURNING failures`, sub.id,
			).Scan(&failures); err == nil && failures >= maxFailures {
				_, _ = s.pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE id = $1`, sub.id)
			}
		}
	}
	return sent, nil
}

func (s *Service) send(ctx context.Context, sub subscription, payload []byte, topic string) (int, error) {
	res, err := webpush.SendNotificationWithContext(ctx, payload, &webpush.Subscription{
		Endpoint: sub.endpoint,
		Keys:     webpush.Keys{P256dh: sub.p256dh, Auth: sub.auth},
	}, &webpush.Options{
		HTTPClient:      s.client,
		Subscriber:      s.cfg.Subject,
		VAPIDPublicKey:  s.cfg.PublicKey,
		VAPIDPrivateKey: s.cfg.PrivateKey,
		TTL:             24 * 60 * 60,
		Urgency:         webpush.UrgencyNormal,
		// A newer inbox message replaces one the device has not received yet.
		Topic: topic,
	})
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	return res.StatusCode, nil
}

// UserLanguage returns the user's UI language for notification text.
func (s *Service) UserLanguage(ctx context.Context, userID uuid.UUID) string {
	var lang string
	if err := s.pool.QueryRow(ctx, `SELECT language FROM users WHERE id = $1`, userID).Scan(&lang); err != nil {
		return "en"
	}
	return lang
}
