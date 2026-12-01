# Selling the platform to other agents: what it has to beat (notes, Dec 1, 2026)

Chris, Dec 1, 2026 (CLAUDE.md rule 25): the platform must be "so well connected and so well run that these small
bugs don't come up, that agents are scratching their heads wondering why they're paying for other CRMs."
These are research notes for later, not a plan. Sources and dates inline; prices change, recheck before using.

## What agents pay for now
| Product | List price (as published) | Terms |
|---|---|---|
| Follow Up Boss (Zillow) | $69/user/mo; $499/mo for 10; $1,000/mo for 30; dialer +$39 | No contract |
| Sierra Interactive | $359.95/mo (1 user); $599.95 (5 users) | 12 months, or $500 setup monthly |
| Real Geeks | $399/mo for 2 users, $500 setup | Lead packages on 6–12 month terms |
| CINC | about $1,000/mo (Capterra; not published) | |
| Wise Agent | $49/mo, 5 people on one login | Month to month |
| Lofty, BoldTrail (kvCORE) | Quote only; Lofty charges for setup and migration | |
| Open to Close (TC) | $99–$399/mo for 1 user, +$69 per user | |
| Dotloop | $31.99/mo | |
| KW Command | KW's own platform; opened to outside developers Feb 2026 (Command Launchpad, KW Marketplace) | A possible channel |
LionDesk was shut down (Sept 2025). Sources: followupboss.com/pricing; sierrainteractive.com/pricing;
realgeeks.com/real-geeks-pricing; capterra.com/p/152829/CINC/pricing; wiseagent.com/pricing; lofty.com/pricing;
boldtrail.com/blog/kvcore-vs-boldtrail (Apr 2026); opentoclose.com/v2/pricing; capterra.com/p/136372/dotloop/pricing;
inman.com/2026/02/23/keller-williams-opens-command-platform-to-3rd-party-developers; inman.com/2025/05/16/lone-wolf-technologies-to-wind-down-popular-liondesk-crm.

## Why agents are unhappy (the opening)
- Only 46% of agents regularly use a CRM (NAR 2026 Technology Report, 1,200 agents). Brokerage-provided CRMs reach
  15–20% adoption, the best 40–50% (T3 Sixty via Real Estate News, Oct 2026; T3 owns Real Estate News).
- Brokers' main complaint: too many logins and silos; they want one interface and their own data.
- Reviews: slow support, bugs, weak mobile apps, a month to set up, surprise renewals (BoldTrail on Capterra);
  cost and notifications that don't arrive (Follow Up Boss on Capterra).
- Data trust: Follow Up Boss's Nov 15, 2025 privacy change let Zillow use "mutual customer data"; coaches told agents
  to move their contacts (HousingWire). Data ownership is now a selling point.
- Agents' barriers to AI tools: learning curve 63%, cost 59%, too many options 44%, privacy 36% (NAR 2026).

## What ours would need (first draft of the bar)
1. **Reliability first.** No missed lead, no notice that fails to arrive, no duplicate contact. Every action is
   logged where the agent can see it (already a rule). End-to-end tests before every release (rule 25).
2. **Done-for-you start.** Free import from Follow Up Boss, kvCORE, Command and CSV, with duplicates merged. Live in
   a day, not a month.
3. **One place.** Leads, deals, the TC, seller portals, listing pages and social drafts in one login: the thing
   brokers say they want.
4. **"Your data is yours" in writing.** Full export any time, no use by us or anyone else, deletion on request.
5. **Nothing sends without the agent.** Our approve-before-send rule is a trust feature agents can't get elsewhere;
   it also keeps them inside TCPA and CAN-SPAM.
6. **Nothing hard-coded to Chris** (rule 18): names, team, phone, voice, brokerage disclosure from each agent's profile.
7. **Simple pricing.** Month to month, no setup fee; per agent with team tiers is the familiar model (FUB). Brokers
   reportedly prefer pricing tied to transactions or outcomes (T3 Sixty).

## Compliance to have ready before the first sale
- Texting: prior express written consent still required (FCC one-to-one rule struck down Jan 2025, consent rule
  stands); KW paid a $40M TCPA settlement in 2023. Business texting needs A2P 10DLC registration.
- Email: CAN-SPAM (physical address, working opt-out honored within 10 business days; the sender stays liable even
  when a vendor sends).
- AI: NAR (Mar 2026) says brokerages should keep approved-tool lists and review AI content before it publishes; AI
  apps must follow MLS data licenses. California AB 723 (Jan 1, 2026) requires labels on digitally altered listing
  images and access to the originals: matters for AI film if sold outside Washington.
- SOC 2: not confirmed as a broker requirement; likely asked for in brokerage-wide deals.
Sources: mofo.com/resources/insights/250130-eleventh-circuit-vacates-fcc-s-tcpa-one-to-one-consent-rule;
manatt.com/insights/newsletters/tcpa-connect/40m-tcpa-settlement-for-real-estate-company;
ftc.gov/business-guidance/resources/CAN-SPAM-act-compliance-guide-business;
nar.realtor/news/broker-news/why-every-brokerage-needs-an-ai-use-policy;
inman.com/2026/01/23/what-you-should-know-about-californias-new-listing-photo-law;
nar.realtor/news/real-estate-news/technology/the-tech-real-estate-agents-rely-on-most-in-2026;
realestatenews.com/2026/10/05/what-do-brokers-really-want-from-tech-one-simple-interface;
housingwire.com/articles/zillow-follow-up-boss-privacy-changes.
