# Launch Room

**Rehearse your product launch before it happens.** Describe a product; an AI agent, Jay, drives the
[Flashpoint](https://flashpoint.ai) market-research platform over MCP, builds a census-grounded panel of
AI personas, and runs three tests on it:

| Test | Question | Method |
|---|---|---|
| **Market** | Which segment wants it most? | 5-pt purchase intent, top-2-box, crosstabbed by segment |
| **Price** | What will each segment pay? | Van Westendorp price-sensitivity ladder per segment |
| **Message** | Which headline wins, and where? | 4-way headline test, winner per segment |

You get a **Launch Reaction Score**, a launch plan, the barriers to fix, and a Flashpoint-generated
PowerPoint deck. Every step streams live into the UI.

## How it works

```
Browser ──NDJSON stream──▶ /api/rehearse (Next.js on Vercel, ≤300s on Hobby)
                              │
                              ├─ Jay agent loop (adaptive thinking, summarized; parallel tool calls)
                              │
                              └─ Flashpoint MCP client (Streamable HTTP)
                                   demographics ─┐
                                   tool_survey ──┤ step 1 in parallel: census grounding + survey design
                                   panel.create ─┘ step 2: AI personas
                                   panel.run + status polling ─ step 3: personas take the survey
                                   tool_survey ×3 ─ step 4 in parallel: market / price / message analytics
                                   step 5: structured launch plan → Launch Room draws the deck (pptxgenjs)
```

* The agent submits a strictly-typed `submit_launch_plan` tool call, validated with Zod, which renders the report.
* **Launch deck:** built in `src/lib/deck.ts` straight from that plan, in well under a second: a light,
  consulting-style deck with action titles, an executive summary up front, native editable charts (beachhead
  highlighted, labelled values) and a source and sample note on every slide. Flashpoint's own presentation tool drew
  charts with library defaults and ignored styling, so live decks came out with broken charts.
* **Reaction score** = 0.4 × overall intent + 0.4 × beachhead-segment intent + 0.2 × winning-headline share in the beachhead.
* **Money guard:** the agent only ever uses synthetic panels. A `confirm` sent to Flashpoint after a reply that
  carries a price quote, checkout, invoice or per-respondent cost is blocked in code, and every confirm is sent as
  "synthetic AI-persona panel only, no payment".
* **Replay mode** plays back a real live run recorded on 3 Dec 2026: Policy Pulse, 20 personas, 279 s end to end.
  Timings and numbers are as recorded. The brief was tidied from what was typed, two tool-log summaries that showed
  raw JSON were replaced with their one-line versions, and the deck was rebuilt from the run's own launch plan with
  the current deck builder (shorter product name and titles) and served from the app instead of inline.
* **Live-run sample:** the Reserve brief is based on Bain & Company's public case study
  ["A sweet new branding strategy"](https://www.bain.com/client-results/sweet-new-branding-strategy/). Launch Room is
  not affiliated with Bain; the citation shows only when that brief is in the box.
* **Save this run as a replay:** after any live run, this button downloads it in the replay format
  (`public/replays/*.json`).

## Flashpoint sign-in

Flashpoint has no API keys. Launch Room is an OAuth 2.1 MCP client (PKCE + dynamic client registration via the
MCP SDK): the visitor clicks **Connect Flashpoint**, signs in at Flashpoint, and the 24-hour token is kept in an
httpOnly cookie and only read server-side. Flashpoint only accepts loopback (or allowlisted) redirect URIs, so on a
hosted deployment the sign-in ends on an unreachable `127.0.0.1` page and the visitor pastes that address back into
Launch Room; run locally, the redirect comes straight back. Set `FLASHPOINT_HOSTED_CALLBACK=1` if Flashpoint
allowlists the deployment's own `/api/flashpoint/callback`. `FLASHPOINT_TOKEN` can optionally hold a server-wide bearer token instead.

## Run locally

```bash
npm install
cp .env.example .env.local   # ANTHROPIC_API_KEY for Live mode; Replay works without any
npm run dev
```

## Deploy

Import the repo in Vercel, set the env vars from `.env.example`, deploy. The rehearsal route is capped at 300 s,
the Hobby-plan limit; on Pro you can raise `maxDuration` in `src/app/api/rehearse/route.ts` to 800. A typical live
run is 3–4 minutes.
