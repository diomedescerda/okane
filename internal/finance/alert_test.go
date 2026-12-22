package finance

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kenma/okane/internal/domain"
)

func TestParseAlert(t *testing.T) {
	bogota, _ := time.LoadLocation("America/Bogota")
	received := time.Date(2026, 12, 15, 18, 0, 0, 0, bogota)

	cases := []struct {
		name        string
		msg         AlertMessage
		institution string
		amount      string
		direction   domain.Direction
		merchant    string
		mask        string
		occurred    string // "2006-01-02 15:04" in Bogotá, "" = received time
	}{
		{
			name:        "bancolombia classic purchase",
			msg:         AlertMessage{Channel: "sms", Body: "Bancolombia le informa Compra por $45.000,00 en EXITO CALLE 80 12:34. 15/12/2026 T.Cred *1234. Inquietudes al 6045109095"},
			institution: "bancolombia", amount: "45000", direction: domain.DirectionOut,
			merchant: "EXITO CALLE 80", mask: "1234", occurred: "2026-12-15 12:34",
		},
		{
			name:        "bancolombia new style purchase with comma thousands",
			msg:         AlertMessage{Channel: "email", Sender: "alertasynotificaciones@an.notificacionesbancolombia.com", Subject: "Alertas y Notificaciones", Body: "Bancolombia: Compraste $52,300 en RAPPI*COLOMBIA con tu T.Deb *5678, el 14/12/2026 a las 21:05."},
			institution: "bancolombia", amount: "52300", direction: domain.DirectionOut,
			merchant: "RAPPI", mask: "5678", occurred: "2026-12-14 21:05",
		},
		{
			name:        "bancolombia incoming transfer",
			msg:         AlertMessage{Channel: "sms", Body: "Bancolombia: Recibiste una transferencia por $1,250,000 de JUAN PEREZ en tu cuenta **9012, el 15/12/2026 a las 08:10."},
			institution: "bancolombia", amount: "1250000", direction: domain.DirectionIn,
			merchant: "JUAN PEREZ", mask: "9012", occurred: "2026-12-15 08:10",
		},
		{
			name:        "bancolombia outgoing transfer between accounts",
			msg:         AlertMessage{Channel: "sms", Body: "Bancolombia: Transferiste $50.000 desde tu cuenta *1234 a la cuenta *5678 el 15/12/2026 a las 12:00."},
			institution: "bancolombia", amount: "50000", direction: domain.DirectionOut,
			merchant: "", mask: "1234", occurred: "2026-12-15 12:00",
		},
		{
			name:        "nequi payment",
			msg:         AlertMessage{Channel: "sms", Sender: "Nequi", Body: "Nequi: Pagaste $25.000 en TIENDA D1 LA 45."},
			institution: "nequi", amount: "25000", direction: domain.DirectionOut,
			merchant: "TIENDA D1 LA 45",
		},
		{
			name:        "nequi incoming from a person",
			msg:         AlertMessage{Channel: "sms", Body: "Nequi: Maria Gomez te envió $20.000, ¡lo mejor!"},
			institution: "nequi", amount: "20000", direction: domain.DirectionIn,
			merchant: "MARIA GOMEZ",
		},
		{
			name:        "nequi sent to a person",
			msg:         AlertMessage{Channel: "sms", Body: "Enviaste $35.500 a Carlos Ruiz desde Nequi."},
			institution: "nequi", amount: "35500", direction: domain.DirectionOut,
			merchant: "CARLOS RUIZ",
		},
		{
			name:        "daviplata received",
			msg:         AlertMessage{Channel: "sms", Sender: "85888", Body: "DaviPlata: Ha recibido $150.000 de PEDRO LOPEZ. Saldo disponible $320.000."},
			institution: "daviplata", amount: "150000", direction: domain.DirectionIn,
			merchant: "PEDRO LOPEZ",
		},
		{
			name:        "davivienda card ending",
			msg:         AlertMessage{Channel: "email", Subject: "Davivienda le informa", Body: "Davivienda le informa que se realizó una compra por $89.900 en FALABELLA ANDINO con su tarjeta terminada en 4321 el 2026/12/13 07:45 p.m."},
			institution: "davivienda", amount: "89900", direction: domain.DirectionOut,
			merchant: "FALABELLA ANDINO", mask: "4321", occurred: "2026-12-13 19:45",
		},
		{
			name:        "incoming stops the sender name at the wallet",
			msg:         AlertMessage{Channel: "sms", Body: "Recibiste $100.000 de JUAN en Nequi"},
			institution: "nequi", amount: "100000", direction: domain.DirectionIn,
			merchant: "JUAN",
		},
		{
			name:        "balance before amount is skipped",
			msg:         AlertMessage{Channel: "sms", Body: "Nequi: Tu saldo disponible $1.000.000. Pagaste $12.000 en CAFE."},
			institution: "nequi", amount: "12000", direction: domain.DirectionOut,
			merchant: "CAFE",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tc.msg.ReceivedAt = received
			got, ok := ParseAlert(tc.msg, bogota)
			if !ok {
				t.Fatalf("not parsed")
			}
			if got.InstitutionSlug != tc.institution {
				t.Errorf("institution = %q, want %q", got.InstitutionSlug, tc.institution)
			}
			if got.Amount.String() != tc.amount {
				t.Errorf("amount = %s, want %s", got.Amount, tc.amount)
			}
			if got.Direction != tc.direction {
				t.Errorf("direction = %q, want %q", got.Direction, tc.direction)
			}
			if got.Merchant != tc.merchant {
				t.Errorf("merchant = %q, want %q", got.Merchant, tc.merchant)
			}
			if got.Mask != tc.mask {
				t.Errorf("mask = %q, want %q", got.Mask, tc.mask)
			}
			want := received
			if tc.occurred != "" {
				want, _ = time.ParseInLocation("2006-01-02 15:04", tc.occurred, bogota)
			}
			if !got.OccurredAt.Equal(want) {
				t.Errorf("occurred = %s, want %s", got.OccurredAt, want)
			}
			if got.Description == "" {
				t.Errorf("empty description")
			}
		})
	}
}

func TestParseAlertIgnoresNonMovements(t *testing.T) {
	for _, body := range []string{
		"Bancolombia: Tu clave dinamica es 123456. No la compartas.",
		"Nequi: Tienes un credito preaprobado por $5.000.000. Solicitalo ya!",
		"Bancolombia: Tu compra por $80.000 en ZARA fue rechazada.",
		"Davivienda: Tu saldo es $2.300.000.",
		"Participa en el sorteo y gana hasta $1.000.000 con Daviplata",
		"",
	} {
		if p, ok := ParseAlert(AlertMessage{Channel: "sms", Body: body}, time.UTC); ok {
			t.Errorf("%q parsed as a movement: %+v", body, p)
		}
	}
}

func TestParsePesos(t *testing.T) {
	for raw, want := range map[string]string{
		"45.000,00": "45000", "50,000": "50000", "1,250,000": "1250000",
		"1.234.567": "1234567", "12,50": "12.5", "12.5": "12.5", "8000": "8000",
		"1,234.56": "1234.56",
	} {
		got, err := parsePesos(raw)
		if err != nil || got.String() != want {
			t.Errorf("parsePesos(%q) = %s, %v; want %s", raw, got, err, want)
		}
	}
}

func TestMatchAccount(t *testing.T) {
	bancolombia, nequi := uuidFor(1), uuidFor(2)
	savings := accountCandidate{ID: uuidFor(10), InstitutionID: &bancolombia, Mask: "1234", Label: "ahorros bancolombia"}
	visa := accountCandidate{ID: uuidFor(11), InstitutionID: &bancolombia, Mask: "9876", Label: "visa bancolombia"}
	handMade := accountCandidate{ID: uuidFor(12), Label: "mi nequi"}
	all := []accountCandidate{savings, visa, handMade}

	check := func(name string, got *uuid.UUID, want *uuid.UUID) {
		t.Helper()
		if (got == nil) != (want == nil) || (got != nil && *got != *want) {
			t.Errorf("%s: got %v, want %v", name, got, want)
		}
	}
	check("mask wins", matchAccount(all, &bancolombia, "bancolombia", "9876"), &visa.ID)
	check("two accounts at the bank, no mask", matchAccount(all, &bancolombia, "bancolombia", ""), nil)
	check("hand-made account by name", matchAccount(all, &nequi, "nequi", ""), &handMade.ID)
	check("unknown bank with several accounts", matchAccount(all, nil, "", ""), nil)
	check("only account", matchAccount([]accountCandidate{handMade}, &bancolombia, "bancolombia", ""), &handMade.ID)
}

func uuidFor(n byte) uuid.UUID {
	var id uuid.UUID
	id[15] = n
	return id
}

func TestParseAlertIgnoresPromotionalFooters(t *testing.T) {
	// A real purchase must survive the marketing text banks append to e-mails.
	cases := []struct {
		name, subject, body string
	}{
		{"footer sentence after the amount", "Notificacion de compra",
			"Estimado cliente, realizaste una compra por $45.000 en TIENDA D1 con tu tarjeta terminada en 1234. Conoce nuestras promociones y descuentos en bbva.com.co"},
		{"footer on its own line", "Compra con tarjeta",
			"Compra por $45.000 en TIENDA D1 con tarjeta *1234.\n\nParticipa en nuestro sorteo de fin de ano\nSorteo vigente hasta el 31/12"},
		{"footer with its own amount", "Compra con tarjeta",
			"Compra por $45.000 en TIENDA D1 con tarjeta *1234.\nGana hasta $5.000.000 en nuestro sorteo."},
	}
	for _, c := range cases {
		p, ok := ParseAlert(AlertMessage{Channel: "email", Subject: c.subject, Body: c.body}, time.UTC)
		if !ok {
			t.Errorf("%s: a real purchase was dropped as noise", c.name)
			continue
		}
		if p.Amount.String() != "45000" || p.Direction != domain.DirectionOut {
			t.Errorf("%s: parsed %s %s, want out 45000", c.name, p.Direction, p.Amount.String())
		}
		if isAlertNoise(c.subject, c.body) {
			t.Errorf("%s: isAlertNoise = true, want false", c.name)
		}
	}
}

func TestParseAlertStillIgnoresPromotionsAndDeclines(t *testing.T) {
	cases := []struct{ name, subject, body string }{
		{"offer in the amount's sentence", "", "Compra ya y participa en el sorteo de $5.000.000 con tu tarjeta"},
		{"hook in the sentence before", "", "¡Participa en el sorteo de fin de ano! Compra y gana $5.000.000 con Nequi"},
		{"offer in the subject", "Promociones de diciembre", "Compra por $45.000 en TIENDA D1"},
		{"declined, footer far away", "Alerta", "Tu compra por $45.000 en TIENDA D1 fue rechazada.\nConoce nuestras promociones."},
		{"declined before the amount", "Alerta", "Transaccion rechazada.\nCompra en TIENDA D1 por $45.000"},
		{"declined line apart from the amount", "Alerta", "Compra en TIENDA D1\nValor $45.000\nEstado: transaccion declinada"},
	}
	for _, c := range cases {
		if p, ok := ParseAlert(AlertMessage{Channel: "email", Subject: c.subject, Body: c.body}, time.UTC); ok {
			t.Errorf("%s: parsed as a movement: %+v", c.name, p)
		}
		if !isAlertNoise(c.subject, c.body) {
			t.Errorf("%s: isAlertNoise = false, want true", c.name)
		}
	}
}

func TestParseAlertAcceptsPesosAmounts(t *testing.T) {
	cases := []struct {
		name, body, amount, merchant string
		direction                    domain.Direction
	}{
		{"pesos suffix", "Nequi: pagaste 25.000 pesos en TIENDA D1", "25000", "TIENDA D1", domain.DirectionOut},
		{"pesos suffix with decimals", "Bancolombia: Compraste 45.000,50 pesos en EXITO", "45000.5", "EXITO", domain.DirectionOut},
		{"cop suffix", "Nequi: Juan Perez te envio 20.000 COP", "20000", "JUAN PEREZ", domain.DirectionIn},
		{"plain digits", "Nequi: pagaste 25000 pesos en RAPPI", "25000", "RAPPI", domain.DirectionOut},
		{"symbol and unit are one amount", "Nequi: Pagaste $25.000 pesos en RAPPI", "25000", "RAPPI", domain.DirectionOut},
		{"balance with pesos is skipped", "Nequi: Pagaste 25.000 pesos en RAPPI. Tu saldo disponible es 100.000 pesos", "25000", "RAPPI", domain.DirectionOut},
	}
	for _, c := range cases {
		p, ok := ParseAlert(AlertMessage{Channel: "sms", Body: c.body}, time.UTC)
		if !ok {
			t.Errorf("%s: not parsed: %q", c.name, c.body)
			continue
		}
		if p.Amount.String() != c.amount || p.Direction != c.direction || p.Merchant != c.merchant {
			t.Errorf("%s: got %s %s %q, want %s %s %q", c.name, p.Direction, p.Amount.String(), p.Merchant,
				c.direction, c.amount, c.merchant)
		}
	}
}

// A transfer sent from BBVA to a DaviPlata account names DaviPlata in the body
// ("Entidad que recibe"), but the account that moved is BBVA's: the sender
// decides the institution, not a bank mentioned in the text. The body is a
// reconstruction of the Bre-B notice, not a verbatim copy.
func TestParseAlertSenderBeatsCounterpartyBank(t *testing.T) {
	body := "Realizaste una transferencia por $50.000 a Maria Gomez.\n" +
		"Entidad que recibe: Daviplata\nFecha: 2026-12-22\nHora: 08:20\n"
	loc := time.FixedZone("COT", -5*3600)
	p, ok := ParseAlert(AlertMessage{
		Channel: "email", Sender: "notificacionesBreB@bbva.com", Subject: "Transferencia Bre-B exitosa", Body: body,
		ReceivedAt: time.Date(2026, 12, 22, 13, 25, 0, 0, time.UTC),
	}, loc)
	if !ok {
		t.Fatal("Bre-B transfer not parsed")
	}
	if p.InstitutionSlug != "bbva-colombia" {
		t.Errorf("institution = %q, want bbva-colombia", p.InstitutionSlug)
	}
	if p.Direction != domain.DirectionOut || p.Amount.String() != "50000" {
		t.Errorf("got %s %s", p.Direction, p.Amount.String())
	}

	// With a sender that names no bank, the body is still the fallback.
	p, ok = ParseAlert(AlertMessage{Channel: "sms", Sender: "unknown", Body: "DaviPlata: Pagaste $12.000 en CAFE."}, loc)
	if !ok || p.InstitutionSlug != "daviplata" {
		t.Errorf("fallback to body: ok=%v institution=%q", ok, p.InstitutionSlug)
	}
}

// A real BBVA purchase receipt: a field list instead of a sentence, US-style
// "$3,000.00" amount, and a marketing footer after the data.
func TestParseAlertBBVAReceipt(t *testing.T) {
	body := "Si no puedes ver este correo accede a la versión Web\n<https://view.email.bbva.com.co/?qs=abc>\n\n" +
		"*Hola,*\n*Nombre Apellido*\n*Ref:15360457*\n\n" +
		"En BBVA nos transformamos para poner en tus manos todas las oportunidades\n" +
		"del mundo. A continuación encuentras el comprobante de la transacción que\nrealizaste.\n\n" +
		"*Detalles de la operación:*\n\n   - *Tarjeta terminada en:* *4868\n   - *Fecha de la operación:* 2026-12-21\n" +
		"   - *Establecimiento:* Novaventa\n   - *Valor:* $3,000.00\n   - *Hora:* 10:26\n\n" +
		"Además, disfruta las ventajas de tener el banco en tu celular con *BBVA móvil*.\n"
	loc := time.FixedZone("COT", -5*3600)
	p, ok := ParseAlert(AlertMessage{
		Channel: "email", Sender: "BBVA@bbvanet.com.co", Subject: "Compra Exitosa", Body: body,
		ReceivedAt: time.Date(2026, 12, 21, 15, 30, 0, 0, time.UTC),
	}, loc)
	if !ok {
		t.Fatal("BBVA receipt not parsed")
	}
	if p.Amount.String() != "3000" || p.Direction != domain.DirectionOut || p.Merchant != "NOVAVENTA" ||
		p.Mask != "4868" || p.InstitutionSlug != "bbva-colombia" {
		t.Errorf("got %s %s %q mask=%q inst=%q", p.Direction, p.Amount.String(), p.Merchant, p.Mask, p.InstitutionSlug)
	}
	if got := p.OccurredAt.In(loc).Format("2006-01-02 15:04"); got != "2026-12-21 10:26" {
		t.Errorf("occurred at %s, want 2026-12-21 10:26", got)
	}
}

// Real DaviPlata SMS, all sent from the short code 85888. Most never name the
// wallet, so the institution has to come from the sender.
func TestParseAlertDaviPlataSMS(t *testing.T) {
	cases := []struct {
		name, body, amount, kind string
		direction                domain.Direction
	}{
		{"card purchase", "DaviPlata: Pagaste $5,000 con tu Tarjeta Debito Digital. Recuerda tener saldo en tu DaviPlata para seguir comprando cuando quieras.", "5000", "pago", domain.DirectionOut},
		{"card purchase 14k", "DaviPlata: Pagaste $14,000 con tu Tarjeta Debito Digital. Recuerda tener saldo en tu DaviPlata para seguir comprando cuando quieras.", "14000", "pago", domain.DirectionOut},
		{"card purchase 2k", "DaviPlata: Pagaste $2,000 con tu Tarjeta Debito Digital. Recuerda tener saldo en tu DaviPlata para seguir comprando cuando quieras.", "2000", "pago", domain.DirectionOut},
		{"card purchase 990", "DaviPlata: Pagaste $12,990 con tu Tarjeta Debito Digital. Recuerda tener saldo en tu DaviPlata para seguir comprando cuando quieras.", "12990", "pago", domain.DirectionOut},
		{"received 70k", "Recibiste $70,000. Para saber mas, consulta tus movimientos.", "70000", "transferencia_recibida", domain.DirectionIn},
		{"reversal", "DaviPlata: Anulacion, Reversada(o) por $2,000, con tu Tarjeta Digital.", "2000", "reembolso", domain.DirectionIn},
		{"cash out", "DaviPlata: acabas de Sacar $100,000 de tu DaviPlata. Para saber mas, consulta tus movimientos en la app.", "100000", "retiro", domain.DirectionOut},
		{"received", "Recibiste $24,000. Para saber mas, consulta tus movimientos.", "24000", "transferencia_recibida", domain.DirectionIn},
		{"received decimals", "Recibiste $18,250. Para saber mas, consulta tus movimientos.", "18250", "transferencia_recibida", domain.DirectionIn},
	}
	for _, c := range cases {
		p, ok := ParseAlert(AlertMessage{Channel: "sms", Sender: "85888", Body: c.body}, time.UTC)
		if !ok {
			t.Errorf("%s: not parsed", c.name)
			continue
		}
		if p.Amount.String() != c.amount || p.Direction != c.direction || p.Kind != c.kind || p.InstitutionSlug != "daviplata" {
			t.Errorf("%s: got %s %s %s inst=%q, want %s %s %s inst=daviplata", c.name,
				p.Direction, p.Amount.String(), p.Kind, p.InstitutionSlug, c.direction, c.amount, c.kind)
		}
	}
}

func TestFindAlertAmountDoesNotStartInsideANumber(t *testing.T) {
	for _, text := range []string{
		"codigo a1.250.000 pesos",      // glued to a word: a reference, not money
		"nada que ver con 12 plata",    // no unit
		"el cop no esta presente aqui", // unit without a number
	} {
		if amount, _, ok := findAlertAmount(text); ok {
			t.Errorf("%q: unexpected amount %s", text, amount.String())
		}
	}
	if amount, _, ok := findAlertAmount("referencia 123456789 pesos"); !ok || amount.String() != "123456789" {
		t.Errorf("a plain whole number followed by pesos must be read whole, got %v %v", amount.String(), ok)
	}
}
