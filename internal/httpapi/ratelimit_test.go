package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/kenma/okane/internal/auth"
	"github.com/kenma/okane/internal/config"
)

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time { return c.t }

func testLimiter(limit int, window time.Duration) (*rateLimiter, *fakeClock) {
	clock := &fakeClock{t: time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)}
	l := newRateLimiter(limit, window)
	l.now = clock.now
	return l, clock
}

func TestRateLimiterBlocksAfterLimitAndRecovers(t *testing.T) {
	l, clock := testLimiter(3, time.Minute)
	for i := 0; i < 3; i++ {
		if ok, _ := l.allow("k"); !ok {
			t.Fatalf("attempt %d blocked, want allowed", i+1)
		}
		clock.t = clock.t.Add(10 * time.Second)
	}
	ok, wait := l.allow("k")
	if ok {
		t.Fatal("4th attempt allowed, want blocked")
	}
	// The oldest attempt was 30s ago, so it leaves the window in 30s.
	if wait != 30*time.Second {
		t.Fatalf("retry after = %s, want 30s", wait)
	}
	if ok, _ := l.allow("other"); !ok {
		t.Fatal("a different key must not be affected")
	}

	clock.t = clock.t.Add(31 * time.Second)
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("attempt after the window slid past the oldest hit must be allowed")
	}
}

func TestRateLimiterRejectedAttemptsDoNotExtendTheWait(t *testing.T) {
	l, clock := testLimiter(1, time.Minute)
	l.allow("k")
	for i := 0; i < 20; i++ {
		clock.t = clock.t.Add(2 * time.Second)
		l.allow("k") // hammering while blocked
	}
	clock.t = clock.t.Add(30 * time.Second) // 70s after the only counted hit
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("blocked attempts must not be recorded, or hammering would lock the key out forever")
	}
}

func TestRateLimiterReset(t *testing.T) {
	l, _ := testLimiter(1, time.Minute)
	l.allow("k")
	if ok, _ := l.allow("k"); ok {
		t.Fatal("want blocked before reset")
	}
	l.reset("k")
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("want allowed after reset")
	}
}

func TestNilRateLimiterAllowsEverything(t *testing.T) {
	var l *rateLimiter
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("nil limiter must allow")
	}
	l.reset("k") // must not panic
}

func TestRateLimiterBoundsMemory(t *testing.T) {
	l, clock := testLimiter(5, time.Minute)
	for i := 0; i < maxLimiterKeys; i++ {
		l.allow(fmt.Sprintf("k%d", i))
	}
	// Table full of live keys: a new key is allowed but not stored.
	if ok, _ := l.allow("overflow"); !ok {
		t.Fatal("overflow key must be allowed (fail open)")
	}
	if len(l.hits) != maxLimiterKeys {
		t.Fatalf("tracked keys = %d, want %d", len(l.hits), maxLimiterKeys)
	}
	// Once the old keys expire, a sweep makes room again.
	clock.t = clock.t.Add(2 * time.Minute)
	l.allow("fresh")
	if len(l.hits) != 1 {
		t.Fatalf("tracked keys after sweep = %d, want 1", len(l.hits))
	}
}

func TestForwardedClient(t *testing.T) {
	cases := []struct {
		name   string
		header []string
		hops   int
		want   string
	}{
		{"single proxy takes the entry it appended", []string{"203.0.113.9"}, 1, "203.0.113.9"},
		{"forged leftmost entry is ignored", []string{"1.2.3.4, 203.0.113.9"}, 1, "203.0.113.9"},
		{"two proxies", []string{"203.0.113.9, 10.0.0.2"}, 2, "203.0.113.9"},
		{"split across header lines", []string{"1.2.3.4", "203.0.113.9"}, 1, "203.0.113.9"},
		{"ipv6", []string{"2001:db8::1"}, 1, "2001:db8::1"},
		{"no header", nil, 1, ""},
		{"chain shorter than hops", []string{"203.0.113.9"}, 2, ""},
		{"not an ip", []string{"unknown"}, 1, ""},
		{"zero hops ignores the header", []string{"203.0.113.9"}, 0, ""},
	}
	for _, c := range cases {
		if got := forwardedClient(c.header, c.hops); got != c.want {
			t.Errorf("%s: forwardedClient = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestTrustedProxiesCannotBeSpoofed(t *testing.T) {
	var seen string
	handler := func(hops int) http.Handler {
		return TrustedProxies(hops)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			seen = clientIP(r)
		}))
	}
	req := func() *http.Request {
		r := httptest.NewRequest(http.MethodPost, "/", nil)
		r.RemoteAddr = "10.0.0.5:44321" // the proxy
		r.Header.Set("X-Forwarded-For", "6.6.6.6, 203.0.113.9")
		r.Header.Set("X-Real-IP", "7.7.7.7")
		r.Header.Set("True-Client-IP", "8.8.8.8")
		return r
	}

	handler(1).ServeHTTP(httptest.NewRecorder(), req())
	if seen != "203.0.113.9" {
		t.Fatalf("behind one proxy: client = %q, want the address the proxy appended", seen)
	}
	handler(0).ServeHTTP(httptest.NewRecorder(), req())
	if seen != "10.0.0.5" {
		t.Fatalf("with no trusted proxies: client = %q, want the connection address without port", seen)
	}
}

func TestIPLimitKeyGroupsIPv6By64(t *testing.T) {
	a, b := ipLimitKey("2001:db8:1:2::1"), ipLimitKey("2001:db8:1:2:ffff::9")
	if a != b {
		t.Fatalf("addresses in one /64 got different keys: %q vs %q", a, b)
	}
	if ipLimitKey("2001:db8:1:3::1") == a {
		t.Fatal("different /64 blocks must not share a key")
	}
	if ipLimitKey("203.0.113.9") != "203.0.113.9" {
		t.Fatal("ipv4 keys are the address itself")
	}
}

func TestRegisterIsRateLimitedPerIP(t *testing.T) {
	h := &authHandler{
		svc:        auth.NewService(nil, time.Hour),
		cfg:        &config.Config{},
		registerIP: newRateLimiter(2, time.Hour),
	}
	// An unsupported language is rejected before any database access, so the
	// handler can be exercised without Postgres.
	post := func(remote string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register",
			strings.NewReader(`{"email":"a@example.com","password":"password123","language":"de"}`))
		req.RemoteAddr = remote
		rec := httptest.NewRecorder()
		h.Register(rec, req)
		return rec
	}

	for i := 0; i < 2; i++ {
		if rec := post("203.0.113.9:1000"); rec.Code != http.StatusBadRequest {
			t.Fatalf("attempt %d: status = %d, want 400", i+1, rec.Code)
		}
	}
	rec := post("203.0.113.9:2000") // same address, new source port
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("3rd attempt: status = %d, want 429 (body %s)", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("429 must carry Retry-After")
	}
	if !strings.Contains(rec.Body.String(), `"rate_limited"`) {
		t.Fatalf("body = %s, want the rate_limited error code", rec.Body.String())
	}
	if rec := post("198.51.100.7:1000"); rec.Code != http.StatusBadRequest {
		t.Fatalf("other address: status = %d, want 400", rec.Code)
	}
}

func TestLoginIsRateLimitedPerIPAndPerAccount(t *testing.T) {
	h := &authHandler{
		svc:        auth.NewService(nil, time.Hour),
		cfg:        &config.Config{},
		loginIP:    newRateLimiter(5, time.Minute),
		loginEmail: newRateLimiter(5, time.Minute),
	}
	login := func(remote, email string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login",
			strings.NewReader(fmt.Sprintf(`{"email":%q,"password":"x"}`, email)))
		req.RemoteAddr = remote
		rec := httptest.NewRecorder()
		h.Login(rec, req)
		return rec
	}

	// Exhaust the address: it is refused before the body is read or the
	// database is touched.
	for i := 0; i < 5; i++ {
		h.loginIP.allow(ipLimitKey("203.0.113.9"))
	}
	if rec := login("203.0.113.9:1", "a@example.com"); rec.Code != http.StatusTooManyRequests {
		t.Fatalf("exhausted address: status = %d, want 429", rec.Code)
	}

	// Exhaust the account: refused from any address, with any letter case.
	for i := 0; i < 5; i++ {
		h.loginEmail.allow(accountLimitKey("victim@example.com"))
	}
	rec := login("198.51.100.7:1", "  Victim@Example.com ")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("exhausted account: status = %d, want 429", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("429 must carry Retry-After")
	}
}
