import PptxGenJS from "pptxgenjs";
import type { LaunchPlan, SegmentResult } from "./types";

/**
 * Builds the launch-plan deck from the submitted plan, in a light consulting style: an action title that states each
 * slide's takeaway, one message per slide, an executive summary up front, restrained colour with one highlight, and a
 * source and sample note on every slide. Charts are native PowerPoint charts, so they stay editable.
 *
 * The deck is generated here rather than by Flashpoint's presentation tool: that tool draws charts with library
 * defaults and ignores styling instructions, so its charts came out broken on live runs. Building it from the plan
 * also takes well under a second, which leaves the 300 s budget to the research itself.
 */

export interface DeckMeta {
  /** Home market the panel was drawn from, e.g. "United States". */
  market?: string;
  /** When the rehearsal ran. */
  date?: Date;
  /** Extra line for the title slide, e.g. the public case a sample scenario is based on. */
  sourceNote?: string;
}

const NAVY = "14365D";
const INK = "1F2937";
const MUTED = "6B7280";
const BAR = "C5CBD3";
const BAR_DARK = "7B8594";
const PANEL = "F3F5F8";
const RULE = "D1D5DB";
const FONT = "Arial";
const VW_COLORS = ["DCE1E7", "A3ADBA", "5E7590", NAVY];

const W = 13.333;
const M = 0.5;
const CONTENT_W = W - 2 * M;

/** "USD per month per company" → "/month"; "USD per 14oz pint" → " per 14oz pint"; "4-pack" → " per 4-pack". */
function unitSuffix(unit: string): string {
  const u = unit.replace(/^\s*(usd|\$)\s*/i, "").trim();
  const m = u.match(/^per\s+(month|year|week|day)\b/i);
  if (m) return `/${m[1].toLowerCase()}`;
  if (!u) return "";
  return /^per\s/i.test(u) ? ` ${u}` : ` per ${u}`;
}
const money = (v: number) => (Number.isInteger(v) ? `$${v}` : `$${v.toFixed(2)}`);
const pct = (v: number) => `${Math.round(v)}%`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const same = (a: string, b: string) => norm(a) === norm(b) || norm(a).includes(norm(b)) || norm(b).includes(norm(a));

function splitProduct(product: string): { name: string; descriptor?: string } {
  // "Name — descriptor", "Name: descriptor", "Name - descriptor" or "Name, a descriptor".
  const m = product.match(/^(.{3,60}?)(?:\s+[—–-]\s+|\s*[—–]\s*|:\s+|,\s+(?=an?\s))(.+)$/i);
  return m ? { name: m[1].trim(), descriptor: m[2].trim() } : { name: clip(product, 70) };
}

export async function buildDeck(plan: LaunchPlan, meta: DeckMeta = {}): Promise<{ base64: string; filename: string }> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${splitProduct(plan.product).name}: launch plan`;
  pptx.author = "Launch Room";
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const date = meta.date ?? new Date();
  const dateText = date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const total = plan.segments.reduce((n, s) => n + s.n, 0);
  const sample = total > 0 ? `n=${total} synthetic AI personas` : "synthetic AI-persona panel";
  const source = `Source: Launch Room rehearsal on Flashpoint, ${sample}${meta.market ? `, ${meta.market}` : ""}, ${dateText}.`;
  const segs = [...plan.segments].sort((a, b) => b.intentTop2 - a.intentTop2);
  const beach: SegmentResult | undefined = plan.segments.find((s) => same(s.name, plan.beachheadSegment)) ?? segs[0];
  const isBeach = (s: SegmentResult) => beach !== undefined && s.name === beach.name;
  const smallCells = plan.segments.filter((s) => s.n < 10);
  const smallNote = smallCells.length ? " Segment bases are small (n<10), so read gaps between segments as directional." : "";
  const headlines = [...plan.headlines].sort((a, b) => b.overallShare - a.overallShare);
  const winner = headlines[0];
  const { name: productName, descriptor } = splitProduct(plan.product);
  let page = 1;

  /** Shared chrome: tracker, action title, rule, source note and page number. */
  function slide(tracker: string, title: string, note: string) {
    const s = pptx.addSlide();
    s.background = { color: "FFFFFF" };
    s.addText(tracker.toUpperCase(), { x: M, y: 0.32, w: CONTENT_W, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: NAVY, charSpacing: 1.5, margin: 0 });
    s.addText(title, { x: M, y: 0.62, w: CONTENT_W, h: 0.92, fontFace: FONT, fontSize: 21, bold: true, color: INK, valign: "top", margin: 0, fit: "shrink" });
    s.addShape(pptx.ShapeType.line, { x: M, y: 1.6, w: CONTENT_W, h: 0, line: { color: NAVY, width: 1 } });
    s.addText(`${source} ${note}`.trim(), { x: M, y: 6.88, w: CONTENT_W - 0.8, h: 0.42, fontFace: FONT, fontSize: 8, color: MUTED, valign: "top", margin: 0, fit: "shrink" });
    s.addText(String(++page), { x: W - M - 0.6, y: 6.88, w: 0.6, h: 0.3, fontFace: FONT, fontSize: 8, color: MUTED, align: "right", margin: 0 });
    return s;
  }

  /** Grey side panel with a navy edge, for the "so what". */
  function sidePanel(s: PptxGenJS.Slide, heading: string, bullets: string[], x = 8.85, w = W - M - 8.85) {
    s.addShape(pptx.ShapeType.rect, { x, y: 1.9, w, h: 4.8, fill: { color: PANEL }, line: { color: PANEL } });
    s.addShape(pptx.ShapeType.rect, { x, y: 1.9, w: 0.06, h: 4.8, fill: { color: NAVY }, line: { color: NAVY } });
    s.addText(heading, { x: x + 0.25, y: 2.05, w: w - 0.4, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, margin: 0 });
    s.addText(
      bullets.map((b) => ({ text: b, options: { bullet: { indent: 14 }, paraSpaceAfter: 8 } })),
      { x: x + 0.25, y: 2.5, w: w - 0.45, h: 4.05, fontFace: FONT, fontSize: 12, color: INK, valign: "top", margin: 0, fit: "shrink" },
    );
  }

  function chartHeader(s: PptxGenJS.Slide, text: string, w = 8.1) {
    s.addText(text, { x: M, y: 1.85, w, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: INK, margin: 0 });
  }

  const barOpts = (extra: Partial<PptxGenJS.IChartOpts>): PptxGenJS.IChartOpts => ({
    barDir: "bar",
    barGapWidthPct: 55,
    catAxisLabelFontFace: FONT,
    catAxisLabelFontSize: 11,
    catAxisLabelColor: INK,
    catAxisLineShow: true,
    catAxisLineColor: RULE,
    catAxisMajorTickMark: "none",
    valAxisHidden: true,
    valGridLine: { style: "none" },
    valAxisMinVal: 0,
    showValue: true,
    dataLabelPosition: "outEnd",
    dataLabelFontFace: FONT,
    dataLabelFontSize: 11,
    dataLabelColor: INK,
    showLegend: false,
    ...extra,
  });

  // 1. Title
  {
    const s = pptx.addSlide();
    s.background = { color: "FFFFFF" };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.18, h: 7.5, fill: { color: NAVY }, line: { color: NAVY } });
    s.addText("LAUNCH PLAN", { x: 0.9, y: 2.05, w: 11, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, charSpacing: 2, margin: 0 });
    s.addText(productName, { x: 0.9, y: 2.45, w: 11.5, h: 1.0, fontFace: FONT, fontSize: 36, bold: true, color: INK, margin: 0, fit: "shrink" });
    if (descriptor) s.addText(descriptor, { x: 0.9, y: 3.45, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: MUTED, margin: 0, fit: "shrink" });
    s.addShape(pptx.ShapeType.line, { x: 0.9, y: 4.15, w: 4.5, h: 0, line: { color: NAVY, width: 1.5 } });
    s.addText("Market, price and message test results from a simulated pre-launch study", { x: 0.9, y: 4.3, w: 11, h: 0.4, fontFace: FONT, fontSize: 14, color: INK, margin: 0 });
    s.addText(dateText, { x: 0.9, y: 4.75, w: 11, h: 0.35, fontFace: FONT, fontSize: 12, color: MUTED, margin: 0 });
    const foot = [`Based on ${sample} run through Flashpoint. Findings are directional.`, meta.sourceNote].filter(Boolean).join(" ");
    s.addText(foot, { x: 0.9, y: 6.55, w: 11.8, h: 0.5, fontFace: FONT, fontSize: 9, color: MUTED, valign: "bottom", margin: 0, fit: "shrink" });
  }

  // 2. Executive summary
  {
    const execTitle =
      beach && winner
        ? `Launch to the ${beach.name.toLowerCase()} segment at ${money(plan.price.recommended)}${unitSuffix(plan.price.unit)}, led by headline ${winner.id}`
        : clip(plan.verdict, 140);
    const s = slide("Executive summary", execTitle, `Launch Reaction Score = 0.4 × overall top-2 box intent + 0.4 × beachhead top-2 box intent + 0.2 × beachhead's top headline share.${smallNote}`);
    const topBarrier = [...plan.barriers].sort((a, b) => b.share - a.share)[0];
    const rows: [string, string][] = [];
    if (beach) rows.push(["Who", `${beach.name}: ${pct(beach.intentTop2)} top-2 box purchase intent, against ${pct(plan.overallIntentTop2)} across the panel (n=${beach.n}).`]);
    rows.push(["Price", `${money(plan.price.recommended)} ${plan.price.unit.replace(/^usd\s*/i, "")}, inside the ${money(plan.price.acceptableLow)}–${money(plan.price.acceptableHigh)} acceptable range; optimal price ${money(plan.price.optimal)}.`]);
    if (winner) rows.push(["Message", `Headline ${winner.id}, "${clip(winner.text, 110).replace(/[.!\s]+$/, "")}", won ${pct(winner.overallShare)} of the panel.`]);
    if (topBarrier) rows.push(["Risk", `${topBarrier.theme} is the top barrier, cited by ${pct(topBarrier.share)}.`]);
    if (plan.plan[0]) rows.push(["First move", `${plan.plan[0].title}.`]);

    const top = 1.95;
    const rowH = Math.min(0.95, 4.75 / Math.max(rows.length, 1));
    rows.forEach(([k, v], i) => {
      const y = top + i * rowH;
      s.addText(k, { x: M, y, w: 1.6, h: rowH - 0.1, fontFace: FONT, fontSize: 13, bold: true, color: NAVY, valign: "top", margin: 0 });
      s.addText(v, { x: M + 1.7, y, w: 6.2, h: rowH - 0.1, fontFace: FONT, fontSize: 13, color: INK, valign: "top", margin: 0, fit: "shrink" });
      if (i < rows.length - 1) s.addShape(pptx.ShapeType.line, { x: M, y: y + rowH - 0.05, w: 7.9, h: 0, line: { color: RULE, width: 0.75 } });
    });

    const score = plan.reactionScore ?? 0;
    const band = score >= 60 ? "Strong signal: launch" : score >= 40 ? "Promising: launch with a controlled test" : "Weak signal: rework before launch";
    const x = 8.85;
    const w = W - M - x;
    s.addShape(pptx.ShapeType.rect, { x, y: 1.95, w, h: 4.7, fill: { color: PANEL }, line: { color: PANEL } });
    s.addText("Launch Reaction Score", { x: x + 0.3, y: 2.2, w: w - 0.6, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, margin: 0 });
    s.addText([
      { text: String(score), options: { fontSize: 66, bold: true, color: NAVY } },
      { text: " / 100", options: { fontSize: 20, color: MUTED } },
    ], { x: x + 0.3, y: 2.65, w: w - 0.6, h: 1.25, fontFace: FONT, margin: 0, valign: "middle" });
    s.addText(band, { x: x + 0.3, y: 3.95, w: w - 0.6, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: INK, margin: 0 });
    s.addText(
      `Blends how much the whole panel wants the product (${pct(plan.overallIntentTop2)}), how hot the beachhead is${beach ? ` (${pct(beach.intentTop2)})` : ""} and how clearly one message wins there${beach ? ` (${pct(beach.winningHeadlineShare)})` : ""}.`,
      { x: x + 0.3, y: 4.45, w: w - 0.6, h: 1.9, fontFace: FONT, fontSize: 11, color: MUTED, valign: "top", margin: 0, fit: "shrink" },
    );
  }

  // 3. Market test
  if (segs.length) {
    const next = segs.find((x) => !isBeach(x));
    const title = beach
      ? `${beach.name} is the beachhead: ${pct(beach.intentTop2)} would buy, vs ${pct(plan.overallIntentTop2)} overall`
      : `Purchase intent is ${pct(plan.overallIntentTop2)} across the panel`;
    const s = slide("Market test", title, `Top-2 box = "definitely" or "probably would buy" on a 5-point scale.${smallNote}`);
    chartHeader(s, "Top-2 box purchase intent by segment, % of respondents");
    const cats = [...segs.map((x) => `${x.name} (n=${x.n})`), `Total panel (n=${total})`];
    const vals = [...segs.map((x) => Math.round(x.intentTop2)), Math.round(plan.overallIntentTop2)];
    const colors = [...segs.map((x) => (isBeach(x) ? NAVY : BAR)), BAR_DARK];
    s.addChart(pptx.ChartType.bar, [{ name: "Top-2 box intent", labels: [...cats].reverse(), values: [...vals].reverse() }], {
      x: M, y: 2.2, w: 8.1, h: 4.55,
      ...barOpts({ chartColors: [...colors].reverse(), valAxisMaxVal: 100, dataLabelFormatCode: '0"%"', dataLabelFontBold: true }),
    });
    const bullets: string[] = [];
    if (beach && next) bullets.push(`The beachhead is ${Math.round(beach.intentTop2 - next.intentTop2)} points ahead of the next segment, ${next.name}.`);
    const weakest = segs[segs.length - 1];
    if (weakest && segs.length > 1 && weakest !== beach) bullets.push(`Weakest segment: ${weakest.name} at ${pct(weakest.intentTop2)}. Keep it out of launch targeting.`);
    if (beach) bullets.push(`Concentrate launch media on the beachhead, then widen to the next segment once repeat purchase is proven.`);
    sidePanel(s, "What it means", bullets);
  }

  // 4. Price test
  const priced = segs.filter((x) => x.wtp && [x.wtp.tooCheap, x.wtp.bargain, x.wtp.expensive, x.wtp.tooExpensive].some((v) => v > 0));
  {
    const p = plan.price;
    const vsOpt = p.recommended === p.optimal ? "at the optimal price" : `${money(Math.abs(p.recommended - p.optimal))} ${p.recommended > p.optimal ? "above" : "below"} the ${money(p.optimal)} optimal price`;
    const title = `Launch at ${money(p.recommended)}${unitSuffix(p.unit).startsWith("/") ? unitSuffix(p.unit) : ""}: inside the ${money(p.acceptableLow)}–${money(p.acceptableHigh)} acceptable range and ${vsOpt}`;
    const s = slide("Price test", title, `Van Westendorp price sensitivity, median answer per segment, ${p.unit}.${smallNote}`);
    if (priced.length) {
      chartHeader(s, `Price thresholds by segment, ${p.unit}`);
      const points: [keyof SegmentResult["wtp"], string][] = [["tooCheap", "Too cheap"], ["bargain", "Bargain"], ["expensive", "Getting expensive"], ["tooExpensive", "Too expensive"]];
      const labels = priced.map((x) => clip(x.name, 40)).reverse();
      const allInt = priced.every((x) => points.every(([k]) => Number.isInteger(x.wtp[k])));
      s.addChart(
        pptx.ChartType.bar,
        [...points].reverse().map(([k, name]) => ({ name, labels, values: priced.map((x) => x.wtp[k]).reverse() })),
        {
          x: M, y: 2.2, w: 8.1, h: 4.55,
          ...barOpts({
            chartColors: [...VW_COLORS].reverse(),
            barGapWidthPct: 45,
            dataLabelFormatCode: allInt ? '"$"0' : '"$"0.00',
            dataLabelFontSize: priced.length * 4 > 16 ? 8 : 9,
            showLegend: true,
            legendPos: "t",
            legendFontFace: FONT,
            legendFontSize: 10,
            legendColor: INK,
            valAxisMaxVal: Math.ceil(Math.max(...priced.map((x) => x.wtp.tooExpensive)) * 1.15),
          }),
        },
      );
    }
    const bullets = [
      `Acceptable range: ${money(p.acceptableLow)}–${money(p.acceptableHigh)}.`,
      `Optimal price point: ${money(p.optimal)}.`,
      `Recommended launch price: ${money(p.recommended)}.`,
    ];
    if (beach?.wtp?.expensive) bullets.push(`The beachhead starts to find it expensive at ${money(beach.wtp.expensive)}, ${beach.wtp.expensive >= p.recommended ? `leaving ${money(Math.round((beach.wtp.expensive - p.recommended) * 100) / 100)} of headroom` : "below the launch price, so lead with value"}.`);
    sidePanel(s, "What it means", bullets);
  }

  // 5. Message test
  if (winner) {
    const beachWin = beach && beach.winningHeadline === winner.id ? ` and ${pct(beach.winningHeadlineShare)} of the beachhead` : "";
    const s = slide("Message test", `Headline ${winner.id} wins with ${pct(winner.overallShare)} of the panel${beachWin}: lead the launch with it`, `Single-choice test of ${plan.headlines.length} headlines; share of respondents choosing each.${smallNote}`);
    chartHeader(s, "Preferred launch headline, % of total panel", 6.9);
    const cats = headlines.map((h) => `${h.id}: ${clip(h.text, 90)}`).reverse();
    s.addChart(pptx.ChartType.bar, [{ name: "Share of panel", labels: cats, values: headlines.map((h) => Math.round(h.overallShare)).reverse() }], {
      x: M, y: 2.2, w: 6.9, h: 4.55,
      ...barOpts({
        chartColors: headlines.map((h) => (h.id === winner.id ? NAVY : BAR)).reverse(),
        valAxisMaxVal: 100,
        dataLabelFormatCode: '0"%"',
        dataLabelFontBold: true,
        catAxisLabelFontSize: 10,
      }),
    });

    const x = 7.65;
    const w = W - M - x;
    s.addText("Top headline in each segment", { x, y: 1.85, w, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: INK, margin: 0 });
    const head = (t: string, align: "left" | "right" = "left") => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: NAVY }, align } });
    const rows = [...plan.segments]
      .sort((a, b) => b.winningHeadlineShare - a.winningHeadlineShare)
      .map((x) => {
        const o = { bold: isBeach(x), fill: { color: isBeach(x) ? "E8EDF3" : "FFFFFF" } };
        return [
          { text: `${x.name}${isBeach(x) ? " (beachhead)" : ""}`, options: o },
          { text: x.winningHeadline, options: { ...o, align: "center" as const } },
          { text: pct(x.winningHeadlineShare), options: { ...o, align: "right" as const } },
        ];
      });
    s.addTable([[head("Segment"), { ...head("Winner"), options: { ...head("Winner").options, align: "center" } }, head("Share", "right")], ...rows], {
      x, y: 2.25, w, colW: [w - 1.9, 0.9, 1.0], fontFace: FONT, fontSize: 11, color: INK,
      border: { type: "solid", pt: 0.5, color: RULE }, rowH: 0.36, margin: 0.06,
    });
    s.addText([
      { text: `Headline ${winner.id} in full: `, options: { bold: true, color: NAVY } },
      { text: `"${winner.text}"`, options: { italic: true, color: INK } },
    ], { x, y: 2.35 + 0.36 * (rows.length + 1) + 0.15, w, h: 1.3, fontFace: FONT, fontSize: 12, valign: "top", margin: 0, fit: "shrink" });
  }

  // 6. Launch plan
  {
    const barriers = [...plan.barriers].sort((a, b) => b.share - a.share).slice(0, 4);
    const top = barriers[0];
    const count = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven"][plan.plan.length] ?? String(plan.plan.length);
    const title = top
      ? `${count} moves to launch; fix ${top.theme.toLowerCase().replace(/\s*&\s*/g, " and ")} first`
      : `${count} moves to launch`;
    const s = slide("Launch plan", title, `Barrier shares are % of respondents whose open-ended answer named the theme.${smallNote}`);
    s.addText("Moves", { x: M, y: 1.85, w: 7.4, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: INK, margin: 0 });
    const moves = plan.plan.slice(0, 5);
    const rowH = 4.55 / Math.max(moves.length, 1);
    moves.forEach((m, i) => {
      const y = 2.25 + i * rowH;
      s.addShape(pptx.ShapeType.ellipse, { x: M, y: y + 0.02, w: 0.36, h: 0.36, fill: { color: NAVY }, line: { color: NAVY } });
      s.addText(String(i + 1), { x: M, y: y + 0.02, w: 0.36, h: 0.36, fontFace: FONT, fontSize: 11, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0 });
      s.addText([
        { text: m.title, options: { bold: true, fontSize: 12, color: INK, breakLine: true } },
        { text: m.detail, options: { fontSize: 10, color: MUTED } },
      ], { x: M + 0.5, y, w: 6.9, h: rowH - 0.08, fontFace: FONT, valign: "top", margin: 0, fit: "shrink" });
    });

    const x = 8.3;
    const w = W - M - x;
    s.addText("Barriers to fix", { x, y: 1.85, w, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: INK, margin: 0 });
    const bH = 4.55 / Math.max(barriers.length, 1);
    barriers.forEach((b, i) => {
      const y = 2.25 + i * bH;
      s.addShape(pptx.ShapeType.rect, { x, y, w, h: bH - 0.12, fill: { color: PANEL }, line: { color: PANEL } });
      s.addText(pct(b.share), { x: x + 0.15, y: y + 0.08, w: 0.9, h: 0.45, fontFace: FONT, fontSize: 20, bold: true, color: NAVY, margin: 0 });
      s.addText([
        { text: b.theme, options: { bold: true, fontSize: 11, color: INK, breakLine: true } },
        { text: `"${clip(b.quote, 150)}"`, options: { italic: true, fontSize: 9, color: MUTED } },
      ], { x: x + 1.05, y: y + 0.08, w: w - 1.2, h: bH - 0.28, fontFace: FONT, valign: "top", margin: 0, fit: "shrink" });
    });
  }

  // 7. Appendix: method
  {
    const s = slide("Appendix: method", `The rehearsal used ${total > 0 ? `a ${total}-persona` : "an"} synthetic panel, so treat the results as directional`, "");
    const segList = plan.segments.map((x) => `${x.name} (n=${x.n})`).join("; ");
    const items: [string, string][] = [
      ["Audience", `Census-grounded demographics for ${meta.market ?? "the home market"} from Flashpoint.`],
      ["Panel", `${total > 0 ? total : "A panel of"} AI personas across ${plan.segments.length} hypothesised segments: ${segList}.`],
      ["Survey", "Segment self-identification; 5-point purchase intent after reading the concept; current alternative; Van Westendorp price block; single-choice test of four headlines; open-ended barrier question."],
      ["Analysis", "Flashpoint analytics, crosstabbed by segment. Top-2 box = definitely or probably would buy."],
      ["Score", "Launch Reaction Score = 0.4 × overall top-2 box + 0.4 × beachhead top-2 box + 0.2 × beachhead's top headline share."],
      ["Limits", "Synthetic respondents stand in for customers and cells are small. Validate the beachhead, price and headline with a live sample before committing launch spend."],
    ];
    const rowH = 4.75 / items.length;
    items.forEach(([k, v], i) => {
      const y = 1.9 + i * rowH;
      s.addText(k, { x: M, y, w: 1.8, h: rowH - 0.08, fontFace: FONT, fontSize: 12, bold: true, color: NAVY, valign: "top", margin: 0 });
      s.addText(v, { x: M + 1.9, y, w: CONTENT_W - 1.9, h: rowH - 0.08, fontFace: FONT, fontSize: 12, color: INK, valign: "top", margin: 0, fit: "shrink" });
      if (i < items.length - 1) s.addShape(pptx.ShapeType.line, { x: M, y: y + rowH - 0.04, w: CONTENT_W, h: 0, line: { color: RULE, width: 0.75 } });
    });
  }

  const base64 = (await pptx.write({ outputType: "base64" })) as string;
  const filename = `${productName.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "")}-launch-plan.pptx`;
  return { base64, filename };
}
