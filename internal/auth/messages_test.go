package auth

import (
	"os"
	"strings"
	"testing"
)

// The web app translates API errors by looking up the lowercased message in
// API_ERROR_TRANSLATIONS (web/src/lib/i18n.ts). When the keys drifted from
// the backend strings, the translations silently never showed. This keeps the
// messages the sign-in and sign-up screens can receive in sync with that
// table: change a message here and the test says which key to rename.
func TestUserFacingErrorsAreTranslatedInTheWebApp(t *testing.T) {
	src, err := os.ReadFile("../../web/src/lib/i18n.ts")
	if err != nil {
		t.Skipf("web sources not available: %v", err)
	}
	table := string(src)
	if i := strings.Index(table, "API_ERROR_TRANSLATIONS"); i >= 0 {
		table = table[i:]
	} else {
		t.Fatal("API_ERROR_TRANSLATIONS not found in web/src/lib/i18n.ts")
	}

	for _, err := range []error{ErrInvalidCredentials, ErrEmailTaken, ErrInvalidEmail, ErrPasswordTooShort} {
		key := `"` + strings.ToLower(err.Error()) + `": {`
		if !strings.Contains(table, key) {
			t.Errorf("web/src/lib/i18n.ts API_ERROR_TRANSLATIONS has no entry %s for backend error %q", key, err)
		}
	}
}
