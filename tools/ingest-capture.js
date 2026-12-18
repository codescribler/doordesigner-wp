'use strict';
// Put a full EXTC.captureAll() download (tools/extractor-collections.js) in place as
// data/endurance-catalogue-full.json, with the list of image URLs to mirror.
//   node tools/ingest-capture.js <capture.json>
//   node tools/build-render-model.js && node tools/build-categories.js && node tools/mirror-images.js
//
// Endurance's names are what gets ordered, so a renamed option is NOT adopted here: it keeps the
// catalogue's existing label (saved designs and emailed links refer to it) and is reported, for
// Danny to decide. Run tools/diff-capture.js first to see everything that changed.
const fs = require('fs');
const path = require('path');
const { collectImageUrls } = require('./merge-patch.js');

const FULL = path.join(__dirname, '..', 'data', 'endurance-catalogue-full.json');
const TYPES = ['Single Door', 'Double Door', 'Stable Door', 'Avantal'];

// Same Endurance id, new label -> keep the old label everywhere it is a key or a label.
function keepLabels(oldData, data) {
  const kept = [];
  TYPES.forEach((t) => {
    const A = oldData[t];
    const B = data[t];
    if (!A || !B) { return; }
    Object.keys(B.fields || {}).forEach((h) => {
      const old = A.fields && A.fields[h];
      if (!old) { return; }
      const oldById = new Map(old.choices.map((c) => [c.id, c.label]));
      const newLabels = new Set(B.fields[h].choices.map((c) => c.label));
      B.fields[h].choices.forEach((c) => {
        const was = oldById.get(c.id);
        if (was == null || was === c.label || newLabels.has(was)) { return; }
        kept.push(t + ' / ' + h + ': Endurance now calls "' + was + '" "' + c.label + '"; kept "' + was + '"');
        if (h === 'Door Design') {
          ['glazingByStyle', 'knockerByStyle', 'styleSlabs'].forEach((k) => {
            if (B[k] && B[k][c.label]) { B[k][was] = B[k][c.label]; delete B[k][c.label]; }
          });
        }
        c.label = was;
      });
    });
    // The per-style glass and knocker lists (the glass names live only there).
    ['glazingByStyle', 'knockerByStyle'].forEach((k) => {
      const oldById = new Map();
      Object.values(A[k] || {}).forEach((list) => list.forEach((c) => oldById.set(c.id, c.label)));
      const seen = new Set();
      Object.values(B[k] || {}).forEach((list) => {
        const labels = new Set(list.map((c) => c.label));
        list.forEach((c) => {
          const was = oldById.get(c.id);
          if (was == null || was === c.label || labels.has(was)) { return; }
          const msg = t + ' / ' + k + ': Endurance now calls "' + was + '" "' + c.label + '"; kept "' + was + '"';
          if (!seen.has(msg)) { seen.add(msg); kept.push(msg); }
          c.label = was;
        });
      });
    });
  });
  return kept;
}

function ingest(oldData, capture) {
  const data = {};
  TYPES.forEach((t) => { if (capture[t]) { data[t] = capture[t]; } });
  const missing = TYPES.filter((t) => !data[t]);
  if (missing.length) { throw new Error('capture has no ' + missing.join(', ')); }
  const kept = keepLabels(oldData, data);
  data._assetBase = capture._assetBase;
  data._capturedAt = capture._capturedAt;
  data._schema = capture._schema || 'v3-delta';
  data._imageUrls = collectImageUrls(data);
  return { data, kept };
}

module.exports = { ingest, keepLabels };

if (require.main === module) {
  const src = process.argv[2];
  if (!src) { console.error('usage: node tools/ingest-capture.js <capture.json>'); process.exit(1); }
  const { data, kept } = ingest(JSON.parse(fs.readFileSync(FULL, 'utf8')), JSON.parse(fs.readFileSync(src, 'utf8')));
  kept.forEach((k) => console.log('  renamed upstream: ' + k));
  fs.writeFileSync(FULL, JSON.stringify(data, null, 2));
  console.log('Wrote data/endurance-catalogue-full.json: ' + data._imageUrls.length + ' image URLs. Next: node tools/build-render-model.js');
}
