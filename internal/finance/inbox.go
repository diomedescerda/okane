// Package finance: the transaction inbox, a queue of bank e-mail alerts and
// wallet SMS waiting for the user to confirm them as transactions.
//
// External forwarders (a Gmail Apps Script, an iPhone Shortcuts automation)
// post raw messages to the ingest webhook with a per-user ingest token. Each
// message is parsed (see alert.go), matched to an account and a rule
// category, and queued. Nothing reaches the ledger until the user confirms it.
package finance

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"html"
	"log/slog"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/money"
)

// ErrInboxResolved is returned when acting on an item that was already
// confirmed or dismissed.
var ErrInboxResolved = errors.New("inbox item already resolved")

type InboxStatus string

const (
	InboxPending   InboxStatus = "pending"
	InboxConfirmed InboxStatus = "confirmed"
	InboxDismissed InboxStatus = "dismissed"
)

// InboxItem is a queued alert with what the parser proposed.
type InboxItem struct {
	ID            uuid.UUID   `json:"id"`
	UserID        uuid.UUID   `json:"user_id"`
	Status        InboxStatus `json:"status"`
	Channel       string      `json:"channel"`
	Sender        string      `json:"sender"`
	Subject       string      `json:"subject"`
	Body          string      `json:"body"`
	ReceivedAt    time.Time   `json:"received_at"`
	Parser        string      `json:"parser"`
	InstitutionID *uuid.UUID  `json:"institution_id,omitempty"`
	AccountID     *uuid.UUID  `json:"account_id,omitempty"`
	CategoryID    *uuid.UUID  `json:"category_id,omitempty"`
	// SuggestedCategoryID is the category the user picked last time for the
	// same merchant. Only set on pending items no rule categorized.
	SuggestedCategoryID *uuid.UUID        `json:"suggested_category_id,omitempty"`
	Description         string            `json:"description"`
	Merchant            *string           `json:"merchant,omitempty"`
	Amount              *money.Amount     `json:"amount,omitempty"`
	Direction           *domain.Direction `json:"direction,omitempty"`
	Mask                string            `json:"mask,omitempty"`
	OccurredAt          *time.Time        `json:"occurred_at,omitempty"`
	DuplicateOf         *uuid.UUID        `json:"duplicate_of,omitempty"`
	TransactionID       *uuid.UUID        `json:"transaction_id,omitempty"`
	ResolvedAt          *time.Time        `json:"resolved_at,omitempty"`
	CreatedAt           time.Time         `json:"created_at"`
	UpdatedAt           time.Time         `json:"updated_at"`

	InstitutionName    string  `json:"institution_name,omitempty"`
	InstitutionColor   string  `json:"institution_color,omitempty"`
	InstitutionLogoURL string  `json:"institution_logo_url,omitempty"`
	AccountName        string  `json:"account_name,omitempty"`
	CategoryName       *string `json:"category_name,omitempty"`
	CategoryIcon       *string `json:"category_icon,omitempty"`
	CategoryColor      *string `json:"category_color,omitempty"`
}

// Ready reports whether the item has everything a transaction needs, so the
// UI can offer one-tap confirmation.
func (i InboxItem) Ready() bool {
	return i.AccountID != nil && i.Amount != nil && i.Direction != nil && strings.TrimSpace(i.Description) != ""
}

// IngestToken authorizes one external forwarder. The secret itself is shown
// only once, at creation.
type IngestToken struct {
	ID         uuid.UUID  `json:"id"`
	Label      string     `json:"label"`
	CreatedAt  time.Time  `json:"created_at"`
	LastUsedAt *time.Time `json:"last_used_at,omitempty"`
}

// IngestInput is one forwarded message.
type IngestInput struct {
	Channel    string
	Sender     string
	Subject    string
	Body       string
	ReceivedAt *time.Time
	// MessageID is the forwarder's stable id (the Gmail message id); it makes
	// retries idempotent. Optional for SMS.
	MessageID string
}

// IngestResult tells the forwarder what happened.
type IngestResult struct {
	Status string     `json:"status"` // queued, duplicate, ignored
	Item   *InboxItem `json:"item,omitempty"`
}

// InboxHook runs after a new item is queued (push notifications).
type InboxHook func(ctx context.Context, item InboxItem, pending int)

// SetInboxHook wires the new-item notification.
func (s *Service) SetInboxHook(hook InboxHook) { s.inboxHook = hook }

const maxAlertBody = 4000

// Ingest parses and queues one forwarded message.
func (s *Service) Ingest(ctx context.Context, userID uuid.UUID, in IngestInput) (IngestResult, error) {
	channel := strings.ToLower(strings.TrimSpace(in.Channel))
	switch channel {
	case "email", "sms", "manual":
	case "":
		channel = "sms"
	default:
		return IngestResult{}, Invalid(`channel must be "email", "sms" or "manual"`)
	}
	body := truncateText(plainText(in.Body), maxAlertBody)
	subject := truncateText(plainText(in.Subject), 300)
	sender := truncateText(in.Sender, 200)
	if body == "" && subject == "" {
		return IngestResult{}, Invalid("body is required")
	}
	received := time.Now()
	if in.ReceivedAt != nil && !in.ReceivedAt.IsZero() && in.ReceivedAt.Before(received.Add(time.Hour)) {
		received = *in.ReceivedAt
	}

	msg := AlertMessage{Channel: channel, Sender: sender, Subject: subject, Body: body, ReceivedAt: received}
	params := InsertInboxParams{
		UserID:     userID,
		Channel:    channel,
		Sender:     sender,
		Subject:    subject,
		Body:       body,
		ReceivedAt: received,
		DedupeKey:  inboxDedupeKey(channel, in.MessageID, sender, subject, body, received),
	}

	parsed, ok := ParseAlert(msg, s.loc)
	if ok {
		params.Parser = "alert"
		amount, direction, occurred := parsed.Amount, parsed.Direction, parsed.OccurredAt
		params.Amount, params.Direction, params.OccurredAt = &amount, &direction, &occurred
		params.Description = parsed.Description
		params.Mask = parsed.Mask
		if parsed.Merchant != "" {
			merchant := parsed.Merchant
			params.Merchant = &merchant
		}
	} else if amount, _, found := findAlertAmount(foldAlert(subject + "\n" + body)); found && !isAlertNoise(subject, body) {
		// A money amount without a recognizable verb: queue it for the user
		// to fill in rather than silently dropping a possible movement.
		params.Parser = "partial"
		params.Amount = &amount
		params.Mask = findAlertMask(foldAlert(body))
		params.Description = truncateText(firstLine(subject, body), 200)
	} else {
		return IngestResult{Status: "ignored"}, nil
	}

	slug := parsed.InstitutionSlug
	if !ok {
		slug = institutionFor(sender, foldAlert(subject+"\n"+body))
	}
	institutionID, err := s.store.systemInstitutionID(ctx, slug)
	if err != nil {
		return IngestResult{}, err
	}
	params.InstitutionID = institutionID

	candidates, err := s.store.accountCandidates(ctx, userID)
	if err != nil {
		return IngestResult{}, err
	}
	params.AccountID = matchAccount(candidates, institutionID, slug, params.Mask)

	if params.Amount != nil && params.Direction != nil {
		signed := *params.Amount
		if *params.Direction == domain.DirectionOut {
			signed = signed.Neg()
		}
		category, err := s.ruleCategory(ctx, userID, RuleRow{
			Description: params.Description,
			Merchant:    params.Merchant,
			Amount:      signed,
		})
		if err != nil {
			return IngestResult{}, err
		}
		params.CategoryID = category
	}

	item, created, err := s.store.InsertInboxItem(ctx, params)
	if err != nil {
		return IngestResult{}, err
	}
	if !created {
		return IngestResult{Status: "duplicate", Item: &item}, nil
	}
	if s.inboxHook != nil {
		pending, err := s.store.CountPendingInbox(ctx, userID)
		if err != nil {
			slog.WarnContext(ctx, "inbox_count_failed", "error", err)
		}
		s.inboxHook(ctx, item, pending)
	}
	return IngestResult{Status: "queued", Item: &item}, nil
}

// matchAccount routes an alert: an account whose mask matches wins; then the
// only account at the alert's institution (by connection, or by name for
// hand-made accounts); then the only account there is. Ambiguity leaves the
// choice to the user.
func matchAccount(candidates []accountCandidate, institutionID *uuid.UUID, slug, mask string) *uuid.UUID {
	pick := func(filter func(accountCandidate) bool) *uuid.UUID {
		var found *uuid.UUID
		for _, c := range candidates {
			if filter(c) {
				if found != nil {
					return nil
				}
				id := c.ID
				found = &id
			}
		}
		return found
	}
	linked := func(c accountCandidate) bool {
		return institutionID != nil && c.InstitutionID != nil && *c.InstitutionID == *institutionID
	}
	named := func(c accountCandidate) bool {
		return c.InstitutionID == nil && slug != "" && detectInstitution(c.Label) == slug
	}
	sameInstitution := func(c accountCandidate) bool { return linked(c) || named(c) }
	if mask != "" {
		if id := pick(func(c accountCandidate) bool { return c.Mask != "" && c.Mask == mask }); id != nil {
			return id
		}
		if id := pick(func(c accountCandidate) bool {
			return sameInstitution(c) && c.Mask != "" && strings.HasSuffix(c.Mask, mask)
		}); id != nil {
			return id
		}
	}
	for _, filter := range []func(accountCandidate) bool{linked, named, sameInstitution} {
		if id := pick(filter); id != nil {
			return id
		}
	}
	if len(candidates) == 1 {
		id := candidates[0].ID
		return &id
	}
	return nil
}

func firstLine(subject, body string) string {
	for _, s := range []string{body, subject} {
		for _, line := range strings.Split(s, "\n") {
			if line = strings.TrimSpace(line); line != "" {
				return line
			}
		}
	}
	return "Movimiento"
}

// inboxDedupeKey makes retries of the same forwarded message idempotent.
// Without a message id the minute it arrived is part of the key, so two
// identical wallet SMS ("Pagaste $5.000 en TINTO") on the same day stay apart.
func inboxDedupeKey(channel, messageID, sender, subject, body string, received time.Time) string {
	if id := strings.TrimSpace(messageID); id != "" {
		return channel + ":id:" + truncateText(id, 200)
	}
	sum := sha256.Sum256([]byte(strings.Join([]string{
		channel, normalizeText(sender), normalizeText(subject), normalizeText(body),
		received.UTC().Truncate(time.Minute).Format(time.RFC3339),
	}, "|")))
	return channel + ":h:" + hex.EncodeToString(sum[:])
}

var (
	htmlDropRe  = regexp.MustCompile(`(?is)<(script|style|head)[^>]*>.*?</(script|style|head)>`)
	htmlBreakRe = regexp.MustCompile(`(?i)<(br|/p|/div|/tr|/li|/h[1-6])[^>]*>`)
	htmlTagRe   = regexp.MustCompile(`<[^>]+>`)
	blankLineRe = regexp.MustCompile(`\n[ \t]*\n+`)
)

// plainText turns an HTML e-mail body into text; plain text passes through
// with only whitespace cleanup.
func plainText(s string) string {
	s = strings.ToValidUTF8(s, "")
	if strings.Contains(s, "<") && strings.Contains(s, ">") {
		s = htmlDropRe.ReplaceAllString(s, " ")
		s = htmlBreakRe.ReplaceAllString(s, "\n")
		s = htmlTagRe.ReplaceAllString(s, " ")
		s = html.UnescapeString(s)
	}
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\u00a0", " ")
	lines := strings.Split(s, "\n")
	for i, line := range lines {
		lines[i] = strings.Join(strings.Fields(line), " ")
	}
	return strings.TrimSpace(blankLineRe.ReplaceAllString(strings.Join(lines, "\n"), "\n"))
}

// ListInbox lists queue items; status defaults to pending.
func (s *Service) ListInbox(ctx context.Context, userID uuid.UUID, status string, limit int) ([]InboxItem, error) {
	st := InboxStatus(strings.TrimSpace(status))
	if st == "" {
		st = InboxPending
	}
	switch st {
	case InboxPending, InboxConfirmed, InboxDismissed:
	default:
		return nil, Invalid("status must be pending, confirmed or dismissed")
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	items, err := s.store.ListInbox(ctx, userID, st, limit)
	if err != nil || st != InboxPending {
		return items, err
	}
	s.suggestCategories(ctx, userID, items)
	return items, nil
}

// suggestCategories fills SuggestedCategoryID from the user's history: the
// category used most often for the same merchant (or description, when the
// alert named no merchant) in the same direction. Rules win, so items a rule
// already categorized are left alone. A failed lookup only means no suggestion.
func (s *Service) suggestCategories(ctx context.Context, userID uuid.UUID, items []InboxItem) {
	type key struct {
		name      string
		direction domain.Direction
	}
	cache := map[key]*uuid.UUID{}
	for i := range items {
		item := &items[i]
		if item.CategoryID != nil || item.Direction == nil {
			continue
		}
		name := strings.TrimSpace(item.Description)
		if item.Merchant != nil && strings.TrimSpace(*item.Merchant) != "" {
			name = strings.TrimSpace(*item.Merchant)
		} else if item.Parser == "partial" {
			continue // the "description" is just the first line of the message
		}
		if name == "" {
			continue
		}
		k := key{strings.ToLower(name), *item.Direction}
		suggested, seen := cache[k]
		if !seen {
			var err error
			if suggested, err = s.store.SuggestCategory(ctx, userID, name, *item.Direction); err != nil {
				slog.WarnContext(ctx, "category_suggestion_failed", "error", err)
			}
			cache[k] = suggested
		}
		item.SuggestedCategoryID = suggested
	}
}

func (s *Service) CountPendingInbox(ctx context.Context, userID uuid.UUID) (int, error) {
	return s.store.CountPendingInbox(ctx, userID)
}

func (s *Service) GetInboxItem(ctx context.Context, userID, itemID uuid.UUID) (InboxItem, error) {
	return s.store.GetInboxItem(ctx, userID, itemID)
}

// InboxPatch edits a pending item before confirming it. Pointer-to-pointer
// fields: nil leaves the value, a pointer to nil clears it.
type InboxPatch struct {
	AccountID   **uuid.UUID
	CategoryID  **uuid.UUID
	Description *string
	Merchant    **string
	Amount      *money.Amount
	Direction   *domain.Direction
	OccurredAt  *time.Time
}

func (in InboxPatch) empty() bool {
	return in.AccountID == nil && in.CategoryID == nil && in.Description == nil &&
		in.Merchant == nil && in.Amount == nil && in.Direction == nil && in.OccurredAt == nil
}

func (s *Service) UpdateInboxItem(ctx context.Context, userID, itemID uuid.UUID, in InboxPatch) (InboxItem, error) {
	p := UpdateInboxParams{UserID: userID, ItemID: itemID}
	if in.AccountID != nil {
		p.SetAccount = true
		p.AccountID = *in.AccountID
		if p.AccountID != nil {
			if _, err := s.store.GetAccount(ctx, userID, *p.AccountID); err != nil {
				if errors.Is(err, ErrNotFound) {
					return InboxItem{}, Invalid("account not found")
				}
				return InboxItem{}, err
			}
		}
	}
	if in.CategoryID != nil {
		p.SetCategory = true
		p.CategoryID = *in.CategoryID
		if p.CategoryID != nil {
			if err := s.requireCategory(ctx, userID, *p.CategoryID); err != nil {
				return InboxItem{}, err
			}
		}
	}
	if in.Description != nil {
		d := strings.TrimSpace(*in.Description)
		if d == "" {
			return InboxItem{}, Invalid("description cannot be empty")
		}
		if utf8.RuneCountInString(d) > 200 {
			return InboxItem{}, Invalid("description must be at most 200 characters")
		}
		p.Description = &d
	}
	if in.Merchant != nil {
		p.SetMerchant = true
		p.Merchant = cleanOptional(*in.Merchant)
	}
	if in.Amount != nil {
		if err := validateAmount(*in.Amount, true); err != nil {
			return InboxItem{}, err
		}
		p.Amount = in.Amount
	}
	if in.Direction != nil {
		if !validDirection(*in.Direction) {
			return InboxItem{}, Invalid(`direction must be "in" or "out"`)
		}
		p.Direction = in.Direction
	}
	p.OccurredAt = in.OccurredAt
	return s.store.UpdateInboxItem(ctx, p)
}

// ConfirmInboxItem applies any last edits and books the item as a
// transaction.
func (s *Service) ConfirmInboxItem(ctx context.Context, userID, itemID uuid.UUID, in InboxPatch) (TransactionView, error) {
	item, err := s.store.GetInboxItem(ctx, userID, itemID)
	if err != nil {
		return TransactionView{}, err
	}
	if item.Status != InboxPending {
		return TransactionView{}, ErrInboxResolved
	}
	if !in.empty() {
		if item, err = s.UpdateInboxItem(ctx, userID, itemID, in); err != nil {
			return TransactionView{}, err
		}
	}
	switch {
	case item.AccountID == nil:
		return TransactionView{}, Invalid("choose an account before confirming")
	case item.Amount == nil:
		return TransactionView{}, Invalid("amount is required")
	case item.Direction == nil:
		return TransactionView{}, Invalid("choose whether money came in or went out")
	}
	occurred := item.ReceivedAt
	if item.OccurredAt != nil {
		occurred = *item.OccurredAt
	}
	source := item.Channel
	params, err := s.prepareTransaction(ctx, userID, NewTransaction{
		AccountID:   *item.AccountID,
		CategoryID:  item.CategoryID,
		Description: item.Description,
		Merchant:    item.Merchant,
		Amount:      *item.Amount,
		Direction:   *item.Direction,
		OccurredAt:  &occurred,
		Source:      source,
	})
	if err != nil {
		return TransactionView{}, err
	}
	if item.CategoryID != nil {
		// The parser's rule match (or the user's pick in the queue) is kept,
		// but recorded as a rule suggestion unless the user changed it here.
		params.CategorySource = domain.CategorySourceRule
		if in.CategoryID != nil {
			params.CategorySource = domain.CategorySourceManual
		}
	}
	transactionID, err := s.store.ConfirmInboxItem(ctx, userID, itemID, params)
	if err != nil {
		return TransactionView{}, err
	}
	return s.store.GetTransaction(ctx, userID, transactionID)
}

func (s *Service) DismissInboxItem(ctx context.Context, userID, itemID uuid.UUID) error {
	return s.store.DismissInboxItem(ctx, userID, itemID)
}

func (s *Service) RestoreInboxItem(ctx context.Context, userID, itemID uuid.UUID) error {
	return s.store.RestoreInboxItem(ctx, userID, itemID)
}

// --- Ingest tokens ---

const ingestTokenPrefix = "okin_"

// CreateIngestToken issues a new forwarder secret. The plain token is
// returned once and never stored.
func (s *Service) CreateIngestToken(ctx context.Context, userID uuid.UUID, label string) (string, IngestToken, error) {
	label = strings.TrimSpace(label)
	if label == "" {
		label = "Forwarder"
	}
	if utf8.RuneCountInString(label) > 60 {
		return "", IngestToken{}, Invalid("label must be at most 60 characters")
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", IngestToken{}, err
	}
	token := ingestTokenPrefix + base64.RawURLEncoding.EncodeToString(buf)
	t, err := s.store.CreateIngestToken(ctx, userID, hashIngestToken(token), label)
	return token, t, err
}

func (s *Service) ListIngestTokens(ctx context.Context, userID uuid.UUID) ([]IngestToken, error) {
	return s.store.ListIngestTokens(ctx, userID)
}

func (s *Service) DeleteIngestToken(ctx context.Context, userID, tokenID uuid.UUID) error {
	return s.store.DeleteIngestToken(ctx, userID, tokenID)
}

// AuthenticateIngestToken returns the user a forwarder token belongs to.
func (s *Service) AuthenticateIngestToken(ctx context.Context, token string) (uuid.UUID, error) {
	token = strings.TrimSpace(token)
	if !strings.HasPrefix(token, ingestTokenPrefix) {
		return uuid.Nil, ErrNotFound
	}
	return s.store.UseIngestToken(ctx, hashIngestToken(token))
}

func hashIngestToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}
