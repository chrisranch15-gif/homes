# One save path

Status: built and tested in practice on branch `claude/durable-saves` (PR #2). It is not deployed, no live Sheet has its columns, and no
schedule calls it. It is also **off** until the Script property `SAVE_PATH` is `on` (and `SAVE_SECRET`, a long random value Chris sets himself, is present). Any
other value of `SAVE_PATH` closes both the save path and the old record paths until it is fixed. While it is off the endpoint refuses every call and
the Office's ping names no principal, so deploying this engine for any other reason changes nothing for the screens. Turning it on is the
cutover at the end of this page, and each live step there needs Chris's OK.

Chris, Dec 3, 2026: "Resume server-controlled saves on the existing PR #2 branch, in practice only. Coordinate with #7 and #9 so they use
the same save path and stable record IDs."

## What it guarantees

| Need | How |
|---|---|
| Who saved it is known, and checked by the server | Every call carries a key. The engine checks it. The **office key** means the owner. A **writer key** (stored as a SHA-256 hash in the `WRITER_KEYS` Script property) means one named worker, limited to the record types it was given. The **agent** (tenant) always comes from the key and never from the request. |
| One at a time | Everything runs under `LockService`. The server reads, compares and writes inside one lock. |
| The right record, whatever happens to the rows | Every record has a **Record ID** assigned once by the server (for example `L-3f9a…`). Saves find the record by ID, never by row number. A duplicated ID is refused, and an ID is never reused. |
| Nothing newer is overwritten | Every record has a **Revision** that only the server changes. A save states the revision it started from. If the record has moved on, nothing is written and the current record comes back. **The client never decides what is "newer".** |
| Edits outside the path are caught | Each record stores a **Saved hash**. If someone edits the row by hand, or an old writer changes it, the hash no longer matches. The edit is then recorded as its own revision (actor "outside the save path") before anything else runs, so a stale save conflicts with it instead of overwriting it. |
| A retry is never applied twice | Every save has an **operation ID**, made on the device when Chris makes the change. If the same operation is sent again, the server returns the first receipt and writes nothing. Reusing an operation ID for a different change is refused. |
| A receipt for every write | The **Saves** tab is the journal, with one row per operation: op, when, agent, actor, verified by, kind, state, receipt, request hash, note, signature and plan. The receipt lists the operation, each record ID and its new revision, the actor and the time. |
| The journal and the hashes can be trusted | Journal rows and record hashes carry a check only the engine can make (keyed with `SAVE_SECRET`). Which saves are open is kept by the engine itself (Script property `SAVE_OPEN_OPS`), not read off the Sheet. A row that doesn't check out, or claims an open save the engine never opened, is never recovered from, replayed or reported: saving and reading stay closed until the owner closes it (`resolve`). A record whose content doesn't match its saved hash reads as changed outside the path and is adopted as its own revision. |
| The journal stays small | A one-part save of a large body (the Desk's state) keeps only a check of what it replaced, not the old body: recovery finishes it or leaves it, and the owner can't roll it back (he finishes or reconciles it instead). Every committed plan is compacted in the same write that commits it: record IDs, revisions, small records' committed fields and a digest of the full plan. So a Desk save holds about one body while it is in flight (the intent) and a few hundred characters after. |
| A save that stops half way is finished or undone | The journal row is written first, as the **intent**. It holds every part's before and after image. Then each record is written, then the operation is marked **committed**. `saveRecover_` runs before every save and lease. It finishes an operation when every part has either landed or is exactly as it was. Otherwise it undoes the parts that landed, each as a new revision holding the old content, keeps the other change, then checks every part: only when each is exactly as before is it `rolled back`; if a part changed meanwhile it stays `needs a look` (held). Finishing is checked the same way before `committed`. Running recovery again changes nothing. A journal row recovery can't handle never blocks other saves: it is tried again on the next pass, and after 3 failed tries it is marked `needs a look`. Each journal plan cell starts with `~`, so a slice of it is never read as a formula. |
| One part per record | An operation names each record in at most one part, and changes a tab either as records or by cell range, never both. Two cell ranges (or a range and the rows the same save appends) never overlap. Anything else is refused before the journal is written, so every part is planned against the committed record and each record gets exactly one new revision per operation. To change several fields of one record, put them in one part. |
| Reads see only committed records | A read takes the same lock as every save and runs recovery first. A record that a stopped save still has open (recovery couldn't finish or undo it) reads as `held` with no fields, and every save, requirement or link that names it is refused (`held:true`) until the save is finished, undone, or reconciled by Chris (`resolve`, below). Nothing is released by a flag. A cell write can't reach a tab holding a held record. The Office and Desk keep a change refused as held on the device and send it again later; the mailbox leaves it for its next pass. No screen calls `resolve` yet: today Chris (or a build session with him) calls it by hand. A journal row that can't be read closes saving and reading for its agent; one that doesn't check out closes them for every agent (fail closed). A stopped or unchecked migration closes saving for everyone. |
| Replays answer with what was committed | Sending an operation again returns its receipt and the records **as that operation committed them** (from the journal, marked `asCommitted`), not today's records, plus `latest`: each record's revision now. A replay never writes, so it can't overwrite a newer revision; see the read/replay contract below. An operation is answered only to the principal (agent and actor) that made it. The mailbox's "From" is typed by anyone with edit access, so it is not an identity: a mailbox op is answered to any mailbox row of the same agent. |
| Multi-tab changes move together | One operation can hold up to 12 parts, for example offer + listing + seller + buyer deal. The receipt covers all of them. |
| Agents are kept apart | Each record carries its Agent. Another agent's record reads as "no such record". Operations, links and status lookups are scoped to the agent the same way. |
| Only what changed is written | A record save writes the cells it changes and the record columns. Every other cell in the row, a formula included, is written back as it was (a formula stays a formula). An undone cell range puts its formulas back too. Old-style cell writes keep numbers as numbers and never run a formula or a leading "+" (stored as text). A tab with no empty rows left gets its rows added first. |
| Today's readers keep working | `Record ID, Revision, Agent, Saved hash, Links` go in columns added to the **right** of each tab, after any data already there. Every reader that counts columns from the left reads the same cells as before. |

Tests: `source/apps-script/test_save_path.js` (302 checks) runs the real `Code.gs` on a practice Sheet. It stops a four-tab transition
after **each** of its 13 writes, and checks that the transition ends applied exactly once. It also stops recovery itself part way.
`source/app/test_durable.js` (100 checks) drives the client against the same engine. `source/practice/rehearse_saves.py` (32 checks) runs it in the
real Office in a browser, on both read routes.

## The API

One web-app call: `POST {type:'save', key, action, ...}`.

| action | Request | Answer |
|---|---|---|
| `whoami` | — | `{ok, principal:'chris:office', agent, actor}` |
| `save` | `{op, steps:[…], requires?:[…], fence?:{job, generation}, label?}` | `{ok:true, receipt, records}` or `{ok:false, conflict:true, current:[…]}` or `{ok:false, stale:true}` or `{ok:false, busy:true}` or `{ok:false, unknown:true}` (send the same `op` again) or `{ok:false, reason}` |
| `read` | `{entity, id?, inspect?}` | `{ok, records:[{entity, id, revision, revId:'L-…@3', fields, links, drift}]}`, or `{entity, id, held:true, reason}` for a record a stopped save still has open. The owner may add `inspect:true` to see a held record's fields, revision and `contentHash` (what he names when he reconciles). Under the lock, after recovery (which may finish or undo a stopped save); the read itself changes no record. A key reads only the record types it may save. |
| `status` | `{op}` | `{known, state, receipt, latest, held?, reconciled?}`. For a device that lost the answer. Only for the principal that made it. Under the lock, after recovery. |
| `resolve` | `{op, outcome, records?, cells?, all?}` | Owner only, for a save in `needs a look`. A resolve with no outcome, or while recovery is still working on the save (`premature`), is refused. `rollback`: every landed part is put back, then every part is checked to be exactly as before (refused if a part changed since, or for a Desk save that kept only a check of its old body). `forward`: what hasn't landed is applied, then every part is checked to be exactly what the save wrote (refused if a part changed since). `reconcile`: Chris names `records:[{entity, id, revision, hash}]` for every record the save touched (hash = `contentHash` from an `inspect` read) and `cells:[{range, values}]` for every range; the server checks each is exactly that now, journals the set as its own `reconcile` operation, checks again, and only then closes the save (`reconciled by the owner`). A record changed by hand is kept as its own revision. If the reconciliation stops, recovery checks the set again: it finishes, or fails and the save stays held. `all:true` (for a save whose journal row is missing or doesn't check out) reconciles every record of the agent instead. `setaside`: a journal row that claims an open save the engine never opened is marked `set aside · never applied`. A migration can't be closed this way. |
| `proposals` | — | Owner only. `{ok, proposals:[{op, at, from, verifiedBy, label, steps:[{entity, id, base, changes, now:{revision, fields, address}}]}]}`: the mailbox's listing changes waiting for his OK (option c below), each with the fields as they are now. A row that doesn't check out comes back as `{op, bad:true, reason}`: it can only be declined. |
| `decide` | `{op, decision:'approve'\|'decline'}` | Owner only. `approve` applies the waiting change as the owner, as its own operation (`ok-…`, so approving twice applies once), against the revision it was asked on: if the record changed since, it is a conflict, nothing is applied and it keeps waiting. `decline` applies nothing. The mailbox row then gets the receipt (or "not approved"). |
| `lease` | `{op, listing:'L-…', kind, minutes}` | `{ok, job:'J-…', generation, holder, until, receipt}`. The holder is the verified principal (`agent:actor` from the key); a `holder` in the request is ignored. Another principal's live lease is refused (`taken:true`); the same principal, or the owner, may lease again (the generation goes up). A replay of the same `op` answers with the generation granted then (`receipt.lease`). |

### The read/replay contract (for #7, #9, #10 and every caller)

1. **Read** a record and keep its `revision` as your `base`. A `held` record has no fields: show it as waiting, don't edit it.
2. **Save** with a fresh `op` made when the user makes the change, and keep the change on the device until a definite answer:
   - `ok:true` (no `repeat`): show `records` (exactly what was committed now). The receipt's revisions are your new `base`.
   - `conflict:true`: nothing was written. `current` is the newer record; show it, never write over it without the user choosing to.
   - `held:true`: nothing was written; a stopped save (or a journal row waiting for the owner) has this record. Keep the change and send the same `op` later.
   - `busy:true` or `unknown:true`: send **the same `op`** again. It is applied once, or answered as already applied.
   - `stale:true`: a newer run holds the job; drop this run's result.
   - any other `ok:false`: refused; nothing was written. Show the reason; don't retry automatically.
3. **Replays** (`repeat:true`) answer as that operation committed: `records` are `asCommitted` at the revisions in the receipt, and
   `latest:[{entity, id, revision}]` gives each record's revision now. Show a replayed record only where `latest` has the same revision;
   otherwise read the newer one. A large body (the Desk's state) comes back `omitted:true`: the request hash matched, so it is the body you
   sent. A replay with `ok:false` says why in `state` (`rolled back…`, `reconciled by the owner` with the `reconciled` set, `set aside…`), or
   `held:true` while it is still open. A replay never writes, and a later save built on a replayed revision that has moved on conflicts.
4. Changes made on the device before an answer came are kept: once the receipt proves revision n+1 was yours, they move onto n+1 and are
   sent; if another device has moved the record on, they come back as a conflict for the user. `durable.js` v4 does all of this.

A **step** is one of:
- `{entity, changes:{field:value}, links?}`: a new record. The server assigns the ID and revision 1.
- `{entity, id, base, changes, links?}`: an update. `base` must equal the record's current revision.
- `{range:"'Tab'!F5:G5", values, expect, guard?}`: the Office's old cell-range write, kept until each caller moves to records. Owner only.
  `expect` is what the cells held when Chris made the change. `guard` (optional) is the row's identity as the screen showed it, for
  example `Offers!A5:J5`. A row added or re-sorted above since the page loaded fails here and is never written to the wrong record.
- `{append:'Tab', values}`: the Office's old append. Owner only. Applied once per operation ID.

`requires:[{entity, id, revision}]` names exact committed revisions this change depends on. They are read, not written. If any has moved,
nothing is written.

Record types (`SAVE_TYPES` in `Code.gs`):

| entity | tab | ID prefix | notes |
|---|---|---|---|
| `listing` | Listings | `L-` | |
| `seller` | Sellers | `S-` | links `{listing}` |
| `offer` | Offers | `O-` | links `{listing}`. **Each revision is immutable:** `O-x@3` names exactly those terms, and its full image is in the journal. Any change to a term makes a new revision. |
| `buyerDeal` | Buyer deals | `B-` | links `{listing, offer:'O-x@n'}` |
| `document` | Documents | `D-` | an executed document. **Never changes once saved.** A correction is a new record. links `{listing, offer:'O-x@n', buyerDeal}` |
| `job` | Jobs | `J-` | `generation`, `holder` and `lease until` are set by the server only |
| `deskState` | Desk state | `K-` | `{listing, body}`. The body is split on code points (never half an emoji) into up to 4 cells of one row, written in one write with its part count and checksum. A read with a missing part, an extra part or a checksum mismatch reports `corrupt` and returns no body. |

**ID scheme.** The prefix letter, a hyphen, then 20 lowercase hex characters taken from a server UUID (`L-3f9a0c…`). The server makes
the ID, checks it against the tab and against every ID the journal has ever recorded, and never changes it. Editing a row or moving it
leaves its ID where it is. A copied row (duplicate ID) is refused until someone fixes it. Hex characters can't spell the status words
today's readers look for ("closed", "pending", "cancel"), so the new columns can't be mistaken for a status.

## Writers that can only reach the Sheet: the mailbox

The claude.ai copies of the Office and the Desk, and AI jobs that use the Sheets connector, can't call the engine directly today. They
append one row to **Save requests**: `[when, op, from, JSON {steps, requires, fence, label}, '']`. A long request may start with `~` and
go on in the cells after Result, each starting with `~` (the Desk's format, #7); a part without its `~` makes the request unreadable.
`saveDrain_()` applies it under the same lock and journal, and writes the result into the row's Result cell: `{ok, agent, receipt}` or
`{ok:false, agent, conflict, reason}`, where `agent` is the agent the mailbox saved as. A request that waits (a held record, or a
proposal waiting for Chris) gets no Result yet and is tried again on the next pass. Every pass stamps F1 with
`Drained <time> agent=<agent>`, so a copy that sees only the Sheet can tell the mailbox is really being drained. Appending the same op
twice is harmless. The sender is **unverified** (anyone with edit access to the Sheet), and the receipt says so. `saveDrain_` isn't on
any schedule yet (see the cutover).

### What the mailbox may change (an explicit list, per record type)

Nothing is allowed by default. Each record type the mailbox may touch has a list of the actions (add a record, change one), the fields
and the links it may use (`SAVE_MAILBOX_OPTIONS` in Code.gs, checked by `saveMailboxWhy_` before anything is planned). A request with one
part outside the list is refused whole; nothing of it is saved. Offers, deals, documents, sellers and jobs are never on it: they need a
verified key. On a listing, these fields are **never applied from the mailbox in any option**, because clients see them or they open
something: address, city, price, status, sellers, page, portal code, listed date, photo, launch plan.

| Option (the Script property `SAVE_MAILBOX`) | Desk state | Listing |
|---|---|---|
| (b) `desk-only`: the recommended practice setting (a recommendation for Chris, not a decision), and what an unset or unknown value means | add, change: listing and body; link: listing | nothing, not even read as a requirement |
| (a) `hidden-fields` | the same | change only: the Desk link (the one listing field no client sees), and only to a claude.ai artifact link or empty. No adding, no links. |
| (c) `proposals` | the same, applied at once (unless the same request has a listing part) | change only, any listing field, **kept as a proposal**: nothing applies until the owner approves it in the Office. No adding, no links, no job fence. At most 20 wait at once. A request with a listing part waits whole. |

### For Chris: what can a change typed into the Sheet do?

Some helpers (the claude.ai copy of your Desk, and AI jobs) can only reach your Sheet, not your engine. They leave their changes in the
"Save requests" tab and the engine picks them up and saves them properly: a revision, a receipt, never over a newer change. Anyone who can
edit your Sheet could type a request there, and the engine can't tell who did, so these requests get less trust than your Office password.
You pick how much, with one setting. Until you pick, it is (b), the one we recommend for now; it is your call.

What this setting does not do: anyone who can edit your Sheet can still change a cell by hand. Those changes don't go through "Save
requests", so this setting doesn't stop them; the engine notices each one by its hash and records it as a change "outside the save path"
before anything else saves that record. The claude.ai copy of your Office wrote its changes straight into the Sheet the old way; once the
save path is set up on your Sheet it only reads (see "Before cutover: both routes"). The setting decides only what the engine itself will
save for a request it can't verify.

- **(b) Desk only (recommended for now, and what it is until you pick).** Requests from the Sheet can save the Desk's own working notes for a listing and nothing else. No
  listing, price, status, page, photo, portal code or launch plan can change this way. *Rollout:* safest. A listing change asked for
  this way is refused with a plain reason; make it in your Office (outside Claude, with your password), which saves it properly.
  Nothing else changes for you.
- **(a) Hidden fields too.** Also the listing's Desk link, which only you see. Still nothing a client, seller or other agent sees.
  *Rollout:* the same as (b), plus the claude.ai copies can fix a listing's Desk link themselves. Small gain, small risk: a wrong link
  would send you to the wrong page (it must be a claude.ai artifact link).
- **(c) Ask me first.** Any listing change typed into the Sheet (price, status, photo, and so on) waits in your Office under "Needs you"
  as "Change to approve", showing what changes and from what, marked not verified. Nothing changes until you tap Approve. If the listing
  changed in the meantime, Approve refuses and nothing changes. *Rollout:* the claude.ai copies can propose any listing change, but each
  one costs you a tap in the Office (outside Claude: approving needs your engine), and until you approve it the old value shows
  everywhere. The setting is a Script property; changing it changes no data, and you can change it back at any time.

Tested in `test_save_path.js` (section 18): each option, every client-seen field refused in (a) and (b), approve, approve twice, decline,
a proposal on an older revision (conflict), a proposal edited in the Sheet (shown as not checking out, can only be declined), the cap,
and the Desk's long-request format. The Office's Approve button is rehearsed in `rehearse_saves.py` (section 7).

**Approving is one outcome, even when a write stops half way.** Approve saves the change as its own operation (its ID comes from the
proposal's, so trying again finds the same one) and only then marks the proposal approved. If the engine stops between the two, the change
has saved and the proposal still says "proposed". So before listing a proposal or acting on one, the engine looks for that operation
first (`saveProposalSettle_`): if it committed, the proposal is marked approved with that receipt, and it is never listed again or
declined (also when the proposal row was edited in the Sheet since: the engine's own approval is the proof). If it is still open (or
needs a look), the proposal shows as "finishing", without Approve or Decline, and a decline is refused ("still being applied … Nothing
was changed"). Only when no operation exists can it be approved or declined. Operation IDs that start with `ok-` are the engine's own
(approvals): a `save` or a mailbox request using one is refused. An approve answers with the
proposal's final receipt (which names the proposal and every record saved). Tested in `test_save_path.js` (section 18) with a change to
Desk state and a listing in one request, stopped at each of its writes, then approved or declined from a fresh session: never half
applied, never listed once applied, a decline refused once it applied, an edited proposal row settled, and a decision on another
agent's row refused before anything is written.

## Reading through the connector (the claude.ai copies)

The office copy reads every tab through the engine, which refuses a tab a stopped save still has open (`saveLegacy_`), so a half-done
save never shows there. The claude.ai copies read the Sheet straight through the Sheets connector, outside the engine and its lock, so
they check for themselves, with the shared helper **`Durable.sheetHeld(rawCall, sheet, since)`** (in `durable.js`, so the Office and the
Desk use the same code; #7's Desk reader can call it in place of its own `sheetHeld`):

- It reads the journal (`'Saves'!A1:G`, then the receipts of the rows it needs). Every row in an open state (`intent`, `undoing`,
  `needs a look`) holds the records in its receipt (`ids`, and their tabs in `recordTabs`) and the whole tab of each cell range (`tabs`).
  An open migration, an open row whose receipt can't be read or names nothing, or a record type it doesn't know: `all`.
- No Saves tab means nothing is held (the save path never ran). Anything else that can't be read, including a journal whose columns
  moved, throws, and the caller shows nothing new (fail closed).
- `since` (the `rows` of an earlier call) also returns the tabs every row added since touched, whatever its state: a save that landed
  while the caller was reading (`'*'` when unknown, or when the journal got shorter).

**One coherent view, or the whole earlier one** (`Durable.sheetSnapshot(rawCall, sheet, readAll, tries, wait)`, used by the Office on both routes,
and the call #7's Desk reader should use). The journal has no version number the connector could pin, so a view counts as current only
when the journal shows **no open save before the read and none after it, and its row count didn't change** between the two checks: every
save writes its intent row before any part lands and leaves its open state only after every part has landed, so no save could have been
part way through, or landed, while those tabs were being read. Otherwise the whole read starts again from the top (a save landing
between two tabs, or two saves landing one after another across several tabs), up to three times; when a save was open (every save is,
for a moment, while it lands) it first waits a moment, so a normal save in flight doesn't hold the view. Still not clean, a save held open, an
engine-held tab, or a journal that can't be read: the answer is `held`, and the Office keeps **its whole earlier view** (or shows nothing
yet) and says so in the status line ("…everything shows as of <time>. Refresh in a minute."), never "Everything is running". No tab is
ever shown from a newer generation than another. Through the engine the reads are refused while a save holds their tab, which counts as
held the same way. Tested in `test_durable.js` (two successive saves across several tabs, three saves in a row, a hold open at the first
check, a save in flight that lands while it waits, a hold that clears during the read) and rehearsed in `rehearse_saves.py` (sections 5
and 6): a held save on both routes, a fresh page during the hold, an unreadable journal, the release, two saves landing across two tabs, a
hold that opens after the first check and clears before the second (its mid-read status is never shown).

Not covered: writes the engine makes outside the journal (`ripple_` and `freshen_` status cells, see the table below) don't open a journal
row, so a read can't see them landing. They change single status cells, and the next save adopts them.

`Durable.sheetHeld(rawCall, sheet, since)` stays exported for a caller that wants the record-level detail (which records and tabs are held).

Why the journal and not the engine's list of open saves: the list is a Script property, which the connector can't read. It isn't needed
here: every save writes its intent row before any part lands and marks it committed only after every part has landed, and recovery and
the owner's outcomes change the state only after their parts land, so "an open row" brackets every half-applied state. The list stays
the engine's own check of the journal, where it decides what to recover.

## The client: `source/app/src/durable.js` v4 (shared by the Office and the Desk)

- `Durable.save({steps, requires, fence, label})` uses the save path. `Durable.call(...)` keeps today's Sheets writes working. With the
  engine (office.ranchpnw.com, and the Desk there) they go through the gate as `range`/`append` steps. On the claude.ai connector they
  are sent at most once on their own.
- Each change is kept on the device before any network call, as its own key (`ranch.outbox.v4.<id>`), and changed only inside the lock.
  The lock is never held while a change is on the network: it is claimed (with a 2-minute lease) under the lock, sent with the lock
  released, then settled under the lock. A change Chris makes during a slow send is kept at once. Claims left by a closed tab are taken
  back on the next pass once their lease runs out.
- Several changes to one record made offline land in order: each moves onto the revision the one before it got (by its receipt).
- A change sealed under another password is not retried forever: it waits under "needs a look" with Discard, and goes when that password
  signs in again.
- An update's baseline is read **when Chris makes the change** and never re-read later. "Send it again" keeps it.
- On the save path a change is retried automatically with the **same operation ID** until the server gives a definite answer. Conflicts
  and refusals wait for Chris without holding up later changes. Unknown outcomes hold later changes to the same record or tab.
- Nothing is sent or shown until `signIn({principal, secret, engine})`. The principal is the one the engine's ping returned or, in
  claude.ai, claude.ai's own sign-in. `signIn` takes a pending answer too, so a change made while the ping is on its way waits for it.
  If the ping names no principal (save path off) or fails, the office copies use the office key's connector route as before. Kept content is sealed with AES-GCM under a key derived from the office password (PBKDF2), so after
  sign-out, or for someone else on a shared device, it is unreadable. It opens again when the same person signs back in.

## How #7, #9 and #10 call it (their owners adopt it on their branches)

**#7 One Desk on every device (`claude/desk-state`).** Replace `deskstate.js`'s read/compare/write with:
1. Load: `read {entity:'deskState'}` and find the record whose `links.listing` is the listing's ID. Keep its `revision` as `base`. If it is `corrupt`, keep the local state and show it. Never boot a damaged one.
2. Save: `Durable.save({steps:[{entity:'deskState', id, base, changes:{body}}]})`. The first save has no `id`, plus `links:{listing}` and `changes:{listing, body}`.
   Each attempt is immutable (operation ID, body, base), and the drain after success comes from Durable's queue.
3. On `conflict`, `current[0].fields.body` is the newer state. Back up the local state and confirm the backup was stored before
   replacing anything. Then offer a restore. On the claude.ai copy until it can reach the engine, the same steps go through the mailbox (deskState is a mailbox type).
   The artifact snapshot listener must never replace a state whose save hasn't been acknowledged.

**#9 Deal stage (`claude/deal-stage-containment`).**
1. IDs: offers, buyer deals and executed documents come from the migration (existing rows) or `save` (new ones). A buyer deal links
   `{listing, offer:'O-x@n'}`. No more position, count or rounded price.
2. Verified actor: the Office confirms with the office key. The inbox-clerk, paperwork and auditor jobs each get their own writer key
   with only the types they need. Every write has a receipt naming the actor and how it was verified. Mailbox rows can't touch offers or deals.
3. Mutual acceptance is one transition: `requires:[{entity:'offer', id, revision:n}]` (the exact committed revision that was reviewed),
   then steps for the offer status, the listing status, the seller stage and a new buyer deal. It is one operation and one receipt, and
   recovery finishes or undoes it. Evidence (sent mail, executed documents) is saved as `document` records linked to `O-x@n`.
   A changed term is a new revision, so old evidence never binds to it. Withdrawal is the same: a transition that requires the revision it withdraws.
4. Pre-cutover reconciliation of homes already shown as Pending: after the migration, list every listing whose status is Pending but
   that has no committed transition, and show the list to Chris. Nothing changes those rows on its own.

**#10 Photos in Drive (`claude/photos-in-drive`).**
1. Stable listing identity: the folder confirmation, the preview job, the facts file and every link write carry the listing's
   `L-…` ID, never a truncated address. Two units that share a street key are two IDs.
2. Each preview run starts with `lease {listing, kind:'preview'}` and gets a `generation` from the server. Retry and relink lease again
   (same worker key, or the owner), so the generation goes up and every older run is fenced out from that moment. Another worker key
   can't take over a live lease; it can once the lease has run out.
3. Every write of the run (the gallery link on the listing, the job's `done` and its output) is one `save` with
   `fence:{job, generation}`. The fence holds only when the caller's key is the job's holder, the generation is current, the job is
   running and the lease hasn't run out. A fenced save writes records only, and only its own job record, the job's listing, and
   records linked to that listing. A late result from an older run, a result from another key, one after the lease ran out, or a second
   write after `done`, gets `stale` and writes nothing; a write outside the job's listing is refused. On its own job record a run changes
   only `state` and `output` (never its listing, kind or links). A worker key changes a job record
   only under its fence (the owner may without one).
   `WRITER_KEYS` keeps its shape: `{ sha256(key) (saveDigest_): { actor, agent, entities } }`. #10's `preview-job` entity fits it as is. Pin the
   approved manifest (Drive file IDs and versions) in the job's `output`, and require it before publishing.

## Who still uses the old paths, and how they are confined

While `SAVE_PATH` is `on`, every old reader or writer of the record tabs runs through `saveLegacy_`: under the save lock (never in the
middle of a save), after recovery, never while a save it could see is held, and never on a Sheet that holds another agent's records
(they don't know about agents). "Held" here means a held save on a tab that path reads (the four record tabs the screens show, plus
the tabs a job writes); a stuck Desk save doesn't close the seller portal. Inside the gate every nested take or release of the script lock
(`scriptLock_`) is a no-op, so nothing lets the lock go early. When one can't run it answers "maintenance" (portals) or "waiting" (Office), and the 15-minute jobs skip.
`off` behaves exactly as before; any other value closes them all. Tested by an isolation matrix (two agents, every action and old op)
and by reading through the old paths at every write of a stopped transition.

| Caller | While on | Why it stays (or how it moved) |
|---|---|---|
| Office `tool` get_values | gated; refused when its tab has a held record or another agent's rows | the Office's screens still read tabs; reads are safe under the lock |
| Office `tool` update_values / append_values | **refused** (a definite "not saved" on the device; reloading signs in with the save path) | the Office and Desk send these as `range`/`append` steps through `save` |
| Office `listingStatus`, `photoDay` | gated, then **saved through `saveRun_`** (revision, journal, receipt) | same buttons, now saves (the last matching row, as before); a row without an ID asks for the migration |
| Office `prep`, `prepItem`, `story`, `stories` | gated | they read Sellers/Listings/Offers; they write only their own tabs |
| Office `ask`, `askReport` (the Concierge) | checked under the lock (nothing held, one agent), then run without holding it | they wait on a model for many seconds and never write records; holding the lock that long would stall every save |
| Office Gmail, Calendar, `ai` | not gated | they don't touch the record tabs |
| Portals: `seller`, `buyer`, `status`, `openhouses` (GET) and seller/buyer posts | gated; "maintenance" when closed | read-only views of records; a cached answer was read under the lock |
| `freshen_` / `ripple_` (portal opens, Office ops, 15-minute trigger) | only inside the gate and only when nothing is held | it writes Listings/Sellers status cells directly. It stays legacy until each rule moves to a transition; its writes are adopted as "outside the save path" revisions by the next save, so a stale save can't overwrite them |
| 15-minute watchers (`watch_`, `titleWatch_`, `draftLinks_`, …) | each gated on its own (the lock is held for one job at a time) | they read records and write To do, Marketing and drafts only |
| `notifyFollowers` (run by hand) | gated | reads the listing's page |
| Form receipts (`confirm_` naming the home) and lead forms | not gated | one address cell, or tabs that aren't records |
| claude.ai copies over the Sheets connector | outside the engine. Before the save path is set up (no Saves tab): the Office's writes go straight to the Sheet the old way (at most once, never over a changed baseline; adopted as "outside the save path" revisions by the next save). Once the Sheet has a Saves tab: **read only**; every direct write is refused on the device before it is sent (see "Before cutover: both routes"). The Desk's state goes through the mailbox (#7), within its list. Reads use one coherent view (`Durable.sheetSnapshot`) | they can't reach the engine yet (see the mailbox, and "Reading through the connector") |

## Before cutover: both routes

Two routes write the Sheet, and neither may skip the revision, agent (tenant) and held-save checks once the save path is set up.

1. **Through the engine** (the Office at office.ranchpnw.com and its Desk, AI jobs with writer keys, the mailbox). Every write goes
   through `saveRun_` under the lock: the agent comes from the key, a stale revision is a conflict, a held record or tab waits. The old
   `tool` writes (update/append values) are refused while `SAVE_PATH` is `on`, and the old buttons save through `saveRun_` (table above).
   The mailbox is limited by its list ("What the mailbox may change").
2. **Straight through Claude's Sheets connector** (the claude.ai copies of the Office and the Desk). The engine never sees these writes,
   and the Sheet can't tell them apart from the engine's (both act as the Sheet's owner), so the engine can't check or stop them; it can
   only notice them afterwards by hash. So this route is **read only once the Sheet has a Saves tab**: `durable.js` checks for the tab
   before every direct write (new or kept from before) and refuses it on the device, with the reason shown and the change kept for Chris;
   when it can't tell, nothing is written and the change waits. Before the Saves tab exists it writes the old way, as today. The
   claude.ai copies keep reading (one coherent view) and send Desk state through the mailbox: a row appended to "Save requests" is the
   one write that still goes, because the engine checks it (route 1) before anything is saved.

What this is, plainly: a rule in the copy's own code, not a lock on the Sheet. A copy of the page made before this change, a hand edit, or
another tool with edit access can still write the Sheet; those writes are adopted by hash as "outside the save path" revisions, never
silently overwritten. So it is a second line, not the boundary: the boundary is a separate owner (next section), and the save path
stays off until it is in place. Every claude.ai copy is shipped with this gate before the migration (step 3) creates the Saves tab.

Tested in `test_durable.js` (no Saves tab: writes as before; with it: a new change, a kept change sent again, and an update are each
refused before anything is sent; can't tell: nothing written; the engine route is unaffected) and rehearsed in `rehearse_saves.py`
(the claude.ai Office's write refused with no Sheets write made, then the engine route held and released). A mailbox request still
goes after the cutover, and "Range not found" (an older engine's words for a missing tab) reads as no Saves tab, so shipping the Office
before the engine can't blank its screens.

## The writer boundary: a separate owner (round 6)

The gate above is a rule in the page's own code. On its own it can't be the boundary: Google Sheets sees the engine and every
claude.ai connector, artifact and background job as the same account (the Sheet's owner), so nothing on the server can tell them apart.
**The save path stays off until the boundary below is in place.**

### What Google enforces (the facts this rests on)

From Google's documented sharing rules. They are modelled in the practice Sheet (`gas_sim.js`), and step B0 below checks them on a
throwaway Sheet before anything live changes.

- The owner of a spreadsheet can always edit every tab, protected or not. **Protecting ranges can't stop the owner's own account.**
- An editor who isn't the owner can't edit a tab whose protection doesn't name them, unless the protection only warns.
- A viewer can't edit anything.
- An Apps Script web app set to "Execute as: me" runs as the account that deployed it. The engine writes as that account, whoever
  calls it.

So the only boundary Google enforces is a second account. The account that writes records must not be the account that Claude, the
artifacts and the AI jobs sign in as.

### The options, smallest first

| Option | Stops the owner's account (and every connector) writing records? | What it costs |
|---|---|---|
| Protected ranges, Sheet owned by Chris | **No.** The owner bypasses protection (shown in the practice test) | nothing, and it doesn't work |
| **A. Separate owner, Chris an editor.** A dedicated engine account owns the Sheet. The record tabs and the journal are protected for that account alone. Chris stays an editor of everything else | **Yes**, for the 7 record tabs and the journal | one new account, one ownership transfer, 8 protections, and the engine's record writes split from its mail work (below) |
| B. Separate owner, Chris view-only, the mailbox in its own small file (the review's suggestion) | Yes, for every tab | A, plus every write Chris's account makes today to any tab (leads, to-dos, notes) moves behind the engine, and a second file |
| A Sheet copy (engine-owned master, Chris-owned mirror) | Yes | A's account change, plus a sync job and a second copy to keep right |
| A separate database | Yes | a rewrite of every reader and writer |

**A is the smallest real boundary.** Use B instead if step B0 shows an editor can get round protection by any route. Either way the founder decision is the same.

What A leaves outside the boundary, plainly:

- The non-record tabs (Leads, To do, Hub done and the rest) stay editable by Chris's account, as today. They aren't save-path records.
- The mailbox ("Save requests") stays an unprotected tab. It is the one way in for anything signed in as Chris: an appended request does
  nothing until the engine drains it under its allowlist ("What the mailbox may change"). A forged Result cell changes nothing (the
  journal is the record). Reads stay open to Chris's account, as today.

### What the engine checks itself

Two Script properties, both unset today (so nothing changes until the cutover):

- `SAVE_BOUNDARY = owner`. Before every save, decision, drain and sweep, the engine checks the boundary is really there:
  - the account it runs as owns the Sheet;
  - every record tab and the journal exist;
  - each carries a sheet protection that doesn't only warn, has no unprotected ranges and names that account as its only editor.

  Otherwise it writes nothing (no record, adoption or journal cell). The owner is told why ("Saving is closed: …"); anyone else sees
  maintenance. The mailbox is left undrained and says "Not drained", and `saveVerify_` lists the reason. An operation that already
  committed still answers that it saved. Reads and status answers go on. It can't check that the engine's account is used for nothing
  else. That part is the founder decision.
- `SAVE_OUTSIDE = hold`. A record whose saved hash doesn't match was changed by some hand other than the engine's. With a separate
  owner, the only account that can do that is the engine's own, signed in by a person. Such a record is **held**, never adopted on its
  own:
  - engine reads show that record as held, and a save on it is refused;
  - `saveSweep_` (scheduled at cutover; hold mode needs it) journals it once as waiting for a look. Connector views
    (`sheetSnapshot`) then flag it as "changed by hand outside the Office" (the Office's status line says so) rather than showing it
    as current;
  - only that record is held. The rest of its tab saves as usual, and the portals and old jobs keep running. A portal can show the
    hand-edited value meanwhile; the hand edit was made by the engine's own account, the one hand the boundary still allows;
  - Chris closes it with `resolve` (reconcile), which keeps the hand edit as its own revision.

  The engine's own older job that writes record cells directly (`ripple_`) is bracketed. What was out of place is held first. After it
  runs, a record that matched before and changed only in the fields that job writes (a listing's status; a seller's listed date,
  status, photo day and closing date) is recorded as the engine's own revision. Anything else is held.

  Hold mode compares values, so a record field holding a formula that can recalculate would read as a hand edit. `saveVerify_` (with
  hold mode set) lists every such field. They are made plain values before hold mode is turned on (a fixed `HYPERLINK` is fine).

A stale client can't get round revisions either way. Through the engine it gets a conflict. Writing the Sheet directly as Chris's
account, Google refuses it.

Tested in `test_save_path.js` (section 19) on the practice Sheet's sharing model, with fictional accounts and records:

- With the boundary set up, a direct write as Chris's account to a business field, the journal or Desk state is refused by the Sheet
  itself.
- A mailbox append as that account lands. The engine drains it: Desk state is saved and a price change is refused.
- A stale save is refused on its revision, and the stale client's direct write is refused by the Sheet.
- A hand edit as the engine's account is detected and held (read, save, sweep), then reconciled, and saves go on.
- The engine's own older job's write is recorded, not held. A price changed by hand while it ran is held.
- A hand edit holds only its record: another listing on the same tab saves, and the portals keep running.
- `saveVerify_` names a field holding a formula that can recalculate, and names a broken boundary. A worker sees only maintenance.
- Sending a committed save again after the boundary breaks still answers that it saved.
- The engine refuses to save or drain when the Sheet is owned by Chris's account, when a protection only warns, when Chris's account is
  on a protection, when a record tab is unprotected, when a protection is open to the whole domain, or when it has an unprotected
  range. In each case no record or journal cell is written, and a waiting mailbox request stays unanswered.
- Protection alone with Chris as owner lets his direct write through.
- In the view-only variant, Chris's account can write nothing, not even the mailbox.

`test_durable.js` shows that a connector view can't see a hand edit until the sweep journals it. From then on the view flags that
record. The gap is the sweep interval.

### The founder decision (Chris's, in plain words)

> Do you agree to create one new Google account that only the engine uses (never signed in to Claude, artifacts or any other app), and
> to move ownership of the business Sheet to it?

You would stay an editor and keep seeing everything. You could still edit the leads, to-dos and other working tabs. But listings,
sellers, offers, buyer deals, documents, jobs, Desk state and the save journal could then only be changed through your Office, or by
you signing in as the engine account by hand, which the engine flags and holds for you to look at. Claude, artifacts and AI jobs
signed in as you could read everything and leave requests in the mailbox, but couldn't change those records.

Two details come with it:

- **What kind of account it is.** If your account is a Google Workspace account, ownership can usually only move within the same domain,
  so the engine account would be a Workspace user there, which may cost a seat. A personal Gmail can move to another personal account.
  B0 checks which applies.
- **Who holds its password and 2-step verification.** You do. No other decision is needed for this: the mailbox option stays (b),
  desk-only, the recommended practice setting.

### Still to build before this cutover (not in this round)

- The split. Drafts, inbox and calendar must keep running as Chris (they live in his mailbox), and record writes must run as the engine
  account. So the same `Code.gs` is deployed twice:
  - the records engine (a standalone project owned by the engine account) for `type:'save'`, drain, sweep, recovery and `ripple_`;
  - Chris's existing deployment for everything else.

  In Chris's deployment, the old record writes (`listingStatus`, `photoDay`, and #9's inbox clerk) call the records engine with a
  writer key. The Office sends saves to the records engine's address.
- Script locks and the open-saves list are per project. So Chris's deployment checks the journal itself (as `sheetSnapshot` does)
  before an old reader runs, and never relies on its own lock to exclude a save.
- The 15-minute `ripple_` trigger moves to the records engine. The trigger is created by the engine account.

### Migration and rollback (each step needs Chris; nothing here has been done)

- **B0.** On a throwaway Sheet with two test accounts (no business data), check:
  - the owner bypasses protection;
  - an editor is refused on a protected tab, by every route an editor has to change a file;
  - a web app runs as its deployer;
  - ownership transfer works for Chris's account type.

  If any route lets an editor round protection, use option B.
- **B1.** Chris creates the engine account and turns on 2-step verification. It is never connected to Claude or any app.
- **B2.** Signed in as the engine account, create a standalone Apps Script project (not one bound to the Sheet), shared with no other account. Paste `Code.gs`, set its Script properties, including a new `SAVE_SECRET` that Chris types in himself.
  Deploy it as a web app that executes as the engine account. `SAVE_PATH` stays off.
- **B3.** Pause the screens. Take the fingerprint and a backup copy (cutover step 3), then run the migration.
- **B4.** Chris shares the Sheet with the engine account as editor and transfers ownership, and the engine account accepts. The Sheet
  keeps its ID, so every reader still finds it. The engine account turns off "Editors can change permissions and share" and protects the
  7 record tabs and Saves for itself alone (not "show a warning"). Save requests stays unprotected.
- **B5.** On the records engine, set `SAVE_BOUNDARY=owner` and `SAVE_OUTSIDE=hold`, then run `saveVerify_`. It must list no
  writer-boundary problem and no recalculating formula in a record field. Then `SAVE_PATH=on`. Move the triggers (`saveDrain_`, `saveSweep_`, `saveRecover_`, `ripple_`). Ship the
  Office pointing saves at the records engine (rule 19).
- **Rollback.**
  - Set `SAVE_PATH=off` on the records engine. The screens fall back to the old path, as today.
  - Transfer ownership back to Chris (he accepts) and remove the protections.
  - Delete the records engine's triggers and recreate them in Chris's project.

  Nothing is copied or moved: it is the same file throughout, so going back loses no data.

## The one-time migration (`saveMigrate_`)

It gives every existing record row an ID, revision 1, the owner's agent and a hash, in the new columns only. Changes to existing cells: none
(tested by comparing every cell). A seller or offer is linked to its listing only when **exactly one** listing has that exact address,
unit included. Two or none are left unlinked and reported. It stops before writing anything on a duplicated or malformed ID, an ID
without an agent, record IDs with their header renamed, or record columns that were moved. `{dry:true}` reports what it would do and
writes nothing.

It is resumable and checked. Each run writes a parent journal row (`migrate`) and, per tab, one row per chunk of up to 200 records
(`migrate-tab`, holding the IDs and cells it writes), each committed as soon as its IDs land (one write per chunk, record columns only).
Running it again first settles an earlier run that stopped: a chunk whose IDs are all in the tab is committed, one with none is marked
`not applied` and redone, and one that landed only partly stops the run for a look. Before reporting done, every record tab is checked:
every row with content has exactly one well-formed ID of its own, a revision and an agent; what this run wrote is exactly there with a
matching hash; and every link names an existing record of the right type and agent. If anything fails, it reports the problems and the
parent row stays `needs a look`. While any migration row is open the save path refuses every save, and only a run that checks out closes
it (it can't be waved through with `resolve`). Turning saving on afterwards is still the separate cutover step.

## Cutover, in order (each step reversible; the live ones need Chris's OK)

1. Practice: done on this branch.
2. Chris sets `SAVE_SECRET` (a long random value; never in chat or code). Deploy the engine with the save path, still off (`SAVE_PATH` unset). `type:'save'` refuses every call, the ping names no principal,
   and nothing else changes. *Needs Chris.*
3. First, the claude.ai copies must already carry the cutover gate (the ship in step 4 can come before this step: with no Saves tab and
   a ping that names no principal they behave exactly as today). Then pause the screens, run `saveFingerprint_()` and keep what it prints, then make a copy of the Sheet (File, Make a copy). Then a dry run
   of the migration on the live Sheet, read the report, then run it. Only new columns are added. *Live Sheet: needs Chris.*
4. Ship the Office and its Desk (`ship.sh`, both repos and both artifacts, rule 19). They keep the old path while the ping names no
   principal. Not before the writer boundary is in place (steps B0 to B5 above, after Chris's decision): Chris sets the Script property `SAVE_PATH` to `on`: from their next sign-in their writes go through the gate.
   *Turning it on needs Chris.* An older engine, or the switch off, keeps the old path, so the order of steps 2 and 4 can't break saving.
5. Writer keys for each AI job (stored by Chris as secrets, never in chat or code). The playbooks then save through the endpoint.
6. #7, #9 and #10 adopt the calls above on their branches, each with its own review.
7. Chris picks what the mailbox may change ((a), (b) or (c) above; (b), the recommended practice setting, until he does). Schedule `saveDrain_` (and a nightly `saveRecover_`),
   which is a trigger change. *Needs Chris.* Then the claude.ai copies use the mailbox for desk state (and, per his choice, listings)
   until they can call the engine.
8. Record tabs and the journal are already protected for the engine's account alone (B4); nothing more to protect here.

**Rollback** at any step: set `SAVE_PATH` to `off` (or redeploy the previous engine version). The screens fall back on their own when the
engine's ping has no principal. The added columns and the Saves tab are harmless to every existing reader. While the Saves tab exists
the claude.ai copies stay read only; going back to the copy (below) removes the tab, and they write the old way again.

**Going back to the copy (a verified restore).** Set `SAVE_PATH` to `off`. Copy every tab back from the copy made in step 3 (and delete
tabs the copy doesn't have, such as Saves). Clear the Script property `SAVE_OPEN_OPS`. Run `saveVerify_(<the fingerprint from step 3>)`:
it must answer `ok:true` (every tab exactly as copied, nothing open, every journal row and record checks out). If it lists problems, the
restore isn't done: don't reopen the screens. Practice test: a restore that matches the copy passes; one with a single cell different fails
and names the tab.

## Not proven yet

- Two saves at the same instant on the real Apps Script lock. Practice runs one at a time; the lock is simulated, including "busy".
- Apps Script quotas and lock wait times under load. The journal is scanned per save, so at a few thousand rows it needs an index (CacheService).
- Whether claude.ai artifacts can call the engine directly. Until then they use the mailbox, which needs the schedule in step 7.
- Google's sharing rules as the boundary relies on them (step B0), on the real service. Practice models them; it can't prove them.
- The split deployment (records engine and Chris's mail deployment) isn't built yet; see "Still to build before this cutover".
- Web Locks are missing in some browsers. There, connector-path changes are retried only when Chris taps; save-path changes are safe anyway.
