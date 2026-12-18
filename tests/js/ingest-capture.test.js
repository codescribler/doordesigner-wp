// tools/ingest-capture.js: a fresh capture updates the catalogue without moving what is there.
// The catalogue keeps its baseline, names, ids and options; it gains new options and glass whose
// pictures exist; everything else Endurance changed is reported.
// `node tests/js/ingest-capture.test.js`
var assert = require('assert');
var I = require('../../tools/ingest-capture.js');

var TYPES = ['Single Door', 'Double Door', 'Stable Door', 'Avantal'];
var P = 'Assets/CompositeDoors/Images/';
function each(fn) { var o = {}; TYPES.forEach(function (t) { o[t] = fn(t); }); return o; }

function oldType() {
  return {
    baseSelection: { Handle: { label: 'Lever/Lever', id: 1 } },
    baseComposite: [{ url: P + 'Handles/LeverLeverChrome.png', cx: 23.55, flipH: true }],
    fields: {
      'Door Design': { choices: [{ label: 'Vega (Uni-Matt)', id: 7, delta: [] }, { label: 'Kit', id: 8, delta: [] }] },
      'Frame Design': { choices: [{ label: 'No Sidelights', id: 1, delta: [] }, { label: 'Half Flag', id: 14, delta: [] }, { label: 'Half Flag', id: 31, delta: [] }, { label: 'Toplight (full)', id: 30, delta: [] }] },
      Handle: { choices: [{ label: 'Lever/Lever', id: 1, delta: [] }] },
      Knocker: { choices: [{ label: 'No Knocker', id: 0, delta: [] }] },
      'Frame Colour': { choices: [{ label: 'White/White', id: 1, delta: [] }] }
    },
    glazingByStyle: { Kit: [{ label: 'Clarence', id: 3860 }, { label: 'Ennis', id: 5 }] },
    knockerByStyle: { Kit: [{ label: 'Urn', id: 1 }] },
    styleSlabs: { Kit: [{ url: P + 'DoorBlanks/Door Mould 10/Thumbnails/White.jpg' }, { url: P + 'DoorCassettes/K1/Thumbnails/White.png' }] }
  };
}
function capType(t) {
  return {
    baseSelection: { Handle: { label: 'Chrome Lever/Lever', id: 1 } },
    baseComposite: [{ url: P + 'Handles/LeverLeverChrome.png', cx: 131.7, flipH: false }],
    fields: {
      'Door Design': { choices: [{ label: t === 'Avantal' ? 'Vega (Ulti-Matt)' : 'Vega (Uni-Matt)', id: 7, delta: [] }, { label: 'Kit', id: 8, delta: [] }] },
      'Frame Design': { choices: [{ label: 'No Sidelights', id: 36, delta: [] }, { label: 'Half Flag', id: 50, delta: [] }, { label: 'Half Flag', id: 67, delta: [] }] },
      Handle: { choices: [{ label: 'Chrome Lever/Lever', id: 1, delta: [] }] },
      'Frame Colour': { choices: [{ label: 'White/White', id: 1, delta: [] },
        { label: 'Pebble Grey/White', id: 44, delta: [{ url: P + 'DoorFrames/Single/Pebble Grey.png?ver=1' }] },
        { label: 'Claystone/White', id: 45, delta: [{ url: P + 'Handles/1200mm.jpg' }, { url: P + 'DoorFrames/Single/Claystone.png' }] }] }
    },
    glazingByStyle: { Kit: [{ label: 'Clarence', id: 4217 }, { label: 'Sunburst', id: 4300 }, { label: 'Virtue', id: 4301 }] },
    knockerByStyle: { Kit: [{ label: 'Chrome Urn', id: 1 }, { label: 'Bee', id: 2 }] },
    styleSlabs: {}
  };
}
var old = each(oldType);
old._schema = 'v3-delta';
var cap = each(capType);
cap._assetBase = 'https://e';
cap._capturedAt = 'now';
cap['Single Door (SBD)'] = capType('Single Door');
var NO = [P + 'DoorFrames/Single/Pebble Grey.png', P + 'DoorGlazing/Virtue/Thumbnails/K1.png'];
var r = I.ingest(old, cap, function (u) { return NO.indexOf(u) === -1; });
var av = r.data.Avantal;
function names(list) { return list.map(function (c) { return c.label; }); }

// The baseline is the catalogue's, so handles and frames stay where the plugin expects them.
assert.deepStrictEqual(av.baseSelection, old.Avantal.baseSelection);
assert.deepStrictEqual(av.baseComposite, old.Avantal.baseComposite);
// Renames are not adopted, and are reported.
assert.deepStrictEqual(names(av.fields['Door Design'].choices), ['Vega (Uni-Matt)', 'Kit'], 'the old style name is kept');
assert.deepStrictEqual(names(av.fields.Handle.choices), ['Lever/Lever']);
assert.ok(r.renamed.some(function (m) { return /Avantal \/ Door Design: .*"Vega \(Ulti-Matt\)"/.test(m); }), r.renamed.join('; '));
assert.ok(r.renamed.some(function (m) { return /Single Door \/ Handle: .*"Chrome Lever\/Lever"; kept "Lever\/Lever"/.test(m); }));
// Ids are not renumbered (saved designs and the top-light shapes use them), and that is reported.
assert.deepStrictEqual(av.fields['Frame Design'].choices.map(function (c) { return c.id; }), [1, 14, 31, 30]);
assert.deepStrictEqual(av.glazingByStyle.Kit[0], { label: 'Clarence', id: 3860 });
assert.ok(r.renumbered.some(function (m) { return /Avantal \/ Frame Design: 3 /.test(m); }), r.renumbered.join('; '));
// Nothing is dropped: options, whole fields and per-style glass/knockers Endurance no longer shows stay.
assert.ok(av.fields.Knocker, 'a field missing from the capture is kept');
assert.ok(names(av.glazingByStyle.Kit).indexOf('Ennis') !== -1);
['Avantal / Frame Design: "Toplight (full)"', 'Avantal / Knocker: the whole field', 'Avantal / glazingByStyle / Kit: "Ennis"'].forEach(function (s) {
  assert.ok(r.removed.some(function (m) { return m.indexOf(s) === 0; }), s + ' reported: ' + r.removed.join('; '));
});
// New options come in with only their own layers, if their pictures exist; the rest are reported.
var frames = av.fields['Frame Colour'].choices;
assert.deepStrictEqual(names(frames), ['White/White', 'Claystone/White']);
assert.deepStrictEqual(frames[1].delta, [{ url: P + 'DoorFrames/Single/Claystone.png' }], 'only the frame layer');
assert.ok(r.skipped.some(function (m) { return /Avantal \/ Frame Colour: "Pebble Grey\/White": Endurance has no picture/.test(m); }), r.skipped.join('; '));
// New glass for a style needs a picture for each of its cassettes; new knockers come in.
assert.deepStrictEqual(names(av.glazingByStyle.Kit), ['Clarence', 'Ennis', 'Sunburst']);
assert.ok(r.skipped.some(function (m) { return /Kit \/ glass "Virtue"/.test(m); }));
assert.deepStrictEqual(names(av.knockerByStyle.Kit), ['Urn', 'Bee']);
assert.ok(!r.removed.some(function (m) { return /knockerByStyle \/ Kit: "Urn"/.test(m); }), 'a renamed knocker is not reported as removed');
assert.ok(r.renamed.some(function (m) { return /knockerByStyle: .*"Chrome Urn"/.test(m); }));
assert.ok(r.added.indexOf('Avantal / Frame Colour: "Claystone/White"') !== -1, r.added.join('; '));
// Types the plugin does not offer are left out; the capture must have all four.
assert.ok(!r.data['Single Door (SBD)']);
assert.throws(function () { I.ingest(old, { 'Single Door': cap['Single Door'] }); }, /no Double Door/);
assert.strictEqual(r.data._assetBase, 'https://e');
assert.strictEqual(r.data._schema, 'v3-delta');
assert.ok(r.data._imageUrls.indexOf(P + 'DoorFrames/Single/Claystone.png') !== -1);
assert.ok(r.data._imageUrls.indexOf(P + 'Handles/1200mm.jpg') === -1, 'noise layers are not mirrored');
// The original is not changed.
assert.deepStrictEqual(old.Avantal, oldType());

console.log('ingest-capture.test.js: all assertions passed');
