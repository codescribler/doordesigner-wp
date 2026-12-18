'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

// A real image URL must end in an actual filename. The capture occasionally collects
// a bare folder reference (e.g. ".../Images/Handles/" for a "no handle" layer) — skip
// anything that isn't a file.
function isFileUrl(p) {
  if (!p || p.charAt(p.length - 1) === '/') { return false; }
  var last = p.split('/').pop();
  return /\.[a-z0-9]+$/i.test(last);
}

function mirrorPlan(data) {
  var base = (data._assetBase || '').replace(/\/$/, '');
  var plan = [];
  (data._imageUrls || []).forEach(function (u) {
    var clean = u.replace(/\?.*$/, ''); // full asset path, e.g. Assets/CompositeDoors/Images/DoorBlanks/...
    if (!isFileUrl(clean)) { return; }
    // Mirror the FULL asset path. The renderer builds layer URLs that include the
    // 'Assets/CompositeDoors/Images/...' prefix and the compositor prepends the asset
    // base (plugin_url + 'assets/img/endurance'). So the file must live at
    // assets/img/endurance/Assets/CompositeDoors/Images/... to resolve — NOT a stripped path.
    plan.push({ url: base + '/' + u, localPath: 'assets/img/endurance/' + clean });
  });
  return plan;
}

function download(url, dest) {
  return new Promise(function (resolve) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    var file = fs.createWriteStream(dest);
    https.get(encodeURI(url), function (res) {
      if (res.statusCode !== 200) { file.close(); fs.unlink(dest, function () {}); return resolve({ url: url, ok: false, code: res.statusCode }); }
      res.pipe(file); file.on('finish', function () { file.close(function () { resolve({ url: url, ok: true }); }); });
    }).on('error', function () { resolve({ url: url, ok: false }); });
  });
}

// Every image the designer can ask for: the capture's own URLs plus the built manifest (every
// colour, glass, finish and top-light frame the assembler produces), one entry per file.
function urlsToMirror(data, manifest) {
  const byFile = new Map();
  (data._imageUrls || []).concat((manifest && manifest.images) || []).forEach((u) => {
    const clean = u.replace(/\?.*$/, '');
    if (!byFile.has(clean)) { byFile.set(clean, u); }
  });
  return Array.from(byFile.values());
}

// Manifest URLs with no file in the mirror folder (assets/img/endurance).
function missingFiles(manifest, dir) {
  return ((manifest && manifest.images) || []).filter((u) => !fs.existsSync(path.join(dir, u.replace(/\?.*$/, ''))));
}

async function main() {
  const ROOT = path.join(__dirname, '..');
  // A capture file can be given instead of the catalogue (to fetch its pictures before ingesting).
  const src = process.argv.slice(2).find((a) => /\.json$/i.test(a)) || path.join(ROOT, 'data/endurance-catalogue-full.json');
  const data = JSON.parse(fs.readFileSync(src, 'utf8'));
  if (!data._imageUrls) { data._imageUrls = require('./merge-patch.js').collectImageUrls(data); }
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/image-manifest.json'), 'utf8')); } catch (e) { /* no manifest yet: mirror the capture only */ }
  data._imageUrls = urlsToMirror(data, manifest);
  const total = (data._imageUrls || []).length;
  const plan = mirrorPlan(data);
  const skipped = total - plan.length;
  let ok = 0, fail = 0;
  const failures = [];
  // --only-missing: keep files already mirrored (e.g. a second run straight after the first).
  const onlyMissing = process.argv.includes('--only-missing');
  for (const item of plan) {
    if (onlyMissing && fs.existsSync(path.join(ROOT, item.localPath))) { ok++; continue; }
    const r = await download(item.url, path.join(ROOT, item.localPath));
    if (r.ok) { ok++; } else { fail++; failures.push(item.url + (r.code ? ' (HTTP ' + r.code + ')' : '')); }
  }
  console.log('mirrored ' + ok + ' images, ' + fail + ' failed, ' + skipped + ' skipped (non-file URLs) → assets/img/endurance/');
  if (failures.length) { console.log('failed URLs:\n  ' + failures.join('\n  ')); }
  const missing = missingFiles(manifest, path.join(ROOT, 'assets/img/endurance'));
  console.log('manifest check: ' + ((manifest && manifest.images.length) || 0) + ' images, ' + missing.length + ' with no file');
  if (missing.length) { console.log('  ' + missing.join('\n  ')); }
}

module.exports = { mirrorPlan, download, urlsToMirror, missingFiles };
if (require.main === module) {
  if (process.argv.includes('--check')) {
    const ROOT = path.join(__dirname, '..');
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/image-manifest.json'), 'utf8'));
    const missing = missingFiles(manifest, path.join(ROOT, 'assets/img/endurance'));
    console.log(manifest.images.length + ' manifest images, ' + missing.length + ' with no file in assets/img/endurance');
    missing.forEach((u) => console.log('  ' + u));
    process.exit(missing.length ? 1 : 0);
  }
  main();
}
