// Builds public/replays/nightcap.json from the real Flashpoint run recorded on 2026-12-02.
// Every number below is what Flashpoint returned for panel 01a234a2…, survey f2708123…, run 01a234a4….
// Timestamps follow the real wall-clock durations of each Flashpoint call; the UI plays them back faster.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const product = `Nightcap — a sparkling non-alcoholic wind-down drink. Magnesium glycinate, L-theanine and tart cherry in a 12oz can, built to replace the evening glass of wine so you relax and sleep better. Launching in the US, sold in 4-packs.`;

const plan = {
  product: "Nightcap",
  verdict:
    "Launch to wellness & fitness first, priced at $9.99 a 4-pack, leading with the clinical-ingredient headline; win wine drinkers later with the ‘minus the morning after’ line.",
  overallIntentTop2: 37.5,
  beachheadSegment: "Wellness & fitness",
  segments: [
    { name: "Wellness & fitness", n: 7, intentTop2: 71, wtp: { tooCheap: 5.99, bargain: 9.99, expensive: 13.99, tooExpensive: 19.99 }, winningHeadline: "C", winningHeadlineShare: 57 },
    { name: "Sober-curious", n: 13, intentTop2: 46, wtp: { tooCheap: 6.0, bargain: 7.99, expensive: 12.99, tooExpensive: 20.0 }, winningHeadline: "C", winningHeadlineShare: 54 },
    { name: "Stressed working parents", n: 7, intentTop2: 29, wtp: { tooCheap: 4.99, bargain: 8.99, expensive: 13.99, tooExpensive: 17.99 }, winningHeadline: "A", winningHeadlineShare: 43 },
    { name: "Evening wine drinkers 45+", n: 6, intentTop2: 17, wtp: { tooCheap: 4.99, bargain: 7.99, expensive: 11.99, tooExpensive: 16.99 }, winningHeadline: "A", winningHeadlineShare: 67 },
    { name: "Poor sleepers & shift workers", n: 7, intentTop2: 14, wtp: { tooCheap: 5.99, bargain: 8.99, expensive: 12.99, tooExpensive: 17.99 }, winningHeadline: "A", winningHeadlineShare: 71 },
  ],
  headlines: [
    { id: "A", text: "Your evening glass, minus the morning after.", overallShare: 40 },
    { id: "B", text: "Wind down in one can. Sleep like you mean it.", overallShare: 15 },
    { id: "C", text: "Magnesium + L-theanine + tart cherry. Clinically-studied calm.", overallShare: 35 },
    { id: "D", text: "The new nightly ritual for people who've stopped drinking.", overallShare: 10 },
  ],
  price: { acceptableLow: 6, optimal: 9.5, acceptableHigh: 17, recommended: 9.99, unit: "4-pack" },
  barriers: [
    { theme: "Taste feels artificial or medicinal", share: 75, quote: "If it tastes too artificial or feels too much like a supplement, I probably wouldn't stick with it." },
    { theme: "Ingredient credibility & doses", share: 70, quote: "If I couldn't find solid evidence for both efficacy and safety, especially with transparent third-party testing and clear ingredient doses." },
    { theme: "Wellness-gimmick skepticism", share: 55, quote: "I'd pass if the ingredients, claims, or price felt gimmicky instead of genuinely helpful." },
  ],
  plan: [
    { title: "Beachhead: wellness & fitness", detail: "71% would buy. Launch through gyms, boutique fitness studios and recovery apps before going broad." },
    { title: "Price at $9.99 / 4-pack", detail: "Sits in the optimal zone for every segment; the acceptable range is $6–17, so hold room for a $14.99 variety pack." },
    { title: "Split the message by segment", detail: "Lead with the clinical-ingredient line (C) for wellness and sober-curious; use ‘minus the morning after’ (A) for wine drinkers and poor sleepers." },
    { title: "Put the proof on the can", detail: "Print mg doses and a third-party test seal on pack: credibility is the #2 barrier (70%)." },
    { title: "De-risk taste before scale", detail: "Taste is the #1 barrier (75%). Run sampling at studios and fix ‘medicinal’ notes before retail." },
  ],
};
const score = Math.round(0.4 * plan.overallIntentTop2 + 0.4 * 71 + 0.2 * 57);
plan.reactionScore = score;

const ev = [];
let t = 0;
const at = (ms, e) => ev.push({ t: (t = ms), e });
const think = (ms, text) => text.split(/(?<=\s)/).forEach((w, i) => ev.push({ t: ms + i * 40, e: { type: "thinking", text: w } }));

at(0, { type: "run", mode: "replay", product, startedAt: 0 });
at(10, { type: "stage", stage: "brief", state: "done" });
think(300, "A functional NA drink replacing evening wine. Likely segments: sober-curious, stressed parents, wellness-focused, poor sleepers, and habitual wine drinkers 45+. I'll ground the panel in US census data and design one survey that covers market, price and message at once. ");
at(4200, { type: "stage", stage: "audience", state: "active" });
at(4200, { type: "tool_start", id: "t1", name: "research_audience", label: "Pulling census demographics for United States", input: { location: "United States", audience: "Adults 21-65 who drink alcohol occasionally or are cutting back" } });
at(4300, { type: "stage", stage: "survey", state: "active" });
at(4300, { type: "tool_start", id: "t2", name: "build_survey", label: "Designing the 3-test survey", input: { brief: "Q1 segment · Q2 intent · Q3 replaces · Q4 Van Westendorp 4-pack · Q5 4 headlines · Q6 barriers" } });
at(19800, { type: "tool_end", id: "t1", ok: true, summary: "185.9M US adults 21–65 · median household income $75,149 · ACS 2022", ms: 15153 });
at(20000, { type: "stage", stage: "audience", state: "done" });
at(46400, { type: "tool_end", id: "t2", ok: true, summary: "Survey f2708123 · 9 questions built, surveycheck: 0 errors, 0 warnings. Awaiting publish confirmation.", ms: 42106 });
think(46800, "Survey is clean. Publishing for a synthetic panel is free, so I'll confirm it while the personas are generated. ");
at(49000, { type: "stage", stage: "panel", state: "active" });
at(49000, { type: "tool_start", id: "t3", name: "create_persona_panel", label: "Building 40 AI personas", input: { num_respondents: 40 } });
at(49100, { type: "tool_start", id: "t4", name: "build_survey", label: "Publishing survey", input: { brief: "confirm" } });
at(67300, { type: "tool_end", id: "t4", ok: true, summary: "“Launch Room: Nightcap” is live.", ms: 18214 });
at(118000, { type: "tool_end", id: "t3", ok: true, summary: "Panel 01a234a2 ready · 40 personas across 5 segments, census-grounded", ms: 69000 });
at(119000, { type: "tool_start", id: "t5", name: "run_panel", label: "Personas are taking the survey", input: { panel_id: "01a234a2-b54a-7412-a9a1-06badc9d35f0", survey_id: "f2708123-f418-48a9-a021-738468443751" } });
[0.15, 0.35, 0.6, 0.85].forEach((p, i) => at(123000 + i * 4000, { type: "tool_progress", id: "t5", message: `${Math.round(p * 40)} of 40 personas answered`, progress: p }));
at(139100, { type: "tool_end", id: "t5", ok: true, summary: "40/40 personas answered", ms: 20111 });
at(139200, { type: "stage", stage: "panel", state: "done" });
at(139200, { type: "stage", stage: "survey", state: "done" });
think(139500, "All 40 complete. Running the three analyses in parallel, each crosstabbed by segment. ");
for (const [i, test, label] of [[6, "market", "Market test: who wants it most"], [7, "price", "Price test: willingness to pay"], [8, "message", "Message test: which headline wins"]]) {
  at(141000 + i, { type: "stage", stage: test, state: "active" });
  at(141000 + i, { type: "tool_start", id: `t${i}`, name: "analyze_test", label, test, input: { test } });
}
at(166000, { type: "tool_end", id: "t6", ok: true, summary: "Wellness & fitness 71% would buy · Sober-curious 46% · overall 37.5%", ms: 25000 });
at(166050, { type: "stage", stage: "market", state: "done" });
at(171000, { type: "tool_end", id: "t8", ok: true, summary: "Clinical headline (C) wins wellness 57% & sober-curious 54%; ‘minus the morning after’ (A) wins wine 67% & poor sleepers 71%", ms: 30000 });
at(171050, { type: "stage", stage: "message", state: "done" });
at(173200, { type: "tool_end", id: "t7", ok: true, summary: "Optimal price ~$9–10 per 4-pack; acceptable $6–17 in every segment", ms: 32182 });
at(173250, { type: "stage", stage: "price", state: "done" });
think(173600, "Clear story: wellness & fitness is the beachhead, $9.99 sits in every segment's optimal zone, and the message must split by segment. Taste and proof are the barriers to fix. ");
at(178000, { type: "stage", stage: "report", state: "active" });
at(178000, { type: "tool_start", id: "t9", name: "build_deck", label: "Generating the launch deck", input: { title: "Nightcap Launch Plan" } });
at(178100, { type: "tool_start", id: "t10", name: "submit_launch_plan", label: "Writing the launch plan", input: { product: "Nightcap" } });
at(179000, { type: "plan", plan });
at(179100, { type: "tool_end", id: "t10", ok: true, summary: `Reaction score ${score}`, ms: 1000 });
// Real Flashpoint presentation output: served locally when bundled, else Flashpoint's own signed link.
const deckFile = existsSync(new URL("../public/replays/nightcap-launch-plan.pptx", import.meta.url))
  ? "/replays/nightcap-launch-plan.pptx"
  : "https://flashpoint-user-data-staging.s3.amazonaws.com/ppt-exports/01a234ae20f47223be83b22ab40bc057/nightcap-launch-plan.pptx?AWSAccessKeyId=AKIAWNGB22GGQIAFXLBD&Signature=3TcCnysRqGGI%2FHp7tzee68vU5Z0%3D&Expires=1796784956";
if (deckFile) at(178000 + 42066, { type: "deck", deck: { url: deckFile, filename: "Nightcap-Launch-Plan.pptx" } });
at(178000 + 42100, { type: "tool_end", id: "t9", ok: true, summary: "6-slide deck with editable charts ready", ms: 42066 });
at(t + 100, { type: "stage", stage: "report", state: "done" });
at(t + 200, { type: "done", ms: t + 200 });

ev.sort((a, b) => a.t - b.t);
mkdirSync(new URL("../public/replays/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/replays/nightcap.json", import.meta.url), JSON.stringify({ recordedAt: "2026-12-02T02:44:00Z", product, events: ev }));
console.log("events", ev.length, "score", score, "duration", t);
