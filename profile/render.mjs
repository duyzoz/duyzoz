// Render every profile card as animated SVG (light + dark) and write README.md.
// Everything is squares, like the GitHub contribution graph. CSS keyframes only.
// v2: dense twinkling contribution noise, glow, light sweeps, terminal framing,
// phase-offset build ripple (negative animation-delay, so the build repeats
// every loop), resting state = finished card.
// PROFILE_MID=1 renders a static mid-build frame set into profile/cards-mid/
// (for preview-mid-dark.png); README is not touched in that mode.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';
const MID = process.env.PROFILE_MID === '1';
const MID_T = 1.7; // raw delay units (=0.43s scaled) for the mid-build frame
const config = JSON.parse(await readFile(`${root}/profile/config.json`, 'utf8'));
let data;
try { data = JSON.parse(await readFile(`${root}/profile/data/github.json`, 'utf8')); }
catch { data = null; }
const sampleAll = !data;
if (!data) data = sampleData();

// ---------- palette: full orange family ----------
const PALETTES = {
  dark: {
    bg: '#120b06', card: '#1d130b', card2: '#150d07', border: '#4a2c11', text: '#f8ecdb', muted: '#c9a87f',
    empty: '#2b1a0e', accent: '#ff7a1a', accentSoft: '#ffb25e', hot: '#ffd9a8',
    shades: ['#3a1d09', '#5f2e0d', '#874210', '#ad5513', '#d66c15', '#f5861f', '#ffb25e'],
  },
  light: {
    bg: '#fff3e4', card: '#fffdf8', card2: '#ffedd8', border: '#eec493', text: '#331d0c', muted: '#96683f',
    empty: '#f6dfc2', accent: '#e85d04', accentSoft: '#f48c06', hot: '#fff1de',
    shades: ['#ffe0b8', '#ffc98a', '#ffae54', '#ff8f24', '#f96d08', '#e8590c', '#c2410c'],
  },
};
const LOOP = 5.5; // seconds: dense build ~0-1.5s, alive hold, quick clear, seamless rebuild

// ---------- font: JetBrains Mono subset to printable ASCII, embedded ----------
async function fontCss() {
  const chars = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '·→★—–';
  const faces = [];
  for (const [file, weight] of [['JetBrainsMono-Regular.ttf', 400], ['JetBrainsMono-Bold.ttf', 700]]) {
    const buf = await readFile(`${root}/profile/fonts/${file}`);
    const sub = await subsetFont(buf, chars, { targetFormat: 'woff2' });
    faces.push(`@font-face{font-family:'JBM';font-weight:${weight};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`);
  }
  return faces.join('\n');
}
const FONT_CSS = await fontCss();

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rnd = seed => { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
const n1 = v => Math.round(v * 10) / 10;
// phase offset: negative delay so each element's build moment repeats every loop.
// Raw offsets (authored up to ~4.1) are compressed x0.25 so every cascade
// starts within ~1.0s and finishes by ~1.5s; all cards share this rhythm.
const ph = offset => ` style="animation-delay:${(offset * 0.25 - LOOP).toFixed(3)}s"`;
const midDim = (cls, delay) => MID && delay > MID_T && /(pop|flip|fade)/.test(cls) ? ' opacity="0.13"' : '';
// perf: animate one wrapper group instead of every square inside it
const group = (cls, delay, inner) => `<g class="${cls}"${ph(delay)}${MID && delay > MID_T ? ' opacity="0.13"' : ''}>${inner}</g>`;

function svgDoc(w, h, p, body, extraCss = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
<defs>
<linearGradient id="bgG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.card}"/><stop offset="1" stop-color="${p.card2}"/></linearGradient>
<linearGradient id="ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.accentSoft}"/><stop offset="1" stop-color="${p.accent}"/></linearGradient>
<linearGradient id="swG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.accent}" stop-opacity="0"/><stop offset=".5" stop-color="${p.accent}" stop-opacity=".16"/><stop offset="1" stop-color="${p.accent}" stop-opacity="0"/></linearGradient>
<clipPath id="cardClip"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="17"/></clipPath>
</defs>
<style>
${FONT_CSS}
text{font-family:'JBM',ui-monospace,monospace;fill:${p.text}}
.muted{fill:${p.muted}} .accent{fill:${p.accent}} .soft{fill:${p.accentSoft}} .bold{font-weight:700}
.fe{fill:${p.empty}} .fa{fill:${p.accent}} .fs{fill:${p.accentSoft}} .fh{fill:${p.hot}} .fg{fill:url(#ag)}
${p.shades.map((s, i) => `.f${i}{fill:${s}}`).join(' ')}
@keyframes pop{0%{opacity:.06;transform:scale(.55)}7%{opacity:1;transform:scale(1.06)}11%,78%{opacity:1;transform:scale(1);animation-timing-function:cubic-bezier(.55,0,.85,.36)}94%,100%{opacity:.06;transform:scale(.55)}}
@keyframes fadeUp{0%{opacity:0;transform:translateY(8px)}10%,78%{opacity:1;transform:translateY(0);animation-timing-function:cubic-bezier(.55,0,.85,.36)}94%,100%{opacity:0;transform:translateY(8px)}}
@keyframes drawLine{0%{stroke-dashoffset:var(--len)}18%,80%{stroke-dashoffset:0;animation-timing-function:cubic-bezier(.55,0,.85,.36)}95%,100%{stroke-dashoffset:var(--len)}}
@keyframes flipIn{0%{opacity:0;transform:rotateX(55deg) scale(.96)}8%{opacity:1;transform:rotateX(-3deg) scale(1.01)}12%,78%{opacity:1;transform:rotateX(0) scale(1);animation-timing-function:cubic-bezier(.55,0,.85,.36)}94%,100%{opacity:0;transform:rotateX(55deg) scale(.96)}}
@keyframes twinkle{0%,100%{opacity:.18}50%{opacity:1}}
@keyframes blink{0%,55%{opacity:1}56%,100%{opacity:0}}
@keyframes sweep{0%{transform:translateX(-340px);opacity:0}10%{opacity:1}72%{transform:translateX(var(--sw));opacity:0}100%{transform:translateX(var(--sw));opacity:0}}
@keyframes shine{0%,52%{transform:translateX(-90px) skewX(-18deg);opacity:0}60%{opacity:.55}84%,100%{transform:translateX(var(--sh));opacity:0}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.3)}}
@keyframes glowPulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes breathe{0%,100%{opacity:.88}50%{opacity:1}}
@keyframes band{0%{opacity:.05}9%,30%{opacity:1}40%{opacity:.88}50%{opacity:1}62%{opacity:.92}72%,78%{opacity:1;animation-timing-function:cubic-bezier(.55,0,.85,.36)}94%,100%{opacity:.05}}
.pop{transform-box:fill-box;transform-origin:center;animation:pop ${LOOP}s cubic-bezier(.22,1,.36,1) infinite}
.fade{animation:fadeUp ${LOOP}s cubic-bezier(.22,1,.36,1) infinite}
.flip{transform-box:fill-box;transform-origin:center;animation:flipIn ${LOOP}s cubic-bezier(.22,1,.36,1) infinite}
.tw{animation:twinkle ${LOOP / 2}s cubic-bezier(.37,0,.63,1) infinite}
.blink{animation:blink ${(LOOP / 6).toFixed(3)}s steps(1) infinite}
.sweep{animation:sweep ${LOOP / 2}s cubic-bezier(.37,0,.63,1) infinite}
.shine{animation:shine ${LOOP}s cubic-bezier(.37,0,.63,1) infinite}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse ${LOOP / 4}s cubic-bezier(.37,0,.63,1) infinite}
.gp{animation:glowPulse ${LOOP / 2}s cubic-bezier(.37,0,.63,1) infinite}
.breathe{animation:breathe ${LOOP / 2}s cubic-bezier(.37,0,.63,1) infinite}
.band{animation:band ${LOOP}s cubic-bezier(.22,1,.36,1) infinite}
${extraCss}
</style>
<rect width="${w}" height="${h}" rx="18" fill="${p.bg}"/>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="17" fill="url(#bgG)" stroke="${p.border}" stroke-width="2"/>
${body}
</svg>`;
}

// square: fillCls is a CSS class (f0..f6, fe, fa, fs, fh, fg) or a hex colour
const sq = (x, y, s, fillCls, cls = '', delay = 0, r = 3, extra = '') => {
  if (midDim(cls, delay)) extra = extra.replace(/ opacity="[^"]*"/, '');
  const fill = fillCls.startsWith('#') ? ` fill="${fillCls}"` : '';
  const klass = [cls, fillCls.startsWith('#') ? '' : fillCls].filter(Boolean).join(' ');
  return `<rect${klass ? ` class="${klass}"` : ''} x="${n1(x)}" y="${n1(y)}" width="${n1(s)}" height="${n1(s)}" rx="${r}"${fill}${extra}${cls ? ph(delay) : ''}${midDim(cls, delay)}/>`;
};
const rect = (x, y, w, h, fillCls, cls = '', delay = 0, r = 4, extra = '') => {
  if (midDim(cls, delay)) extra = extra.replace(/ opacity="[^"]*"/, '');
  const fill = fillCls.startsWith('#') ? ` fill="${fillCls}"` : '';
  const klass = [cls, fillCls.startsWith('#') ? '' : fillCls].filter(Boolean).join(' ');
  return `<rect${klass ? ` class="${klass}"` : ''} x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${r}"${fill}${extra}${cls ? ph(delay) : ''}${midDim(cls, delay)}/>`;
};
const text = (x, y, str, size, cls = '', anchor = 'start', delay = 0, extra = '') =>
  `<text class="${cls}" x="${n1(x)}" y="${n1(y)}" font-size="${size}" text-anchor="${anchor}"${extra}${cls.includes('fade') ? ph(delay) : ''}${MID && delay > MID_T && cls.includes('fade') ? ' opacity="0"' : ''}>${esc(str)}</text>`;

// dense faint contribution-noise texture across the whole card
function noise(p, w, h, seed, skip = [], step = 20, litRatio = 0.24) {
  const rand = rnd(seed);
  let out = '<g>';
  for (let gy = 8; gy < h - 12; gy += step) for (let gx = 8; gx < w - 12; gx += step) {
    if (skip.some(([sx, sy, sw, sh]) => gx > sx - step && gx < sx + sw && gy > sy - step && gy < sy + sh)) continue;
    const r = rand();
    if (r < litRatio) {
      const shade = Math.floor(rand() * 3); // f0..f2, faint
      const d = (((gx * 0.9 + gy) * 0.004 + rand() * 0.12) % (LOOP / 2)).toFixed(2); // diagonal traveling wave
      // perf: only ~1 in 7 lit squares twinkles; the rest are static
      if (rand() < 0.15) out += `<rect class="tw f${shade}" x="${gx}" y="${gy}" width="${step - 6}" height="${step - 6}" rx="3" style="animation-delay:-${d}s"${MID ? ` opacity="${(0.25 + rand() * 0.7).toFixed(2)}"` : ''}/>`;
      else out += `<rect class="f${shade}" x="${gx}" y="${gy}" width="${step - 6}" height="${step - 6}" rx="3" opacity="0.5"/>`;
    } else if (r < 0.92) {
      out += `<rect class="fe" x="${gx}" y="${gy}" width="${step - 6}" height="${step - 6}" rx="3" opacity="0.55"/>`;
    }
  }
  return out + '</g>';
}
// richer border: inner hairline + accent corner square clusters
function chrome(p, w, h) {
  let out = `<rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="13" fill="none" stroke="${p.accent}" stroke-opacity="0.28" stroke-width="1.5"/>`;
  const corners = [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]];
  corners.forEach(([cx, cy, dx, dy], ci) => {
    out += group('pop', 0.15 + ci * 0.14,
      sq(cx - 6, cy - 6, 12, 'fa', '', 0, 3)
      + sq(cx - 5 + dx * 19, cy - 5, 10, 'f4', '', 0, 3)
      + sq(cx - 5, cy - 5 + dy * 19, 10, 'f4', '', 0, 3)
      + sq(cx - 4 + dx * 35, cy - 4, 8, 'f2', '', 0, 2)
      + sq(cx - 4, cy - 4 + dy * 35, 8, 'f2', '', 0, 2));
  });
  // periodic light sweep across the whole card (static band in MID frame)
  if (MID) out += `<g clip-path="url(#cardClip)"><rect x="${Math.round(w * 0.42)}" y="0" width="230" height="${h}" fill="url(#swG)"/></g>`;
  else out += `<g clip-path="url(#cardClip)"><rect class="sweep" x="0" y="0" width="230" height="${h}" fill="url(#swG)" style="--sw:${w + 120}px"/></g>`;
  return out;
}
// terminal heading: $ command + blinking cursor + square underline
function termTitle(x, y, cmd, p, delay = 0.2) {
  let out = sq(x, y - 15, 15, 'fg', 'pop', delay, 4, '');
  out += text(x + 27, y, '$', 21, 'accent bold fade', 'start', delay + 0.1);
  out += text(x + 48, y, cmd, 21, 'bold fade', 'start', delay + 0.18);
  const cw = 48 + cmd.length * 12.7 + 10;
  out += MID
    ? sq(x + cw, y - 15, 11, 'fa', '', 0, 2, '')
    : `<rect class="blink fa" x="${n1(x + cw)}" y="${y - 15}" width="11" height="17" rx="2"/>`;
  const uw = Math.min(360, 60 + cmd.length * 12.7);
  let under = '';
  for (let i = 0; i * 17 < uw; i++) under += sq(x + i * 17, y + 12, 11, i < 4 ? 'fa' : i < 10 ? 'f4' : 'f2', '', 0, 3);
  out += group('pop', delay + 0.35, under);
  return out;
}
function sampleTag(w, p, label = 'Sample data') {
  return text(w - 30, 40, label, 13, 'muted fade', 'end', 0.6);
}

// ---------- 5x7 pixel font ----------
const GLYPHS = {
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
};

// ---------- avatar -> full-frame luminance grid (NO crop, whole photo) ----------
const GRID = 56; // 56x56 so the full composition (face, glasses, bear pillow, hands) reads clearly
async function avatarGrid() {
  const { data: px } = await sharp(`${root}/${config.avatar}`)
    .resize(GRID, GRID).greyscale().raw().toBuffer({ resolveWithObject: true });
  const vals = [...px].sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
  return [...px].map(v => Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo))));
}
const AVATAR = await avatarGrid();

function vietnamMark(x, y, s) {
  // clean vector flag mark: red field, yellow star. No emoji.
  const cx = x + s / 2, cy = y + s * 0.36, R = s * 0.30, r = R * 0.42;
  let pts = '';
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r : R, a = -Math.PI / 2 + i * Math.PI / 5;
    pts += `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)} `;
  }
  return `<g><rect x="${x}" y="${y}" width="${s}" height="${s * 0.72}" rx="3" fill="#da251d"/><polygon points="${pts}" fill="#ffde00"/></g>`;
}

// ---------- cards ----------
function headerCard(p, mode) {
  const W = 1280, H = 468;
  let body = noise(p, W, H, 42, [[24, 4, 464, 460]], 20, 0.30);
  // portrait frame + corner clusters
  body += `<rect x="28" y="10" width="452" height="448" rx="16" fill="none" stroke="${p.accent}" stroke-opacity="0.55" stroke-width="2.5"/>`;
  body += `<rect x="35" y="17" width="438" height="434" rx="13" fill="none" stroke="${p.accent}" stroke-opacity="0.22" stroke-width="1.5"/>`;
  // photo: FULL frame (no crop) as 56x56 rounded squares, 7 orange shades,
  // flipped per mode, diagonal ripple pop-in, glow on the brightest squares.
  // Dark background pixels become empty/faint squares in BOTH modes so the
  // subject (face, glasses, bear pillow, hands) pops off the card.
  const pitch = 436 / GRID, cell = pitch - 0.6, ox = 36, oy = 16;
  // perf: 3,136 squares merged into paths per shade, animated as ~14 diagonal
  // band groups (opacity wave) instead of 3,136 individual pop animations
  const bands = new Map();
  for (let i = 0; i < GRID * GRID; i++) {
    const gx = i % GRID, gy = Math.floor(i / GRID), lum = AVATAR[i];
    const band = Math.floor((gx + gy) / 8);
    if (!bands.has(band)) bands.set(band, new Map());
    const shades = bands.get(band);
    let key;
    if (lum < 0.13) key = 'fe';
    else {
      const t = mode === 'dark' ? Math.pow(lum, 0.78) : 1 - Math.pow(lum, 0.78);
      key = `f${Math.max(0, Math.min(6, Math.round(t * 6)))}`;
    }
    const x = n1(ox + gx * pitch), y = n1(oy + gy * pitch), c = n1(cell);
    shades.set(key, (shades.get(key) || '') + `M${x} ${y}h${c}v${c}h${-c}Z`);
  }
  for (const [band, shades] of [...bands.entries()].sort((a, b) => a[0] - b[0])) {
    let inner = '';
    for (const [key, d] of shades) inner += `<path class="${key}" d="${d}"${key === 'fe' ? ' opacity="0.45"' : ''}/>`;
    body += group('band', 0.25 + band * 0.13, inner);
  }
  // name in pixel font over the noise: glow layer + gradient square + hot core,
  // lighting left to right; empty cells stay as faint contribution squares
  const name = config.displayName, cs = 16, cg = 3.5, nx = 528, ny = 112;
  body += text(nx, ny - 26, '$ whoami', 17, 'muted fade', 'start', 0.5);
  [...name].forEach((ch, li) => {
    let inner = '';
    GLYPHS[ch].forEach((row, ry) => [...row].forEach((c, rx) => {
      const col = li * 6 + rx;
      const x = nx + col * (cs + cg), y = ny + ry * (cs + cg);
      if (c === '#') {
        inner += sq(x - 4.5, y - 4.5, cs + 9, 'fa', '', 0, 6, ' opacity="0.20"');
        inner += sq(x, y, cs, 'fg', '', 0, 3.5);
        inner += sq(x + cs * 0.3, y + cs * 0.3, cs * 0.4, 'fh', '', 0, 2);
      } else {
        inner += sq(x, y, cs, 'fe', '', 0, 3.5, ' opacity="0.8"');
      }
    }));
    body += group('pop', 0.7 + li * 0.32, `<g class="breathe" style="animation-delay:${(-li * 0.18).toFixed(2)}s">${inner}</g>`);
  });
  const roleY = ny + 7 * (cs + cg) + 54;
  wrap(config.role, 44).slice(0, 2).forEach((line, li) => {
    body += text(nx, roleY + li * 31, (li === 0 ? '> ' : '  ') + line, 21, 'fade', 'start', 2.5 + li * 0.25);
  });
  body += vietnamMark(nx, roleY + 52, 36);
  body += text(nx + 50, roleY + 79, `${config.location}  ·  github.com/${config.username}`, 20, 'muted fade', 'start', 3.0);
  // live-data chips row: real numbers, square bullets
  const chips = [`${data.stats.commits} commits`, `${data.stats.repos} repos`, `${data.stats.stars} stars`];
  let chipX = nx;
  chips.forEach((chip, i) => {
    const cw = chip.length * 11.5 + 44;
    body += `<g class="flip"${ph(3.2 + i * 0.22)}${MID && 3.2 + i * 0.22 > MID_T ? ' opacity="0.13"' : ''}>`
      + `<rect x="${chipX}" y="${roleY + 104}" width="${cw}" height="38" rx="10" fill="${p.bg}" fill-opacity="0.55" stroke="${p.accent}" stroke-opacity="0.6" stroke-width="1.8"/>`
      + sq(chipX + 13, roleY + 116, 13, 'fg', '', 0, 3.5, '')
      + text(chipX + 36, roleY + 129, chip, 17, 'bold') + '</g>';
    chipX += cw + 16;
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function aboutCard(p) {
  const W = 1280, rowH = 66, H = 104 + config.about.length * rowH + 22;
  let body = noise(p, W, H, 11, [], 24, 0.20);
  body += termTitle(40, 54, 'git log --graph --oneline', p);
  const x = 76, y0 = 118, len = (config.about.length - 1) * rowH;
  body += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + len}" stroke="${p.accent}" stroke-width="7" stroke-opacity="0.30"/>`;
  body += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + len}" stroke="${p.accent}" stroke-width="3" stroke-dasharray="${len}" style="--len:${len};animation:drawLine ${LOOP}s cubic-bezier(.22,1,.36,1) infinite;animation-delay:${(0.14 - LOOP).toFixed(3)}s"/>`;
  const rand = rnd(99);
  config.about.forEach((c, i) => {
    const y = y0 + i * rowH, d = 0.55 + i * 0.42;
    const hash = createHash('sha1').update(c.message).digest('hex').slice(0, 7);
    body += sq(x - 11, y - 11, 22, i === 0 ? 'fg' : 'f4', 'pop', d, 5, '');
    body += sq(x - 4, y - 4, 8, 'fh', 'pop', d + 0.15, 2);
    body += text(x + 38, y + 2, hash, 19, 'accent bold fade', 'start', d + 0.12, '');
    body += text(x + 146, y + 2, c.message + (i === 0 ? '  (HEAD -> main)' : ''), 20, 'fade', 'start', d + 0.2);
    body += text(x + 146, y + 29, c.detail, 16, 'muted fade', 'start', d + 0.32);
    // mini contribution strip decorating each row's right side
    let strip = '';
    for (let k = 0; k < 14; k++) {
      const lit = rand() < 0.45;
      strip += sq(1010 + k * 17, y - 8, 12, lit ? `f${2 + Math.floor(rand() * 4)}` : 'fe', '', 0, 3);
    }
    body += group('pop', d + 0.45, strip);
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function iconPath(slug) {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  const icon = simpleIcons[key] || Object.values(simpleIcons).find(i => i.slug === slug);
  return icon ? { path: icon.path, hex: '#' + icon.hex } : null;
}
function logo(x, y, size, slug, p, glowIt = true) {
  const icon = iconPath(slug);
  if (!icon) { // simple line icon fallback: square with dot
    return `<g stroke="${p.accent}" stroke-width="2.4" fill="none"><rect x="${x + 4}" y="${y + 4}" width="${size - 8}" height="${size - 8}" rx="6"/><circle cx="${x + size / 2}" cy="${y + size / 2}" r="4" fill="${p.accent}"/></g>`;
  }
  const s = size / 24;
  const fill = ['#000000', '#010101', '#181717', '#24292f'].includes(icon.hex.toLowerCase()) ? p.text : icon.hex;
  return `<g transform="translate(${x} ${y}) scale(${s})"${glowIt ? '' : ''}><path d="${icon.path}" fill="${fill}"/></g>`;
}

// clean line icons (24x24 paths) for intro chips + achievements
const LINE_ICONS = {
  bolt: '<path d="M13 2 L4.5 13.5 h5.5 L9 22 L19.5 10 h-5.5 Z" fill="ACCENT" stroke="none"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 6V3M15 6V3M9 21v-3M15 21v-3M6 9H3M6 15H3M21 9h-3M21 15h-3"/>',
  code: '<path d="M8 6 L3 12 L8 18M16 6 L21 12 L16 18M13.5 4 L10.5 20"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5 L21 7.5 V16.5 L16 13.5"/>',
  pin: '<path d="M12 21.5 C12 21.5 5 15 5 9.8 a7 7 0 1 1 14 0 C19 15 12 21.5 12 21.5Z"/><circle cx="12" cy="9.8" r="2.6"/>',
  shield: '<path d="M12 3 L19 5.8 V11.5 C19 16 16 19 12 20.8 C8 19 5 16 5 11.5 V5.8 Z"/><path d="M9 11.8 L11.2 14 L15 10"/>',
  rocket: '<path d="M12 2.5 C14.8 4.7 16.5 8.3 16.5 12 L12 16.5 L7.5 12 C7.5 8.3 9.2 4.7 12 2.5Z"/><circle cx="12" cy="9" r="2"/><path d="M7.5 12 L4.5 16 L8 15.5M16.5 12 L19.5 16 L16 15.5M12 17.5 V21"/>',
  mouse: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7 V11"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12 H21M12 3 C14.5 5.6 15.8 8.7 15.8 12 S14.5 18.4 12 21 C9.5 18.4 8.2 15.3 8.2 12 S9.5 5.6 12 3Z"/>',
  medal: '<path d="M8.6 9.2 L6 3 H10 L12 7 L14 3 H18 L15.4 9.2"/><circle cx="12" cy="15" r="5.8"/><circle cx="12" cy="15" r="2.2"/>',
  star: '<path d="M12 3 L14.7 8.9 L21 9.6 L16.3 13.9 L17.8 20 L12 16.7 L6.2 20 L7.7 13.9 L3 9.6 L9.3 8.9 Z" fill="ACCENT" stroke="none"/>',
  trophy: '<path d="M7 4 H17 V9 a5 5 0 0 1 -10 0 Z"/><path d="M7 5.5 H4.2 a3 3 0 0 0 3.4 3.2M17 5.5 H19.8 a3 3 0 0 1 -3.4 3.2M12 14 V17M8.5 20.5 H15.5M10.2 17 H13.8 L14.6 20.5 H9.4 Z"/>',
};
function lineIcon(name, x, y, size, p) {
  const inner = (LINE_ICONS[name] || LINE_ICONS.star).replaceAll('ACCENT', p.accent);
  return `<g transform="translate(${n1(x)} ${n1(y)}) scale(${(size / 24).toFixed(3)})" fill="none" stroke="${p.accent}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}

function introCard(p) {
  const W = 1280, H = 348;
  let body = noise(p, W, H, 17, [], 24, 0.18);
  body += termTitle(40, 54, 'cat intro.md', p);
  // hometown badge: pin + flag + Hai Phong, Vietnam (top right)
  body += `<g class="flip"${ph(0.7)}${MID ? ' opacity="0.13"' : ''}>`
    + `<rect x="${W - 386}" y="26" width="346" height="48" rx="12" fill="${p.bg}" fill-opacity="0.55" stroke="${p.accent}" stroke-opacity="0.6" stroke-width="1.8"/>`
    + lineIcon('pin', W - 368, 36, 28, p)
    + vietnamMark(W - 330, 38, 34)
    + text(W - 284, 58, 'Hai Phong, Vietnam', 20, 'bold')
    + '</g>';
  config.intro.lines.forEach((line, i) => {
    const y = 128 + i * 36, d = 0.6 + i * 0.3;
    body += sq(44, y - 15, 14, i === 0 ? 'fg' : 'f3', 'pop', d, 4, '');
    body += text(76, y, line, i === 0 ? 25 : 20, i === 0 ? 'bold fade' : 'muted fade', 'start', d + 0.12);
  });
  let chipX = 40;
  config.intro.chips.forEach((chip, i) => {
    const cw = chip.label.length * 11 + 64, y = 288, d = 1.9 + i * 0.28;
    body += `<g class="flip"${ph(d)}${MID && d > MID_T ? ' opacity="0.13"' : ''}>`
      + `<rect x="${chipX}" y="${y - 24}" width="${cw}" height="46" rx="12" fill="${p.bg}" fill-opacity="0.55" stroke="${p.accent}" stroke-opacity="0.55" stroke-width="1.8"/>`
      + lineIcon(chip.icon, chipX + 14, y - 14, 26, p)
      + text(chipX + 50, y + 6, chip.label, 17, 'bold') + '</g>';
    chipX += cw + 16;
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function achievementsCard(p) {
  const W = 1280, cols = 2, cellW = (W - 80 - 20) / cols, rowH = 106;
  const rows = Math.ceil(config.achievements.length / cols), H = 92 + rows * rowH + 26;
  let body = noise(p, W, H, 29, [], 24, 0.16);
  body += termTitle(40, 54, 'ls achievements/', p);
  body += group('pop', 0.8, lineIcon('trophy', W - 92, 26, 44, p));
  config.achievements.forEach((a, i) => {
    const x = 40 + (i % cols) * (cellW + 20), y = 88 + Math.floor(i / cols) * rowH;
    const d = 0.45 + (i % cols) * 0.35 + Math.floor(i / cols) * 0.55;
    let inner = `<rect x="${n1(x)}" y="${y}" width="${n1(cellW)}" height="${rowH - 14}" rx="14" fill="${p.bg}" fill-opacity="0.62" stroke="${p.accent}" stroke-opacity="0.42" stroke-width="1.8"/>`
      + sq(x + 18, y + 18, 56, 'f1', '', 0, 12, ' opacity="0.75"')
      + lineIcon(a.icon, x + 29, y + 29, 34, p)
      + text(x + 94, y + 40, a.title, 21, 'bold accent', 'start', 0, '');
    wrap(a.proof, 46).slice(0, 2).forEach((line, li) => {
      inner += text(x + 94, y + 66 + li * 21, line, 15.5, 'muted', 'start', 0);
    });
    body += `<g class="flip"${ph(d)}${MID && d > MID_T ? ' opacity="0.13"' : ''}>${inner}</g>`;
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function stackCard(p) {
  const W = 1280, cols = 9, tileW = (W - 80 - (cols - 1) * 16) / cols, tileH = 122;
  const rows = Math.ceil(config.stack.length / cols), H = 108 + rows * (tileH + 16) + 18;
  let body = noise(p, W, H, 23, [], 24, 0.18);
  body += termTitle(40, 54, 'ls stack/', p);
  config.stack.forEach((t, i) => {
    const x = 40 + (i % cols) * (tileW + 16), y = 92 + Math.floor(i / cols) * (tileH + 16);
    const d = 0.45 + i * 0.16;
    body += `<clipPath id="tile${i}"><rect x="${n1(x)}" y="${y}" width="${n1(tileW)}" height="${tileH}" rx="14"/></clipPath>`;
    body += `<g class="flip"${ph(d)}${MID && d > MID_T ? ' opacity="0.13"' : ''}>`
      + `<rect x="${n1(x)}" y="${y}" width="${n1(tileW)}" height="${tileH}" rx="14" fill="${p.bg}" fill-opacity="0.72" stroke="${p.accent}" stroke-opacity="0.45" stroke-width="1.8"/>`
      + sq(x + 9, y + 9, 9, 'fa', '', 0, 2.5, ' opacity="0.85"')
      + sq(x + tileW - 18, y + 9, 9, 'f3', '', 0, 2.5)
      + logo(x + tileW / 2 - 21, y + 20, 42, t.icon, p)
      + text(x + tileW / 2, y + tileH - 18, t.name, 14.5, 'bold', 'middle')
      + '</g>';
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function statsCard(p) {
  const W = 630, H = 392;
  const items = [
    ['Commits', data.stats.commits], ['Pull requests', data.stats.pullRequests],
    ['Issues', data.stats.issues], ['Stars', data.stats.stars],
    ['Repos', data.stats.repos], ['Followers', data.stats.followers],
  ];
  let body = noise(p, W, H, 31, [], 24, 0.20);
  body += termTitle(36, 54, 'gh stats', p);
  if (sampleAll) body += sampleTag(W, p);
  const base = 322, bw = 64, gap = (W - 72 - items.length * bw) / (items.length - 1);
  const maxLog = Math.log10(Math.max(...items.map(i => i[1]), 10) + 1);
  // baseline row of squares
  let baseline = '';
  for (let gx = 36; gx < W - 40; gx += 18) baseline += sq(gx, base + 4, 12, 'f2', '', 0, 3);
  body += group('pop', 0.55, baseline);
  items.forEach(([label, v], i) => {
    const x = 36 + i * (bw + gap);
    const blocks = Math.max(1, Math.round((Math.log10(v + 1) / maxLog) * 11));
    let tower = '';
    for (let b = 0; b < blocks; b++) {
      const top = b === blocks - 1;
      tower += rect(x, base - (b + 1) * 16, bw, 12.5, top ? 'fg' : `f${Math.min(6, 2 + Math.floor(b / 2))}`, '', 0, 4);
    }
    body += group('pop', 0.5 + i * 0.22, tower);
    body += sq(x + bw / 2 - 5, base - blocks * 16 - 38, 10, 'fh', 'pop', 0.9 + i * 0.22 + blocks * 0.11, 3, '');
    body += text(x + bw / 2, base - blocks * 16 - 14, String(v), 25, 'bold accent fade', 'middle',
      1.0 + i * 0.22 + blocks * 0.11, '');
    label.split(' ').forEach((w, wi) => {
      body += text(x + bw / 2, base + 40 + wi * 20, w, 15, 'muted fade', 'middle', 1.1 + i * 0.22);
    });
  });
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function languagesCard(p) {
  const W = 630, H = 392;
  let body = noise(p, W, H, 37, [], 24, 0.20);
  body += termTitle(36, 54, 'gh languages', p);
  if (sampleAll) body += sampleTag(W, p);
  const total = data.languages.reduce((a, l) => a + l.size, 0) || 1;
  const top = data.languages.slice(0, 6);
  const other = 100 - top.reduce((a, l) => a + Math.round(l.size / total * 100), 0);
  const slices = top.map(l => ({ name: l.name, pct: Math.round(l.size / total * 100), color: l.color || p.accent }));
  if (other > 0) slices.push({ name: 'Other', pct: other, color: p.muted });
  // 10x10 mosaic, one square = 1%, filling in a diagonal wave
  const cell = 20, gap = 4, ox = 40, oy = 92;
  let idx = 0;
  const mosaic = new Map();
  const mosaicSq = (gx, gy, color) => {
    const band = Math.floor((gx + gy) / 3);
    mosaic.set(band, (mosaic.get(band) || '') + sq(ox + gx * (cell + gap), oy + gy * (cell + gap), cell, color, '', 0, 4.5));
  };
  for (const s of slices) for (let k = 0; k < s.pct && idx < 100; k++, idx++) mosaicSq(idx % 10, Math.floor(idx / 10), s.color);
  while (idx < 100) { mosaicSq(idx % 10, Math.floor(idx / 10), 'fe'); idx++; }
  for (const [band, inner] of [...mosaic.entries()].sort((a, b) => a[0] - b[0]))
    body += group('band', 0.45 + band * 0.27, inner);
  slices.forEach((s, i) => {
    const y = 114 + i * 36, d = 0.8 + i * 0.2;
    body += sq(336, y - 16, 18, s.color, 'pop', d, 4.5, '');
    body += text(364, y, s.name, 18, 'fade', 'start', d + 0.1);
    body += text(W - 40, y, `${s.pct}%`, 18, 'bold accent fade', 'end', d + 0.18, '');
  });
  body += text(40, H - 24, 'Share of code in my own public repos', 14, 'muted fade', 'start', 2.2);
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function streakCard(p) {
  const W = 1280, H = 412;
  const cal = data.calendar, weeks = cal.weeks;
  let body = noise(p, W, H, 41, [[36, 92, 1160, 176]], 24, 0.16);
  body += termTitle(40, 54, 'gh contributions --year', p);
  if (cal.sample) body += sampleTag(W, p, 'Sample data - waiting for first Actions run');
  const flat = weeks.flatMap((w, wi) => w.map((c, di) => ({ c, wi, di })));
  let best = { start: 0, len: 0 }, runStart = 0, run = 0;
  flat.forEach((d, i) => {
    if (d.c > 0) { if (!run) runStart = i; run++; if (run > best.len) best = { start: runStart, len: run }; }
    else run = 0;
  });
  const inStreak = new Set(Array.from({ length: best.len }, (_, k) => best.start + k));
  const cell = 17.5, gap = 4.4, ox = 46, oy = 102;
  const weekBands = new Map(), trailChunks = new Map();
  flat.forEach((d, i) => {
    const x = ox + d.wi * (cell + gap), y = oy + d.di * (cell + gap);
    const level = d.c === 0 ? -1 : Math.min(6, 1 + Math.floor(Math.log2(d.c + 1) * 1.6));
    if (inStreak.has(i)) {
      const chunk = Math.floor((i - best.start) / 4);
      trailChunks.set(chunk, (trailChunks.get(chunk) || '')
        + sq(x - 3, y - 3, cell + 6, 'fa', '', 0, 5, ' opacity="0.22"')
        + sq(x, y, cell, 'fg', '', 0, 4)
        + sq(x + cell * 0.32, y + cell * 0.32, cell * 0.36, 'fh', '', 0, 2));
    } else {
      const band = Math.floor(d.wi / 3);
      weekBands.set(band, (weekBands.get(band) || '')
        + sq(x, y, cell, level < 0 ? 'fe' : `f${level}`, '', 0, 4));
    }
  });
  for (const [band, inner] of [...weekBands.entries()].sort((a, b) => a[0] - b[0]))
    body += group('band', 0.4 + band * 0.1, inner);
  for (const [chunk, inner] of [...trailChunks.entries()].sort((a, b) => a[0] - b[0]))
    body += group('pop', 1.5 + chunk * 0.6, inner);
  const gy = oy + 7 * (cell + gap) + 52;
  body += text(46, gy, `${cal.total.toLocaleString('en-US')}`, 30, 'bold accent fade', 'start', 2.4, '');
  body += text(46 + cal.total.toLocaleString('en-US').length * 19 + 22, gy, 'contributions in the last year', 19, 'fade', 'start', 2.55);
  body += text(700, gy, `${cal.longestStreak} days`, 30, 'bold accent fade', 'start', 2.8, '');
  body += text(700 + `${cal.longestStreak} days`.length * 19 + 16, gy, 'longest streak', 19, 'fade', 'start', 2.95);
  body += text(46, gy + 36, 'Bright trail = the longest streak, lighting up day by day', 15, 'muted fade', 'start', 3.2);
  body += text(998, gy + 36, 'Less', 14, 'muted fade', 'start', 3.2);
  body += group('pop', 2.7, p.shades.map((s, i) => sq(1048 + i * 25, gy + 22, 18, `f${i}`, '', 0, 4)).join(''));
  body += text(1048 + 7 * 25 + 8, gy + 36, 'More', 14, 'muted fade', 'start', 3.2);
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function projectsHeading(p) {
  const W = 1280, H = 128;
  let body = noise(p, W, H, 7, [[430, 34, 420, 60]], 20, 0.34);
  body += text(W / 2 - 196, 82, '$', 36, 'accent bold fade', 'middle', 0.4, '');
  body += text(W / 2 + 26, 82, 'ls projects/', 36, 'bold fade', 'middle', 0.55);
  body += MID
    ? sq(W / 2 + 196, 52, 16, 'fa', '', 0, 3, '')
    : `<rect class="blink fa" x="${W / 2 + 196}" y="52" width="16" height="28" rx="3"/>`;
  for (let c = 0; c < 5; c++) {
    let inner = '';
    for (let i = c * 5; i < c * 5 + 5; i++)
      inner += sq(W / 2 - 212 + i * 17.5, 98, 12, i < 6 ? 'fa' : i < 15 ? 'f4' : 'f2', '', 0, 3);
    body += group('pop', 0.7 + c * 0.25, inner);
  }
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

const LANG_COLORS = { JavaScript: '#f1e05a', TypeScript: '#3178c6', Rust: '#dea584', HTML: '#e34c26', Python: '#3572A5', CSS: '#663399' };
function wrap(str, n) {
  const words = str.split(' '), lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > n) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}
function cornerPixels(p, w, h, seedDelay) {
  let out = '';
  const clusters = [[20, 20, 1, 1], [w - 20, 20, -1, 1], [20, h - 20, 1, -1], [w - 20, h - 20, -1, -1]];
  clusters.forEach(([cx, cy, dx, dy], ci) => {
    out += group('pop', seedDelay + ci * 0.12,
      sq(cx - 6, cy - 6, 12, 'fa', '', 0, 3)
      + sq(cx - 5 + dx * 18, cy - 5, 10, 'f4', '', 0, 3)
      + sq(cx - 5, cy - 5 + dy * 18, 10, 'f4', '', 0, 3));
  });
  return out;
}
function projectCard(p, proj, i) {
  const W = 630, H = 262, d0 = 0.35 + i * 0.22;
  let body = noise(p, W, H, 53 + i * 6, [], 24, 0.20);
  body += sq(38, 32, 17, 'fg', 'pop', d0, 4.5, '');
  body += text(68, 48, proj.repo, 23, 'bold accent fade', 'start', d0 + 0.15, '');
  body += text(W - 40, 48, `./${proj.name.toLowerCase()}`, 14, 'muted fade', 'end', d0 + 0.3);
  wrap(proj.description, 52).slice(0, 3).forEach((line, li) => {
    body += text(38, 96 + li * 28, line, 17, 'fade', 'start', d0 + 0.35 + li * 0.18);
  });
  const y = H - 46;
  body += `<circle class="pulse" cx="48" cy="${y - 6}" r="8.5" fill="${LANG_COLORS[proj.language] || p.accent}"/>`;
  body += text(68, y, proj.language, 16, 'fade', 'start', d0 + 0.9);
  let tx = 216;
  for (const tag of proj.tags) {
    const tw = tag.length * 10 + 28;
    body += `<g class="flip"${ph(d0 + 1.05)}${MID && d0 + 1.05 > MID_T ? ' opacity="0.13"' : ''}>`
      + `<rect x="${tx}" y="${y - 25}" width="${tw}" height="34" rx="17" fill="${p.accent}" fill-opacity="0.12" stroke="${p.accent}" stroke-width="2"/>`
      + text(tx + tw / 2, y - 2, tag, 14, 'accent bold', 'middle') + '</g>';
    tx += tw + 12;
  }
  body += cornerPixels(p, W, H, d0);
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function linkButton(p, link, i) {
  const W = 300, H = 100, d = 0.35 + i * 0.2;
  let body = noise(p, W, H, 71 + i * 4, [[14, 14, 230, 72]], 20, 0.30);
  body += `<clipPath id="linkClip"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="17"/></clipPath>`;
  body += `<g class="flip"${ph(d)}${MID && d > MID_T ? ' opacity="0.13"' : ''}>`
    + logo(27, 25, 50, link.icon, p)
    + text(96, 48, link.label, 21, 'bold')
    + text(96, 76, link.handle.includes('@gmail') ? link.handle.split('@')[0] : link.handle, 13, 'muted')
    + '</g>';
  if (!MID) body += `<g clip-path="url(#linkClip)"><rect class="shine" x="0" y="-6" width="44" height="${H + 12}" fill="${p.hot}" opacity="0" style="--sh:${W + 90}px;animation-delay:${(i * 0.16 - LOOP).toFixed(3)}s"/></g>`;
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function footerCard(p) {
  const W = 1280, H = 176;
  let body = noise(p, W, H, 83, [], 24, 0.20);
  body += termTitle(40, 56, 'git push origin main', p, 0.3);
  const bw = 800, bx = 40, by = 92;
  body += `<rect x="${bx}" y="${by}" width="${bw}" height="24" rx="7" fill="${p.empty}"/>`;
  const seg = 28, sw = bw / seg;
  for (let c = 0; c < seg / 4; c++) {
    let inner = '';
    for (let i = c * 4; i < c * 4 + 4; i++) {
      const head = i === seg - 1;
      inner += rect(bx + i * sw + 2, by + 3.5, sw - 4, 17, head ? 'fh' : `f${2 + Math.floor(i / 6)}`, '', 0, 3.5);
    }
    body += group('pop', 0.7 + c * 0.4, inner);
  }
  body += text(bx + bw + 30, by + 20, '100%', 23, 'accent bold fade', 'start', 3.6, '');
  body += sq(bx + bw + 118, by + 3, 18, 'fg', 'pop', 3.8, 4.5, '');
  body += sq(bx + bw + 123, by + 8, 8, 'fh', 'pop', 3.95, 2);
  body += text(40, 152, 'Everything up-to-date. Thanks for stopping by.', 18, 'muted fade', 'start', 4.1);
  body += chrome(p, W, H);
  return svgDoc(W, H, p, body);
}

function sampleData() {
  const rand = rnd(20251220), weeks = [];
  for (let w = 0; w < 53; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) { const r = rand(); week.push(r < 0.3 ? 0 : Math.floor(rand() * 12) + 1); }
    weeks.push(week);
  }
  const flat = weeks.flat();
  let longest = 0, run = 0;
  for (const c of flat) { run = c > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  return {
    sample: true,
    stats: { commits: 500, pullRequests: 20, issues: 10, stars: 25, repos: 15, followers: 5 },
    languages: [
      { name: 'JavaScript', size: 46, color: '#f1e05a' }, { name: 'TypeScript', size: 20, color: '#3178c6' },
      { name: 'Rust', size: 15, color: '#dea584' }, { name: 'CSS', size: 10, color: '#663399' },
      { name: 'HTML', size: 6, color: '#e34c26' }, { name: 'Python', size: 3, color: '#3572A5' },
    ],
    calendar: { sample: true, total: flat.reduce((a, b) => a + b, 0), longestStreak: longest, weeks },
  };
}

// ---------- write cards + README ----------
const outDir = MID ? 'profile/cards-mid' : 'profile/cards';
await mkdir(`${root}/${outDir}`, { recursive: true });
const builders = [
  ['header', (p, m) => headerCard(p, m), 'NG.DUY - builder of automation tools, desktop apps, reverse-engineering projects and vibe-coding videos, Hai Phong, Vietnam'],
  ['intro', p => introCard(p), 'Intro: NG.DUY, builder from Hai Phong, Vietnam - automation, desktop apps, reverse engineering, content creator'],
  ['about', p => aboutCard(p), 'About, shown as a git log'],
  ['achievements', p => achievementsCard(p), 'Achievements: AUTO-QUEST, Auto Onluyen platform, Zeyoz, Smailwolf M3 Pro driver, OpenNOW-ORC, Focus-Wind port, vibe-coding content, AbsentMotion fork'],
  ['stack', p => stackCard(p), 'Tech stack'],
  ['stats', p => statsCard(p), 'GitHub stats'],
  ['languages', p => languagesCard(p), 'Language mix'],
  ['streak', p => streakCard(p), 'Contribution activity and longest streak'],
  ['projects-heading', p => projectsHeading(p), 'Featured projects'],
  ...config.projects.map((proj, i) => [`project-${i + 1}`, p => projectCard(p, proj, i), `${proj.repo}: ${proj.description}`]),
  ...config.links.map((link, i) => [`link-${i + 1}`, p => linkButton(p, link, i), `${link.label}: ${link.handle}`]),
  ['footer', p => footerCard(p), 'git push origin main - everything up-to-date'],
];
for (const [name, build] of builders) {
  for (const mode of ['dark', 'light']) {
    await writeFile(`${root}/${outDir}/${name}-${mode}.svg`, build(PALETTES[mode], mode));
  }
}
if (!MID) {
  const pic = (name, alt, width) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg?v=7"><img src="profile/cards/${name}-light.svg?v=7" width="${width}" alt="${esc(alt)}"></picture>`;
  const altOf = name => builders.find(b => b[0] === name)[2];
  const readme = [
    pic('header', altOf('header'), '100%'), '',
    pic('intro', altOf('intro'), '100%'), '',
    pic('about', altOf('about'), '100%'), '',
    pic('achievements', altOf('achievements'), '100%'), '',
    pic('stack', altOf('stack'), '100%'), '',
    pic('stats', altOf('stats'), '49%') + ' ' + pic('languages', altOf('languages'), '49%'), '',
    pic('streak', altOf('streak'), '100%'), '',
    pic('projects-heading', altOf('projects-heading'), '100%'), '',
    ...config.projects.map((proj, i) =>
      `<a href="https://github.com/${proj.repo}">${pic(`project-${i + 1}`, altOf(`project-${i + 1}`), '49%')}</a>` + (i % 2 ? '\n' : ' ')),
    '',
    config.links.map((link, i) => `<a href="${link.url}">${pic(`link-${i + 1}`, altOf(`link-${i + 1}`), '23%')}</a>`).join(' '), '',
    pic('footer', altOf('footer'), '100%'), '',
  ].join('\n');
  await writeFile(`${root}/README.md`, readme);
}
console.log(`Rendered ${builders.length * 2} SVGs${MID ? ' (MID-BUILD frame -> profile/cards-mid)' : ' + README.md'}${sampleAll ? ' (SAMPLE DATA)' : ''}${data.calendar.sample ? ' (calendar: sample)' : ''}`);
