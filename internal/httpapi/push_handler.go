package httpapi

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/kenma/okane/internal/push"
)

type pushHandler struct {
	svc *push.Service
	log *slog.Logger
}

// subscriptionRequest mirrors PushSubscription.toJSON() in the browser.
type subscriptionRequest struct {
	Endpoint       string `json:"endpoint"`
	ExpirationTime *int64 `json:"expirationTime"`
	Keys           struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

func (h *pushHandler) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, push.ErrDisabled):
		writeError(w, http.StatusServiceUnavailable, "push_disabled", "push notifications are not configured on the server")
	case errors.Is(err, push.ErrInvalidSubscription):
		writeError(w, http.StatusBadRequest, "validation", "invalid push subscription")
	default:
		h.log.ErrorContext(r.Context(), "push_request_failed", "error", err, "path", r.URL.Path)
		writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
	}
}

func (h *pushHandler) Config(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"enabled": h.svc.Enabled(), "public_key": h.svc.PublicKey()})
}

func (h *pushHandler) Subscribe(w http.ResponseWriter, r *http.Request) {
	if !h.svc.Enabled() {
		h.fail(w, r, push.ErrDisabled)
		return
	}
	user, _ := UserFromContext(r.Context())
	var req subscriptionRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())
		return
	}
	if err := h.svc.Subscribe(r.Context(), user.ID, req.Endpoint, req.Keys.P256dh, req.Keys.Auth, r.UserAgent()); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type endpointRequest struct {
	Endpoint string `json:"endpoint"`
}

func (h *pushHandler) Unsubscribe(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	var req endpointRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())
		return
	}
	if err := h.svc.Unsubscribe(r.Context(), user.ID, req.Endpoint); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Status tells the browser whether its current subscription is registered to
// this user (it may belong to an earlier sign-in or have been pruned).
func (h *pushHandler) Status(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	var req endpointRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())
		return
	}
	ok, err := h.svc.Subscribed(r.Context(), user.ID, req.Endpoint)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"subscribed": ok})
}

var testMessages = map[string]push.Message{
	"en": {Title: "okane", Body: "Notifications are on. You'll hear from us when a transaction needs confirming."},
	"es": {Title: "okane", Body: "Notificaciones activadas. Te avisaremos cuando un movimiento necesite confirmación."},
	"ja": {Title: "okane", Body: "通知がオンになりました。確認が必要な取引があればお知らせします。"},
}

// Test sends a sample notification to all of the user's devices.
func (h *pushHandler) Test(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	msg, ok := testMessages[user.Language]
	if !ok {
		msg = testMessages["en"]
	}
	msg.URL, msg.Tag = "/inbox", "test"
	sent, err := h.svc.Notify(r.Context(), user.ID, msg)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"sent": sent})
}
