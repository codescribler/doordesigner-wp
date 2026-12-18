'use strict';
// Compare two catalogue captures (old vs new data/endurance-catalogue-full.json): per type, the
// styles and options added, removed or renamed (same Endurance id, new label), the per-style
// glass/knocker lists that changed, styles whose slab changed, and image URLs added / removed.
//   node tools/diff-capture.js <old.json> <new.json>
const fs = require('fs');

const TYPES = (d) => Object.keys(d).filter((k) => d[k] && typeof d[k] === 'object' && d[k].fields);
const lk = (l) => String(l.url).replace(/\?.*$/, '') + '@' + [l.cx, l.cy, l.w, l.h].map((n) => Math.round((+n || 0) * 10) / 10).join(',');

function diffList(a, b) {
  const byIdB = new Map((b || []).map((c) => [c.id, c.label]));
  const labA = new Set((a || []).map((c) => c.label));
  const labB = new Set((b || []).map((c) => c.label));
  const renamed = [];
  const removed = [];
  const targets = new Set();
  (a || []).forEach((c) => {
    if (labB.has(c.label)) { return; }
    const now = byIdB.get(c.id);
    if (now != null && !labA.has(now)) { renamed.push(c.label + ' -> ' + now); targets.add(now); } else { removed.push(c.label); }
  });
  const added = (b || []).filter((c) => !labA.has(c.label) && !targets.has(c.label)).map((c) => c.label);
  return { added, removed, renamed };
}

function urls(d) {
  const s = new Set();
  const eat = (ls) => (ls || []).forEach((l) => { if (l && l.url) { s.add(String(l.url).replace(/\?.*$/, '')); } });
  TYPES(d).forEach((t) => {
    const n = d[t];
    eat(n.baseComposite);
    Object.values(n.fields).forEach((f) => (f.choices || []).forEach((c) => eat(c.delta)));
    Object.values(n.styleSlabs || {}).forEach(eat);
    Object.values(n.sidelitComposites || {}).forEach(eat);
    if (n.sidelights) { eat(n.sidelights.delta); }
  });
  return s;
}

function diff(a, b) {
  const out = { types: {}, images: {} };
  const ta = TYPES(a);
  const tb = TYPES(b);
  out.typesAdded = tb.filter((t) => !ta.includes(t));
  out.typesRemoved = ta.filter((t) => !tb.includes(t));
  ta.filter((t) => tb.includes(t)).forEach((t) => {
    const A = a[t];
    const B = b[t];
    const r = { fields: {}, glazingByStyle: [], knockerByStyle: [], slabsChanged: [] };
    const heads = new Set(Object.keys(A.fields).concat(Object.keys(B.fields)));
    heads.forEach((h) => {
      if (!A.fields[h]) { r.fields[h] = 'field added'; return; }
      if (!B.fields[h]) { r.fields[h] = 'field removed'; return; }
      const d = diffList(A.fields[h].choices, B.fields[h].choices);
      if (d.added.length || d.removed.length || d.renamed.length) { r.fields[h] = d; }
    });
    ['glazingByStyle', 'knockerByStyle'].forEach((k) => {
      Object.keys(B[k] || {}).forEach((s) => {
        if (!(A[k] || {})[s]) { return; }
        const d = diffList(A[k][s], B[k][s]);
        if (d.added.length || d.removed.length || d.renamed.length) { r[k].push(s + ': ' + JSON.stringify(d)); }
      });
    });
    Object.keys(B.styleSlabs || {}).forEach((s) => {
      const x = (A.styleSlabs || {})[s];
      if (!x) { return; }
      const ka = x.map(lk).sort().join('|');
      const kb = B.styleSlabs[s].map(lk).sort().join('|');
      if (ka !== kb) { r.slabsChanged.push(s); }
    });
    out.types[t] = r;
  });
  const ua = urls(a);
  const ub = urls(b);
  out.images.added = [...ub].filter((u) => !ua.has(u)).sort();
  out.images.removed = [...ua].filter((u) => !ub.has(u)).sort();
  out.images.kept = [...ub].filter((u) => ua.has(u)).length;
  return out;
}

module.exports = { diff, diffList };

if (require.main === module) {
  const [oldF, newF] = process.argv.slice(2);
  if (!oldF || !newF) { console.error('usage: node tools/diff-capture.js <old.json> <new.json>'); process.exit(1); }
  const r = diff(JSON.parse(fs.readFileSync(oldF, 'utf8')), JSON.parse(fs.readFileSync(newF, 'utf8')));
  console.log(JSON.stringify(r, null, 1));
}
