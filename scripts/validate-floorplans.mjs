// Validates the room polygons in src/data/floorplans/*.json.
// Every room must be a clean, closed, clockwise, axis-aligned polygon with no
// self-intersections, no stray (collinear/duplicate) vertices, no overlap with
// other rooms, and a label point that sits inside it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/data/floorplans');
const EPS = 0.01;
const errs = [];
let rooms = 0;

const area2 = (p) => p.reduce((a, [x0, y0], i) => { const [x1, y1] = p[(i + 1) % p.length]; return a + (x0 * y1 - x1 * y0); }, 0);
function inside(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function crosses(a, b, c, d) {
  // proper or touching intersection of segment ab with cd (non-adjacent edges)
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const on = (p, q, r) => Math.min(p[0], q[0]) - EPS <= r[0] && r[0] <= Math.max(p[0], q[0]) + EPS && Math.min(p[1], q[1]) - EPS <= r[1] && r[1] <= Math.max(p[1], q[1]) + EPS;
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b));
}

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const plan = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  for (const fl of plan.floors) {
    const polys = [];
    (fl.rooms || []).forEach((r, idx) => {
      const tag = `${file} ${fl.id} #${idx} "${r.label}"`;
      const p = r.poly;
      if (!p || !p.length) { errs.push(`${tag}: no polygon`); return; }
      rooms++;
      if (p.length < 4) errs.push(`${tag}: fewer than 4 vertices`);
      const f0 = p[0], l0 = p[p.length - 1];
      if (f0[0] === l0[0] && f0[1] === l0[1]) errs.push(`${tag}: ring repeats its first vertex (should be implicitly closed)`);
      const n = p.length;
      for (let i = 0; i < n; i++) {
        const a = p[i], b = p[(i + 1) % n], c = p[(i + 2) % n];
        const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
        if (dx < EPS && dy < EPS) errs.push(`${tag}: duplicate vertex at ${a}`);
        else if (dx > EPS && dy > EPS) errs.push(`${tag}: diagonal edge ${a} -> ${b}`);
        const col = (Math.abs(a[0] - b[0]) < EPS && Math.abs(b[0] - c[0]) < EPS) || (Math.abs(a[1] - b[1]) < EPS && Math.abs(b[1] - c[1]) < EPS);
        if (col) errs.push(`${tag}: stray collinear vertex at ${b}`);
      }
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (crosses(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) errs.push(`${tag}: self-intersection between edges ${i} and ${j}`);
      }
      const a2 = area2(p);
      if (!(a2 > 0)) errs.push(`${tag}: not clockwise on screen (signed area ${(a2 / 2).toFixed(1)})`);
      for (const k of ['lp', 'lpf']) if (!r[k] || !inside(p, r[k][0], r[k][1])) errs.push(`${tag}: ${k} missing or outside the room`);
      polys.push({ tag, p, a: Math.abs(a2) / 2 });
    });
    // overlap between rooms (sampled)
    for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
      const A = polys[i], B = polys[j];
      let hit = 0, tot = 0;
      const xs = A.p.map((q) => q[0]), ys = A.p.map((q) => q[1]);
      for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += 3) for (let y = Math.min(...ys) + 1; y < Math.max(...ys); y += 3) {
        if (!inside(A.p, x, y)) continue;
        tot++; if (inside(B.p, x, y)) hit++;
      }
      if (tot && hit / tot > 0.01) errs.push(`${file} ${fl.id}: "${A.tag}" overlaps "${B.tag}" (${((hit / tot) * 100).toFixed(1)}%)`);
    }
  }
}
if (errs.length) {
  console.error(`validate-floorplans: ${errs.length} problem(s)\n  ` + errs.join('\n  '));
  process.exit(1);
}
console.log(`validate-floorplans: ${rooms} rooms OK (closed, clockwise, axis-aligned, no stray vertices, no overlaps)`);
