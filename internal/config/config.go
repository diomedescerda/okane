package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config holds all runtime configuration, sourced from environment variables.
// A .env file in the working directory is loaded first when present.
type Config struct {
	Env       string
	Addr      string
	AppURL    string
	LogFormat string

	DatabaseURL string

	SessionTTL          time.Duration
	SessionCookieSecure bool

	// JobsPoll is the idle interval between queue polls. Long intervals keep
	// serverless databases (Neon free tier) asleep between checks; fresh work
	// is run immediately via Manager.Kick regardless.
	JobsPoll time.Duration

	// Timezone groups reports and month boundaries for the user.
	Timezone string

	BelvoEnv      string
	BelvoSecretID string
	BelvoSecret   string

	AIBaseURL string
	AIAPIKey  string
	AIModel   string

	// ProxyHops is how many reverse proxies sit in front of the API and append
	// to X-Forwarded-For (Caddy, Render's router). It decides which address
	// the rate limiter sees as the client. 0 ignores forwarding headers.
	ProxyHops int

	// Web Push (VAPID). Generate a pair with `okane vapid`. Subject is a
	// mailto: or https: contact for push services; Apple requires a real one.
	VAPIDPublicKey  string
	VAPIDPrivateKey string
	VAPIDSubject    string
}

func (c *Config) IsDev() bool { return c.Env != "prod" }

func (c *Config) SessionCookieName() string { return "okane_session" }

// Location resolves the configured timezone.
func (c *Config) Location() (*time.Location, error) {
	loc, err := time.LoadLocation(c.Timezone)
	if err != nil {
		return nil, fmt.Errorf("OKANE_TIMEZONE %q is not a known IANA timezone: %w", c.Timezone, err)
	}
	return loc, nil
}

func Load() (*Config, error) {
	_ = godotenv.Load(".env")

	cfg := &Config{
		Env:       env("OKANE_ENV", "dev"),
		Addr:      env("OKANE_ADDR", ":8080"),
		AppURL:    strings.TrimRight(env("OKANE_APP_URL", "http://localhost:5173"), "/"),
		LogFormat: env("OKANE_LOG_FORMAT", "text"),

		DatabaseURL: env("OKANE_DATABASE_URL", ""),

		SessionTTL:          envDuration("OKANE_SESSION_TTL", 30*24*time.Hour),
		SessionCookieSecure: envBool("OKANE_SESSION_COOKIE_SECURE", false),
		JobsPoll:            envDuration("OKANE_JOBS_POLL", time.Second),

		Timezone: env("OKANE_TIMEZONE", "America/Bogota"),

		BelvoEnv:      env("OKANE_BELVO_ENV", "sandbox"),
		BelvoSecretID: env("OKANE_BELVO_SECRET_ID", ""),
		BelvoSecret:   env("OKANE_BELVO_SECRET_PASSWORD", ""),

		AIBaseURL: strings.TrimRight(env("OKANE_AI_BASE_URL", "https://opencode.ai/inference/openai/v1"), "/"),
		AIAPIKey:  env("OKANE_AI_API_KEY", ""),
		AIModel:   env("OKANE_AI_MODEL", "glm-5.1"),

		VAPIDPublicKey:  env("OKANE_VAPID_PUBLIC_KEY", ""),
		VAPIDPrivateKey: env("OKANE_VAPID_PRIVATE_KEY", ""),
		VAPIDSubject:    env("OKANE_VAPID_SUBJECT", ""),
	}
	// Production sits behind one proxy (Caddy, or Render's router); development
	// is reached directly.
	defaultHops := 0
	if !cfg.IsDev() {
		defaultHops = 1
	}
	cfg.ProxyHops = envInt("OKANE_PROXY_HOPS", defaultHops)
	if cfg.VAPIDSubject == "" && strings.HasPrefix(cfg.AppURL, "https://") {
		cfg.VAPIDSubject = cfg.AppURL
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("OKANE_DATABASE_URL is required")
	}
	if cfg.IsDev() {
		// Development without TLS: cookies must not be marked Secure.
		cfg.SessionCookieSecure = envBool("OKANE_SESSION_COOKIE_SECURE", false)
	} else if !envSet("OKANE_SESSION_COOKIE_SECURE") {
		// Production is served over HTTPS: default the session cookie to
		// Secure unless explicitly disabled.
		cfg.SessionCookieSecure = true
	}

	return cfg, nil
}

func envSet(key string) bool {
	v, ok := os.LookupEnv(key)
	return ok && v != ""
}

func env(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

func envBool(key string, fallback bool) bool {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return fallback
	}
	switch strings.ToLower(v) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func envInt(key string, fallback int) int {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return fallback
	}
	n, err := strconv.Atoi(strings.TrimSpace(v))
	if err != nil || n < 0 {
		return fallback
	}
	return n
}

func envDuration(key string, fallback time.Duration) time.Duration {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return fallback
	}
	return d
}
