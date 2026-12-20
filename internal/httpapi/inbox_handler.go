package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/finance"
	"github.com/kenma/okane/internal/money"
)

const maxIngestBody = 256 << 10 // 256 KiB: an HTML bank e-mail fits comfortably

// ingestRequest is lenient on purpose: forwarders (Apps Script, iOS
// Shortcuts, Android apps) name fields differently, so common aliases are
// accepted and unknown fields ignored.
type ingestRequest struct {
	Channel    string     `json:"channel"`
	Sender     string     `json:"sender"`
	From       string     `json:"from"`
	Subject    string     `json:"subject"`
	Body       string     `json:"body"`
	Text       string     `json:"text"`
	Message    string     `json:"message"`
	ReceivedAt *time.Time `json:"received_at"`
	MessageID  string     `json:"message_id"`
}

// Ingest is the public webhook forwarders post alerts to. It authenticates
// with an ingest token (not a session) in the Authorization header.
func (h *financeHandler) Ingest(w http.ResponseWriter, r *http.Request) {
	userID, err := h.svc.AuthenticateIngestToken(r.Context(), bearerToken(r))
	if err != nil {
		if errors.Is(err, finance.ErrNotFound) {
			writeError(w, http.StatusUnauthorized, "unauthorized", "invalid ingest token")
			return
		}
		h.fail(w, r, err)
		return
	}

	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxIngestBody))
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "message is too large")
		return
	}
	var req ingestRequest
	if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		if err := json.Unmarshal(data, &req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
	} else {
		// A Shortcut can simply post the message text.
		req.Body = string(data)
		req.Channel = r.URL.Query().Get("channel")
		req.Sender = r.URL.Query().Get("sender")
	}

	result, err := h.svc.Ingest(r.Context(), userID, finance.IngestInput{
		Channel:    req.Channel,
		Sender:     firstNonEmpty(req.Sender, req.From),
		Subject:    req.Subject,
		Body:       firstNonEmpty(req.Body, req.Text, req.Message),
		ReceivedAt: req.ReceivedAt,
		MessageID:  req.MessageID,
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if result.Status == "queued" {
		status = http.StatusCreated
	}
	// Forwarders only need the verdict; the parsed item is for debugging.
	writeJSON(w, status, result)
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

type inboxItemView struct {
	finance.InboxItem
	Ready bool `json:"ready"`
}

func inboxViews(items []finance.InboxItem) []inboxItemView {
	out := make([]inboxItemView, len(items))
	for i, item := range items {
		out[i] = inboxItemView{InboxItem: item, Ready: item.Ready()}
	}
	return out
}

func (h *financeHandler) ListInbox(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	limit, err := queryInt(r, "limit", 100)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items, err := h.svc.ListInbox(r.Context(), user.ID, r.URL.Query().Get("status"), limit)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	pending, err := h.svc.CountPendingInbox(r.Context(), user.ID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": inboxViews(items), "pending": pending})
}

func (h *financeHandler) InboxCount(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	pending, err := h.svc.CountPendingInbox(r.Context(), user.ID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"pending": pending})
}

type inboxPatchRequest struct {
	AccountID   nullableString `json:"account_id"`
	CategoryID  nullableString `json:"category_id"`
	Description *string        `json:"description"`
	Merchant    nullableString `json:"merchant"`
	Amount      *money.Amount  `json:"amount"`
	Direction   *string        `json:"direction"`
	OccurredAt  *time.Time     `json:"occurred_at"`
}

func (req inboxPatchRequest) toPatch() (finance.InboxPatch, error) {
	patch := finance.InboxPatch{
		Description: req.Description,
		Amount:      req.Amount,
		OccurredAt:  req.OccurredAt,
	}
	var err error
	if patch.AccountID, err = nullableUUID(req.AccountID, "account_id"); err != nil {
		return patch, err
	}
	if patch.CategoryID, err = nullableUUID(req.CategoryID, "category_id"); err != nil {
		return patch, err
	}
	if req.Merchant.Present {
		patch.Merchant = &req.Merchant.Value
	}
	if req.Direction != nil {
		d := domain.Direction(strings.TrimSpace(*req.Direction))
		patch.Direction = &d
	}
	return patch, nil
}

// nullableUUID turns an optional, nullable JSON id into the service's
// pointer-to-pointer form.
func nullableUUID(v nullableString, field string) (**uuid.UUID, error) {
	if !v.Present {
		return nil, nil
	}
	if v.Value == nil || strings.TrimSpace(*v.Value) == "" {
		var none *uuid.UUID
		return &none, nil
	}
	id, err := uuid.Parse(strings.TrimSpace(*v.Value))
	if err != nil {
		return nil, finance.Invalid("%s must be a valid UUID", field)
	}
	ptr := &id
	return &ptr, nil
}

// decodeInboxPatch reads an optional patch body; an empty body is no edit.
func decodeInboxPatch(w http.ResponseWriter, r *http.Request) (finance.InboxPatch, bool, error) {
	if r.ContentLength == 0 {
		return finance.InboxPatch{}, true, nil
	}
	var req inboxPatchRequest
	if err := decodeJSON(w, r, &req); err != nil {
		if errors.Is(err, io.EOF) || strings.Contains(err.Error(), "EOF") {
			return finance.InboxPatch{}, true, nil
		}
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())
		return finance.InboxPatch{}, false, nil
	}
	patch, err := req.toPatch()
	return patch, true, err
}

func (h *financeHandler) UpdateInboxItem(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	itemID, err := urlUUID(r, "itemID")
	if err != nil {
		h.fail(w, r, err)
		return
	}
	patch, ok, err := decodeInboxPatch(w, r)
	if !ok {
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	item, err := h.svc.UpdateInboxItem(r.Context(), user.ID, itemID, patch)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, inboxItemView{InboxItem: item, Ready: item.Ready()})
}

func (h *financeHandler) ConfirmInboxItem(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	itemID, err := urlUUID(r, "itemID")
	if err != nil {
		h.fail(w, r, err)
		return
	}
	patch, ok, err := decodeInboxPatch(w, r)
	if !ok {
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	transaction, err := h.svc.ConfirmInboxItem(r.Context(), user.ID, itemID, patch)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, transaction)
}

func (h *financeHandler) DismissInboxItem(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	itemID, err := urlUUID(r, "itemID")
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.DismissInboxItem(r.Context(), user.ID, itemID); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *financeHandler) RestoreInboxItem(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	itemID, err := urlUUID(r, "itemID")
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.RestoreInboxItem(r.Context(), user.ID, itemID); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- Ingest tokens ---

func (h *financeHandler) ListIngestTokens(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	tokens, err := h.svc.ListIngestTokens(r.Context(), user.ID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, tokens)
}

func (h *financeHandler) CreateIngestToken(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	var req struct {
		Label string `json:"label"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())
		return
	}
	token, meta, err := h.svc.CreateIngestToken(r.Context(), user.ID, req.Label)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"token": token, "ingest_token": meta})
}

func (h *financeHandler) DeleteIngestToken(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	tokenID, err := urlUUID(r, "tokenID")
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.DeleteIngestToken(r.Context(), user.ID, tokenID); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
