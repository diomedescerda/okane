package httpapi

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

// The web app translates API errors by looking up the lowercased message in
// API_ERROR_TRANSLATIONS (web/src/lib/i18n.ts); messages with a variable part
// are keyed by their Go format string ("invalid account type %q"). This test
// scans the Go sources for every message a handler can send and fails when
// one has no entry, so a new validation rule cannot ship untranslated and a
// reworded one cannot silently stop matching. The auth messages are covered
// by TestUserFacingErrorsAreTranslatedInTheWebApp in internal/auth.

// untranslatedByDesign lists messages the web app never shows to a person.
// Keys are lowercased, exactly as they appear in the Go source.
var untranslatedByDesign = map[string]string{
	// Webhook for scripts (Gmail Apps Script, iPhone Shortcuts); the reply is
	// read by a program, not rendered in the app.
	`channel must be "email", "sms" or "manual"`: "ingest webhook",
	"body is required":                           "ingest webhook",
	"invalid ingest token":                       "ingest webhook",
	"message is too large":                       "ingest webhook",
	// The web app only sends ids and parameters it got from the API, so these
	// need a hand-made request to trigger.
	"invalid %s":                          "malformed request",
	"%s must be a valid uuid":             "malformed request",
	"%s must be an rfc3339 timestamp":     "malformed request",
	"%s must be an integer":               "malformed request",
	"%s must be a boolean":                "malformed request",
	"link_id must be a valid uuid":        "malformed request",
	"account_id must be a valid uuid":     "malformed request",
	"category_id must be a valid uuid":    "malformed request",
	"institution_id must be a valid uuid": "malformed request",
	"invalid json body":                   "malformed request",
	// Health check for the host, not shown in the app.
	"database is not reachable": "readiness probe",
}

var (
	invalidCallRe = regexp.MustCompile("(?s)\\bInvalid\\(\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|`[^`]*`)")
	writeErrorRe  = regexp.MustCompile("(?s)\\bwriteError\\(\\s*\\w+\\s*,\\s*[\\w.]+\\s*,\\s*\"[^\"]*\"\\s*,\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|`[^`]*`)\\s*\\)")
)

func TestUserFacingMessagesAreTranslatedInTheWebApp(t *testing.T) {
	src, err := os.ReadFile("../../web/src/lib/i18n.ts")
	if err != nil {
		t.Skipf("web sources not available: %v", err)
	}
	table := string(src)
	start := strings.Index(table, "export const API_ERROR_TRANSLATIONS")
	if start < 0 {
		t.Fatal("API_ERROR_TRANSLATIONS not found in web/src/lib/i18n.ts")
	}
	table = table[start:]

	messages := map[string]string{} // lowercased message -> where it is sent
	for _, dir := range []string{"../finance", "."} {
		files, err := filepath.Glob(filepath.Join(dir, "*.go"))
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			if strings.HasSuffix(file, "_test.go") {
				continue
			}
			data, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			for _, re := range []*regexp.Regexp{invalidCallRe, writeErrorRe} {
				for _, m := range re.FindAllSubmatch(data, -1) {
					msg, err := strconv.Unquote(string(m[1]))
					if err != nil {
						t.Fatalf("%s: cannot read message literal %s: %v", file, m[1], err)
					}
					key := strings.ToLower(strings.TrimSpace(msg))
					if _, seen := messages[key]; !seen {
						messages[key] = filepath.Base(file)
					}
				}
			}
		}
	}
	if len(messages) < 40 {
		t.Fatalf("found only %d messages; the scan patterns no longer match the source", len(messages))
	}

	t.Logf("checked %d distinct messages (%d exempt)", len(messages), len(untranslatedByDesign))

	var missing []string
	used := map[string]bool{}
	for key, file := range messages {
		if _, skip := untranslatedByDesign[key]; skip {
			used[key] = true
			continue
		}
		if !strings.Contains(table, `"`+key+`": {`) && !strings.Contains(table, `'`+key+`': {`) {
			missing = append(missing, key+"   ("+file+")")
		}
	}
	sort.Strings(missing)
	for _, m := range missing {
		t.Errorf("no API_ERROR_TRANSLATIONS entry for %q", m)
	}
	for key := range untranslatedByDesign {
		if !used[key] {
			t.Errorf("stale exemption %q: no handler sends this message any more", key)
		}
	}
}
