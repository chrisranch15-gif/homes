# Answer page JSON (source/answers/<slug>.json)

Built by `build_answers.py` into `answers/<slug>.html` (published) or `drafts/answers/<slug>.html` (status "draft", noindex).
Playbook: `source/playbooks/growth-answers.md`. Example: `tests/fixture.json` (the builder's test; never published).

```json
{
  "slug": "is-tehaleh-a-good-place-to-live",
  "status": "draft",                          // "draft" until Chris approves; then "published"
  "checked": "2026-12-01",                    // the day the sources were checked
  "place": "Tehaleh",
  "question": "Is Tehaleh a good place to live?",   // as people ask it
  "answer": "25-90 words that answer it directly.", // the quotable first paragraph
  "answer_sources": ["dev"],                  // optional source keys shown after the answer
  "sources": { "dev": ["Publisher · Page title", "https://..."] },   // every key used must exist
  "sections": [ { "title": "What you'll love", "intro": "optional", "items": [["Heading", "Text", "srcKey or empty"]] },
                { "title": "Good to know", "items": [] }, { "title": "How to choose", "items": [] } ],
  "chris": "optional: Chris's own words, only what he actually said",
  "faq": [["Question?", "Answer.", "srcKey"]],   // 1-10
  "related": [["Tehaleh guide", "https://gotehaleh.com/"]]
}
```
