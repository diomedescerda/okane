// Package finance: parsing of bank e-mail alerts and wallet SMS.
//
// Colombian banks and wallets announce every movement with a short Spanish
// message ("Bancolombia: Compraste $45.000,00 en EXITO con tu T.Deb *1234",
// "Nequi: Juan Perez te envió $20.000"). Formats differ per bank and change
// over time, so instead of one template per message the parser looks for the
// few things every alert has: an amount in pesos, a verb that says which way
// the money moved, and optionally a counterparty, the card's last digits and
// a date. Anything it cannot read stays editable in the confirmation queue.
package finance

import (
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/kenma/okane/internal/domain"
	"github.com/kenma/okane/internal/money"
)

// AlertMessage is one forwarded e-mail or SMS.
type AlertMessage struct {
	Channel    string // "email" or "sms"
	Sender     string
	Subject    string
	Body       string
	ReceivedAt time.Time
}

// ParsedAlert is what the parser understood from an alert. Amount is the
// positive magnitude; Direction carries the sign.
type ParsedAlert struct {
	InstitutionSlug string
	Kind            string // compra, pago, retiro, transferencia_enviada, ...
	Amount          money.Amount
	Direction       domain.Direction
	Merchant        string
	Description     string
	Mask            string
	OccurredAt      time.Time
}

// institutionKeywords maps text found in the sender, subject or body to a
// system institution slug. Order matters: DaviPlata messages mention
// Davivienda, so the wallet is checked first.
var institutionKeywords = []struct {
	slug     string
	keywords []string
}{
	{"daviplata", []string{"daviplata"}},
	{"nequi", []string{"nequi"}},
	{"bancolombia", []string{"bancolombia"}},
	{"davivienda", []string{"davivienda"}},
	{"bbva-colombia", []string{"bbva"}},
	{"banco-de-bogota", []string{"banco de bogota", "bancodebogota"}},
	{"banco-de-occidente", []string{"banco de occidente", "bancodeoccidente"}},
	{"banco-popular", []string{"banco popular", "bancopopular"}},
	{"scotiabank-colpatria", []string{"colpatria", "scotiabank"}},
	{"banco-av-villas", []string{"av villas", "avvillas"}},
	{"banco-caja-social", []string{"caja social", "bancocajasocial"}},
	{"banco-agrario", []string{"banco agrario", "bancoagrario"}},
	{"itau-colombia", []string{"itau"}},
	{"banco-falabella", []string{"falabella"}},
	{"banco-pichincha", []string{"pichincha"}},
	{"lulo-bank", []string{"lulo bank", "lulobank"}},
	{"rappipay", []string{"rappipay", "rappi pay", "rappicuenta"}},
	{"nu-colombia", []string{"nubank", "nu colombia", "nu.com.co", "nu financiera"}},
}

// alertVerbs say which way money moved. When several appear the earliest one
// wins, so "Recibiste un pago" is income and "Juan te envió" (matched by
// "te envio" before "envio") is too.
var alertVerbs = []struct {
	word      string
	direction domain.Direction
	kind      string
}{
	{"te envio", domain.DirectionIn, "transferencia_recibida"},
	{"te enviaron", domain.DirectionIn, "transferencia_recibida"},
	{"te transfirio", domain.DirectionIn, "transferencia_recibida"},
	{"recibiste", domain.DirectionIn, "transferencia_recibida"},
	{"has recibido", domain.DirectionIn, "transferencia_recibida"},
	{"ha recibido", domain.DirectionIn, "transferencia_recibida"},
	{"recibio", domain.DirectionIn, "transferencia_recibida"},
	{"abono", domain.DirectionIn, "abono"},
	{"abonamos", domain.DirectionIn, "abono"},
	{"consignacion", domain.DirectionIn, "abono"},
	{"consignaron", domain.DirectionIn, "abono"},
	{"deposito", domain.DirectionIn, "abono"},
	{"reembolso", domain.DirectionIn, "reembolso"},
	{"devolucion", domain.DirectionIn, "reembolso"},
	{"anulacion", domain.DirectionIn, "reembolso"},
	{"reversad", domain.DirectionIn, "reembolso"}, // "Reversada(o)": a prefix on purpose
	{"reverso", domain.DirectionIn, "reembolso"},
	{"compraste", domain.DirectionOut, "compra"},
	{"compra", domain.DirectionOut, "compra"},
	{"pagaste", domain.DirectionOut, "pago"},
	{"pago", domain.DirectionOut, "pago"},
	{"retiraste", domain.DirectionOut, "retiro"},
	{"sacaste", domain.DirectionOut, "retiro"},
	{"sacar", domain.DirectionOut, "retiro"}, // "acabas de Sacar $100,000"
	{"retiro", domain.DirectionOut, "retiro"},
	{"transferiste", domain.DirectionOut, "transferencia_enviada"},
	{"enviaste", domain.DirectionOut, "transferencia_enviada"},
	{"envio", domain.DirectionOut, "transferencia_enviada"},
	{"transferencia", domain.DirectionOut, "transferencia_enviada"},
	{"debito", domain.DirectionOut, "pago"},
	{"debitamos", domain.DirectionOut, "pago"},
	{"cargo", domain.DirectionOut, "pago"},
	{"avance", domain.DirectionOut, "retiro"},
}

// alertRejectionWords mark a declined purchase. They count anywhere in the
// message: a declined purchase must never be queued as a movement.
var alertRejectionWords = []string{"rechazad", "declinad", "no fue exitosa", "no pudimos"}

// alertMarketingWords mark promotions and pre-approved credit. Bank e-mails
// often end with a footer full of them ("conoce nuestras promociones y
// descuentos"), so they only count next to the amount; see alertMarketing.
var alertMarketingWords = []string{
	"promocion", "gana hasta", "participa", "sorteo", "te ofrecemos", "preaprobado",
	"pre-aprobado", "pre aprobado", "credito aprobado", "cupo aprobado", "descuento",
	"cashback de hasta",
}

// alertSentenceBreakRe splits a message into lines and sentences. A dot only
// ends a sentence when whitespace follows, so "$45.000,00" stays in one piece.
var alertSentenceBreakRe = regexp.MustCompile(`\n+|[.!?]+\s+`)

var kindLabels = map[string]string{
	"compra":                 "Compra",
	"pago":                   "Pago",
	"retiro":                 "Retiro",
	"transferencia_enviada":  "Transferencia enviada",
	"transferencia_recibida": "Transferencia recibida",
	"abono":                  "Abono",
	"reembolso":              "Reembolso",
}

var (
	// "$45.000,00", "$ 50,000", "COP 1.234.567", "$12.50"
	alertAmountRe = regexp.MustCompile(`(?:\$|cop|col\$)\s?([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)`)
	// "25.000 pesos", "25.000,00 COP": the unit after the number instead of a
	// symbol before it. The leading class keeps the match from starting in the
	// middle of a longer number or glued to a word ("ref1.250.000 pesos").
	alertAmountSuffixRe = regexp.MustCompile(`(?:^|[^0-9a-z.,$])([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\s?(?:pesos|cop)\b`)
	alertMaskRe         = regexp.MustCompile(`(?:\*{1,4}\s?|terminad[ao] en\s+|finalizad[ao] en\s+|final\s+|no\.?\s?)([0-9]{4,6})\b`)
	alertDateRe         = regexp.MustCompile(`\b([0-9]{1,2})[/-]([0-9]{1,2})[/-]([0-9]{2,4})\b`)
	alertISODate        = regexp.MustCompile(`\b([0-9]{4})[/-]([0-9]{1,2})[/-]([0-9]{1,2})\b`)
	alertTimeRe         = regexp.MustCompile(`\b([0-9]{1,2}):([0-9]{2})(?::[0-9]{2})?\s?(a\.?\s?m\.?|p\.?\s?m\.?)?`)
	// A counterparty right after the amount: "... $45.000 en EXITO CALLE 80 ..."
	alertAfterRe = regexp.MustCompile(`^\s*(?:pesos\s+|cop\s+)?(?:en|a|al|de|del|para)\s+(?:la tienda\s+|el comercio\s+|comercio\s+)?(.+?)(?:\s+(?:con|el|en|desde|hacia|a las|por|tu|su|t\.?\s?cred|t\.?\s?deb|tarjeta|cuenta|producto|ref)\b|[.,;!*\n(]|\s[0-9]{1,2}[/:-]|$)`)
	// A labelled field: "- *Establecimiento:* Novaventa - *Valor:* $3,000.00"
	alertLabeledMerchantRe = regexp.MustCompile(`(?:establecimiento|comercio)\s*:?\s*\*?\s*(.+?)(?:\s+-\s|\s+\*|\s+(?:valor|hora|fecha|monto|tarjeta)\b|$)`)
	// A sender before "te envió": "Juan Perez te envió $20.000"
	alertSenderRe = regexp.MustCompile(`(?:^|[:.!]\s*)([a-zñ][a-zñ .]{1,40}?)\s+(?:te envio|te enviaron|te transfirio)\b`)
	spaceRe       = regexp.MustCompile(`\s+`)
)

// ParseAlert reads a bank or wallet alert. ok is false when the message is
// not a money movement (OTP codes, marketing, declined purchases, balance
// notices without a verb) and should be ignored.
func ParseAlert(msg AlertMessage, loc *time.Location) (ParsedAlert, bool) {
	if loc == nil {
		loc = time.UTC
	}
	body := strings.TrimSpace(msg.Body)
	if body == "" {
		body = strings.TrimSpace(msg.Subject)
	}
	text := foldAlert(msg.Subject + "\n" + body)
	bodyText := foldAlert(body)

	if isAlertNoise(msg.Subject, body) {
		return ParsedAlert{}, false
	}

	amount, amountEnd, ok := findAlertAmount(bodyText)
	if !ok {
		// Some e-mails put the movement only in the subject line.
		if amount, amountEnd, ok = findAlertAmount(text); !ok {
			return ParsedAlert{}, false
		}
		bodyText = text
	}

	direction, kind, verbAt, ok := findAlertVerb(text)
	if !ok {
		return ParsedAlert{}, false
	}

	parsed := ParsedAlert{
		InstitutionSlug: institutionFor(msg.Sender, text),
		Kind:            kind,
		Amount:          amount,
		Direction:       direction,
		Mask:            findAlertMask(bodyText),
		OccurredAt:      findAlertTime(bodyText, msg.ReceivedAt, loc),
	}
	parsed.Merchant = findAlertMerchant(bodyText, amountEnd, verbAt, direction)
	parsed.Description = kindLabels[kind]
	if parsed.Merchant != "" {
		parsed.Description = parsed.Merchant
	}
	return parsed, true
}

// foldAlert lowercases, removes accents and collapses whitespace so keyword
// matching is stable across e-mail HTML, SMS and notification text.
func foldAlert(s string) string {
	return strings.TrimSpace(spaceRe.ReplaceAllString(foldAccents(strings.ToLower(s)), " "))
}

// smsShortCodes maps the sender of an SMS (a short code, not a name) to its
// institution. Many alerts, such as "Recibiste $24,000.", never name the
// wallet, so the sender is the only clue.
var smsShortCodes = map[string]string{
	"85888": "daviplata",
}

// institutionFor finds the institution of an alert from its sender and its
// (already folded) text. The sender wins: a transfer sent from BBVA to a
// DaviPlata account says "Entidad que recibe: Daviplata" in the body, and
// the body only names the counterparty's bank. The text is the fallback for
// senders that say nothing (a forwarded mail, an SMS from a number).
func institutionFor(sender, text string) string {
	if slug, ok := smsShortCodes[strings.TrimSpace(sender)]; ok {
		return slug
	}
	if slug := detectInstitution(foldAlert(sender)); slug != "" {
		return slug
	}
	return detectInstitution(text)
}

func detectInstitution(text string) string {
	for _, inst := range institutionKeywords {
		for _, kw := range inst.keywords {
			if strings.Contains(text, kw) {
				return inst.slug
			}
		}
	}
	return ""
}

// findAlertAmount returns the first amount that is not a balance or credit
// line ("saldo disponible $1.200.000"), and where it ends in text.
func findAlertAmount(text string) (money.Amount, int, bool) {
	for _, m := range alertAmountMatches(text) {
		before := text[max(0, m[0]-24):m[0]]
		if strings.Contains(before, "saldo") || strings.Contains(before, "cupo") || strings.Contains(before, "disponible") {
			continue
		}
		amount, err := parsePesos(text[m[2]:m[3]])
		if err != nil || !amount.IsPositive() {
			continue
		}
		return amount, m[1], true
	}
	return money.Amount{}, 0, false
}

// alertAmountMatches returns every amount mention in order of appearance, as
// FindAllStringSubmatchIndex-style indexes: m[0]:m[1] is the whole mention
// (symbol or unit included) and m[2]:m[3] the number.
func alertAmountMatches(text string) [][]int {
	all := alertAmountRe.FindAllStringSubmatchIndex(text, -1)
	seen := make(map[int]bool, len(all))
	for _, m := range all {
		seen[m[2]] = true
	}
	for _, m := range alertAmountSuffixRe.FindAllStringSubmatchIndex(text, -1) {
		if !seen[m[2]] { // "$25.000 pesos" is one amount, not two
			all = append(all, m)
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i][2] < all[j][2] })
	return all
}

// isAlertNoise reports whether a message carries an amount without being a
// real movement: a declined purchase or a promotion. subject and body are the
// raw message parts.
func isAlertNoise(subject, body string) bool {
	if hasAlertWord(foldAlert(subject+"\n"+body), alertRejectionWords) {
		return true
	}
	return alertMarketing(subject, body)
}

// alertMarketing detects a promotion without being fooled by a footer. A
// marketing word in the subject always counts. In the body it counts when it
// sits in the same sentence as the amount ("Gana hasta $5.000.000") or in the
// sentence just before it ("¡Participa en el sorteo! Gana $5.000.000"), where
// the hook of an offer usually is; promotional text after the amount is the
// footer of a real alert and is ignored.
func alertMarketing(subject, body string) bool {
	if hasAlertWord(foldAlert(subject), alertMarketingWords) {
		return true
	}
	previous := false
	for _, sentence := range alertSentenceBreakRe.Split(body, -1) {
		folded := foldAlert(sentence)
		if folded == "" {
			continue
		}
		if _, _, found := findAlertAmount(folded); found {
			return previous || hasAlertWord(folded, alertMarketingWords)
		}
		previous = hasAlertWord(folded, alertMarketingWords)
	}
	return false
}

func hasAlertWord(folded string, words []string) bool {
	for _, w := range words {
		if strings.Contains(folded, w) {
			return true
		}
	}
	return false
}

// parsePesos reads an amount as Colombian alerts print it. Unlike statement
// files, "$50,000" is fifty thousand pesos: a single separator followed by
// exactly three digits is a thousands separator, whichever character it is.
func parsePesos(raw string) (money.Amount, error) {
	lastComma := strings.LastIndex(raw, ",")
	lastDot := strings.LastIndex(raw, ".")
	var clean string
	switch {
	case lastComma == -1 && lastDot == -1:
		clean = raw
	case lastComma != -1 && lastDot != -1:
		// Both present: the last one is the decimal separator.
		clean = normalizeDecimal(raw)
	default:
		sep := ","
		at := lastComma
		if lastDot != -1 {
			sep, at = ".", lastDot
		}
		if strings.Count(raw, sep) > 1 || len(raw)-at-1 == 3 {
			clean = strings.ReplaceAll(raw, sep, "")
		} else {
			clean = strings.Replace(raw, sep, ".", 1)
		}
	}
	dec, err := decimal.NewFromString(clean)
	if err != nil {
		return money.Amount{}, err
	}
	return money.FromDecimal(dec), nil
}

func findAlertVerb(text string) (domain.Direction, string, int, bool) {
	best := -1
	var bestLen int
	var direction domain.Direction
	var kind string
	for _, v := range alertVerbs {
		at := indexWord(text, v.word)
		if at < 0 {
			continue
		}
		if best == -1 || at < best || (at == best && len(v.word) > bestLen) {
			best, bestLen, direction, kind = at, len(v.word), v.direction, v.kind
		}
	}
	return direction, kind, best, best >= 0
}

// indexWord finds word in text where it starts at a word boundary, so "pago"
// matches "pago" and "pagos" but not "apagones".
func indexWord(text, word string) int {
	from := 0
	for {
		i := strings.Index(text[from:], word)
		if i < 0 {
			return -1
		}
		i += from
		if i == 0 || !isAlertLetter(text[i-1]) {
			return i
		}
		from = i + 1
	}
}

func isAlertLetter(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')
}

func findAlertMask(text string) string {
	if m := alertMaskRe.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	return ""
}

// findAlertTime reads the movement's date and time from the message, falling
// back to when the message was received. Dates in the future (a misread) also
// fall back.
func findAlertTime(text string, received time.Time, loc *time.Location) time.Time {
	if received.IsZero() {
		received = time.Now()
	}
	var year, month, day int
	if m := alertISODate.FindStringSubmatch(text); m != nil {
		year, month, day = atoi(m[1]), atoi(m[2]), atoi(m[3])
	} else if m := alertDateRe.FindStringSubmatch(text); m != nil {
		day, month, year = atoi(m[1]), atoi(m[2]), atoi(m[3])
		if year < 100 {
			year += 2000
		}
	} else {
		return received
	}
	if month < 1 || month > 12 || day < 1 || day > 31 {
		return received
	}
	hour, minute := 12, 0
	if m := alertTimeRe.FindStringSubmatch(text); m != nil {
		hour, minute = atoi(m[1]), atoi(m[2])
		suffix := strings.ReplaceAll(strings.ReplaceAll(m[3], ".", ""), " ", "")
		if suffix == "pm" && hour < 12 {
			hour += 12
		} else if suffix == "am" && hour == 12 {
			hour = 0
		}
		if hour > 23 || minute > 59 {
			hour, minute = 12, 0
		}
	}
	t := time.Date(year, time.Month(month), day, hour, minute, 0, 0, loc)
	if t.Month() != time.Month(month) || t.After(received.Add(24*time.Hour)) {
		return received
	}
	return t
}

func atoi(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}

// findAlertMerchant extracts the counterparty: the shop after the amount for
// purchases and payments, or the person before "te envió" for incoming
// transfers. It returns the original casing from text (upper-cased, as banks
// print merchants) or "".
func findAlertMerchant(text string, amountEnd, verbAt int, direction domain.Direction) string {
	if direction == domain.DirectionIn && verbAt >= 0 {
		if m := alertSenderRe.FindStringSubmatch(text); m != nil {
			if name := cleanMerchant(m[1]); name != "" {
				return name
			}
		}
	}
	// "Establecimiento: Novaventa": some banks (BBVA) list the fields on
	// separate lines instead of writing a sentence.
	if m := alertLabeledMerchantRe.FindStringSubmatch(text); m != nil {
		if name := cleanMerchant(m[1]); name != "" {
			return name
		}
	}
	if amountEnd < len(text) {
		if m := alertAfterRe.FindStringSubmatch(text[amountEnd:]); m != nil {
			return cleanMerchant(m[1])
		}
	}
	return ""
}

func cleanMerchant(raw string) string {
	name := strings.TrimSpace(strings.Trim(raw, " -:"))
	for _, prefix := range []string{"nequi", "daviplata", "bancolombia", "davivienda"} {
		name = strings.TrimSpace(strings.TrimPrefix(name, prefix))
	}
	if name == "" || len(name) < 2 {
		return ""
	}
	switch name {
	case "tu cuenta", "su cuenta", "la cuenta", "tu", "su", "cuenta", "nequi", "daviplata", "llave", "una transferencia":
		return ""
	}
	if strings.HasPrefix(name, "tu ") || strings.HasPrefix(name, "su ") || strings.HasPrefix(name, "la cuenta") {
		return ""
	}
	return truncateText(strings.ToUpper(name), 80)
}
