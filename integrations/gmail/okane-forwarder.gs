/**
 * okane — Gmail bank-alert forwarder (Google Apps Script).
 *
 * Runs inside your own Google account every few minutes, finds new bank alert
 * e-mails and posts them to your okane inbox. Nothing is deleted or changed in
 * your mailbox. Setup: see docs/ingest.md (or the "Connect" screen in okane).
 *
 *  1. script.google.com → New project → paste this file.
 *  2. Project Settings → Script properties:
 *       OKANE_URL    https://<your-okane>/api/v1/ingest
 *       OKANE_TOKEN  okin_...   (okane → Inbox → Connect → New token)
 *  3. Run `install` once and accept the permissions.
 */

// Senders whose mail is forwarded. Gmail matches these against the From
// address; add the exact address your bank uses if one is missing.
const SENDERS = [
  'notificacionesbancolombia.com',
  'bancolombia.com.co',
  'davivienda.com',
  'daviplata.com',
  'nequi.com.co',
  'bbva.com.co',
  'bbva.com', // Bre-B transfers: notificacionesBreB@bbva.com
  'bbvanet.com.co', // purchase receipts: BBVA@bbvanet.com.co
  'nu.com.co',
  'bancodebogota.com.co',
  'bancodeoccidente.com.co',
  'bancopopular.com.co',
  'scotiabankcolpatria.com',
  'avvillas.com.co',
  'bancocajasocial.com',
  'bancofalabella.com.co',
  'itau.co',
  'lulobank.com',
  'rappipay.co',
];

const EVERY_MINUTES = 5;
const OVERLAP_MS = 15 * 60 * 1000; // re-check a margin; okane ignores repeats

function install() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'forwardBankAlerts')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('forwardBankAlerts').timeBased().everyMinutes(EVERY_MINUTES).create();
  forwardBankAlerts();
}

/**
 * Run by hand after adding a sender or fixing the parser: re-sends the last
 * `hours` hours of bank mail (default 48). okane ignores repeats, so this is
 * safe. Use it when mails that arrived before the fix never showed up.
 */
function backfill(hours) {
  const h = typeof hours === 'number' ? hours : 48;
  forwardBankAlerts(Date.now() - h * 3600 * 1000 + OVERLAP_MS);
}

function forwardBankAlerts(sinceOverride) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('OKANE_URL');
  const token = props.getProperty('OKANE_TOKEN');
  if (!url || !token) throw new Error('Set OKANE_URL and OKANE_TOKEN in Script properties');

  // First run: only the last day, so installing does not flood the queue.
  const since =
    typeof sinceOverride === 'number'
      ? sinceOverride
      : Number(props.getProperty('LAST_SEEN') || Date.now() - 24 * 3600 * 1000);
  const query = '{' + SENDERS.map((s) => 'from:' + s).join(' ') + '} newer_than:7d';

  const messages = [];
  GmailApp.search(query, 0, 100).forEach((thread) => {
    thread.getMessages().forEach((m) => {
      if (m.getDate().getTime() > since - OVERLAP_MS) messages.push(m);
    });
  });
  messages.sort((a, b) => a.getDate() - b.getDate());
  Logger.log('okane: %s message(s) to forward', messages.length);

  let lastSeen = since;
  for (const m of messages) {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        channel: 'email',
        message_id: m.getId(),
        sender: m.getFrom(),
        subject: m.getSubject(),
        body: m.getPlainBody() || m.getBody(),
        received_at: m.getDate().toISOString(),
      }),
    });
    const code = res.getResponseCode();
    Logger.log('okane: %s "%s" -> HTTP %s %s', m.getFrom(), m.getSubject(), code, res.getContentText().slice(0, 200));
    if (code === 401) throw new Error('okane rejected the token: create a new one');
    if (code >= 500 || code === 429) break; // server waking up: retry next run
    lastSeen = Math.max(lastSeen, m.getDate().getTime());
  }
  // Never move the marker backwards (a backfill starts from an older point).
  const stored = Number(props.getProperty('LAST_SEEN') || 0);
  props.setProperty('LAST_SEEN', String(Math.max(stored, lastSeen)));
}
