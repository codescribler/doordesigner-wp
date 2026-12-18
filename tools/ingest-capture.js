'use strict';
// Bring a full EXTC.captureAll() download (tools/extractor-collections.js) into
// data/endurance-catalogue-full.json, with the list of image URLs to mirror.
//   node tools/mirror-images.js <capture.json>   (so the new pictures are on disk to check)
//   node tools/ingest-capture.js <capture.json>
//   node tools/build-render-model.js && node tools/build-categories.js && node tools/mirror-images.js
//
// The catalogue is updated, not replaced. A capture's starting door (baseline) depends on where
// the Endurance designer was left, and every option's layers are recorded relative to it, so a
// wholesale swap moves handles, frames and canvas sizes about. Instead the catalogue keeps its
// baseline and everything it has, and gains what the capture adds:
//   - new options (a colour, a frame colour, a letterplate...) with the layers for that option;
//   - new glass for a style, and new knockers for a style.
// Nothing is renamed, renumbered or dropped: Endurance's names are what gets ordered, and saved
// designs, emailed links and the top-light shapes refer to the catalogue's names and ids. Those
// changes are reported instead, for Danny to decide. A new option whose picture Endurance does
// not have (HTTP 404) is reported and left out, so no one can pick a door that draws blank.
// Run tools/diff-capture.js first to see everything that changed.
const fs = require('fs');
const path = require('path');
const { collectImageUrls } = require('./merge-patch.js');

const ROOT = path.join(__dirname, '..');
const FULL = path.join(ROOT, 'data', 'endurance-catalogue-full.json');
const TYPES = ['Single Door', 'Double Door', 'Stable Door', 'Avantal'];
const PREFIX = 'Assets/CompositeDoors/Images/';
// The layers that belong to an option. The rest of a delta is noise from the capture's baseline.
const FOLDERS = {
  'Door Colour (External)': ['DoorBlanks', 'DoorCassettes', 'StableDoorCentreRails'],
  'Door Colour (Internal)': ['DoorBlanks', 'DoorCassettes', 'StableDoorCentreRails'],
  'Frame Colour': ['DoorFrames'],
  Handle: ['Handles'],
  Letterplate: ['Letterplates'],
  Knocker: ['Knockers']
};

const strip = (u) => String(u).replace(/\?.*$/, '');
const folderOf = (u) => strip(u).replace(PREFIX, '').split('/')[0];
const labels = (list) => new Set((list || []).map((c) => c.label));

// A new choice cut down to its own layers.
function ownLayers(heading, c) {
  const want = FOLDERS[heading];
  const delta = (c.delta || []).filter((l) => !want || want.indexOf(folderOf(l.url)) !== -1);
  return Object.assign({}, c, { delta });
}

// The glass pictures a style needs for one glass: one per cassette key in its slab.
function glassImages(slab, glass) {
  const keys = new Set();
  (slab || []).forEach((l) => {
    const m = strip(l.url).match(/DoorCassettes\/([^/]+)\//);
    if (m) { keys.add(m[1]); }
  });
  return Array.from(keys).map((k) => PREFIX + 'DoorGlazing/' + glass + '/Thumbnails/' + k + '.png');
}

function compareField(t, h, A, C, R) {
  const oldById = new Map(A.choices.map((c) => [c.id, c.label]));
  const have = labels(A.choices);
  const now = labels(C.choices);
  const nowIds = new Set(C.choices.map((c) => c.id));
  let renumbered = 0;
  const found = [];
  C.choices.forEach((c) => {
    if (have.has(c.label)) {
      if (!A.choices.some((o) => o.label === c.label && o.id === c.id)) { renumbered++; }
      return;
    }
    const was = oldById.get(c.id);
    if (was != null && !now.has(was)) { R.renamed.push(t + ' / ' + h + ': Endurance now calls "' + was + '" "' + c.label + '"; kept "' + was + '"'); return; }
    found.push(c);
  });
  if (renumbered) { R.renumbered.push(t + ' / ' + h + ': ' + renumbered + ' option(s) have new Endurance ids; kept the old ids'); }
  A.choices.forEach((o) => {
    if (!now.has(o.label) && !nowIds.has(o.id)) { R.removed.push(t + ' / ' + h + ': "' + o.label + '" (kept)'); }
  });
  return found;
}

function compareLists(t, k, A, C, D, has, R) {
  const oldById = new Map();
  Object.values(A[k] || {}).forEach((list) => list.forEach((c) => oldById.set(c.id, c.label)));
  const styles = labels(A.fields['Door Design'].choices);
  const seen = new Set();
  const note = (list, msg) => { if (!seen.has(msg)) { seen.add(msg); list.push(msg); } };
  D[k] = D[k] || {};
  Object.keys(C[k] || {}).forEach((style) => {
    if (!styles.has(style)) { return; }
    const list = D[k][style] || (D[k][style] = []);
    const have = labels(list);
    const now = labels(C[k][style]);
    const nowIds = new Set(C[k][style].map((c) => c.id));
    C[k][style].forEach((c) => {
      if (have.has(c.label)) { return; }
      const was = oldById.get(c.id);
      if (was != null && was !== c.label && !now.has(was)) { note(R.renamed, t + ' / ' + k + ': Endurance now calls "' + was + '" "' + c.label + '"; kept "' + was + '"'); return; }
      const need = k === 'glazingByStyle' ? glassImages((A.styleSlabs || {})[style], c.label) : [];
      const lost = need.filter((u) => !has(u));
      if (lost.length) { R.skipped.push(t + ' / ' + style + ' / glass "' + c.label + '": Endurance has no picture (' + lost.map((u) => u.replace(PREFIX, '')).join(', ') + ')'); return; }
      list.push({ label: c.label, id: c.id });
      R.added.push(t + ' / ' + k + ' / ' + style + ': "' + c.label + '"');
    });
    list.forEach((c) => {
      if (!now.has(c.label) && !nowIds.has(c.id)) { note(R.removed, t + ' / ' + k + ' / ' + style + ': "' + c.label + '" (kept)'); }
    });
  });
}

// has(url) -> is the picture available. Defaults to "yes" (pure use and tests).
function ingest(oldData, capture, has) {
  has = has || (() => true);
  const missing = TYPES.filter((t) => !capture[t]);
  if (missing.length) { throw new Error('capture has no ' + missing.join(', ')); }
  const data = {};
  TYPES.forEach((t) => { data[t] = JSON.parse(JSON.stringify(oldData[t])); });
  const R = { renamed: [], renumbered: [], removed: [], added: [], skipped: [] };
  TYPES.forEach((t) => {
    const A = oldData[t];
    const C = capture[t];
    const D = data[t];
    Object.keys(A.fields).forEach((h) => {
      if (!C.fields[h]) { R.removed.push(t + ' / ' + h + ': the whole field is missing from the capture (kept)'); }
    });
    Object.keys(C.fields || {}).forEach((h) => {
      if (!A.fields[h]) { R.skipped.push(t + ' / ' + h + ': a field the catalogue does not have (not added)'); return; }
      compareField(t, h, A.fields[h], C.fields[h], R).forEach((c) => {
        if (h === 'Door Design') { R.skipped.push(t + ' / Door Design: new style "' + c.label + '" (not added: needs its own check)'); return; }
        const own = ownLayers(h, c);
        const lost = own.delta.map((l) => strip(l.url)).filter((u) => !has(u));
        if (!own.delta.length || lost.length) {
          R.skipped.push(t + ' / ' + h + ': "' + c.label + '": Endurance has no picture (' + (lost.map((u) => u.replace(PREFIX, '')).join(', ') || 'no layers') + ')');
          return;
        }
        D.fields[h].choices.push(own);
        R.added.push(t + ' / ' + h + ': "' + c.label + '"');
      });
    });
    compareLists(t, 'glazingByStyle', A, C, D, has, R);
    compareLists(t, 'knockerByStyle', A, C, D, has, R);
  });
  Object.keys(oldData).forEach((k) => { if (k.charAt(0) === '_') { data[k] = oldData[k]; } });
  data._assetBase = capture._assetBase || oldData._assetBase;
  data._capturedAt = capture._capturedAt;
  data._imageUrls = collectImageUrls(data);
  return Object.assign({ data }, R);
}

module.exports = { ingest, glassImages };

if (require.main === module) {
  const src = process.argv[2];
  if (!src) { console.error('usage: node tools/ingest-capture.js <capture.json> [--assume-available]'); process.exit(1); }
  // A picture is available if it is in the local mirror: run mirror-images.js on the capture first.
  const mirror = path.join(ROOT, 'assets', 'img', 'endurance');
  const has = process.argv.includes('--assume-available') ? null : (u) => fs.existsSync(path.join(mirror, strip(u)));
  const r = ingest(JSON.parse(fs.readFileSync(FULL, 'utf8')), JSON.parse(fs.readFileSync(src, 'utf8')), has);
  [['added', r.added], ['renamed upstream', r.renamed], ['renumbered upstream', r.renumbered],
    ['removed upstream', r.removed], ['not added', r.skipped]].forEach(([k, list]) => list.forEach((m) => console.log('  ' + k + ': ' + m)));
  fs.writeFileSync(FULL, JSON.stringify(r.data, null, 2));
  console.log('Wrote data/endurance-catalogue-full.json: ' + r.data._imageUrls.length + ' image URLs. Next: node tools/build-render-model.js');
}
