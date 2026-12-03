# One save path

Status: built and tested in practice on branch `claude/durable-saves` (PR #2). It is not deployed, no live Sheet has its columns, and no
schedule calls it. It is also **off** until the Script property `SAVE_PATH` is `on`: while it is off the endpoint refuses every call and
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
| A receipt for every write | The **Saves** tab is the journal, with one row per operation: op, when, agent, actor, verified by, kind, state, receipt, request hash, note and plan. The receipt lists the operation, each record ID and its new revision, the actor and the time. |
| A save that stops half way is finished or undone | The journal row is written first, as the **intent**. It holds every part's before and after image. Then each record is written, then the operation is marked **committed**. `saveRecover_` runs before every save and lease. It finishes an operation when every part has either landed or is exactly as it was. Otherwise it undoes the parts that landed, each as a new revision holding the old content, keeps the other change, and marks the operation `rolled back · needs a look`. Running recovery again changes nothing. A journal row recovery can't handle never blocks other saves: it is tried again on the next pass, and after 3 failed tries it is marked `needs a look`. Each journal plan cell starts with `~`, so a slice of it is never read as a formula. |
| Multi-tab changes move together | One operation can hold up to 12 parts, for example offer + listing + seller + buyer deal. The receipt covers all of them. |
| Agents are kept apart | Each record carries its Agent. Another agent's record reads as "no such record". Operations, links and status lookups are scoped to the agent the same way. |
| Only what changed is written | A record save writes the cells it changes and the record columns. Every other cell in the row, a formula included, is written back as it was (a formula stays a formula). An undone cell range puts its formulas back too. Old-style cell writes keep numbers as numbers and never run a formula or a leading "+" (stored as text). A tab with no empty rows left gets its rows added first. |
| Today's readers keep working | `Record ID, Revision, Agent, Saved hash, Links` go in columns added to the **right** of each tab, after any data already there. Every reader that counts columns from the left reads the same cells as before. |

Tests: `source/apps-script/test_save_path.js` (109 checks) runs the real `Code.gs` on a practice Sheet. It stops a four-tab transition
after **each** of its 13 writes, and checks that the transition ends applied exactly once. It also stops recovery itself part way.
`source/app/test_durable.js` (58 checks) drives the client against the same engine. `source/practice/rehearse_saves.py` runs it in the
real Office in a browser.

## The API

One web-app call: `POST {type:'save', key, action, ...}`.

| action | Request | Answer |
|---|---|---|
| `whoami` | — | `{ok, principal:'chris:office', agent, actor}` |
| `save` | `{op, steps:[…], requires?:[…], fence?:{job, generation}, label?}` | `{ok:true, receipt, records}` or `{ok:false, conflict:true, current:[…]}` or `{ok:false, stale:true}` or `{ok:false, busy:true}` or `{ok:false, unknown:true}` (send the same `op` again) or `{ok:false, reason}` |
| `read` | `{entity, id?}` | `{ok, records:[{entity, id, revision, revId:'L-…@3', fields, links, drift}]}`. Reads never write. A key reads only the record types it may save. |
| `status` | `{op}` | `{known, state, receipt}`. For a device that lost the answer. |
| `lease` | `{op, listing:'L-…', kind, holder, minutes}` | `{ok, job:'J-…', generation, receipt}` |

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
| `deskState` | Desk state | `K-` | `{listing, body}`. **One per listing:** a new one must link its listing, and a second create for that listing is a conflict that returns the first (so two devices never make two). It can't be moved to another listing. The body is split on code points (never half an emoji) into up to 4 cells of one row, written in one write with its part count and checksum. A read with a missing part, an extra part or a checksum mismatch reports `corrupt` and returns no body. |

**ID scheme.** The prefix letter, a hyphen, then 20 lowercase hex characters taken from a server UUID (`L-3f9a0c…`). The server makes
the ID, checks it against the tab and against every ID the journal has ever recorded, and never changes it. Editing a row or moving it
leaves its ID where it is. A copied row (duplicate ID) is refused until someone fixes it. Hex characters can't spell the status words
today's readers look for ("closed", "pending", "cancel"), so the new columns can't be mistaken for a status.

## Writers that can only reach the Sheet: the mailbox

The claude.ai copies of the Office and the Desk, and AI jobs that use the Sheets connector, can't call the engine directly today. They
append one row to **Save requests**: `[when, op, from, JSON {steps, requires, fence}, '']`. A request longer than one cell (the Desk's
state) continues in the cells after Result, each starting with `~` so no slice is read as a formula. Each drain stamps `Drained <time>` in
F1 (at most every 10 minutes); the claude.ai Desk uses the mailbox only while that stamp is under 2 hours old, so nothing looks connected
before the drain is actually scheduled. `saveDrain_()` applies it under the same lock
and journal, and writes the result into the row's last cell. Appending the same op twice is harmless. The sender is **unverified**
(anyone with edit access to the Sheet), and the receipt says so. So the mailbox accepts only record types marked `mailbox` (listing,
deskState). Offers, deals, documents and sellers need a verified key. `saveDrain_` isn't on any schedule yet (see the cutover).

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

**#7 One Desk on every device (`claude/desk-state`).** Built on that branch (`src/deskstate.js` v2, `test_deskstate.js`, `source/practice/rehearse_desk.py`):
the Desk finds its listing by the Listings row whose Desk link is this Desk (exactly one, never by street name), keeps the revision its
state came from per open tab, sends at most one Desk save per device at a time, and on a conflict backs up, confirms, opens the newer one
and offers "Restore mine". The claude.ai copy reads the Sheet with the engine's own part and checksum checks and saves through the mailbox
(`Durable.signIn({mailbox})`) only once the Save requests tab exists. The steps it follows:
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
2. Each preview run starts with `lease {listing, kind:'preview'}` and gets a `generation` from the server. Retry and relink lease again,
   so the generation goes up and every older run is fenced out from that moment.
3. Every write of the run (the gallery link on the listing, the job's `done` and its output) is one `save` with
   `fence:{job, generation}`. A late result from an older run, or a second write after `done`, gets `stale` and writes nothing. Pin the
   approved manifest (Drive file IDs and versions) in the job's `output`, and require it before publishing.

## The one-time migration (`saveMigrate_`)

It gives every existing record row an ID, revision 1, the owner's agent and a hash, in the new columns only. Changes to existing cells: none
(tested by comparing every cell). A seller or offer is linked to its listing only when **exactly one** listing has that exact address,
unit included. Two or none are left unlinked and reported. It stops before writing anything on a duplicated or malformed ID, an ID
without an agent, record IDs with their header renamed, or record columns that were moved. `{dry:true}` reports what it would do and
writes nothing. A run that stops part way is finished by running it again.

## Cutover, in order (each step reversible; the live ones need Chris's OK)

1. Practice: done on this branch.
2. Deploy the engine with the save path, still off (`SAVE_PATH` unset). `type:'save'` refuses every call, the ping names no principal,
   and nothing else changes. *Needs Chris.*
3. Dry run of the migration on the live Sheet, read the report, then run it. Only new columns are added. *Live Sheet: needs Chris.*
4. Ship the Office and its Desk (`ship.sh`, both repos and both artifacts, rule 19). They keep the old path while the ping names no
   principal. Then Chris sets the Script property `SAVE_PATH` to `on`: from their next sign-in their writes go through the gate.
   *Turning it on needs Chris.* An older engine, or the switch off, keeps the old path, so the order of steps 2 and 4 can't break saving.
5. Writer keys for each AI job (stored by Chris as secrets, never in chat or code). The playbooks then save through the endpoint.
6. #7, #9 and #10 adopt the calls above on their branches, each with its own review.
7. Schedule `saveDrain_` (and a nightly `saveRecover_`), which is a trigger change. *Needs Chris.* Then the claude.ai copies use the mailbox for
   desk state and listings until they can call the engine.
8. When every writer has moved, protect the record columns in the Sheet so hand edits can't change IDs.

**Rollback** at any step: set `SAVE_PATH` to anything but `on` (or redeploy the previous engine version). The screens fall back on their
own when the engine's ping has no principal. The added columns and the Saves tab are harmless to every existing reader.

## Not proven yet

- Two saves at the same instant on the real Apps Script lock. Practice runs one at a time; the lock is simulated, including "busy".
- Apps Script quotas and lock wait times under load. The journal is scanned per save, so at a few thousand rows it needs an index (CacheService).
- Whether claude.ai artifacts can call the engine directly. Until then they use the mailbox, which needs the schedule in step 7.
- Web Locks are missing in some browsers. There, connector-path changes are retried only when Chris taps; save-path changes are safe anyway.
