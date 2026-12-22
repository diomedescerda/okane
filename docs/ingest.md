# Automatic transactions: bank e-mails and wallet SMS

okane can read the alerts your bank and wallets already send you and queue
each movement for one-tap confirmation in **Inbox**. Nothing is booked until
you confirm it.

```
Gmail ──(Apps Script, every 5 min)──┐
                                    ├──► POST /api/v1/ingest ──► parse ──► Inbox ──(you confirm)──► transaction
iPhone SMS ──(Shortcuts automation)─┘
```

## Why not an API?

Nequi and DaviPlata do not offer a personal API. Nequi Conecta and the
DaviPlata developer portal are for businesses accepting payments, not for
reading your own movements. Nequi is reachable through Belvo's Open Finance
connection (paid). For DaviPlata no aggregator could be confirmed. Their SMS
alerts are the free, real-time option.

## 1. Create an ingest token

okane → **Inbox → Connect → New token**. Copy it; it is shown only once. Use
one token per forwarder (e.g. "Gmail", "iPhone") so you can revoke one alone.

## 2. Gmail (bank e-mails)

1. Open <https://script.google.com> → **New project** and paste
   [`integrations/gmail/okane-forwarder.gs`](../integrations/gmail/okane-forwarder.gs).
2. **Project Settings → Script properties**:
   - `OKANE_URL` = `https://<your-okane>/api/v1/ingest`
   - `OKANE_TOKEN` = the token from step 1
3. Select `install` and press **Run**; accept the permissions (it reads mail
   from the senders listed in `SENDERS` and calls your okane URL).

It runs every 5 minutes inside your Google account, so it works even while
the free Render instance sleeps (the request wakes it; if the wake-up is slow
the script simply retries on the next run). If a bank is missing, add its
sender address to `SENDERS`.

### If bank e-mails do not arrive

The script lives in your Google account, not in this repo: changing
`okane-forwarder.gs` here does nothing until you paste the new version into
the Apps Script editor and save.

1. Paste the latest file, **Save**, then run `backfill` once (re-sends the
   last 48 hours; okane ignores repeats). Mails that arrived before a fix are
   otherwise never re-sent, because the script only looks forward.
2. Open **Executions** (left sidebar) and check the log: each message prints
   `HTTP <code>`. `201 queued` means it worked, `200 ignored` means the parser
   did not read it, `401` means the token was revoked, `5xx` means the server
   was asleep or is failing.
3. Confirm the **trigger** exists (clock icon): run `install` once if not.
4. Confirm the server running okane includes the parser fix (redeploy).

## 3. iPhone SMS (Nequi, DaviPlata, bank SMS)

Shortcuts app → **Automation → + → Message**:

1. **Message Contains** `$` (catches every money SMS; okane ignores the rest,
   such as OTP codes and promotions). Choose **Run Immediately**.
2. Add the action **Get Contents of URL**:
   - URL: `https://<your-okane>/api/v1/ingest`
   - Method: **POST**
   - Headers: `Authorization` = `Bearer okin_…` (your token)
   - Request Body: **JSON** with
     - `channel` = `sms`
     - `sender` = *Shortcut Input → Sender*
     - `body` = *Shortcut Input → Content*

iOS can only run automations on **SMS**, not on other apps' push
notifications. If a wallet only alerts you with in-app push notifications,
turn on its SMS or e-mail alerts in the wallet's settings.

On Android, any SMS-forwarder app that can POST JSON to a webhook works the
same way.

## What happens to a message

- **Parsed**: amount, direction (purchase, payment, transfer in or out),
  merchant or person, card last digits and date are read from the Spanish
  text.
- **Routed**: the card's last digits are matched against the **last digits**
  you set on an account. Otherwise okane picks the only account at that
  bank, either through its bank connection or by its name ("Nequi").
- **Categorized** by your rules.
- **Deduplicated**: retries are ignored. When the same purchase arrives by
  SMS and by e-mail, the second one is flagged as a likely duplicate.
- **Ignored**: OTP codes, balance notices, promotions and declined purchases.
- Messages with an amount but no recognizable verb are queued as **partial**
  so you can fill them in.

## Notifications

When an alert is queued, okane sends a push notification ("Movimiento por
confirmar · −$25.000 · TIENDA D1") to every device that turned notifications
on in **Inbox → Notifications**. Newer alerts replace the previous
notification instead of piling up, and the home-screen icon shows how many
are waiting.

- Server: set `OKANE_VAPID_PUBLIC_KEY` / `OKANE_VAPID_PRIVATE_KEY` (generate
  with `okane vapid`) and `OKANE_VAPID_SUBJECT=mailto:you@…`.
- iPhone (iOS 16.4+): open okane in Safari, **Share → Add to Home Screen**,
  open it from the Home Screen, then tap **Turn on**. Safari tabs cannot
  receive push on iOS.
- Because the Gmail script and the Shortcut wake the server when they post,
  notifications arrive even on Render's free tier.

## API

`POST /api/v1/ingest` with `Authorization: Bearer <ingest token>`. JSON body
(unknown fields are ignored):

| Field         | Notes                                                   |
| ------------- | ------------------------------------------------------- |
| `channel`     | `email`, `sms` (default) or `manual`                    |
| `sender`      | alias `from`                                            |
| `subject`     | e-mail subject                                          |
| `body`        | aliases `text`, `message`; HTML is converted to text    |
| `received_at` | RFC 3339; defaults to now                               |
| `message_id`  | stable id for idempotent retries (Gmail message id)     |

A `text/plain` body is also accepted (`?channel=sms&sender=…`). The response
is `201 {"status":"queued"}`, `200 {"status":"duplicate"}` or
`200 {"status":"ignored"}`.
