// Endurance now shows one Door Collection's styles at a time and keeps Avantal as a collection of
// the Single Door. The capture add-on merges the collections back into the plugin's four types.
// `node tests/js/extractor-collections.test.js`
var assert = require('assert');
var X = require('../../tools/extractor-collections.js');

assert.deepStrictEqual(Object.keys(X.PLUGIN_TYPES), ['Single Door', 'Double Door', 'Stable Door', 'Avantal']);
assert.strictEqual(X.PLUGIN_TYPES.Avantal.type, 'Single Door', 'Avantal is captured from the Single Door');
assert.deepStrictEqual(X.PLUGIN_TYPES.Avantal.collections, ['Avantal']);

var slab = function (u) { return [{ url: u, cx: 1, cy: 2, w: 3, h: 4 }]; };
var first = {
  doorType: 'Single Door',
  baseSelection: { 'Door Type': { label: 'Single Door', id: 1 } },
  fields: {
    'Door Design': { heading: 'Door Design', choices: [{ label: 'Abbott', id: 118, delta: [] }] },
    'Handle': { heading: 'Handle', choices: [{ label: 'Lever/Lever', id: 1, delta: [] }] }
  },
  glazingByStyle: { Abbott: [{ label: 'Clear', id: 1 }] },
  knockerByStyle: { Abbott: [] },
  styleSlabs: { Abbott: slab('a') },
  sidelitComposites: { 'No Sidelights': [] }
};
var second = {
  fields: { 'Door Design': { heading: 'Door Design', choices: [{ label: 'Etna', id: 200, delta: [] }, { label: 'Abbott', id: 118, delta: [] }] } },
  glazingByStyle: { Etna: [] }, knockerByStyle: { Etna: [{ label: 'Urn', id: 9 }] }, styleSlabs: { Etna: slab('e') }
};
var merged = X.mergeCollections('Single Door', [{ collection: 'Classic', node: first }, { collection: 'Urban', node: second }]);

assert.deepStrictEqual(merged.fields['Door Design'].choices.map(function (c) { return c.label; }), ['Abbott', 'Etna'], 'styles from every collection, no repeats');
assert.deepStrictEqual(Object.keys(merged.styleSlabs), ['Abbott', 'Etna'], 'every style keeps its slab');
assert.deepStrictEqual(merged.knockerByStyle.Etna, [{ label: 'Urn', id: 9 }]);
assert.deepStrictEqual(Object.keys(merged.glazingByStyle), ['Abbott', 'Etna']);
assert.strictEqual(merged.fields.Handle.choices.length, 1, 'other fields come from the first collection');
assert.deepStrictEqual(merged.collections, [{ collection: 'Classic', styles: ['Abbott'] }, { collection: 'Urban', styles: ['Etna', 'Abbott'] }]);
assert.ok(first.fields['Door Design'].choices.length === 1, 'the inputs are not changed');

// Avantal: captured on a Single Door, stored under the plugin's own type name.
var av = X.mergeCollections('Avantal', [{ collection: 'Avantal', node: first }]);
assert.strictEqual(av.doorType, 'Avantal');

console.log('extractor-collections.test.js: all assertions passed');
