// Studio mailer + continuous bridge verification (no network, ephemeral keys):
// node source/apps-script/test_studio_bridge.js
'use strict';
const crypto = require('crypto');
const vm = require('vm');
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');

let n = 0; const fails = [];
const check = (what, got, want) => {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) fails.push(what + ': got ' + a + ', want ' + b);
};

// Generate an ephemeral RSA-2048 keypair in test memory only (zero committed secrets)
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
const modHex = Buffer.from(jwk.n, 'base64url').toString('hex');

function signPayload(E, body) {
  const cloned = { ...body };
  cloned.ts = cloned.ts ?? Date.now();
  cloned.nonce = cloned.nonce ?? crypto.randomBytes(12).toString('hex');
  const msg = E.call('studioSigningPayload_', cloned);
  cloned.sig = crypto.sign('sha256', Buffer.from(msg, 'utf8'), privateKey).toString('hex');
  return cloned;
}

function fresh(opts = {}) {
  const book = new Book('P', F.data());
  const sent = [];
  const fetches = [];
  const E = loadEngine({
    books: { P: book },
    props: { SHEET_ID: 'P', ...(opts.props || {}) },
    me: 'agent@example.test',
    fetch: (url, fetchOpts) => {
      fetches.push({ url, fetchOpts });
      if (opts.fetchImpl) return opts.fetchImpl(url, fetchOpts);
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true}' };
    }
  });
  // Override public modulus inside VM for this ephemeral test keypair
  vm.runInContext('studioVerifyRsa_orig = studioVerifyRsa_; studioVerifyRsa_ = function(m, s){ return studioVerifyRsa_orig(m, s, "' + modHex + '"); };', E.ctx);
  E.ctx.GmailApp.sendEmail = (to, subject, body, extra) => sent.push({ to, subject, body, extra });
  return { E, book, sent, fetches };
}

// 1. studio-alert accepts valid RSA-signed request to configured agent email and rejects others/tampering/replay
{
  const { E, sent } = fresh();
  const valid = signPayload(E, {
    type: 'studio-alert',
    recipient: 'agent@example.test',
    subject: '[Verification] Office test',
    text: 'Hello agent'
  });
  const res1 = E.post(valid);
  check('studio-alert succeeds with valid signature', [res1.ok, res1.delivered, res1.provider, res1.recipient], [true, true, 'apps_script_gmail', 'agent@example.test']);
  check('GmailApp.sendEmail called once', [sent.length, sent[0].to, sent[0].subject], [1, 'agent@example.test', '[Verification] Office test']);

  // Replay with same nonce must fail
  const replay = E.post(valid);
  check('studio-alert rejects replayed nonce', [replay.ok, replay.status, /Replay/i.test(replay.error)], [false, 403, true]);

  // Wrong recipient must be rejected even with valid RSA signature
  const wrongRecip = signPayload(E, {
    type: 'studio-alert',
    recipient: 'stranger@example.test',
    subject: 'No',
    text: 'Blocked'
  });
  const resWrong = E.post(wrongRecip);
  check('studio-alert restricts delivery to configured agent email', [resWrong.ok, resWrong.status], [false, 403]);

  // Tampered subject fails RSA verification
  const tampered = signPayload(E, {
    type: 'studio-alert',
    recipient: 'agent@example.test',
    subject: 'Original',
    text: 'Body'
  });
  tampered.subject = 'Tampered';
  const resTamper = E.post(tampered);
  check('studio-alert rejects tampered body', [resTamper.ok, resTamper.status], [false, 403]);
}

// 2. studio-sync-since bootstraps HTTPS bridge config in ScriptProperties and returns normalized post-cutoff rows
{
  const { E, book } = fresh();
  const oldDate = new Date('2026-12-08T01:00:00Z');
  const newDate = new Date('2026-12-09T10:00:00Z');
  E.call('tab_', 'Leads', ['When', 'Type', 'Name', 'Phone', 'Email', 'Details', 'Home', 'Page', 'Source', 'Status']).appendRow([oldDate, 'Schedule a showing', 'Old Lead', '2065550101', 'old@example.test', 'Too early', '5804 185th Ave Ct E', 'tehaleh', 'qr', 'New']);
  E.call('tab_', 'Leads', ['When', 'Type', 'Name', 'Phone', 'Email', 'Details', 'Home', 'Page', 'Source', 'Status']).appendRow([newDate, 'Schedule a showing', 'New Lead', '2065550102', 'new@example.test', 'After cutoff', '5804 185th Ave Ct E', 'tehaleh', 'qr', 'New']);
  E.call('tab_', 'To do', ['Queued', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done', 'Note']).appendRow([newDate, 'tc', '5804 185th Ave Ct E', 'Confirm inspector window', 'todo-ref-1', 'Open', '', 'Bridge note']);
  E.call('tab_', 'Seller questions', ['When', 'Code', 'Home', 'Who', 'Question', 'Type', 'Answer', 'Note', 'Status', 'Sent', 'Source']).appendRow([newDate, 'TESTCODE', '5804 185th Ave Ct E', '', 'When are photos ready?', '', '', '', 'New', '', '']);

  const syncReq = signPayload(E, {
    type: 'studio-sync-since',
    sinceIso: '2026-12-09T07:12:00Z',
    bridgeUrl: 'https://studio.example.test/api/office/bridge/legacy-event',
    bridgeSecret: 'secret-test-value-32chars-min'
  });
  const res = E.post(syncReq);
  check('studio-sync-since returns ok and sets bridgeConfigured', [res.ok, res.bridgeConfigured, res.count], [true, true, 3]);
  check('studio-sync-since filtered out pre-cutoff lead', res.events.map(e => e.event_kind), ['lead', 'task', 'seller_question']);
  check('studio-sync-since stored bridge props privately', [E.ctx.PropertiesService.getScriptProperties().getProperty('STUDIO_BRIDGE_URL'), E.ctx.PropertiesService.getScriptProperties().getProperty('STUDIO_BRIDGE_SECRET')], ['https://studio.example.test/api/office/bridge/legacy-event', 'secret-test-value-32chars-min']);
}

// 3. bridgeEmit_ sends valid X-Legacy-Signature HMAC on success, queues to Bridge retry on failure, and bridgeRetryFlush_ retries cleanly
{
  let shouldFail = true;
  const bridgeSecret = 'bridge-hmac-secret-test-key';
  const { E, book, fetches } = fresh({
    props: {
      STUDIO_BRIDGE_URL: 'https://studio.example.test/api/office/bridge/legacy-event',
      STUDIO_BRIDGE_SECRET: bridgeSecret
    },
    fetchImpl: () => {
      if (shouldFail) return { getResponseCode: () => 502, getContentText: () => 'upstream unavailable' };
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true}' };
    }
  });

  const emitFailed = E.call('bridgeEmit_', {
    event_kind: 'task',
    legacy_source_key: 'gas-todo:test-1',
    listing_hint: '5804 185th Ave Ct E',
    notified_by_legacy: false,
    payload: { why: 'Test retry queue' }
  });
  check('bridgeEmit_ returns false when endpoint 502s', emitFailed, false);
  const retryRowsBefore = book.getSheetByName('Bridge retry').getDataRange().getValues();
  check('Bridge retry tab captured failed delivery', [retryRowsBefore.length, retryRowsBefore[1][1], retryRowsBefore[1][2], retryRowsBefore[1][3], retryRowsBefore[1][6]], [2, 'task', 'gas-todo:test-1', 1, 'Pending']);

  // Recover endpoint and flush via bridgeRetryFlush_
  shouldFail = false;
  const flushed = E.call('bridgeRetryFlush_');
  const retryRowsAfter = book.getSheetByName('Bridge retry').getDataRange().getValues();
  check('bridgeRetryFlush_ delivered queued event and marked Sent', [flushed, retryRowsAfter[1][6]], [1, 'Sent']);

  // Verify exact HMAC X-Legacy-Signature on the outbound fetch
  const lastFetch = fetches[fetches.length - 1];
  const expectedSig = 'sha256=' + crypto.createHmac('sha256', bridgeSecret).update(lastFetch.fetchOpts.payload).digest('hex');
  check('bridgeSendDirect_ signs body with matching sha256 HMAC', lastFetch.fetchOpts.headers['X-Legacy-Signature'], expectedSig);
}

console.log('test_studio_bridge: ' + (n - fails.length) + '/' + n + ' passed');
if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
