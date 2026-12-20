package push

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/db"
)

// TestNotify delivers to a fake push service and checks pruning. Skipped
// unless OKANE_DATABASE_URL is set.
func TestNotify(t *testing.T) {
	dsn := os.Getenv("OKANE_DATABASE_URL")
	if dsn == "" {
		t.Skip("OKANE_DATABASE_URL not set; skipping database integration test")
	}
	ctx := context.Background()
	pool, err := db.Open(ctx, dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool, "up"); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	var userID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (email, password_hash, language) VALUES ($1, 'x', 'es') RETURNING id`,
		fmt.Sprintf("push-%d@example.com", time.Now().UnixNano())).Scan(&userID); err != nil {
		t.Fatalf("user: %v", err)
	}
	defer func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID) }()

	var mu sync.Mutex
	var got []*http.Request
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		got = append(got, r)
		mu.Unlock()
		switch {
		case strings.HasPrefix(r.URL.Path, "/ok/"):
			w.WriteHeader(http.StatusCreated)
		case strings.HasPrefix(r.URL.Path, "/gone/"):
			w.WriteHeader(http.StatusGone)
		default:
			w.WriteHeader(http.StatusInternalServerError)
		}
	}))
	defer srv.Close()

	private, public, err := GenerateKeys()
	if err != nil {
		t.Fatalf("keys: %v", err)
	}
	svc := NewService(pool, Config{PublicKey: public, PrivateKey: private, Subject: "mailto:ops@example.com"})

	// Browser-side keys for the fake subscriptions.
	client, _ := ecdh.P256().GenerateKey(rand.Reader)
	p256dh := base64.RawURLEncoding.EncodeToString(client.PublicKey().Bytes())
	authSecret := make([]byte, 16)
	_, _ = rand.Read(authSecret)
	auth := base64.RawURLEncoding.EncodeToString(authSecret)

	// Subscribe validates endpoints; the fake service is inserted directly.
	if err := svc.Subscribe(ctx, userID, "http://127.0.0.1/evil", p256dh, auth, ""); err != ErrInvalidSubscription {
		t.Errorf("non push-service endpoint accepted: %v", err)
	}
	for _, path := range []string{"/ok", "/gone", "/flaky"} {
		if _, err := pool.Exec(ctx, `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)`,
			userID, srv.URL+path+"/"+uuid.NewString(), p256dh, auth); err != nil {
			t.Fatalf("insert sub: %v", err)
		}
	}

	badge := 2
	sent, err := svc.Notify(ctx, userID, Message{Title: "t", Body: "b", URL: "/inbox", Tag: "inbox", Badge: &badge})
	if err != nil || sent != 1 {
		t.Fatalf("Notify = %d, %v; want 1 sent", sent, err)
	}
	if len(got) != 3 {
		t.Fatalf("push service got %d requests, want 3", len(got))
	}
	for _, r := range got {
		if r.Header.Get("Content-Encoding") != "aes128gcm" ||
			!strings.HasPrefix(r.Header.Get("Authorization"), "vapid t=") ||
			r.Header.Get("Topic") != "inbox" || r.Header.Get("TTL") != "86400" {
			t.Errorf("bad push request headers: %v", r.Header)
		}
	}

	var remaining []string
	rows, _ := pool.Query(ctx, `SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY endpoint`, userID)
	for rows.Next() {
		var e string
		_ = rows.Scan(&e)
		remaining = append(remaining, strings.TrimPrefix(e, srv.URL))
	}
	if len(remaining) != 2 || !strings.HasPrefix(remaining[0], "/flaky") || !strings.HasPrefix(remaining[1], "/ok") {
		t.Errorf("after send, subscriptions = %v; want the 410 one removed", remaining)
	}

	// A device that keeps failing is dropped after five attempts.
	for i := 0; i < 4; i++ {
		_, _ = svc.Notify(ctx, userID, Message{Title: "t"})
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM push_subscriptions WHERE user_id = $1`, userID).Scan(&n)
	if n != 1 {
		t.Errorf("after repeated failures %d subscriptions remain, want 1", n)
	}
	if lang := svc.UserLanguage(ctx, userID); lang != "es" {
		t.Errorf("language = %q", lang)
	}
}
