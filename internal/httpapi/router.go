package httpapi

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kenma/okane/internal/auth"
	"github.com/kenma/okane/internal/config"
	"github.com/kenma/okane/internal/finance"
	"github.com/kenma/okane/internal/push"
	"github.com/kenma/okane/internal/webui"
)

// NewRouter builds the application HTTP handler.
func NewRouter(cfg *config.Config, pool *pgxpool.Pool, authSvc *auth.Service, financeSvc *finance.Service, pushSvc *push.Service, log *slog.Logger) http.Handler {
	r := chi.NewRouter()

	r.Use(chimw.RequestID)
	r.Use(TrustedProxies(cfg.ProxyHops))
	r.Use(Logger(log))
	r.Use(chimw.Recoverer)
	r.Use(CORS(cfg))

	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			writeError(w, http.StatusServiceUnavailable, "db_unavailable", "database is not reachable")
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})

	ah := &authHandler{
		svc: authSvc,
		cfg: cfg,
		// Brute-force protection. Login is limited per client address and
		// per account, so one address cannot grind a password and many
		// addresses cannot grind one account; registration per address.
		loginIP:    newRateLimiter(20, 15*time.Minute),
		loginEmail: newRateLimiter(10, 15*time.Minute),
		registerIP: newRateLimiter(10, time.Hour),
	}
	fh := &financeHandler{svc: financeSvc, log: log}
	ph := &pushHandler{svc: pushSvc, log: log}

	r.Route("/api/v1", func(r chi.Router) {
		// Forwarders (Gmail Apps Script, iPhone Shortcuts) authenticate with
		// an ingest token, not a session, so this sits outside the auth group.
		r.Post("/ingest", fh.Ingest)

		r.Route("/auth", func(r chi.Router) {
			r.Post("/register", ah.Register)
			r.Post("/login", ah.Login)

			r.Group(func(r chi.Router) {
				r.Use(RequireAuth(authSvc, cfg))
				r.Use(RequireSameOrigin(cfg))
				r.Post("/logout", ah.Logout)
				r.Get("/me", ah.Me)
				r.Patch("/me", ah.UpdateMe)
			})
		})

		r.Group(func(r chi.Router) {
			r.Use(RequireAuth(authSvc, cfg))
			r.Use(RequireSameOrigin(cfg))

			r.Route("/accounts", func(r chi.Router) {
				r.Get("/", fh.ListAccounts)
				r.Post("/", fh.CreateAccount)
				r.Get("/{accountID}", fh.GetAccount)
				r.Patch("/{accountID}", fh.UpdateAccount)
				r.Delete("/{accountID}", fh.DeleteAccount)
				r.Post("/{accountID}/imports", fh.ImportStatement)
				r.Post("/{accountID}/reclassify", fh.Reclassify)
			})

			r.Get("/categories", fh.ListCategories)

			r.Route("/rules", func(r chi.Router) {
				r.Get("/", fh.ListRules)
				r.Post("/", fh.CreateRule)
				r.Patch("/{ruleID}", fh.UpdateRule)
				r.Delete("/{ruleID}", fh.DeleteRule)
			})

			r.Route("/transactions", func(r chi.Router) {
				r.Get("/", fh.ListTransactions)
				r.Post("/", fh.CreateTransaction)
				r.Get("/{transactionID}", fh.GetTransaction)
				r.Patch("/{transactionID}", fh.UpdateTransaction)
				r.Delete("/{transactionID}", fh.DeleteTransaction)
			})

			r.Route("/institutions", func(r chi.Router) {
				r.Get("/", fh.ListInstitutions)
				r.Post("/", fh.CreateInstitution)
				r.Delete("/{institutionID}", fh.DeleteInstitution)
			})

			r.Route("/links", func(r chi.Router) {
				r.Get("/", fh.ListLinks)
				r.Post("/", fh.CreateLink)
				r.Delete("/{linkID}", fh.DeleteLink)
			})

			r.Route("/inbox", func(r chi.Router) {
				r.Get("/", fh.ListInbox)
				r.Get("/count", fh.InboxCount)
				r.Patch("/{itemID}", fh.UpdateInboxItem)
				r.Post("/{itemID}/confirm", fh.ConfirmInboxItem)
				r.Post("/{itemID}/dismiss", fh.DismissInboxItem)
				r.Post("/{itemID}/restore", fh.RestoreInboxItem)
			})

			r.Route("/ingest-tokens", func(r chi.Router) {
				r.Get("/", fh.ListIngestTokens)
				r.Post("/", fh.CreateIngestToken)
				r.Delete("/{tokenID}", fh.DeleteIngestToken)
			})

			r.Route("/push", func(r chi.Router) {
				r.Get("/config", ph.Config)
				r.Post("/subscribe", ph.Subscribe)
				r.Post("/unsubscribe", ph.Unsubscribe)
				r.Post("/status", ph.Status)
				r.Post("/test", ph.Test)
			})

			r.Get("/summary", fh.Summary)
			r.Get("/summary/months", fh.MonthlyTotals)
		})
	})

	// When the API binary embeds the built front end it serves both on the
	// same origin, so cookies and CSRF work without extra configuration.
	if webui.Available() {
		r.Handle("/*", webui.Handler())
	}

	return r
}
