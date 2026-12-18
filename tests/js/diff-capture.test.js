// tools/diff-capture.js: what changed between two Endurance captures.
// `node tests/js/diff-capture.test.js`
var assert = require('assert');
var D = require('../../tools/diff-capture.js');

var d = D.diffList(
  [{ label: 'Abbott', id: 1 }, { label: 'Vega (Uni-Matt Black)', id: 2 }, { label: 'Gone', id: 3 }],
  [{ label: 'Abbott', id: 1 }, { label: 'Vega (Ulti-Matt Black)', id: 2 }, { label: 'New', id: 9 }]
);
assert.deepStrictEqual(d, { added: ['New'], removed: ['Gone'], renamed: ['Vega (Uni-Matt Black) -> Vega (Ulti-Matt Black)'] });

var L = function (u, x) { return { url: u + '?ver=1', cx: x, cy: 1, w: 2, h: 3 }; };
var node = function (styles, slabX, extra) {
  return { fields: { 'Door Design': { choices: styles } }, styleSlabs: { Abbott: [L('A/b.png', slabX)] }, baseComposite: [L('F/f.png', 0)].concat(extra || []) };
};
var r = D.diff(
  { 'Single Door': node([{ label: 'Abbott', id: 1 }], 1), _assetBase: 'x' },
  { 'Single Door': node([{ label: 'Abbott', id: 1 }, { label: 'Etna', id: 2 }], 5, [L('N/n.png', 0)]), 'Single Door (SBD)': node([], 1) }
);
assert.deepStrictEqual(r.typesAdded, ['Single Door (SBD)']);
assert.deepStrictEqual(r.types['Single Door'].fields['Door Design'].added, ['Etna']);
assert.deepStrictEqual(r.types['Single Door'].slabsChanged, ['Abbott'], 'a slab that moved is a change');
assert.deepStrictEqual(r.images.added, ['N/n.png'], 'image URLs compared without ?ver');
assert.deepStrictEqual(r.images.removed, []);

console.log('diff-capture.test.js: all assertions passed');
