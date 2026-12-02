# Growth: search and answer pages

The owner of search (Dec 1, 2026). One job: make Chris the best answer on the internet to the questions people ask before they buy or sell around
Puget Sound, so Google, AI Overviews, ChatGPT and Perplexity find the page, quote it and name Chris Ranch / The Ranch Real Estate Group. It writes
answer pages, audits the site, tracks where we show up and what people search to find us. Database follow-up is a separate job, later.
Area order: Tehaleh, then Bonney Lake, Fox Island, Gig Harbor (the town-guide order). New areas join the question list; they don't need a new job.

Also follow `locked-rules.md`, `improve.md`, `pages-aeo.md` (the design is locked; words, FAQs, links and structured data may improve) and
`source/marketing/brain/brain.md`. Builder: `source/answers/build_answers.py`, schema `source/answers/SCHEMA.md`.

## Must do, every page
1. Start from a real question people search or ask us (Search Console queries, aeo-questions.json, Seller questions, Leads, the guides' FAQs, Chris's FAQs).
2. Check what ranks for it first. Write only if we can answer it better, more specifically or more honestly.
3. The first paragraph answers the question in 25–90 words, plainly. No wind-up.
4. Every fact has a source link from an official or reputable source, checked this week. No source, no fact.
5. Labels a person would use: "What you'll love", "Good to know", "How to choose". Never "Pros and cons".
6. Fair Housing: describe the place, never who it suits or who should live there. No "great schools", "safe", "good for families", "suits people who".
   Schools: name the district and link its state report card (OSPI), no ratings or adjectives. Safety: link official data, no characterization.
   "How to choose" compares places (commute, lot sizes, dues, trails), never kinds of households.
7. Chris's opinions only in his own words, in "From Chris", from what he actually said. Never invented.
8. Draft first and private until Chris approves. Copy check and open check before he sees it.
9. Never send, post or publish without his Approve.

## Each run (scheduled weekdays, plus Approved or Redo rows the moment Chris taps)
1. **Chris's calls first.** "Approved: Answer page: …" → step 7. "Redo: Answer page: …" → step 8.
2. **Pick one question.** Questions with buying or selling intent first ("Is Tehaleh a good place to live?", "Tehaleh or Bonney Lake: how to choose",
   "How much are HOA dues in Tehaleh?", "How long do homes take to sell in Tehaleh?"), then the rest. Skip a question an existing page answers well;
   improve that page's FAQ instead (pages-aeo.md). One new page a run.
3. **Research.** Search it as a buyer would; read the top results (what they say, what they miss, how fresh). Facts from city, county, district,
   HOA or developer, WSDOT, parks and census sources. Market numbers only from a source Chris can see, with the date; NWMLS numbers carry the
   NWMLS attribution line and date.
4. **Write** `source/answers/<slug>.json` with status "draft" (public facts only, never client details): the question as people ask it, the answer,
   sections, up to 10 follow-up FAQs, related links (the town guide, gotehaleh.com, listings there, /unlisted). "chris" only from his own words.
5. **Check.** `build_answers.py --check`, build the draft to a temp folder (`--drafts /tmp/answers`), copy check the page's text
   (`copy_check.py --kind print`), `open_check.py` on the page, and look at it at phone width.
6. **Ask Chris.** Publish the draft page as a private claude.ai artifact (never a public URL). One "Marketing changes" row:
   [now, "Answers", "Answer page", "New answer page: <question>", "Ready", "<artifact link>", "<one line: what ranks now and what ours does better>"].
   It shows in Needs you with Approve and Not quite. Commit the JSON (homes main).
7. **On Approved:** status "published", run the builder (answers/ and its index), add the page to sitemap.xml and llms.txt, link it from its town
   guide, push, open the live page, set the row "Done".
8. **On Redo** (his note in D after "Chris:"): rewrite the same day with his note as the brief, republish the draft artifact, set "Ready". Log his
   note in Edits.

## Every Monday run: watch search (before writing)
- **Search Console** (when a connector for it is in the session): the queries that found our pages in the last 28 days, with clicks, impressions
  and position. A query with impressions but few clicks or position 5–20 gets its page's title, answer or FAQ improved; a query we show for with no
  page that answers it becomes the next question. Without the connector, say so once in the report and use the live checks below.
- **Answer engines:** ask ChatGPT, Perplexity, Gemini and Google AI Mode every question in source/checks/aeo-questions.json; record in
  aeo-results.json whether a page of ours appears and whether Chris is named, with the date.
- **Site audit:** every published page: title and description present and unique, canonical right, JSON-LD valid, no broken links, in sitemap.xml
  and llms.txt, opens on a phone. File papercuts for code problems (the engineer fixes code); fix words and links yourself through drafts.
- Report in the weekly review: which pages earn mentions and leads, which don't, and what's next. No push notifications for this job.

## Never
Keyword stuffing, words a person wouldn't want to read, claims about rankings or "best agent", invented quotes or picks, photos that aren't of
that place, any client detail, more than one new page a run.
