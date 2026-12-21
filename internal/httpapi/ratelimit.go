package httpapi

import (
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// maxLimiterKeys bounds the limiter's memory. Keys are partly attacker
// chosen (the e-mail typed on the login form), so the table cannot grow
// without limit.
const maxLimiterKeys = 10_000

// rateLimiter is an in-memory sliding-window limiter: at most limit attempts
// per key within window. State is per process, which is right for the
// single-instance deployments okane targets; it resets on restart.
type rateLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	hits   map[string][]time.Time
	now    func() time.Time
}

func newRateLimiter(limit int, window time.Duration) *rateLimiter {
	return &rateLimiter{limit: limit, window: window, hits: make(map[string][]time.Time), now: time.Now}
}

// allow records an attempt for key. When the key is over its limit it
// reports false and how long until an attempt would be accepted again;
// rejected attempts are not recorded, so hammering does not extend the wait.
// A nil limiter allows everything.
//
// If the table is full of live keys, new keys are allowed untracked rather
// than locking everyone out; the per-IP limiter still applies.
func (l *rateLimiter) allow(key string) (bool, time.Duration) {
	if l == nil {
		return true, 0
	}
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	cutoff := now.Add(-l.window)
	recent := prune(l.hits[key], cutoff)
	if len(recent) >= l.limit {
		l.hits[key] = recent
		return false, recent[0].Add(l.window).Sub(now)
	}
	if _, tracked := l.hits[key]; !tracked && len(l.hits) >= maxLimiterKeys {
		l.sweep(cutoff)
		if len(l.hits) >= maxLimiterKeys {
			return true, 0
		}
	}
	l.hits[key] = append(recent, now)
	return true, 0
}

// reset forgets a key, e.g. after a successful sign-in.
func (l *rateLimiter) reset(key string) {
	if l == nil {
		return
	}
	l.mu.Lock()
	delete(l.hits, key)
	l.mu.Unlock()
}

func (l *rateLimiter) sweep(cutoff time.Time) {
	for key, hits := range l.hits {
		if recent := prune(hits, cutoff); len(recent) == 0 {
			delete(l.hits, key)
		} else {
			l.hits[key] = recent
		}
	}
}

// prune drops attempts older than cutoff (hits are in chronological order).
func prune(hits []time.Time, cutoff time.Time) []time.Time {
	i := 0
	for i < len(hits) && !hits[i].After(cutoff) {
		i++
	}
	return hits[i:]
}

// writeRateLimited answers 429 with a Retry-After header.
func writeRateLimited(w http.ResponseWriter, retryAfter time.Duration) {
	seconds := int(math.Ceil(retryAfter.Seconds()))
	if seconds < 1 {
		seconds = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeError(w, http.StatusTooManyRequests, "rate_limited", "too many attempts, try again later")
}

// ipLimitKey groups IPv6 clients by /64, the smallest block a host or home
// network is normally given, so rotating addresses inside it does not
// escape the limit.
func ipLimitKey(ip string) string {
	parsed := net.ParseIP(ip)
	if parsed == nil {
		return ip
	}
	if parsed.To4() != nil {
		return parsed.String()
	}
	return parsed.Mask(net.CIDRMask(64, 128)).String() + "/64"
}

// accountLimitKey normalizes the e-mail typed on the login form.
func accountLimitKey(email string) string {
	key := strings.ToLower(strings.TrimSpace(email))
	if len(key) > 254 {
		key = key[:254]
	}
	return key
}
