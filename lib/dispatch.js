// Pen sketches and hand-drawn speech bubbles for notes written as dispatches.
//
// A note opts in with `bubbles: true` in its .11tydata.js file. Its Markdown then uses
// two plain conventions, both safe to leave in if the feature is ever switched off:
//
//   <!-- sketch: room | The room. Garki, Abuja. -->   a sketch from SKETCHES below, with a caption
//   > “What someone said.”                             a quote: every paragraph is one bubble,
//   >                                                  and a last paragraph starting with "—"
//   > — Who said it                                    names the speaker
//
// Put <!-- big --> on the line before a quote to set it large across the column.
// Sketches use the same ink, wobble and single green dot as the practice sketches
// (src/_includes/partials/sketch.njk).

// ---------- Small drawing helpers (all coordinates in the sketch's own viewBox) ----------
const r = (n) => Math.round(n * 10) / 10;

// Body shapes are filled with paper so furniture drawn first sits behind them.
const W = 'fill="#fff"';

// A person sitting, facing us. (x, y) is the middle of the seat; s scales the figure.
function seated(x, y, s = 1, { cap = false, armsUp = false } = {}) {
  const p = (dx, dy) => `${r(x + dx * s)} ${r(y + dy * s)}`;
  const parts = [
    `<path ${W} d="M${p(-10, 6)} L${p(-10.5, 24)} L${p(-15, 25.5)} L${p(-3, 25.5)} L${p(-3, 8)} Z M${p(10, 6)} L${p(10.5, 24)} L${p(15, 25.5)} L${p(3, 25.5)} L${p(3, 8)} Z"/>`,
    `<path ${W} d="M${p(-12, -2)} L${p(-12, 6)} Q ${p(0, 10)} ${p(12, 6)} L${p(12, -2)} Z"/>`,
    `<path ${W} d="M${p(-10, -28)} Q ${p(0, -33)} ${p(10, -28)} L${p(12, -2)} Q ${p(0, 1)} ${p(-12, -2)} Z"/>`,
    `<circle ${W} cx="${r(x)}" cy="${r(y - 40 * s)}" r="${r(7 * s)}"/>`,
    `<path d="M${p(-3, -32)} L${p(-2.5, -29)} M${p(3, -32)} L${p(2.5, -29)}"/>`,
  ];
  parts.push(
    armsUp
      ? `<path d="M${p(-10, -26)} Q ${p(-16, -14)} ${p(-11, -9)} L${p(-4, -17)} M${p(10, -26)} Q ${p(16, -14)} ${p(11, -9)} L${p(5, -15)}"/>`
      : `<path d="M${p(-10, -26)} Q ${p(-15, -12)} ${p(-9, -3)} L${p(-2, -1)} M${p(10, -26)} Q ${p(15, -12)} ${p(9, -3)} L${p(2, -1)}"/>`,
  );
  if (cap) parts.push(`<path ${W} d="M${p(-7.5, -42)} Q ${p(0, -53)} ${p(7.5, -42)} Z M${p(7.5, -42)} L${p(13, -41)}"/>`);
  return parts.join("");
}

// A person standing. (x, y) is between the feet.
function standing(x, y, s = 1, { cap = false, skirt = false } = {}) {
  const p = (dx, dy) => `${r(x + dx * s)} ${r(y + dy * s)}`;
  const parts = [];
  parts.push(
    skirt
      ? `<path ${W} d="M${p(-5.5, -22)} L${p(-5, 0)} L${p(-1.5, 0)} L${p(-1.5, -22)} Z M${p(5.5, -22)} L${p(5, 0)} L${p(1.5, 0)} L${p(1.5, -22)} Z"/><path ${W} d="M${p(-10, -36)} L${p(-14, -20)} Q ${p(0, -17)} ${p(14, -20)} L${p(10, -36)} Z"/>`
      : `<path ${W} d="M${p(-10, -36)} L${p(-9, 0)} L${p(-1.5, 0)} L${p(0, -26)} L${p(1.5, 0)} L${p(9, 0)} L${p(10, -36)} Z"/>`,
  );
  parts.push(
    `<path ${W} d="M${p(-11, -64)} Q ${p(0, -70)} ${p(11, -64)} L${p(10, -34)} Q ${p(0, -32)} ${p(-10, -34)} Z"/>`,
    `<path d="M${p(-11, -62)} Q ${p(-15, -48)} ${p(-13, -36)} M${p(11, -62)} Q ${p(15, -48)} ${p(13, -36)}"/>`,
    `<circle ${W} cx="${r(x)}" cy="${r(y - 78 * s)}" r="${r(7 * s)}"/>`,
    `<path d="M${p(-3, -70)} L${p(-2, -66)} L${p(2, -66)} L${p(3, -70)}"/>`,
  );
  if (cap) parts.push(`<path ${W} d="M${p(-7.5, -80)} Q ${p(0, -91)} ${p(7.5, -80)} Z M${p(7.5, -80)} L${p(13, -79)}"/>`);
  return parts.join("");
}

// A loosely drawn grid of bingo squares, some with a small mark inside.
function bingoGrid(x, y, cols, rows, size, gap, skew = 0) {
  const out = [];
  const marks = [
    (cx, cy, h) => `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(h * 0.45)}"/>`,
    (cx, cy, h) => `<path d="M${r(cx - h * 0.5)} ${r(cy + h * 0.4)} L${r(cx)} ${r(cy - h * 0.45)} L${r(cx + h * 0.5)} ${r(cy + h * 0.4)} Z"/>`,
    (cx, cy, h) => `<path d="M${r(cx - h * 0.5)} ${r(cy)} L${r(cx + h * 0.5)} ${r(cy)} M${r(cx)} ${r(cy - h * 0.5)} L${r(cx)} ${r(cy + h * 0.5)} M${r(cx - h * 0.35)} ${r(cy - h * 0.35)} L${r(cx + h * 0.35)} ${r(cy + h * 0.35)}"/>`,
    (cx, cy, h) => `<path d="M${r(cx + h * 0.4)} ${r(cy - h * 0.4)} Q ${r(cx - h * 0.6)} ${r(cy - h * 0.3)} ${r(cx)} ${r(cy)} Q ${r(cx + h * 0.6)} ${r(cy + h * 0.3)} ${r(cx - h * 0.4)} ${r(cy + h * 0.4)}"/>`,
    () => "",
  ];
  let k = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x0 = x + i * (size + gap) + j * skew;
      const y0 = y + j * (size + gap) - i * skew * 0.4;
      out.push(`<rect x="${r(x0)}" y="${r(y0)}" width="${size}" height="${size}" rx="1.5"/>`);
      out.push(marks[(k++ * 3) % marks.length](x0 + size / 2, y0 + size / 2, size * 0.5));
    }
  }
  return out.join("");
}

// ---------- The sketches ----------
// Each is drawn after one of the evening's photographs. `dot` is the single green mark.
export const SKETCHES = {
  // The salon: a door and pictures on the wall, curtains, a sofa of guests and a chair.
  room: {
    viewBox: "0 0 480 230",
    ink: [
      `<path d="M8 206 L472 203"/>`,
      `<path d="M34 24 L35 150 M34 24 L96 23 L97 150"/>`,
      `<path d="M50 34 L50 140 M65 30 L66 144 M81 33 L81 138" stroke-dasharray="2 7"/>`,
      `<rect x="8" y="40" width="20" height="26" rx="1"/><rect x="8" y="76" width="20" height="18" rx="1"/>`,
      `<rect x="186" y="12" width="36" height="52" rx="1"/><path d="M192 52 L200 36 L207 46 L212 40 L217 52"/>`,
      `<path d="M386 6 Q 381 60 388 112 Q 393 160 386 200 M404 6 Q 400 70 406 120 Q 410 165 404 200 M424 6 Q 420 55 426 110 Q 431 160 424 200 M446 6 Q 441 66 447 118 Q 452 165 446 200 M466 6 Q 462 60 468 112 Q 472 160 466 200"/>`,
      `<path d="M376 6 L474 4"/>`,
      `<path d="M150 150 L150 108 Q 150 94 166 94 L332 94 Q 348 94 348 108 L348 150"/>`,
      `<path d="M138 150 L360 149 L360 166 L138 167 Z M146 167 L146 178 M352 166 L352 178"/>`,
      `<path d="M138 150 L138 120 Q 138 112 146 112 L150 112 M360 149 L360 120 Q 360 112 352 112 L348 112"/>`,
      `<path d="M50 152 L102 151 L100 162 L52 163 Z M54 163 L52 200 M98 162 L100 200 M50 152 L48 112 Q 48 104 56 104"/>`,
      seated(76, 150, 1.25),
      `<path d="M66 125 L88 124 L88 129 L66 130 Z"/>`,
      seated(196, 150, 1.2),
      seated(248, 150, 1.2, { armsUp: true }),
      seated(300, 150, 1.2),
      seated(352, 150, 1.05),
      `<path d="M226 168 Q 222 186 232 196 L250 196 Q 258 184 252 168 Z M232 168 Q 239 160 246 168"/>`,
      `<path d="M312 196 Q 328 184 346 194"/>`,
      `<path fill="#fff" d="M404 206 Q 404 190 420 188 L446 188 Q 462 190 462 206 Z"/>`,
      `<circle fill="#fff" cx="433" cy="172" r="17"/>`,
      `<path fill="#fff" d="M416 170 Q 433 146 450 170 Z M450 170 L466 173"/>`,
      `<path d="M228 66 Q 230 52 250 52 L262 52 Q 280 52 280 64 Q 280 76 262 76 L254 76 L246 84 L247 76 Q 228 76 228 66 Z"/>`,
    ],
    dot: { cx: 254, cy: 64, r: 4.5 },
  },
  // Two guests side by side, one talking with both hands.
  conversation: {
    viewBox: "0 0 200 140",
    ink: [
      `<path d="M14 126 L188 124"/>`,
      `<path d="M30 92 L170 91 L170 104 L30 105 Z M36 105 L35 124 M164 104 L165 124 M30 92 L30 70 Q 30 62 40 62 L160 62 Q 170 62 170 70 L170 91"/>`,
      seated(72, 92, 1.1, { armsUp: true }),
      seated(128, 92, 1.1),
      `<path d="M84 22 Q 86 10 104 10 L114 10 Q 132 10 132 22 Q 132 34 114 34 L108 34 L100 42 L101 34 Q 84 34 84 22 Z"/>`,
      `<circle cx="97" cy="22" r="1.6"/><circle cx="119" cy="22" r="1.6"/>`,
    ],
    dot: { cx: 108, cy: 22, r: 3.4 },
  },
  // The AI Tool Bingo card, held up next to a phone.
  bingo: {
    viewBox: "0 0 200 140",
    ink: [
      `<path d="M22 30 Q 70 18 128 22 L132 120 Q 80 124 28 132 Q 18 82 22 30 Z"/>`,
      `<path d="M30 40 L74 36 M30 47 L58 45" />`,
      bingoGrid(32, 56, 4, 3, 17, 6, 0.6),
      `<path d="M150 50 L182 48 L184 108 L152 110 Z M162 103 L172 103"/>`,
      `<path d="M140 74 Q 148 70 152 76 M140 86 Q 148 82 152 88 M142 98 Q 149 95 152 100 M150 112 Q 160 130 186 128"/>`,
    ],
    dot: { cx: 63, cy: 87, r: 4.2 },
  },
  // A hand ticking squares on the card with a pen.
  filling: {
    viewBox: "0 0 200 140",
    ink: [
      `<path d="M30 46 Q 90 36 172 44 L168 118 Q 100 112 26 122 Q 34 84 30 46 Z"/>`,
      `<path d="M40 56 L84 53 M40 63 L66 62"/>`,
      bingoGrid(44, 72, 5, 2, 15, 7, 0.4),
      `<path d="M50 80 L54 85 L61 75 M94 101 L98 106 L105 96"/>`,
      `<path d="M136 18 L114 84 L117 86 L140 20 Z"/>`,
      `<path d="M138 28 Q 156 30 166 44 Q 178 60 170 78 Q 160 88 140 82 Q 128 78 124 66"/>`,
      `<path d="M142 44 Q 150 46 152 54 M146 58 Q 154 60 155 68"/>`,
    ],
    dot: { cx: 114, cy: 86, r: 3.6 },
  },
  // A notebook open on a knee, a pen and a bottle of water.
  notes: {
    viewBox: "0 0 200 140",
    ink: [
      `<path d="M6 126 Q 66 98 140 106 Q 168 110 184 132"/>`,
      `<path fill="#fff" d="M30 72 L84 64 L86 112 L32 118 Z M84 64 L138 70 L136 116 L86 112"/>`,
      `<path d="M38 80 L76 75 M38 88 L78 83 M39 96 L70 92 M40 104 L74 100 M94 74 L130 78 M94 82 L128 86 M94 90 L122 93"/>`,
      `<path fill="#fff" d="M104 98 L108 97 L150 44 L145 41 Z M145 41 L150 44 L156 36 L151 33 Z"/>`,
      `<path fill="#fff" d="M162 46 L162 38 L174 38 L174 46 M157 56 Q 157 46 168 46 Q 179 46 179 56 L179 124 Q 168 128 157 124 Z"/>`,
      `<path d="M158 74 L178 74 M158 98 L178 98" stroke-dasharray="2 4"/>`,
    ],
    dot: { cx: 104, cy: 99, r: 3.4 },
  },
  // Phone on a notebook, with the bingo card beside them.
  stilllife: {
    viewBox: "0 0 200 140",
    ink: [
      `<path d="M8 126 L192 124"/>`,
      `<path d="M18 70 L98 58 L108 112 L26 124 Z M58 64 L66 118"/>`,
      `<path d="M30 80 L52 77 M32 88 L54 85 M34 96 L56 93 M70 74 L92 71 M72 82 L94 79"/>`,
      `<path d="M44 72 L80 66 Q 84 66 85 70 L88 84 Q 88 88 84 88 L48 94 Q 44 94 43 90 L40 76 Q 40 72 44 72 Z"/>`,
      `<path d="M116 52 L182 46 L188 118 L122 122 Z"/>`,
      `<path d="M124 60 L160 57 M125 66 L148 64"/>`,
      bingoGrid(126, 74, 4, 2, 11, 5, 0.3),
    ],
    dot: { cx: 149, cy: 95, r: 3.4 },
  },
  // Everyone at the end of the evening, standing in a row.
  group: {
    viewBox: "0 0 480 200",
    ink: [
      `<path d="M8 186 L472 184"/>`,
      `<path d="M120 102 L120 18 L178 17 L179 100 M300 100 L300 18 L360 18 L361 100"/>`,
      `<rect x="200" y="40" width="26" height="22" rx="1"/><rect x="396" y="30" width="34" height="44" rx="1"/>`,
      standing(40, 184, 1.18),
      standing(78, 180, 1.12),
      standing(118, 184, 1.16),
      standing(156, 178, 1.08),
      standing(196, 184, 1.12, { skirt: true }),
      standing(236, 180, 1.1),
      standing(274, 184, 1.04, { skirt: true }),
      standing(312, 178, 1.12),
      standing(350, 184, 1.18),
      standing(392, 182, 1.12, { cap: true }),
      standing(434, 184, 1.16, { cap: true }),
    ],
    dot: { cx: 413, cy: 52, r: 4.5 },
  },
};

let sketchCount = 0;
export function sketchSvg(key) {
  const s = SKETCHES[key];
  if (!s) return "";
  const id = `wob-d-${key}-${++sketchCount}`;
  const seed = [...key].reduce((a, c) => a + c.charCodeAt(0), 0) % 17;
  return (
    `<svg class="sketch d-sketch" viewBox="${s.viewBox}" aria-hidden="true" focusable="false">` +
    `<defs><filter id="${id}" x="-5%" y="-5%" width="110%" height="110%">` +
    `<feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="${seed}"/>` +
    `<feDisplacementMap in="SourceGraphic" scale="2.6"/></filter></defs>` +
    `<g class="sk-ink" filter="url(#${id})">${s.ink.join("")}</g>` +
    `<circle class="sk-dot" cx="${s.dot.cx}" cy="${s.dot.cy}" r="${s.dot.r}"/></svg>`
  );
}

// ---------- The bubble outline ----------
// One hand-drawn outline stretched to fit the text (the stroke keeps its width), plus a
// tail at a fixed size so it never stretches. Two outlines so neighbouring bubbles differ.
const OUTLINES = [
  "M5 9 C 24 4, 62 3, 95 6 C 98 30, 99 64, 96 90 C 66 95, 34 95, 6 92 C 2 66, 2 34, 5 9 Z M3 12 C 3 8, 7 6, 12 6",
  "M4 7 C 36 3, 70 5, 96 8 C 99 36, 98 66, 95 93 C 62 96, 30 94, 5 90 C 2 60, 3 30, 4 7 Z M93 5 C 97 5, 99 9, 98 14",
];
const TAIL_LEFT = "M2 0 C 6 10, 6 20, 1 30 C 12 24, 22 14, 30 0";
const TAIL_RIGHT = "M28 0 C 24 10, 24 20, 29 30 C 18 24, 8 14, 0 0";

function bubble(text, n, side) {
  return (
    `<div class="bub bub--${side}">` +
    `<svg class="bub-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">` +
    `<path d="${OUTLINES[n % OUTLINES.length]}" vector-effect="non-scaling-stroke"/></svg>` +
    `<svg class="bub-tail" viewBox="0 0 30 30" aria-hidden="true" focusable="false">` +
    `<path d="${side === "left" ? TAIL_LEFT : TAIL_RIGHT}"/></svg>` +
    `<p>${text}</p></div>`
  );
}

// Turns a dispatch note's HTML into sketches and bubbles. Anything else passes through.
export function dispatch(html) {
  let n = 0;
  let side = 0;
  let out = String(html || "");

  out = out.replace(/<!--\s*sketch:\s*([\w-]+)\s*(?:\|\s*([\s\S]*?))?\s*-->/g, (all, key, caption) => {
    const svg = sketchSvg(key);
    if (!svg) return "";
    const cap = caption ? `<figcaption>${caption.trim()}</figcaption>` : "";
    return `<figure class="d-fig d-fig--${key}">${svg}${cap}</figure>`;
  });

  out = out.replace(/(<!--\s*big\s*-->\s*)?<blockquote>([\s\S]*?)<\/blockquote>/g, (all, big, inner) => {
    const paras = [...inner.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1].trim());
    if (!paras.length) return all;
    let who = "";
    if (/^(—|&mdash;|--)\s*/.test(paras[paras.length - 1])) who = paras.pop().replace(/^(—|&mdash;|--)\s*/, "");
    const first = side++ % 2 === 0 ? "left" : "right";
    const bubbles = paras
      .map((p, i) => bubble(p, n++, paras.length > 1 ? (i % 2 === 0 ? first : first === "left" ? "right" : "left") : first))
      .join("");
    const cite = who ? `<figcaption class="bub-who">${who}</figcaption>` : "";
    return `<figure class="said said--${first}${big ? " said--big" : ""}${paras.length > 1 ? " said--talk" : ""}">${bubbles}${cite}</figure>`;
  });

  return out;
}
