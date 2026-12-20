// Render every profile card as animated SVG (light + dark) and write README.md.
// Everything is squares, like the GitHub contribution graph. CSS keyframes only.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';
const config = JSON.parse(await readFile(`${root}/profile/config.json`, 'utf8'));
let data;
try { data = JSON.parse(await readFile(`${root}/profile/data/github.json`, 'utf8')); }
catch { data = null; }
const sampleAll = !data;
if (!data) data = sampleData();

// ---------- palette: full orange family ----------
const PALETTES = {
  dark: {
    bg: '#140d08', card: '#1c130c', border: '#40260f', text: '#f7ead9', muted: '#c4a582',
    empty: '#2a1a0f', accent: '#ff7a1a', accentSoft: '#ffb25e',
    shades: ['#33190a', '#572a0d', '#7d3c10', '#a34f12', '#cc6414', '#f07d1a', '#ffa04d'],
  },
  light: {
    bg: '#fff6ec', card: '#fffdf9', border: '#f0d3b3', text: '#331d0c', muted: '#96683f',
    empty: '#f7e3cc', accent: '#e85d04', accentSoft: '#f48c06',
    shades: ['#ffe3c2', '#ffcb94', '#ffb25e', '#ff922b', '#f76707', '#e8590c', '#c2410c'],
  },
};
const LOOP = 12; // seconds, build / hold / clear / rebuild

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

function svgDoc(w, h, p, body, extraCss = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
<style>
${FONT_CSS}
text{font-family:'JBM',ui-monospace,monospace;fill:${p.text}}
.muted{fill:${p.muted}} .accent{fill:${p.accent}} .bold{font-weight:700}
@keyframes pop{0%,4%{opacity:.12;transform:scale(.4)}14%,88%{opacity:1;transform:scale(1)}96%,100%{opacity:.12;transform:scale(.4)}}
@keyframes fadeUp{0%,6%{opacity:0;transform:translateY(10px)}16%,90%{opacity:1;transform:translateY(0)}97%,100%{opacity:0;transform:translateY(10px)}}
@keyframes drawLine{0%,8%{stroke-dashoffset:var(--len)}30%,90%{stroke-dashoffset:0}97%,100%{stroke-dashoffset:var(--len)}}
@keyframes flipIn{0%,6%{opacity:0;transform:rotateX(88deg)}18%,90%{opacity:1;transform:rotateX(0)}97%,100%{opacity:0;transform:rotateX(88deg)}}
@keyframes growBar{0%,8%{transform:scaleX(0)}34%,90%{transform:scaleX(1)}97%,100%{transform:scaleX(0)}}
.pop{transform-box:fill-box;transform-origin:center;animation:pop ${LOOP}s ease-in-out infinite}
.fade{animation:fadeUp ${LOOP}s ease-in-out infinite}
.flip{transform-box:fill-box;transform-origin:center;animation:flipIn ${LOOP}s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
${extraCss}
</style>
<rect width="${w}" height="${h}" rx="18" fill="${p.bg}"/>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="17" fill="${p.card}" stroke="${p.border}" stroke-width="2"/>
${body}
</svg>`;
}
const sq = (x, y, s, fill, cls = '', delay = 0, r = 2) =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="${fill}"${delay ? ` style="animation-delay:${delay.toFixed(2)}s"` : ''}/>`;
const text = (x, y, str, size, cls = '', anchor = 'start', delay = 0) =>
  `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}"${delay ? ` style="animation-delay:${delay.toFixed(2)}s"` : ''}>${esc(str)}</text>`;
function title(x, y, str, p) {
  return sq(x, y - 13, 14, p.accent, 'pop', 0, 3) + text(x + 24, y, str, 21, 'bold fade');
}
function sampleTag(w, p, label = 'Sample data') {
  return text(w - 28, 34, label, 13, 'muted fade', 'end');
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
};

// ---------- avatar -> 40x40 luminance grid ----------
async function avatarGrid() {
  const { data: px, info } = await sharp(`${root}/${config.avatar}`)
    .extract({ left: 195, top: 35, width: 575, height: 575 }) // tight face crop, hair to chin
    .resize(40, 40).greyscale().raw().toBuffer({ resolveWithObject: true });
  const vals = [...px].sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.04)], hi = vals[Math.floor(vals.length * 0.96)];
  return [...px].map(v => Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo))));
}
const AVATAR = await avatarGrid();

function vietnamMark(x, y, s) {
  // clean vector flag mark: red field, yellow star. No emoji.
  const cx = x + s / 2, cy = y + s / 2, R = s * 0.32, r = R * 0.42;
  let pts = '';
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r : R, a = -Math.PI / 2 + i * Math.PI / 5;
    pts += `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)} `;
  }
  return `<g><rect x="${x}" y="${y}" width="${s}" height="${s * 0.72}" rx="3" fill="#da251d"/><polygon points="${pts}" fill="#ffde00"/></g>`;
}

// ---------- cards ----------
function headerCard(p, mode) {
  const W = 1280, H = 420, rand = rnd(42);
  let body = '';
  // background: empty contribution squares
  for (let gy = 0; gy < 21; gy++) for (let gx = 0; gx < 64; gx++) {
    const x = 10 + gx * 20, y = 10 + gy * 20;
    if (x < 470 && y < 410) continue; // photo zone
    const lit = rand() < 0.16;
    body += sq(x, y, 14, lit ? p.shades[1 + Math.floor(rand() * 3)] : p.empty, lit ? 'pop' : '', rand() * 2.2, 3);
  }
  // photo: 40x40 rounded squares, 7 orange shades, flipped per mode
  const cell = 9.4, gap = 0.6, ox = 44, oy = 22;
  for (let i = 0; i < 1600; i++) {
    const gx = i % 40, gy = Math.floor(i / 40), lum = AVATAR[i];
    const idx = mode === 'dark' ? Math.round(lum * 6) : 6 - Math.round(lum * 6);
    body += sq(ox + gx * (cell + gap), oy + gy * (cell + gap), cell, p.shades[idx], 'pop', (gx + gy) * 0.012, 2.4);
  }
  // name in pixel font, squares light up left to right
  const name = config.displayName, cs = 15, cg = 4, nx = 520, ny = 92;
  [...name].forEach((ch, li) => {
    GLYPHS[ch].forEach((row, ry) => [...row].forEach((c, rx) => {
      const x = nx + (li * 6 + rx) * (cs + cg), y = ny + ry * (cs + cg);
      if (c === '#') body += sq(x, y, cs, p.accent, 'pop', 0.35 + (li * 6 + rx) * 0.045, 3.5);
      else body += sq(x, y, cs, p.empty, '', 0, 3.5);
    }));
  });
  const roleY = ny + 7 * (cs + cg) + 52;
  wrap(config.role, 46).slice(0,2).forEach((line,li)=>{ body += text(nx, roleY + li*30, line, 21, 'fade', 'start', 1.5 + li*0.2); });
  body += vietnamMark(nx, roleY + 48, 34);
  body += text(nx + 46, roleY + 73, `${config.location}  ·  github.com/${config.username}`, 20, 'muted fade', 'start', 1.8);
  return svgDoc(W, H, p, body);
}

function aboutCard(p) {
  const W = 1280, rowH = 64, H = 92 + config.about.length * rowH + 18;
  let body = title(40, 52, '$ git log --graph --oneline', p);
  const x = 74, y0 = 104, len = (config.about.length - 1) * rowH;
  body += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + len}" stroke="${p.accent}" stroke-width="3" stroke-dasharray="${len}" style="--len:${len};animation:drawLine ${LOOP}s ease-in-out infinite"/>`;
  config.about.forEach((c, i) => {
    const y = y0 + i * rowH;
    const hash = createHash('sha1').update(c.message).digest('hex').slice(0, 7);
    body += sq(x - 8, y - 8, 16, i === 0 ? p.accent : p.shades[3], 'pop', 0.4 + i * 0.35, 4);
    body += text(x + 34, y + 2, hash, 19, 'accent bold fade', 'start', 0.5 + i * 0.35);
    body += text(x + 140, y + 2, c.message + (i === 0 ? '  (HEAD -> main)' : ''), 20, 'fade', 'start', 0.55 + i * 0.35);
    body += text(x + 140, y + 28, c.detail, 16, 'muted fade', 'start', 0.65 + i * 0.35);
  });
  return svgDoc(W, H, p, body);
}

function iconPath(slug) {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  const icon = simpleIcons[key] || Object.values(simpleIcons).find(i => i.slug === slug);
  return icon ? { path: icon.path, hex: '#' + icon.hex } : null;
}
function logo(x, y, size, slug, p) {
  const icon = iconPath(slug);
  if (!icon) { // simple line icon fallback: square with dot
    return `<g stroke="${p.accent}" stroke-width="2.4" fill="none"><rect x="${x + 4}" y="${y + 4}" width="${size - 8}" height="${size - 8}" rx="6"/><circle cx="${x + size / 2}" cy="${y + size / 2}" r="4" fill="${p.accent}"/></g>`;
  }
  const s = size / 24;
  const fill = ['#000000','#010101','#181717','#24292f'].includes(icon.hex.toLowerCase()) ? p.text : icon.hex;
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${icon.path}" fill="${fill}"/></g>`;
}

function stackCard(p) {
  const W = 1280, cols = 8, tileW = (W - 80 - (cols - 1) * 16) / cols, tileH = 118;
  const rows = Math.ceil(config.stack.length / cols), H = 96 + rows * (tileH + 16) + 12;
  let body = title(40, 52, 'Stack', p);
  config.stack.forEach((t, i) => {
    const x = 40 + (i % cols) * (tileW + 16), y = 80 + Math.floor(i / cols) * (tileH + 16);
    body += `<g class="flip" style="animation-delay:${(0.3 + i * 0.14).toFixed(2)}s">`
      + `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="2"/>`
      + logo(x + tileW / 2 - 21, y + 16, 42, t.icon, p)
      + text(x + tileW / 2, y + tileH - 18, t.name, 16, 'bold', 'middle') + '</g>';
  });
  return svgDoc(W, H, p, body);
}

function statsCard(p) {
  const W = 630, H = 380;
  const items = [
    ['Commits', data.stats.commits], ['Pull requests', data.stats.pullRequests],
    ['Issues', data.stats.issues], ['Stars', data.stats.stars],
    ['Repos', data.stats.repos], ['Followers', data.stats.followers],
  ];
  let body = title(36, 52, 'GitHub stats', p);
  if (sampleAll) body += sampleTag(W, p);
  const base = 318, maxH = 196, bw = 62, gap = (W - 72 - items.length * bw) / (items.length - 1);
  const maxLog = Math.log10(Math.max(...items.map(i => i[1]), 10) + 1);
  items.forEach(([label, v], i) => {
    const x = 36 + i * (bw + gap);
    const blocks = Math.max(1, Math.round((Math.log10(v + 1) / maxLog) * 12));
    for (let b = 0; b < blocks; b++) {
      body += sq(x, base - (b + 1) * 17, bw, p.shades[Math.min(6, 2 + Math.floor(b / 2))], 'pop', 0.4 + i * 0.18 + b * 0.09, 4)
        .replace(`width="${bw}" height="${bw}"`, `width="${bw}" height="13"`);
    }
    body += text(x + bw / 2, base - blocks * 17 - 14, String(v), 22, 'bold accent fade', 'middle', 0.8 + i * 0.18);
    const words = label.split(' ');
    words.forEach((w, wi) => { body += text(x + bw / 2, base + 28 + wi * 20, w, 15, 'muted fade', 'middle', 0.9 + i * 0.18); });
  });
  return svgDoc(W, H, p, body);
}

function languagesCard(p) {
  const W = 630, H = 380;
  let body = title(36, 52, 'Languages', p);
  if (sampleAll) body += sampleTag(W, p);
  const total = data.languages.reduce((a, l) => a + l.size, 0) || 1;
  const top = data.languages.slice(0, 6);
  const other = 100 - top.reduce((a, l) => a + Math.round(l.size / total * 100), 0);
  const slices = top.map(l => ({ name: l.name, pct: Math.round(l.size / total * 100), color: l.color || p.accent }));
  if (other > 0) slices.push({ name: 'Other', pct: other, color: p.muted });
  // 10x10 grid, one square = 1%
  const cell = 19, gap = 4, ox = 40, oy = 84;
  let idx = 0;
  for (const s of slices) for (let k = 0; k < s.pct && idx < 100; k++, idx++) {
    body += sq(ox + (idx % 10) * (cell + gap), oy + Math.floor(idx / 10) * (cell + gap), cell, s.color, 'pop', 0.3 + idx * 0.02, 4);
  }
  slices.forEach((s, i) => {
    const y = 116 + i * 38;
    body += sq(330, y - 15, 17, s.color, 'pop', 0.6 + i * 0.15, 4);
    body += text(358, y, `${s.name}  ${s.pct}%`, 18, 'fade', 'start', 0.7 + i * 0.15);
  });
  body += text(40, H - 26, 'Share of code in my own public repos', 14, 'muted fade', 'start', 1.4);
  return svgDoc(W, H, p, body);
}

function streakCard(p) {
  const W = 1280, H = 400;
  const cal = data.calendar, weeks = cal.weeks;
  let body = title(40, 52, 'Activity', p);
  if (cal.sample) body += sampleTag(W, p, 'Sample data - waiting for first Actions run');
  // find longest streak span for the light-up sweep
  const flat = weeks.flatMap((w, wi) => w.map((c, di) => ({ c, wi, di })));
  let best = { start: 0, len: 0 }, runStart = 0, run = 0;
  flat.forEach((d, i) => {
    if (d.c > 0) { if (!run) runStart = i; run++; if (run > best.len) best = { start: runStart, len: run }; }
    else run = 0;
  });
  const inStreak = new Set(Array.from({ length: best.len }, (_, k) => best.start + k));
  const cell = 17, gap = 4.6, ox = 44, oy = 104;
  flat.forEach((d, i) => {
    const x = ox + d.wi * (cell + gap), y = oy + d.di * (cell + gap);
    const level = d.c === 0 ? -1 : Math.min(6, 1 + Math.floor(Math.log2(d.c + 1) * 1.6));
    const fill = level < 0 ? p.empty : p.shades[level];
    // richer motion: wave across weeks + streak days light up one by one, brighter
    const delay = inStreak.has(i) ? 1.1 + (i - best.start) * 0.16 : (d.wi * 0.045 + d.di * 0.07);
    body += sq(x, y, cell, inStreak.has(i) ? p.accent : fill, 'pop', delay, 3.5);
  });
  const gy = oy + 7 * (cell + gap) + 40;
  body += text(44, gy, `${cal.total.toLocaleString('en-US')} contributions in the last year`, 20, 'bold fade', 'start', 1.2);
  body += text(620, gy, `Longest streak: ${cal.longestStreak} days`, 20, 'accent bold fade', 'start', 1.5);
  body += text(44, gy + 34, 'Bright squares = the longest streak, lighting up day by day', 15, 'muted fade', 'start', 1.8);
  // legend
  body += text(1010, gy + 34, 'Less', 14, 'muted fade', 'start', 1.8);
  p.shades.forEach((s, i) => { body += sq(1062 + i * 24, gy + 20, 17, s, 'pop', 1.6 + i * 0.1, 3.5); });
  body += text(1062 + 7 * 24 + 6, gy + 34, 'More', 14, 'muted fade', 'start', 1.8);
  return svgDoc(W, H, p, body);
}

function projectsHeading(p) {
  const W = 1280, H = 118, rand = rnd(7);
  let body = '';
  for (let gx = 0; gx < 64; gx++) {
    if (rand() < 0.5) body += sq(10 + gx * 20, 14, 14, p.shades[1 + Math.floor(rand() * 4)], 'pop', rand() * 1.6, 3);
    if (rand() < 0.5) body += sq(10 + gx * 20, H - 28, 14, p.shades[1 + Math.floor(rand() * 4)], 'pop', rand() * 1.6, 3);
  }
  body += text(W / 2, 74, 'Featured projects', 34, 'bold fade', 'middle', 0.4);
  return svgDoc(W, H, p, body);
}

const LANG_COLORS = { JavaScript: '#f1e05a', TypeScript: '#3178c6', Rust: '#dea584', HTML: '#e34c26', Python: '#3572A5', CSS: '#663399' };
function wrap(str, n) {
  const words = str.split(' '), lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > n) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}
function projectCard(p, proj, i) {
  const W = 630, H = 252;
  let body = sq(36, 30, 16, p.accent, 'pop', 0.3 + i * 0.2, 4);
  body += text(64, 46, proj.repo, 23, 'bold accent fade', 'start', 0.4 + i * 0.2);
  wrap(proj.description, 52).slice(0, 3).forEach((line, li) => {
    body += text(36, 92 + li * 27, line, 17, 'fade', 'start', 0.6 + i * 0.2 + li * 0.15);
  });
  const y = H - 44;
  body += `<circle class="pop" cx="46" cy="${y - 6}" r="8" fill="${LANG_COLORS[proj.language] || p.accent}" style="animation-delay:${0.9 + i * 0.2}s"/>`;
  body += text(64, y, proj.language, 16, 'fade', 'start', 1 + i * 0.2);
  let tx = 210;
  for (const tag of proj.tags) {
    const tw = tag.length * 10 + 26;
    body += `<g class="flip" style="animation-delay:${(1.1 + i * 0.2).toFixed(2)}s"><rect x="${tx}" y="${y - 24}" width="${tw}" height="32" rx="16" fill="none" stroke="${p.accent}" stroke-width="2"/>${text(tx + tw / 2, y - 2, tag, 14, 'accent', 'middle')}</g>`;
    tx += tw + 12;
  }
  return svgDoc(W, H, p, body);
}

function linkButton(p, link, i) {
  const W = 300, H = 96;
  const body = `<g class="flip" style="animation-delay:${(0.3 + i * 0.18).toFixed(2)}s">`
    + logo(26, 24, 48, link.icon, p)
    + text(92, 46, link.label, 21, 'bold')
    + text(92, 74, link.handle.length > 24 ? link.handle.slice(0, 23) + '...' : link.handle, 14, 'muted')
    + '</g>';
  return svgDoc(W, H, p, body);
}

function footerCard(p) {
  const W = 1280, H = 168;
  let body = text(40, 58, '$ git push origin main', 22, 'bold fade', 'start', 0.3);
  const bw = 760, bx = 40, by = 82;
  body += `<rect x="${bx}" y="${by}" width="${bw}" height="22" rx="6" fill="${p.empty}"/>`;
  const seg = 24, sw = bw / seg;
  for (let i = 0; i < seg; i++) {
    body += `<rect class="pop" x="${bx + i * sw + 2}" y="${by + 3}" width="${sw - 4}" height="16" rx="3" fill="${p.shades[2 + Math.floor(i / 6)]}" style="animation-delay:${(0.5 + i * 0.09).toFixed(2)}s"/>`;
  }
  body += text(bx + bw + 28, by + 18, '100%', 20, 'accent bold fade', 'start', 2.6);
  body += text(40, 142, 'Everything up-to-date. Thanks for stopping by.', 18, 'muted fade', 'start', 2.9);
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
await mkdir(`${root}/profile/cards`, { recursive: true });
const builders = [
  ['header', (p, m) => headerCard(p, m), 'DUYZOZ - builder of automation tools, desktop apps and reverse-engineering projects, Vietnam'],
  ['about', p => aboutCard(p), 'About, shown as a git log'],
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
    await writeFile(`${root}/profile/cards/${name}-${mode}.svg`, build(PALETTES[mode], mode));
  }
}
const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const altOf = name => builders.find(b => b[0] === name)[2];
const readme = [
  pic('header', altOf('header'), '100%'), '',
  pic('about', altOf('about'), '100%'), '',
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
console.log(`Rendered ${builders.length * 2} SVGs + README.md${sampleAll ? ' (SAMPLE DATA)' : ''}${data.calendar.sample ? ' (calendar: sample)' : ''}`);
