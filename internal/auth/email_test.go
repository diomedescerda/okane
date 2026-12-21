package auth

import "testing"

func TestValidEmail(t *testing.T) {
	cases := []struct {
		email string
		want  bool
	}{
		{"ana@example.com", true},
		{"ana.perez+okane@example.co", true},
		{"", false},
		{"ana", false},
		{"ana@", false},
		{"@example.com", false},
		{"Ana <ana@example.com>", false}, // display-name form would be stored verbatim
		{"<ana@example.com>", false},
		{`"ana perez"@example.com`, false},
		{"ana@example.com, bob@example.com", false},
	}
	for _, c := range cases {
		if got := validEmail(c.email); got != c.want {
			t.Errorf("validEmail(%q) = %v, want %v", c.email, got, c.want)
		}
	}
}
