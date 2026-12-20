package push

import (
	"fmt"
	"strings"

	"github.com/shopspring/decimal"
)

// InboxAlert describes a newly queued movement for the notification text.
type InboxAlert struct {
	Description string
	Amount      *decimal.Decimal // positive magnitude, nil when unknown
	Direction   string           // "in", "out" or ""
	Pending     int              // items waiting, including this one
}

var inboxTitles = map[string][2]string{
	// one, many ("%d")
	"en": {"Transaction to confirm", "%d transactions to confirm"},
	"es": {"Movimiento por confirmar", "%d movimientos por confirmar"},
	"ja": {"確認待ちの取引", "確認待ちの取引 %d件"},
}

// InboxMessage builds the localized notification for a new inbox item. All
// inbox notifications share one tag, so the newest replaces the previous one
// on the lock screen instead of piling up.
func InboxMessage(lang string, alert InboxAlert) Message {
	titles, ok := inboxTitles[lang]
	if !ok {
		titles, lang = inboxTitles["en"], "en"
	}
	title := titles[0]
	if alert.Pending > 1 {
		title = fmt.Sprintf(titles[1], alert.Pending)
	}
	body := strings.TrimSpace(alert.Description)
	if alert.Amount != nil {
		amount := formatCOP(*alert.Amount, lang)
		switch alert.Direction {
		case "in":
			amount = "+" + amount
		case "out":
			amount = "−" + amount
		}
		if body == "" {
			body = amount
		} else {
			body = amount + " · " + body
		}
	}
	badge := alert.Pending
	return Message{Title: title, Body: body, URL: "/inbox", Tag: "inbox", Badge: &badge}
}

// formatCOP renders pesos the way each locale reads them: $52.300 in Spanish,
// $52,300 otherwise; cents only when present.
func formatCOP(d decimal.Decimal, lang string) string {
	thousands, decimalSep := ",", "."
	if lang == "es" {
		thousands, decimalSep = ".", ","
	}
	whole := d.Truncate(0)
	digits := whole.Abs().String()
	var b strings.Builder
	for i, r := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteString(thousands)
		}
		b.WriteRune(r)
	}
	out := "$" + b.String()
	if frac := d.Sub(whole).Abs(); !frac.IsZero() {
		out += decimalSep + frac.StringFixed(2)[2:]
	}
	return out
}
