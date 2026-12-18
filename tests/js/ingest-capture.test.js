// tools/ingest-capture.js: a fresh capture replaces the catalogue, but a renamed option keeps the
// catalogue's label (saved designs and orders use it) and is reported.
// `node tests/js/ingest-capture.test.js`
var assert = require('assert');
var I = require('../../tools/ingest-capture.js');

function type(style, glass) {
  return {
    fields: { 'Door Design': { choices: [{ label: style, id: 7, delta: [] }, { label: 'Etna', id: 8, delta: [] }] } },
    glazingByStyle: (function () { var o = {}; o[style] = [{ label: glass, id: 50 }]; return o; }()),
    knockerByStyle: (function () { var o = {}; o[style] = []; return o; }()),
    styleSlabs: (function () { var o = {}; o[style] = [{ url: 'Assets/CompositeDoors/Images/DoorBlanks/X/Thumbnails/W.jpg', cx: 1, cy: 1, w: 1, h: 1 }]; return o; }())
  };
}
var old = {};
var cap = { _assetBase: 'https://e', _capturedAt: 'now' };
['Single Door', 'Double Door', 'Stable Door', 'Avantal'].forEach(function (t) {
  old[t] = type('Vega (Uni-Matt)', 'Ennis');
  cap[t] = type(t === 'Avantal' ? 'Vega (Ulti-Matt)' : 'Vega (Uni-Matt)', t === 'Avantal' ? 'Ennis Clear' : 'Ennis');
});
cap['Single Door (SBD)'] = type('Abbott SBD', 'Clear');

var r = I.ingest(old, cap);
var av = r.data.Avantal;
assert.deepStrictEqual(av.fields['Door Design'].choices.map(function (c) { return c.label; }), ['Vega (Uni-Matt)', 'Etna'], 'the old style name is kept');
assert.ok(av.styleSlabs['Vega (Uni-Matt)'] && !av.styleSlabs['Vega (Ulti-Matt)'], 'its slab moves with it');
assert.strictEqual(av.glazingByStyle['Vega (Uni-Matt)'][0].label, 'Ennis', 'a renamed glass keeps its old name');
assert.strictEqual(r.kept.length, 2, 'both renames are reported: ' + r.kept.join('; '));
assert.ok(!r.data['Single Door (SBD)'], 'types the plugin does not offer are left out');
assert.deepStrictEqual(r.data._imageUrls, ['Assets/CompositeDoors/Images/DoorBlanks/X/Thumbnails/W.jpg']);
assert.strictEqual(r.data._assetBase, 'https://e');
assert.throws(function () { I.ingest(old, { 'Single Door': cap['Single Door'] }); }, /no Double Door/);

console.log('ingest-capture.test.js: all assertions passed');
