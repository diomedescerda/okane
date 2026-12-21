package push

import "testing"

func TestValidSubject(t *testing.T) {
	cases := []struct {
		subject string
		want    bool
	}{
		{"mailto:me@example.com", true},
		{"me@example.com", true}, // NewService strips the prefix before it is checked
		{"  mailto:me@example.com ", true},
		{"https://okane.example.com", true},
		{"", false},
		{"mailto:", false},
		{"@example.com", false},
		{"me@", false},
		{"http://localhost:5173", false}, // the library would prepend mailto: to it
		{"http://me@example.com", false},
		{"Me <me@example.com>", false},
		{"https://", false},
	}
	for _, c := range cases {
		if got := ValidSubject(c.subject); got != c.want {
			t.Errorf("ValidSubject(%q) = %v, want %v", c.subject, got, c.want)
		}
	}
}

func TestServiceSubjectStripsMailto(t *testing.T) {
	svc := NewService(nil, Config{Subject: "mailto:me@example.com"})
	if got := svc.Subject(); got != "me@example.com" {
		t.Fatalf("Subject() = %q, want me@example.com", got)
	}
	if !ValidSubject(svc.Subject()) {
		t.Fatal("a mailto: subject must stay valid after NewService strips the prefix")
	}
}
