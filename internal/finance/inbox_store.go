package finance

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/money"
)

const inboxSelect = `
	SELECT
		x.id, x.user_id, x.status, x.channel, x.sender, x.subject, x.body, x.received_at,
		x.parser, x.institution_id, x.account_id, x.category_id, x.description, x.merchant,
		x.amount, x.direction, x.mask, x.occurred_at, x.duplicate_of, x.transaction_id,
		x.resolved_at, x.created_at, x.updated_at,
		COALESCE(i.display_name, ''), COALESCE(i.primary_color, ''), COALESCE(i.logo_url, ''),
		COALESCE(a.name, ''), c.name, c.icon, c.color
	FROM inbox_items x
	LEFT JOIN institutions i ON i.id = x.institution_id
	LEFT JOIN accounts a ON a.id = x.account_id
	LEFT JOIN categories c ON c.id = x.category_id`

func scanInboxItem(row pgx.Row) (InboxItem, error) {
	var v InboxItem
	err := row.Scan(
		&v.ID, &v.UserID, &v.Status, &v.Channel, &v.Sender, &v.Subject, &v.Body, &v.ReceivedAt,
		&v.Parser, &v.InstitutionID, &v.AccountID, &v.CategoryID, &v.Description, &v.Merchant,
		&v.Amount, &v.Direction, &v.Mask, &v.OccurredAt, &v.DuplicateOf, &v.TransactionID,
		&v.ResolvedAt, &v.CreatedAt, &v.UpdatedAt,
		&v.InstitutionName, &v.InstitutionColor, &v.InstitutionLogoURL,
		&v.AccountName, &v.CategoryName, &v.CategoryIcon, &v.CategoryColor,
	)
	return v, err
}

func (s *Store) GetInboxItem(ctx context.Context, userID, itemID uuid.UUID) (InboxItem, error) {
	v, err := scanInboxItem(s.pool.QueryRow(ctx, inboxSelect+`
		WHERE x.user_id = $1 AND x.id = $2`, userID, itemID))
	if errors.Is(err, pgx.ErrNoRows) {
		return InboxItem{}, ErrNotFound
	}
	if err != nil {
		return InboxItem{}, fmt.Errorf("get inbox item: %w", err)
	}
	return v, nil
}

// ListInbox returns items with the given status, oldest first for the
// pending queue (confirm in the order things happened), newest first
// otherwise.
func (s *Store) ListInbox(ctx context.Context, userID uuid.UUID, status InboxStatus, limit int) ([]InboxItem, error) {
	order := "x.received_at DESC"
	if status == InboxPending {
		order = "COALESCE(x.occurred_at, x.received_at) ASC, x.received_at ASC"
	}
	rows, err := s.pool.Query(ctx, inboxSelect+`
		WHERE x.user_id = $1 AND x.status = $2
		ORDER BY `+order+`
		LIMIT $3`, userID, status, limit)
	if err != nil {
		return nil, fmt.Errorf("list inbox: %w", err)
	}
	defer rows.Close()
	items := []InboxItem{}
	for rows.Next() {
		v, err := scanInboxItem(rows)
		if err != nil {
			return nil, fmt.Errorf("scan inbox item: %w", err)
		}
		items = append(items, v)
	}
	return items, rows.Err()
}

// SuggestCategory returns the category used most often (ties: most recently)
// for transactions of the same merchant, or description when a transaction has
// no merchant, in the same direction. nil when there is no history.
func (s *Store) SuggestCategory(ctx context.Context, userID uuid.UUID, name string, direction domain.Direction) (*uuid.UUID, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `
		SELECT category_id
		FROM transactions
		WHERE user_id = $1 AND direction = $2 AND category_id IS NOT NULL
		  AND lower(btrim(COALESCE(NULLIF(btrim(merchant), ''), description))) = lower(btrim($3))
		GROUP BY category_id
		ORDER BY count(*) DESC, max(occurred_at) DESC
		LIMIT 1`, userID, direction, name).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("suggest category: %w", err)
	}
	return &id, nil
}

func (s *Store) CountPendingInbox(ctx context.Context, userID uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx,
		`SELECT count(*) FROM inbox_items WHERE user_id = $1 AND status = 'pending'`, userID,
	).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count inbox: %w", err)
	}
	return n, nil
}

// InsertInboxParams is a parsed alert ready to queue.
type InsertInboxParams struct {
	UserID        uuid.UUID
	Channel       string
	Sender        string
	Subject       string
	Body          string
	ReceivedAt    time.Time
	DedupeKey     string
	Parser        string
	InstitutionID *uuid.UUID
	AccountID     *uuid.UUID
	CategoryID    *uuid.UUID
	Description   string
	Merchant      *string
	Amount        *money.Amount
	Direction     *domain.Direction
	Mask          string
	OccurredAt    *time.Time
}

// InsertInboxItem queues an alert. created is false when the same message
// (same dedupe key) was already received; the existing item is returned.
func (s *Store) InsertInboxItem(ctx context.Context, p InsertInboxParams) (item InboxItem, created bool, err error) {
	var duplicateOf *uuid.UUID
	if p.Amount != nil && p.Direction != nil {
		// Banks often send the same movement as SMS and e-mail a few minutes
		// apart. Flag the later one so the user can dismiss it in one tap.
		var id uuid.UUID
		err := s.pool.QueryRow(ctx, `
			SELECT id FROM inbox_items
			WHERE user_id = $1 AND amount = $2 AND direction = $3
			  AND institution_id IS NOT DISTINCT FROM $4
			  AND dedupe_key <> $5
			  AND COALESCE(occurred_at, received_at) BETWEEN $6::timestamptz - interval '30 minutes'
			                                             AND $6::timestamptz + interval '30 minutes'
			ORDER BY received_at
			LIMIT 1`,
			p.UserID, p.Amount, p.Direction, p.InstitutionID, p.DedupeKey, occurredOr(p.OccurredAt, p.ReceivedAt),
		).Scan(&id)
		switch {
		case err == nil:
			duplicateOf = &id
		case !errors.Is(err, pgx.ErrNoRows):
			return InboxItem{}, false, fmt.Errorf("find duplicate inbox item: %w", err)
		}
	}

	var id uuid.UUID
	err = s.pool.QueryRow(ctx, `
		INSERT INTO inbox_items
			(user_id, channel, sender, subject, body, received_at, dedupe_key, parser,
			 institution_id, account_id, category_id, description, merchant, amount, direction,
			 mask, occurred_at, duplicate_of)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
		ON CONFLICT (user_id, dedupe_key) DO NOTHING
		RETURNING id`,
		p.UserID, p.Channel, p.Sender, p.Subject, p.Body, p.ReceivedAt, p.DedupeKey, p.Parser,
		p.InstitutionID, p.AccountID, p.CategoryID, p.Description, p.Merchant, p.Amount, p.Direction,
		p.Mask, p.OccurredAt, duplicateOf,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = s.pool.QueryRow(ctx,
			`SELECT id FROM inbox_items WHERE user_id = $1 AND dedupe_key = $2`, p.UserID, p.DedupeKey,
		).Scan(&id)
		if err != nil {
			return InboxItem{}, false, fmt.Errorf("find existing inbox item: %w", err)
		}
		item, err = s.GetInboxItem(ctx, p.UserID, id)
		return item, false, err
	}
	if err != nil {
		return InboxItem{}, false, fmt.Errorf("insert inbox item: %w", err)
	}
	item, err = s.GetInboxItem(ctx, p.UserID, id)
	return item, true, err
}

func occurredOr(t *time.Time, fallback time.Time) time.Time {
	if t != nil {
		return *t
	}
	return fallback
}

// UpdateInboxParams edits a pending item. Set* flags distinguish clearing a
// nullable field from leaving it unchanged.
type UpdateInboxParams struct {
	UserID      uuid.UUID
	ItemID      uuid.UUID
	SetAccount  bool
	AccountID   *uuid.UUID
	SetCategory bool
	CategoryID  *uuid.UUID
	Description *string
	SetMerchant bool
	Merchant    *string
	Amount      *money.Amount
	Direction   *domain.Direction
	OccurredAt  *time.Time
}

func (s *Store) UpdateInboxItem(ctx context.Context, p UpdateInboxParams) (InboxItem, error) {
	tag, err := s.pool.Exec(ctx, `
		UPDATE inbox_items SET
			account_id  = CASE WHEN $3 THEN $4::uuid ELSE account_id END,
			category_id = CASE WHEN $5 THEN $6::uuid ELSE category_id END,
			description = COALESCE($7, description),
			merchant    = CASE WHEN $8 THEN $9::text ELSE merchant END,
			amount      = COALESCE($10, amount),
			direction   = COALESCE($11, direction),
			occurred_at = COALESCE($12, occurred_at),
			updated_at  = now()
		WHERE user_id = $1 AND id = $2 AND status = 'pending'`,
		p.UserID, p.ItemID, p.SetAccount, p.AccountID, p.SetCategory, p.CategoryID,
		p.Description, p.SetMerchant, p.Merchant, p.Amount, p.Direction, p.OccurredAt,
	)
	if err != nil {
		return InboxItem{}, fmt.Errorf("update inbox item: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return InboxItem{}, s.inboxNotPending(ctx, p.UserID, p.ItemID)
	}
	return s.GetInboxItem(ctx, p.UserID, p.ItemID)
}

// inboxNotPending explains why a pending-only operation matched no row.
func (s *Store) inboxNotPending(ctx context.Context, userID, itemID uuid.UUID) error {
	if _, err := s.GetInboxItem(ctx, userID, itemID); err != nil {
		return err
	}
	return ErrInboxResolved
}

// ConfirmInboxItem turns a pending item into a transaction atomically, so a
// double tap (or two devices) cannot create the transaction twice.
func (s *Store) ConfirmInboxItem(ctx context.Context, userID, itemID uuid.UUID, p CreateTransactionParams) (uuid.UUID, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin confirm: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status string
	err = tx.QueryRow(ctx,
		`SELECT status FROM inbox_items WHERE user_id = $1 AND id = $2 FOR UPDATE`, userID, itemID,
	).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("lock inbox item: %w", err)
	}
	if status != string(InboxPending) {
		return uuid.Nil, ErrInboxResolved
	}

	transactionID, err := insertTransaction(ctx, tx, p)
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE inbox_items SET status = 'confirmed', transaction_id = $3, resolved_at = now(),
			account_id = $4, category_id = $5, description = $6, merchant = $7,
			amount = abs($8::numeric), direction = $9, occurred_at = $10, updated_at = now()
		WHERE user_id = $1 AND id = $2`,
		userID, itemID, transactionID, p.AccountID, p.CategoryID, p.Description, p.Merchant,
		p.Amount, p.Direction, p.OccurredAt,
	); err != nil {
		return uuid.Nil, fmt.Errorf("mark inbox item confirmed: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit confirm: %w", err)
	}
	return transactionID, nil
}

func (s *Store) DismissInboxItem(ctx context.Context, userID, itemID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE inbox_items SET status = 'dismissed', resolved_at = now(), updated_at = now()
		WHERE user_id = $1 AND id = $2 AND status = 'pending'`, userID, itemID)
	if err != nil {
		return fmt.Errorf("dismiss inbox item: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return s.inboxNotPending(ctx, userID, itemID)
	}
	return nil
}

// RestoreInboxItem puts a dismissed item back in the queue (undo).
func (s *Store) RestoreInboxItem(ctx context.Context, userID, itemID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE inbox_items SET status = 'pending', resolved_at = NULL, updated_at = now()
		WHERE user_id = $1 AND id = $2 AND status = 'dismissed'`, userID, itemID)
	if err != nil {
		return fmt.Errorf("restore inbox item: %w", err)
	}
	if tag.RowsAffected() == 0 {
		if _, err := s.GetInboxItem(ctx, userID, itemID); err != nil {
			return err
		}
		return Invalid("only dismissed items can be restored")
	}
	return nil
}

// accountCandidate is the matcher's view of an account.
type accountCandidate struct {
	ID            uuid.UUID
	Mask          string
	InstitutionID *uuid.UUID
	// Label is the folded account name and institution text, for accounts
	// the user created by hand without a bank connection ("Nequi").
	Label string
}

func (s *Store) accountCandidates(ctx context.Context, userID uuid.UUID) ([]accountCandidate, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, a.mask, l.institution_id, a.name || ' ' || a.institution_name
		FROM accounts a
		LEFT JOIN links l ON l.id = a.link_id
		WHERE a.user_id = $1 AND a.is_active
		ORDER BY a.created_at`, userID)
	if err != nil {
		return nil, fmt.Errorf("list account candidates: %w", err)
	}
	defer rows.Close()
	var out []accountCandidate
	for rows.Next() {
		var c accountCandidate
		if err := rows.Scan(&c.ID, &c.Mask, &c.InstitutionID, &c.Label); err != nil {
			return nil, fmt.Errorf("scan account candidate: %w", err)
		}
		c.Label = foldAlert(c.Label)
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) systemInstitutionID(ctx context.Context, slug string) (*uuid.UUID, error) {
	if slug == "" {
		return nil, nil
	}
	var id uuid.UUID
	err := s.pool.QueryRow(ctx,
		`SELECT id FROM institutions WHERE is_system AND slug = $1`, slug,
	).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find institution %q: %w", slug, err)
	}
	return &id, nil
}

// --- Ingest tokens ---

func (s *Store) CreateIngestToken(ctx context.Context, userID uuid.UUID, hash []byte, label string) (IngestToken, error) {
	var t IngestToken
	err := s.pool.QueryRow(ctx, `
		INSERT INTO ingest_tokens (user_id, token_hash, label) VALUES ($1, $2, $3)
		RETURNING id, label, created_at, last_used_at`, userID, hash, label,
	).Scan(&t.ID, &t.Label, &t.CreatedAt, &t.LastUsedAt)
	if err != nil {
		return IngestToken{}, fmt.Errorf("insert ingest token: %w", err)
	}
	return t, nil
}

func (s *Store) ListIngestTokens(ctx context.Context, userID uuid.UUID) ([]IngestToken, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, label, created_at, last_used_at FROM ingest_tokens
		WHERE user_id = $1 ORDER BY created_at`, userID)
	if err != nil {
		return nil, fmt.Errorf("list ingest tokens: %w", err)
	}
	defer rows.Close()
	tokens := []IngestToken{}
	for rows.Next() {
		var t IngestToken
		if err := rows.Scan(&t.ID, &t.Label, &t.CreatedAt, &t.LastUsedAt); err != nil {
			return nil, fmt.Errorf("scan ingest token: %w", err)
		}
		tokens = append(tokens, t)
	}
	return tokens, rows.Err()
}

func (s *Store) DeleteIngestToken(ctx context.Context, userID, tokenID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM ingest_tokens WHERE user_id = $1 AND id = $2`, userID, tokenID)
	if err != nil {
		return fmt.Errorf("delete ingest token: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UseIngestToken resolves a token hash to its user and records the use.
func (s *Store) UseIngestToken(ctx context.Context, hash []byte) (uuid.UUID, error) {
	var userID uuid.UUID
	err := s.pool.QueryRow(ctx, `
		UPDATE ingest_tokens SET last_used_at = now() WHERE token_hash = $1
		RETURNING user_id`, hash,
	).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("use ingest token: %w", err)
	}
	return userID, nil
}
