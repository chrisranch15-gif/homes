# Getting found: Google, Maps and AI answers (SEO + AEO)

Deep study Dec 1, 2026. Paraphrased in our own words; sources listed at the end of each section. This file changes
as the field changes (see "How this file stays current"). Every rule here is meant to be applied by the jobs:
pages-aeo.md (pages and guides), social-posts.md (Google Business Profile posts), listing-launch.md (listing pages).

## 1. What Google itself says (the floor everything else stands on)
- There is nothing special you must do for AI Overviews or AI Mode beyond good SEO; the same fundamentals decide
  whether a page can be used as a supporting link. (Google Search Central, "AI features and your website", 2025)
- AI Overviews and AI Mode answer by running many related searches across subtopics ("query fan-out"). So one page
  that answers a topic's whole cluster of questions (cost, commute, schools, water, bridge, flood, what it's like)
  has more chances to be pulled in than a page that answers one. (same source)
- Unique, compelling, useful content made for people matters more over time than any tactic. (Google, "Optimizing
  your website for generative AI features", 2026)
- Scale: AI Overviews has over 2.5 billion monthly users and AI Mode over 1 billion (Google, June 2026). Clicks that
  come from AI Overview pages tend to be higher quality (more time on site). Search Console counts AI traffic with
  normal search traffic, and site owners now have a Search Console control over AI use of their pages.
- Spam lines we never cross: link exchanges or partner pages made for cross-linking, buying or trading links, and
  "parasite SEO" (placing our content on someone else's strong site to borrow its ranking; Google calls it site
  reputation abuse, enforced since May 2024). Mass-produced thin pages also count as spam (scaled content abuse).

Sources: developers.google.com/search/docs/appearance/ai-features; .../fundamentals/ai-optimization-guide;
blog.google "New opportunities, control and insights for website owners" (Jun 3, 2026); developers.google.com/search/docs/essentials/spam-policies.

## 2. Local search: what moves the map pack and local results
From Whitespark's 2026 Local Search Ranking Factors (47 experts scoring 187 factors, the industry's standard survey,
now including an AI-visibility score) and BrightLocal's summaries:
- **Map pack** weight, roughly: Google Business Profile 32%, reviews 20%, on-page 15%. **Local organic**: on-page 33%,
  links 24%, behavior 10%.
- Top single factors: the primary GBP category, closeness to the searcher, words in the business name. Being open at
  the time of the search and showing an address (not a hidden service area) rank surprisingly high.
- A complete GBP matters: going from an empty to a complete profile improved average rank by about 19 positions in
  Whitespark's 1.4M-profile study.
- Reviews: high rating, many written reviews, and recent ones, and the AI reads the words in them. Consumers in 2026
  expect higher ratings and more recent reviews than before; 97% read reviews; AI tools are now the third most used
  way to get local recommendations, behind Google and Facebook.
- Local signals and AI signals have effectively merged: the same inputs decide Google, Maps, ChatGPT and Perplexity.

Sources: whitespark.ca/local-search-ranking-factors (Nov 2025, updated through Q3 2026); brightlocal.com/learn/key-ranking-factors-for-local-seo;
BrightLocal Local Consumer Review Survey 2026.

## 3. How AI picks an agent to name
- Most of what AI cites about a business is **off its own website**: roughly three quarters of citations on branded
  questions come from other places (review sites, directories, press, forums). Our own site is necessary, not enough.
- Each engine leans differently: ChatGPT leans on Wikipedia-style and business directory sources, Perplexity on Reddit
  and community sources, Google AI Overviews on YouTube, Reddit and normal ranking results. Reddit is a large share of
  AI Overview citations. Most local businesses that AI names show up on only one engine.
- Real estate specifically: AI recommendations draw on Zillow reviews, Google Business Profiles and community forums;
  questions with a specialty ("waterfront agent on Fox Island", "luxury listing agent Gig Harbor") produce a named
  agent far more often than generic ones. Sales volume alone doesn't get an agent named; most established agents are
  never cited.
- 82% of people buying or selling were using AI for real estate insight by Aug 2025 (Realtor.com survey).

Sources: Housingwire "Your next client may ask ChatGPT for an agent" (2026, citing withNotable Spring 2026); Inman Aug 2026 (Local Falcon,
37,500 AI searches); Agenzy 2026 (2.28M citations); Averi 2026 citation benchmarks; Elev8 2026 (Omniscient Digital via SEJ).

## 4. Our rules (what the jobs do because of this)
1. **Own the specialty, not the city.** Every page and profile says plainly what Chris is: Fox Island and Gig Harbor
   waterfront and luxury, Tehaleh, the listing agent who lives here. Specific beats general for AI naming.
2. **One page answers a whole cluster.** Town guides and listing pages answer the fan-out: what it's like, commute,
   schools, water and sewer, power, the bridge, flood and bulkhead questions, prices, how long homes take to sell.
   Every fact sourced (rule 7). Never thin pages at scale.
3. **Google Business Profile is the front door.** Right primary category (real estate agent), every field complete,
   real photos, weekly posts (social-posts.md makes them), questions answered, open hours true. Ask every happy client
   for a review in their own words, naming the town if it's natural; never scripted, never paid, never filtered.
4. **Be where AI reads.** Zillow and Google reviews, a complete Homes.com/Realtor.com profile, local press and
   community sites (foxislandwa.net, Gig Harbor Now), YouTube walk-throughs. Real participation only; never posing as
   a neighbor on Reddit or Nextdoor.
5. **Structured data and llms.txt stay accurate** (pages-aeo.md); they help machines read us, they don't replace content.
6. **Measure it ourselves, weekly.** Ask ChatGPT, Perplexity, Gemini and Google AI Mode our target questions and record
   who is named (checks/aeo-questions.json, aeo-results.json). Watch Search Console once it's connected.
7. **Never:** link exchanges, bought links, parasite SEO, keyword stuffing, fake reviews, review gating, AI-spun pages.

## Weekly scan log (newest first)
- **Dec 15, 2026.** Nothing changed a rule. Google ran a December 2026 spam update (Dec 8, done in about a day; no
  policy changes, not link spam); the December core update is still pre-announced, not yet rolling out. AI Mode now
  shows a website card with sitelinks for name searches (Dec 4): one more reason our site title and sitelinks stay clean.
  Google Business Profile: owners can now switch off individual booking partners (Dec 7 bulletin); no rule change for
  agents. OpenAI launched ChatGPT for Real Estate (week of Dec 10: Follow Up Boss, Lofty, BoldTrail, Cloze, Canva,
  Docusign plugins); it is a tools bundle, not a listing-visibility change. No NWMLS rule or form change or Instagram
  rule change since Dec 2 turned up. Sources: seroundtable.com/google-december-2026-spam-update-42709.html;
  seroundtable.com/google-ai-mode-navigational-site-feature-42688.html;
  ppc.land/google-hands-local-businesses-the-off-switch-for-their-booking-partners/;
  realestatenews.com/2026/12/10/chatgpt-for-real-estate-launches-with-popular-agent-tools. AI-visibility measure not
  run this week (no browser in the scheduled run).
- **Dec 8, 2026.** Instagram now holds back unlabeled realistic AI images and video from recommendations (Dec 2);
  repeat offenders lose recommendations for the whole profile. Our Runway films count: platforms.md updated, weekly
  review item added. Google's December 2026 core update is still pre-announced, not yet rolling out (SEJ, Dec 8).
  No new NWMLS rule or form change or Google Business Profile rule change turned up in this week's search. Sources: creators.instagram.com/blog/evolving-our-approach-to-labeling-ai-generated-content;
  searchenginejournal.com/google-december-2026-core-update/. AI-visibility measure not run this week (no browser in
  the scheduled run; last week's web-search proxy stands as the baseline).
- **Dec 1, 2026.** Google pre-announced a December 2026 core update (Search Status Dashboard, Nov 24) aimed at longer,
  more complex questions and personal results: deep guides that answer a place's full cluster of questions fit it
  (rule 2); expect ranking swings in December. The November core update (from Nov 10) is reported finished. Search
  Console's generative AI report is getting click data (Search Engine Roundtable, Nov 29) and Google published tips
  for it (docs changelog, Dec 1): once Search Console is connected, read that report monthly. Nothing changed for
  social, ads or Washington rules. Sources: status.search.google.com; developers.google.com/search/updates;
  seroundtable.com/google-search-console-to-add-click-data-for-generative-al-features-report-42639.html.
- First AI-visibility baseline (web-search proxy, not the engines): named once in 18 questions, 0 of 8 on Fox Island.
  See checks/aeo-results.json.

## How this file stays current
See playbooks/researcher.md "Research cadence". Weekly scan of the sources above for changes; a monthly deep dive;
every rule re-checked each quarter; our own weekly AI-visibility numbers decide what we keep.
