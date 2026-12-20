package push

import (
	"testing"

	"github.com/shopspring/decimal"
)

func TestInboxMessage(t *testing.T) {
	amount := decimal.RequireFromString("52300")
	cases := []struct {
		lang, title, body string
		pending           int
		direction         string
	}{
		{"es", "Movimiento por confirmar", "−$52.300 · RAPPI", 1, "out"},
		{"en", "3 transactions to confirm", "−$52,300 · RAPPI", 3, "out"},
		{"ja", "確認待ちの取引 2件", "+$52,300 · RAPPI", 2, "in"},
		{"xx", "Transaction to confirm", "$52,300 · RAPPI", 1, ""},
	}
	for _, tc := range cases {
		msg := InboxMessage(tc.lang, InboxAlert{Description: "RAPPI", Amount: &amount, Direction: tc.direction, Pending: tc.pending})
		if msg.Title != tc.title || msg.Body != tc.body || msg.URL != "/inbox" || msg.Badge == nil || *msg.Badge != tc.pending {
			t.Errorf("%s: got %q / %q / badge %v", tc.lang, msg.Title, msg.Body, msg.Badge)
		}
	}
}

func TestFormatCOP(t *testing.T) {
	for in, want := range map[string]string{"0": "$0", "999": "$999", "1000": "$1.000", "1234567.5": "$1.234.567,50"} {
		if got := formatCOP(decimal.RequireFromString(in), "es"); got != want {
			t.Errorf("formatCOP(%s) = %s, want %s", in, got, want)
		}
	}
}

func TestValidEndpoint(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://web.push.apple.com/QGk...":                 true,
		"https://fcm.googleapis.com/fcm/send/abc":           true,
		"https://updates.push.services.mozilla.com/wpush/x": true,
		"https://wns2-par02p.notify.windows.com/w/?token=1": true,
		"http://fcm.googleapis.com/fcm/send/abc":            false,
		"https://evil.example.com/fcm.googleapis.com":       false,
		"https://fcm.googleapis.com.evil.com/x":             false,
		"https://169.254.169.254/latest":                    false,
	} {
		if got := validEndpoint(raw); got != want {
			t.Errorf("validEndpoint(%q) = %v, want %v", raw, got, want)
		}
	}
}
