package finance_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/db"
	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/finance"
)

// TestInboxFlow covers ingest → match → dedupe → confirm/dismiss against a
// real database. It is skipped unless OKANE_DATABASE_URL is set.
func TestInboxFlow(t *testing.T) {
	dsn := os.Getenv("OKANE_DATABASE_URL")
	if dsn == "" {
		t.Skip("OKANE_DATABASE_URL not set; skipping database integration test")
	}
	ctx := context.Background()
	pool, err := db.Open(ctx, dsn)
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool, "up"); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	bogota, _ := time.LoadLocation("America/Bogota")
	svc := finance.NewService(finance.NewStore(pool), bogota)

	var userID uuid.UUID
	email := fmt.Sprintf("inbox-test-%d@example.com", time.Now().UnixNano())
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, name) VALUES ($1, 'x', 'Test') RETURNING id`, email,
	).Scan(&userID); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	defer func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID) }()

	institutionID := func(slug string) uuid.UUID {
		var id uuid.UUID
		if err := pool.QueryRow(ctx, `SELECT id FROM institutions WHERE is_system AND slug = $1`, slug).Scan(&id); err != nil {
			t.Fatalf("institution %s: %v", slug, err)
		}
		return id
	}
	bancolombia, err := svc.CreateLink(ctx, userID, institutionID("bancolombia"))
	if err != nil {
		t.Fatalf("link bancolombia: %v", err)
	}
	nequi, err := svc.CreateLink(ctx, userID, institutionID("nequi"))
	if err != nil {
		t.Fatalf("link nequi: %v", err)
	}
	debit, err := svc.CreateAccount(ctx, userID, finance.NewAccount{Name: "Ahorros", LinkID: &bancolombia.ID, Mask: "*1234"})
	if err != nil {
		t.Fatalf("debit account: %v", err)
	}
	if debit.Mask != "1234" {
		t.Fatalf("mask = %q, want normalized 1234", debit.Mask)
	}
	credit, err := svc.CreateAccount(ctx, userID, finance.NewAccount{Name: "Visa", Type: "credit_card", LinkID: &bancolombia.ID, Mask: "9876"})
	if err != nil {
		t.Fatalf("credit account: %v", err)
	}
	wallet, err := svc.CreateAccount(ctx, userID, finance.NewAccount{Name: "Nequi", LinkID: &nequi.ID})
	if err != nil {
		t.Fatalf("wallet account: %v", err)
	}

	var hooked []finance.InboxItem
	svc.SetInboxHook(func(_ context.Context, item finance.InboxItem, pending int) {
		hooked = append(hooked, item)
	})

	received := time.Now().Add(-5 * time.Minute)
	sms := finance.IngestInput{
		Channel:    "sms",
		Body:       "Bancolombia: Compraste $52,300 en RAPPI con tu T.Cred *9876, el 15/12/2026 a las 21:05.",
		ReceivedAt: &received,
	}
	res, err := svc.Ingest(ctx, userID, sms)
	if err != nil || res.Status != "queued" {
		t.Fatalf("ingest sms: %v %+v", err, res)
	}
	item := *res.Item
	if item.AccountID == nil || *item.AccountID != credit.ID {
		t.Errorf("mask *9876 should route to the credit card, got %v", item.AccountID)
	}
	if item.Amount == nil || item.Amount.String() != "52300" || item.Direction == nil || *item.Direction != domain.DirectionOut {
		t.Errorf("parsed amount/direction = %v %v", item.Amount, item.Direction)
	}
	if !item.Ready() {
		t.Errorf("item should be ready to confirm")
	}
	if len(hooked) != 1 {
		t.Errorf("inbox hook ran %d times, want 1", len(hooked))
	}

	// The forwarder retries: same message, no new item, no new notification.
	if res, err := svc.Ingest(ctx, userID, sms); err != nil || res.Status != "duplicate" {
		t.Fatalf("retry: %v %+v", err, res)
	}
	if len(hooked) != 1 {
		t.Errorf("retry must not notify")
	}

	// The same purchase by e-mail is queued but flagged as a likely copy.
	mail := finance.IngestInput{
		Channel:   "email",
		Sender:    "alertasynotificaciones@notificacionesbancolombia.com",
		Subject:   "Alertas y Notificaciones",
		Body:      "<html><body><p>Bancolombia le informa Compra por $52.300,00 en RAPPI 21:05. 15/12/2026 T.Cred *9876.</p></body></html>",
		MessageID: "gmail-abc",
	}
	res, err = svc.Ingest(ctx, userID, mail)
	if err != nil || res.Status != "queued" {
		t.Fatalf("ingest email: %v %+v", err, res)
	}
	if res.Item.DuplicateOf == nil || *res.Item.DuplicateOf != item.ID {
		t.Errorf("email copy should point at the SMS item, got %v", res.Item.DuplicateOf)
	}
	emailCopy := res.Item.ID

	// Non-movements are ignored, not queued.
	if res, err := svc.Ingest(ctx, userID, finance.IngestInput{Body: "Bancolombia: Tu clave dinamica es 482913"}); err != nil || res.Status != "ignored" {
		t.Errorf("otp: %v %+v", err, res)
	}

	// Wallet SMS without a mask goes to the only Nequi account.
	res, err = svc.Ingest(ctx, userID, finance.IngestInput{Body: "Nequi: Maria Gomez te envió $20.000, ¡lo mejor!"})
	if err != nil || res.Status != "queued" {
		t.Fatalf("ingest nequi: %v %+v", err, res)
	}
	if res.Item.AccountID == nil || *res.Item.AccountID != wallet.ID {
		t.Errorf("nequi alert should route to the wallet, got %v", res.Item.AccountID)
	}
	nequiItem := res.Item.ID

	// An amount without a verb is queued as partial for the user to finish.
	res, err = svc.Ingest(ctx, userID, finance.IngestInput{Body: "Movimiento Bancolombia por $15.000 cuenta *1234"})
	if err != nil || res.Status != "queued" || res.Item.Parser != "partial" || res.Item.Direction != nil {
		t.Fatalf("partial: %v %+v", err, res)
	}
	partial := res.Item.ID
	if res.Item.AccountID == nil || *res.Item.AccountID != debit.ID {
		t.Errorf("partial should still route by mask, got %v", res.Item.AccountID)
	}
	if _, err := svc.ConfirmInboxItem(ctx, userID, partial, finance.InboxPatch{}); err == nil {
		t.Errorf("confirming without a direction must fail")
	}
	out := domain.DirectionOut
	desc := "Parqueadero"
	if _, err := svc.ConfirmInboxItem(ctx, userID, partial, finance.InboxPatch{Direction: &out, Description: &desc}); err != nil {
		t.Fatalf("confirm partial with edits: %v", err)
	}

	pending, err := svc.ListInbox(ctx, userID, "", 0)
	if err != nil || len(pending) != 3 {
		t.Fatalf("pending = %d, %v; want 3", len(pending), err)
	}

	// Confirm the SMS: one transaction, on the matched account, from sms.
	tx, err := svc.ConfirmInboxItem(ctx, userID, item.ID, finance.InboxPatch{})
	if err != nil {
		t.Fatalf("confirm: %v", err)
	}
	if tx.AccountID != credit.ID || tx.Amount.String() != "-52300" || tx.Source != "sms" {
		t.Errorf("transaction = account %s amount %s source %s", tx.AccountID, tx.Amount, tx.Source)
	}
	if _, err := svc.ConfirmInboxItem(ctx, userID, item.ID, finance.InboxPatch{}); !errors.Is(err, finance.ErrInboxResolved) {
		t.Errorf("double confirm: %v, want ErrInboxResolved", err)
	}

	// Dismiss the e-mail copy, undo, dismiss again.
	if err := svc.DismissInboxItem(ctx, userID, emailCopy); err != nil {
		t.Fatalf("dismiss: %v", err)
	}
	if err := svc.RestoreInboxItem(ctx, userID, emailCopy); err != nil {
		t.Fatalf("restore: %v", err)
	}
	if err := svc.DismissInboxItem(ctx, userID, emailCopy); err != nil {
		t.Fatalf("dismiss again: %v", err)
	}

	// Choosing another account and a category in the queue sticks.
	in := domain.DirectionIn
	var salary uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM categories WHERE slug = 'salary' AND user_id IS NULL`).Scan(&salary); err != nil {
		t.Fatalf("salary category: %v", err)
	}
	debitID, salaryID := &debit.ID, &salary
	tx, err = svc.ConfirmInboxItem(ctx, userID, nequiItem, finance.InboxPatch{AccountID: &debitID, CategoryID: &salaryID, Direction: &in})
	if err != nil {
		t.Fatalf("confirm with edits: %v", err)
	}
	if tx.AccountID != debit.ID || tx.CategoryID == nil || *tx.CategoryID != salary || tx.CategorySource != domain.CategorySourceManual {
		t.Errorf("edited confirm = account %s category %v source %q", tx.AccountID, tx.CategoryID, tx.CategorySource)
	}

	if n, err := svc.CountPendingInbox(ctx, userID); err != nil || n != 0 {
		t.Errorf("pending after resolving everything = %d, %v", n, err)
	}

	// Ingest tokens: shown once, hashed, revocable.
	token, meta, err := svc.CreateIngestToken(ctx, userID, "iPhone")
	if err != nil {
		t.Fatalf("create token: %v", err)
	}
	if got, err := svc.AuthenticateIngestToken(ctx, token); err != nil || got != userID {
		t.Errorf("authenticate token: %v %v", got, err)
	}
	if _, err := svc.AuthenticateIngestToken(ctx, token+"x"); !errors.Is(err, finance.ErrNotFound) {
		t.Errorf("wrong token: %v", err)
	}
	if err := svc.DeleteIngestToken(ctx, userID, meta.ID); err != nil {
		t.Fatalf("delete token: %v", err)
	}
	if _, err := svc.AuthenticateIngestToken(ctx, token); !errors.Is(err, finance.ErrNotFound) {
		t.Errorf("revoked token still works: %v", err)
	}
}
