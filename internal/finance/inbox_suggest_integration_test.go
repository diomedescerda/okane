package finance_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/db"
	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/finance"
	"github.com/kenma/okane/internal/money"
)

// TestInboxSuggestsCategoryFromHistory checks that a pending alert no rule
// categorized gets the category the user used most for the same merchant. It
// is skipped unless OKANE_DATABASE_URL is set.
func TestInboxSuggestsCategoryFromHistory(t *testing.T) {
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

	bogota, _ := time.LoadLocation("America/Bogota")
	svc := finance.NewService(finance.NewStore(pool), bogota)

	var userID uuid.UUID
	email := fmt.Sprintf("suggest-test-%d@example.com", time.Now().UnixNano())
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, name) VALUES ($1, 'x', 'Test') RETURNING id`, email,
	).Scan(&userID); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	defer func() { _, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID) }()

	rows, err := pool.Query(ctx, `SELECT id FROM categories WHERE user_id IS NULL AND kind = 'expense' ORDER BY sort_order, id LIMIT 2`)
	if err != nil {
		t.Fatalf("list categories: %v", err)
	}
	var cats []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			t.Fatalf("scan category: %v", err)
		}
		cats = append(cats, id)
	}
	rows.Close()
	if len(cats) < 2 {
		t.Fatalf("need two system expense categories, found %d", len(cats))
	}
	common, rare := cats[0], cats[1]

	account, err := svc.CreateAccount(ctx, userID, finance.NewAccount{Name: "Cuenta"})
	if err != nil {
		t.Fatalf("create account: %v", err)
	}
	buy := func(merchant string, category uuid.UUID, direction domain.Direction) {
		t.Helper()
		m := merchant
		if _, err := svc.CreateTransaction(ctx, userID, finance.NewTransaction{
			AccountID: account.ID, CategoryID: &category, Description: "x", Merchant: &m,
			Amount: money.New("1000"), Direction: direction,
		}); err != nil {
			t.Fatalf("create transaction: %v", err)
		}
	}
	// Novaventa was filed twice as `common` and once as `rare`; the match is
	// case-insensitive and ignores the other direction.
	buy("Novaventa", common, domain.DirectionOut)
	buy("NOVAVENTA", common, domain.DirectionOut)
	buy("novaventa", rare, domain.DirectionOut)
	buy("NOVAVENTA", rare, domain.DirectionIn)
	buy("NOVAVENTA", rare, domain.DirectionIn)

	res, err := svc.Ingest(ctx, userID, finance.IngestInput{Body: "Nequi: Pagaste $3.000 en NOVAVENTA"})
	if err != nil || res.Status != "queued" {
		t.Fatalf("ingest known merchant: %v %+v", err, res)
	}
	res, err = svc.Ingest(ctx, userID, finance.IngestInput{Body: "Nequi: Pagaste $9.000 en TIENDA NUEVA"})
	if err != nil || res.Status != "queued" {
		t.Fatalf("ingest new merchant: %v %+v", err, res)
	}

	items, err := svc.ListInbox(ctx, userID, "", 0)
	if err != nil || len(items) != 2 {
		t.Fatalf("pending = %d, %v; want 2", len(items), err)
	}
	for _, item := range items {
		switch {
		case item.Merchant != nil && *item.Merchant == "NOVAVENTA":
			if item.CategoryID != nil {
				t.Errorf("no rule exists, category should be unset, got %v", item.CategoryID)
			}
			if item.SuggestedCategoryID == nil || *item.SuggestedCategoryID != common {
				t.Errorf("Novaventa suggestion = %v, want the most used category %v", item.SuggestedCategoryID, common)
			}
		default:
			if item.SuggestedCategoryID != nil {
				t.Errorf("%v has no history, got suggestion %v", item.Merchant, item.SuggestedCategoryID)
			}
		}
	}
}
