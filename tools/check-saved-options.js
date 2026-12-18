'use strict';
// Every option that saved designs and the built-in defaults use must still be in the catalogue,
// or a saved design / emailed link would reopen without it. Reads the saved designs
// (tools/data/enquiry-designs.json, from capture-enquiry-designs.js), the Designer 3 defaults
// and the popular styles, and lists any label the catalogue no longer has.
//   node tools/check-saved-options.js        (exit 1 when something is missing)
const fs = require('fs');
const path = require('path');

const FIELDS = { style: 'Door Design', colour: 'Door Colour (External)', handle: 'Handle', hardware: 'Hardware Type', letterplate: 'Letterplate', knocker: 'Knocker' };
const norm = (s) => String(s).trim();

// Labels a type offers per field (trimmed), plus the finish-specific letterplate products.
function offered(catalogue, extraLetterplates) {
  const out = {};
  Object.keys(catalogue).forEach((t) => {
    const n = catalogue[t];
    if (!n || !n.fields) { return; }
    out[t] = {};
    Object.keys(FIELDS).forEach((k) => {
      const f = n.fields[FIELDS[k]];
      out[t][k] = new Set(((f && f.choices) || []).map((c) => norm(c.label)));
    });
    (extraLetterplates || []).forEach((l) => out[t].letterplate.add(norm(l)));
  });
  return out;
}

// designs: [{ source, type, style, colour, handle, hardware, letterplate, knocker }] (nulls skipped)
function check(catalogue, designs, extraLetterplates) {
  const have = offered(catalogue, extraLetterplates);
  const missing = new Map();
  designs.forEach((d) => {
    if (!have[d.type]) { missing.set(d.type + ' (door type)', (missing.get(d.type + ' (door type)') || new Set()).add(d.source)); return; }
    Object.keys(FIELDS).forEach((k) => {
      if (d[k] == null || have[d.type][k].has(norm(d[k]))) { return; }
      const key = d.type + ' / ' + FIELDS[k] + ': "' + d[k] + '"';
      missing.set(key, (missing.get(key) || new Set()).add(d.source));
    });
  });
  return Array.from(missing.entries()).map(([k, s]) => k + ' (used by ' + Array.from(s).join(', ') + ')');
}

function savedDesigns(root) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const out = [];
  read('tools/data/enquiry-designs.json').designs.forEach((d) => out.push(Object.assign({ source: 'saved designs' }, d)));
  const defs = read('data/designer3-defaults.json');
  Object.keys(defs).filter((t) => t.charAt(0) !== '_' && t !== 'fallback').forEach((t) => {
    Object.keys(defs[t]).forEach((s) => out.push(Object.assign({ source: 'designer3-defaults', type: t, style: s }, defs[t][s])));
  });
  const pop = read('data/popular-styles.json');
  Object.keys(pop).forEach((t) => pop[t].forEach((s) => out.push({ source: 'popular-styles', type: t, style: s })));
  return out;
}

module.exports = { check, savedDesigns };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const cat = JSON.parse(fs.readFileSync(path.join(root, 'data/endurance-catalogue-full.json'), 'utf8'));
  let extra = [];
  try {
    const sp = JSON.parse(fs.readFileSync(path.join(root, 'data/endurance-specialty-letterplates.json'), 'utf8'))['Single Door'].specialtyLetterplates;
    Object.values(sp).forEach((f) => (f.choices || []).forEach((c) => extra.push(c.label)));
  } catch (e) { extra = []; }
  const designs = savedDesigns(root);
  const missing = check(cat, designs, extra);
  console.log(designs.length + ' saved designs / defaults checked; ' + missing.length + ' option(s) no longer in the catalogue');
  missing.forEach((m) => console.log('  ' + m));
  process.exit(missing.length ? 1 : 0);
}
