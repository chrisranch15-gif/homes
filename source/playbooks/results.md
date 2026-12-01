# Results: what actually works (the Studio learns from it)

Chris, Nov 29, 2026: "Do it" (learn from Metricool's numbers, not just likes). Runs inside the weekly review's
gather step (weekly-review.md §2, "Results"), and any time Chris asks "what's working?". Also follow
`locked-rules.md` and `improve.md`.

## 1. Pull the numbers (read only)
- Metricool (Claude connector, brand "Ranch Real Estate Group"): for every post published in the last 8 weeks on
  Instagram, Facebook and Google Business Profile, get reach, impressions/views, likes, comments, **saves**, **shares**,
  link clicks, profile visits, and for Reels/films average watch time. Read only; never schedule, edit or post.
- Match each post to our set: the "Social posts" tab (Home | Event | Post id | Network | When | Status | Link) and
  `source/marketing/social/<key>-<event>.json` (its caption, hook = first line, send line if any, layout, look).
- Leads and Deal sources tabs: any lead or deal in the 14 days after a post whose source or page matches it
  (listing page, sell page, Unlisted, Buyer Pass). Count conversations, not just clicks.

## 2. Score each post (write to the Sheet tab "Post results", one row per post, update in place by Post key)
Post key | Home | Event | Network | Posted | Hook | Send line? | Format (carousel/reel/single/story/gbp) | Views | Reach | Saves |
Shares | Comments | Clicks | Leads after | Score | Note
- **Score** = saves × 3 + shares × 4 + comments × 2 + clicks + leads after × 25, per 1,000 reach (so small and big
  posts compare fairly). Write the formula's inputs, not just the score.
- **Views** (Chris, Nov 29, 2026: "we're watching the viewer numbers"; 19917's under-contract post passed about 4,000 Facebook views) are
  tracked for every post and reported on their own: the most-viewed post of the week, and each home's total views across its
  posts, which also feeds the seller portal's social numbers. Views measure reach; the Score measures what people did.
- Compare within 2026 and within the same network and format first (a Reel and a GBP update aren't rivals).

## 3. Turn it into learning (only with evidence)
- A pattern needs **at least 3 posts** before it counts (brain.md §10). Look at: question hooks vs statement hooks,
  life hooks vs spec hooks (the story check), send line vs none, Reels vs carousels, Chris on camera vs not, moment
  (listed, open house, pending, sold, fresh), weekday and time.
- Add measured facts with dates to `source/marketing/brain/evidence.md` under "What performs" (facts only).
- Write the top 3 learnings as one short block at the top of `source/marketing/social/README.md` under
  "What's working" (plain words, with the numbers): the social-posts job reads it before every new set.
- If a learning should change a rule (brain.md, the story check, posting times), propose it as a weekly-review item
  with a before/after example from a real recent post. Rules change only when Chris approves.

## 4. Tell Chris (inside the weekly review's message, phone-sized)
"What worked this week": the most-viewed post and its views, the best-scoring post and why in one line, one thing to do more of, one to stop. No charts unless
he asks. Never credit AI or "the system" in anything a client could see; this is for Chris only.

**Personal profile posts (Chris, Nov 30, 2026: "I want all these numbers, personal too").** Metricool only sees the business
page and Instagram account. Posts on Chris's personal Facebook (like the 19917 under-contract post, ~4,000 views) are
not counted until there's a way in; Chris is working on one. Until then, say in the weekly message which numbers are
missing, and never guess them.

Never: post, schedule, boost or change anything in Metricool; invent a number; compare posts with fewer than 100
reach as if they were meaningful (mark them "too small to judge").
