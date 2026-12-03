// Generates every SVG in ../assets, in a dark and a light version.
// Run: cd scripts && npm i && npm run build
// Fonts: Geist and Geist Mono (SIL OFL), subset per file and embedded,
// because an SVG shown through <img> cannot load web fonts from a URL.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as fontkit from "fontkit";
import subsetFont from "subset-font";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "assets");
fs.mkdirSync(out, { recursive: true });
const FONT = {
  sans: { file: path.join(here, "fonts/geist.woff2"), family: "ZR Sans", fallback: "'Segoe UI', Helvetica, Arial, sans-serif" },
  mono: { file: path.join(here, "fonts/geist-mono.woff2"), family: "ZR Mono", fallback: "Consolas, Menlo, monospace" },
};
for (const f of Object.values(FONT)) {
  f.buf = fs.readFileSync(f.file);
  f.font = fontkit.create(f.buf);
  f.cache = new Map();
}

// Colours from the portfolio's design tokens (zahidrahman.work).
const THEMES = {
  dark: {
    bg: "#000000", surface: "#111111", line: "#2e2e2e", grid: "#262626",
    fg: "#ededed", muted: "#b8b8b8", subtle: "#8f8f8f",
    accent: "#ff540a", accentText: "#ff7733", ok: "#30cf85",
  },
  light: {
    bg: "#f8f8f6", surface: "#ffffff", line: "#dbd9d6", grid: "#e4e2de",
    fg: "#171717", muted: "#4d4d4d", subtle: "#6b6b6b",
    accent: "#ff540a", accentText: "#b33905", ok: "#1f8455",
  },
};

const W = 960;
const PAD = 40;

// ---------- text ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function measure(text, { size = 16, weight = 400, mono = false, ls = 0 } = {}) {
  const f = FONT[mono ? "mono" : "sans"];
  let v = f.cache.get(weight);
  if (!v) { v = f.font.getVariation({ wght: weight }); f.cache.set(weight, v); }
  return (v.layout(text).advanceWidth / v.unitsPerEm) * size + ls * size * text.length;
}

function wrap(text, maxWidth, opts) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, opts) > maxWidth) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// One document's text, so each file embeds only the glyphs it uses.
class Doc {
  constructor() { this.used = { sans: new Set(), mono: new Set() }; }
  note(text, mono) { for (const ch of text) this.used[mono ? "mono" : "sans"].add(ch); }
  // parts: a string, or [[text, fill], ...] for mixed colour runs
  text(parts, { x, y, size = 16, weight = 400, mono = false, fill, anchor = "start", ls = 0, upper = false, cls = "", style = "" }) {
    const runs = typeof parts === "string" ? [[parts, fill]] : parts;
    const body = runs.map(([t, c]) => {
      const s = upper ? t.toUpperCase() : t;
      this.note(s, mono);
      return c && c !== fill ? `<tspan fill="${c}">${esc(s)}</tspan>` : esc(s);
    }).join("");
    const fam = mono ? "m" : "s";
    const attrs = [
      `x="${r(x)}"`, `y="${r(y)}"`, `class="${fam}${cls ? " " + cls : ""}"`,
      `font-size="${size}"`, weight !== 400 ? `font-weight="${weight}"` : "",
      `fill="${fill}"`, anchor !== "start" ? `text-anchor="${anchor}"` : "",
      ls ? `letter-spacing="${r(ls * size)}"` : "", style ? `style="${style}"` : "",
    ].filter(Boolean).join(" ");
    return `<text ${attrs}>${body}</text>`;
  }
}

const r = (n) => Math.round(n * 100) / 100;

async function fontFaces(doc) {
  const css = [];
  for (const key of ["sans", "mono"]) {
    const chars = [...doc.used[key]].join("");
    if (!chars) continue;
    const f = FONT[key];
    const sub = await subsetFont(f.buf, chars + " ", { targetFormat: "woff2" });
    css.push(`@font-face{font-family:'${f.family}';src:url(data:font/woff2;base64,${sub.toString("base64")}) format('woff2');font-weight:100 900}`);
  }
  css.push(`.s{font-family:'${FONT.sans.family}',${FONT.sans.fallback}}`);
  css.push(`.m{font-family:'${FONT.mono.family}',${FONT.mono.fallback}}`);
  return css.join("");
}

const MOTION = `
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes ping{0%{transform:scale(1);opacity:.55}80%,100%{transform:scale(2.6);opacity:0}}
.rise{animation:rise .8s cubic-bezier(.22,1,.36,1) both}
.fade{animation:fade 1s ease both}
.grow{transform-box:fill-box;transform-origin:left center;animation:grow 1.1s cubic-bezier(.22,1,.36,1) both}
.blink{animation:blink 1.1s steps(1) infinite}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2s cubic-bezier(0,0,.2,1) infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

const delay = (s) => `animation-delay:${s}s`;

async function emit(name, height, draw, { card = true } = {}) {
  for (const [mode, t] of Object.entries(THEMES)) {
    const doc = new Doc();
    const body = draw(doc, t);
    const frame = card
      ? `<rect x=".5" y=".5" width="${W - 1}" height="${height - 1}" rx="16" fill="${t.bg}" stroke="${t.line}"/>`
      : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" fill="none">` +
      `<style>${await fontFaces(doc)}${MOTION}</style>${frame}${body}</svg>`;
    fs.writeFileSync(path.join(out, `${name}-${mode}.svg`), svg);
  }
}

// Shared pieces
const hairline = (t, x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${t.line}"/>`;
const statusDot = (t, cx, cy) =>
  `<circle cx="${cx}" cy="${cy}" r="4" fill="${t.ok}" class="ping"/><circle cx="${cx}" cy="${cy}" r="4" fill="${t.ok}"/>`;

// ---------- content ----------
const SITE = "zahidrahman.work";

const METRICS = [
  ["2.5M", "+", "users on platforms I've built for"],
  ["$32M", "+", "trading volume through Rain"],
  ["16", "+", "airline APIs in one booking engine"],
  ["40", "+", "projects across fintech, SaaS, travel and Web3"],
];

export const WORK = [
  { slug: "rain", name: "Rain", kind: "Real-time trading · Web3", url: "https://rain.trade", domain: "rain.trade",
    outcome: "Trading app on Arbitrum with live prices, order books and one-tap trades. Prices stream over WebSockets and only changed rows re-render.",
    metric: ["$32M+", "trading volume"], tags: ["Next.js", "WebSockets", "ERC-4337"] },
  { slug: "gems", name: "gems.vip", kind: "Token launchpad · Web3 at scale", url: "https://gems.vip", domain: "gems.vip",
    outcome: "Wallet-gated presales, whitelists and vesting dashboards. What each visitor can do depends on their wallet and the sale's phase.",
    metric: ["2.5M+", "platform users"], tags: ["Next.js", "wagmi", "TanStack Query"] },
  { slug: "rain-resolution", name: "Rain Resolution Center", kind: "AI-assisted market resolution", url: "https://resolution.rain.one", domain: "resolution.rain.one",
    outcome: "Propose outcomes, raise disputes and file appeals on Rain markets, for AI-resolved and manually resolved markets alike.",
    metric: ["53K+", "on-chain txns on Rain"], tags: ["Next.js", "wagmi", "Arbitrum"] },
  { slug: "travel", name: "Travel Booking Engine", kind: "Travel tech · API aggregation", url: `https://www.${SITE}`, domain: SITE,
    outcome: "One search-to-ticket flow over Amadeus, Sabre and NDC carriers, with failover and fare caching. Search on slow networks went from minutes to seconds.",
    metric: ["16+", "airline APIs unified"], tags: ["React", "TypeScript", "REST APIs"] },
  { slug: "job-mission", name: "Job Mission", kind: "Full-stack SaaS · Built solo", url: "https://job-mission-frontend.vercel.app", domain: "live app",
    outcome: "Job-application tracker: applications are captured from Gmail, added to a pipeline and followed up automatically. Designed, built and run end to end.",
    metric: ["Solo", "product, design, code"], tags: ["Next.js", "Node.js", "MongoDB"] },
  { slug: "deeplawn", name: "DeepLawn", kind: "B2B SaaS · Embeddable widget", url: "https://deeplawn.com", domain: "deeplawn.com",
    outcome: "An address goes in; a satellite-measured lawn price and a Stripe payment come out. Embedded on lawn care sites across the US and Canada.",
    metric: ["Stripe", "payments in a widget"], tags: ["React", "Google Maps API", "Stripe"] },
];

const STACK = [
  ["Frontend", ["React", "Next.js", "TypeScript", "Tailwind CSS", "TanStack Query", "Redux Toolkit", "Framer Motion"]],
  ["Backend", ["Node.js", "Express", "GraphQL", "MongoDB", "PostgreSQL", "Redis", "WebSockets"]],
  ["Web3 integration", ["wagmi", "viem", "ethers.js", "WalletConnect", "ERC-4337 wallets", "Arbitrum"]],
  ["AI & product", ["LLM APIs", "AI agents", "MCP", "Stripe", "Twilio", "Google Maps API"]],
];

const JOBS = [
  { company: "Quecko Inc.", role: "Software Engineer", note: "Web3 trading and launchpads", start: "2023-11", end: "2026-09", period: "Nov 2023 – Sep 2026" },
  { company: "S&H Installment", role: "Full Stack Engineer", note: "Remote, part time · Bahrain", start: "2023-03", end: "2023-08", period: "Mar – Aug 2023" },
  { company: "Bukhari Travels", role: "Software Engineer", note: "Airline aggregation", start: "2022-08", end: "2023-11", period: "Aug 2022 – Nov 2023" },
  { company: "Samsoft Technologies", role: "Software Engineer", note: "B2B SaaS widgets", start: "2021-08", end: "2022-07", period: "Aug 2021 – Jul 2022" },
];

// ---------- assets ----------

await emit("hero", 440, (d, t) => {
  const parts = [];
  // dotted grid, fading in from the right
  parts.push(`<defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${t.grid}"/></pattern>` +
    `<linearGradient id="fadeg" x1="0" x2="1"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>` +
    `<mask id="fadem"><rect width="${W}" height="440" fill="url(#fadeg)"/></mask></defs>`);
  parts.push(`<rect x="1" y="1" width="${W - 2}" height="438" rx="16" fill="url(#dots)" mask="url(#fadem)" class="fade"/>`);

  parts.push(`<rect x="${PAD}" y="45" width="8" height="8" fill="${t.accent}"/>`);
  parts.push(d.text("Zahid Rahman", { x: PAD + 18, y: 54, size: 14, mono: true, fill: t.fg, ls: 0.08, upper: true }));
  parts.push(d.text("Islamabad, PK · UTC+5", { x: W - PAD, y: 54, size: 14, mono: true, fill: t.subtle, ls: 0.08, upper: true, anchor: "end" }));

  // status pill
  const label = "Open to roles · Islamabad or remote";
  const pw = measure(label, { size: 14, mono: true }) + 52;
  parts.push(`<g class="rise" style="${delay(0.05)}"><rect x="${PAD + .5}" y="86.5" width="${r(pw)}" height="33" rx="16.5" fill="${t.surface}" stroke="${t.line}"/>` +
    statusDot(t, PAD + 20, 103) + d.text(label, { x: PAD + 36, y: 108, size: 14, mono: true, fill: t.muted }) + `</g>`);

  // headline
  const H = { size: 52, weight: 600, ls: -0.03 };
  const l1 = "Senior full stack engineer";
  parts.push(`<g class="rise" style="${delay(0.15)}">` + d.text([[l1, t.fg], [".", t.accent]], { x: PAD - 2, y: 200, fill: t.fg, ...H }) + `</g>`);
  parts.push(`<g class="rise" style="${delay(0.25)}">` + d.text("Real-time and Web3 products", { x: PAD - 2, y: 260, fill: t.subtle, ...H }) + `</g>`);
  const l3 = "for platforms with 2.5M+ users";
  parts.push(`<g class="rise" style="${delay(0.35)}">` + d.text([["for platforms with ", t.subtle], ["2.5M+", t.fg], [" users", t.subtle]], { x: PAD - 2, y: 320, fill: t.subtle, ...H }) +
    `<rect x="${r(PAD + 4 + measure(l3, H))}" y="282" width="5" height="46" fill="${t.accent}" class="blink"/></g>`);

  parts.push(hairline(t, PAD, 364.5, W - PAD, 364.5));
  parts.push(d.text("5+ years · React · Next.js · TypeScript · Node.js", { x: PAD, y: 403, size: 14, mono: true, fill: t.muted, ls: 0.02 }));
  parts.push(d.text([[SITE, t.fg], ["  ↗", t.accentText]], { x: W - PAD, y: 403, size: 14, mono: true, fill: t.fg, anchor: "end" }));
  return parts.join("");
});

await emit("metrics", 196, (d, t) => {
  const parts = [];
  const cw = W / METRICS.length;
  METRICS.forEach(([num, suf, label], i) => {
    const x = i * cw + 32;
    if (i) parts.push(hairline(t, i * cw + .5, 32, i * cw + .5, 164));
    const lines = wrap(label, cw - 64, { size: 15 });
    parts.push(`<g class="rise" style="${delay(0.08 * i)}">` +
      d.text([[num, t.fg], [suf, t.accent]], { x: x - 2, y: 92, size: 46, weight: 600, ls: -0.03, fill: t.fg }) +
      lines.map((ln, j) => d.text(ln, { x, y: 128 + j * 21, size: 15, fill: t.muted })).join("") + `</g>`);
  });
  return parts.join("");
});

const SECTIONS = [
  ["01", "Selected work", "Live products, in production"],
  ["02", "Stack", "Grouped by the layer it serves"],
  ["03", "Experience", "2021 — today"],
  ["04", "Now", "December 2026"],
];
for (const [n, title, hint] of SECTIONS) {
  await emit(`section-${title.toLowerCase().replace(/\W+/g, "-")}`, 72, (d, t) => {
    const nx = 2;
    const tx = nx + measure(n, { size: 14, mono: true }) + 14;
    const tw = measure(title, { size: 26, weight: 600, ls: -0.02 });
    const hw = measure(hint, { size: 13, mono: true, ls: 0.06 }) ;
    return d.text(n, { x: nx, y: 48, size: 14, mono: true, fill: t.accentText }) +
      d.text(title, { x: tx, y: 49, size: 26, weight: 600, ls: -0.02, fill: t.fg }) +
      `<line x1="${r(tx + tw + 20)}" y1="40.5" x2="${r(W - hw - 22)}" y2="40.5" stroke="${t.line}" class="grow"/>` +
      d.text(hint, { x: W - 2, y: 45, size: 13, mono: true, fill: t.subtle, anchor: "end", ls: 0.06, upper: true });
  }, { card: false });
}

for (const [i, w] of WORK.entries()) {
  await emit(`work-${w.slug}`, 172, (d, t) => {
    const parts = [];
    const idx = String(i + 1).padStart(2, "0");
    parts.push(d.text(idx, { x: 32, y: 52, size: 14, mono: true, fill: t.accentText }));
    parts.push(d.text(w.name, { x: 72, y: 54, size: 28, weight: 600, ls: -0.02, fill: t.fg }));
    parts.push(d.text(w.kind, { x: 72, y: 82, size: 13, mono: true, fill: t.subtle, ls: 0.05, upper: true }));
    parts.push(d.text(w.tags.join("  /  "), { x: 72, y: 140, size: 13, mono: true, fill: t.muted }));

    const ox = 400, ow = 330;
    wrap(w.outcome, ow, { size: 15.5 }).slice(0, 4).forEach((ln, j) =>
      parts.push(d.text(ln, { x: ox, y: 50 + j * 23, size: 15.5, fill: t.muted })));

    const rx = W - 32;
    parts.push(hairline(t, rx - 160 - 20.5, 32, rx - 160 - 20.5, 144).replace("<line", `<line class="fade"`));
    parts.push(d.text(w.metric[0], { x: rx, y: 62, size: 30, weight: 600, ls: -0.02, fill: t.fg, anchor: "end" }));
    wrap(w.metric[1], 160, { size: 12, mono: true }).forEach((ln, j) =>
      parts.push(d.text(ln, { x: rx, y: 86 + j * 17, size: 12, mono: true, fill: t.subtle, anchor: "end", upper: true, ls: 0.04 })));
    parts.push(d.text([[w.domain, t.fg], [" ↗", t.accentText]], { x: rx, y: 140, size: 13, mono: true, fill: t.fg, anchor: "end" }));
    return parts.join("");
  });
}

await emit("stack", 340, (d, t) => {
  const parts = [];
  const cw = (W - 64) / STACK.length;
  STACK.forEach(([group, items], i) => {
    const x = 32 + i * cw;
    parts.push(`<g class="rise" style="${delay(0.08 * i)}">`);
    parts.push(d.text(String(i + 1).padStart(2, "0"), { x, y: 56, size: 13, mono: true, fill: t.accentText }));
    parts.push(d.text(group, { x: x + 30, y: 56, size: 13, mono: true, fill: t.fg, upper: true, ls: 0.06 }));
    parts.push(`<line x1="${x}" y1="76.5" x2="${r(x + cw - 24)}" y2="76.5" stroke="${t.line}"/>`);
    items.forEach((it, j) => parts.push(d.text(it, { x, y: 112 + j * 32, size: 18, fill: j < 3 ? t.fg : t.muted })));
    parts.push(`</g>`);
  });
  return parts.join("");
});

await emit("experience", 400, (d, t) => {
  const parts = [];
  const months = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + (m - 1); };
  const from = months("2021-01"), to = months("2027-01");
  const cx0 = 330, cx1 = W - 40;
  const X = (ym) => cx0 + ((months(ym) - from) / (to - from)) * (cx1 - cx0);
  const top = 70, rowH = 60;

  for (let y = 2021; y <= 2026; y++) {
    const x = r(X(`${y}-01`)) + .5;
    parts.push(`<line x1="${x}" y1="${top - 10}" x2="${x}" y2="${top + rowH * 5 + 4}" stroke="${t.line}" stroke-dasharray="2 4"/>`);
    parts.push(d.text(String(y), { x: x + 6, y: 48, size: 13, mono: true, fill: t.subtle }));
  }
  const rows = [...JOBS, { company: "Now", role: "Open to senior roles", note: "Islamabad or remote", start: "2026-09", end: "2026-12", now: true }];
  rows.forEach((j, i) => {
    const cy = top + i * rowH + 28;
    parts.push(hairline(t, 32, top + i * rowH + .5, W - 32, top + i * rowH + .5));
    parts.push(d.text(j.company, { x: 32, y: cy - 2, size: 17, weight: 600, fill: j.now ? t.ok : t.fg }));
    parts.push(d.text(`${j.role} · ${j.note}`, { x: 32, y: cy + 19, size: 12.5, mono: true, fill: t.subtle }));
    const x0 = X(j.start), x1 = X(j.end);
    const style = delay(0.15 + 0.12 * (rows.length - 1 - i));
    if (j.now) {
      parts.push(`<rect x="${r(x0)}" y="${cy}" width="${r(x1 - x0)}" height="10" rx="2" fill="${t.ok}" fill-opacity=".25" stroke="${t.ok}" stroke-dasharray="3 3" class="grow" style="${style}"/>`);
      parts.push(statusDot(t, r(x1 + 14), cy + 5));
      parts.push(d.text("Available", { x: r(x1 - 2), y: cy - 8, size: 11.5, mono: true, fill: t.ok, anchor: "end" }));
    } else {
      parts.push(`<rect x="${r(x0)}" y="${cy}" width="${r(x1 - x0)}" height="10" rx="2" fill="${t.accent}" class="grow" style="${style}"/>`);
      parts.push(d.text(j.period, { x: r(x0), y: cy - 8, size: 11.5, mono: true, fill: t.muted }));
    }
  });
  return parts.join("");
});

await emit("now", 236, (d, t) => {
  const parts = [];
  const items = [
    ["Building", "JurisFlow", "A multi-tenant practice management API for law firms. Node.js, Express 5, MongoDB, Zod."],
    ["Exploring", "AI engineering", "LLM features, RAG, agent workflows and MCP servers, wired into real products."],
    ["Looking for", "My next team", "Senior frontend or full stack roles, in Islamabad or remote."],
  ];
  const cw = (W - 64) / items.length;
  items.forEach(([label, title, body], i) => {
    const x = 32 + i * cw;
    if (i) parts.push(hairline(t, x - 16 + .5, 36, x - 16 + .5, 200));
    parts.push(`<g class="rise" style="${delay(0.08 * i)}">`);
    parts.push(d.text(label, { x, y: 56, size: 13, mono: true, fill: t.accentText, upper: true, ls: 0.06 }));
    parts.push(d.text(title, { x, y: 92, size: 22, weight: 600, ls: -0.02, fill: t.fg }));
    wrap(body, cw - 44, { size: 15.5 }).forEach((ln, j) => parts.push(d.text(ln, { x, y: 126 + j * 23, size: 15.5, fill: t.muted })));
    parts.push(`</g>`);
  });
  return parts.join("");
});

await emit("footer", 250, (d, t) => {
  const parts = [];
  parts.push(d.text([["Let's build something", t.fg], [".", t.accent]], { x: PAD - 2, y: 98, size: 52, weight: 600, ls: -0.03, fill: t.fg }));
  parts.push(d.text("Open to senior frontend and full stack roles. I reply to every message.", { x: PAD, y: 138, size: 17, fill: t.muted }));
  parts.push(hairline(t, PAD, 174.5, W - PAD, 174.5));
  parts.push(d.text([["codewithxohii@gmail.com", t.fg], ["  ↗", t.accentText]], { x: PAD, y: 212, size: 14, mono: true, fill: t.fg }));
  parts.push(d.text("Islamabad · Remote · UTC+5", { x: W - PAD, y: 212, size: 14, mono: true, fill: t.subtle, anchor: "end", upper: true, ls: 0.06 }));
  return parts.join("");
});

console.log("done:", fs.readdirSync(out).filter((f) => f.endsWith(".svg")).length, "files");
