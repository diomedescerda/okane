-- +goose Up

-- Last digits of the card or account number, as bank alerts print them
-- ("T.Cred *1234"). Used to route an incoming alert to the right account.
ALTER TABLE accounts ADD COLUMN mask text NOT NULL DEFAULT ''
    CHECK (mask ~ '^[0-9]{0,6}$');

-- Secrets that let an external forwarder (Gmail Apps Script, an iPhone
-- Shortcut) post messages into a user's inbox. Only the hash is stored.
CREATE TABLE ingest_tokens (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   bytea NOT NULL UNIQUE,
    label        text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
);
CREATE INDEX ingest_tokens_user_idx ON ingest_tokens (user_id);

-- The confirmation queue: bank emails and wallet SMS parsed into proposed
-- transactions that the user confirms (creating a real transaction) or
-- dismisses.
CREATE TABLE inbox_items (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status         text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'confirmed', 'dismissed')),
    channel        text NOT NULL CHECK (channel IN ('email', 'sms', 'manual')),
    sender         text NOT NULL DEFAULT '',
    subject        text NOT NULL DEFAULT '',
    body           text NOT NULL DEFAULT '',
    received_at    timestamptz NOT NULL DEFAULT now(),
    dedupe_key     text NOT NULL,

    -- What the parser understood. Every field may be edited before confirming.
    parser         text NOT NULL DEFAULT '',
    institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
    account_id     uuid REFERENCES accounts(id) ON DELETE SET NULL,
    category_id    uuid REFERENCES categories(id) ON DELETE SET NULL,
    description    text NOT NULL DEFAULT '',
    merchant       text,
    amount         numeric(20,4) CHECK (amount IS NULL OR amount > 0),
    direction      text CHECK (direction IS NULL OR direction IN ('in', 'out')),
    mask           text NOT NULL DEFAULT '',
    occurred_at    timestamptz,

    -- A likely copy of the same movement that arrived by another channel
    -- (banks often send both an SMS and an email).
    duplicate_of   uuid REFERENCES inbox_items(id) ON DELETE SET NULL,
    transaction_id uuid REFERENCES transactions(id) ON DELETE SET NULL,
    resolved_at    timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),

    UNIQUE (user_id, dedupe_key)
);
CREATE INDEX inbox_items_pending_idx ON inbox_items (user_id, received_at DESC)
    WHERE status = 'pending';

-- +goose Down
DROP TABLE inbox_items;
DROP TABLE ingest_tokens;
ALTER TABLE accounts DROP COLUMN mask;
