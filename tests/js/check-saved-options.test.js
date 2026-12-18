// tools/check-saved-options.js: options saved designs use that the catalogue no longer has.
// `node tests/js/check-saved-options.test.js`
var assert = require('assert');
var C = require('../../tools/check-saved-options.js');

var cat = { 'Single Door': { fields: {
  'Door Design': { choices: [{ label: 'Etna', id: 1 }] },
  'Door Colour (External)': { choices: [{ label: 'White ', id: 2 }] },
  'Handle': { choices: [{ label: 'Lever/Lever', id: 3 }] },
  'Letterplate': { choices: [{ label: 'Letterplate', id: 4 }] }
} }, _assetBase: 'x' };
var got = C.check(cat, [
  { source: 'saved designs', type: 'Single Door', style: 'Etna', colour: 'White', handle: 'Lever/Lever', letterplate: 'Stainless Steel Letterplate' },
  { source: 'popular-styles', type: 'Single Door', style: 'Gone' },
  { source: 'saved designs', type: 'Avantal', style: 'Vega' }
], ['Stainless Steel Letterplate']);
assert.deepStrictEqual(got, [
  'Single Door / Door Design: "Gone" (used by popular-styles)',
  'Avantal (door type) (used by saved designs)'
], 'stray spaces are ignored, finish letterplates count, missing styles and types are listed');

// The real files load.
var all = C.savedDesigns(require('path').join(__dirname, '..', '..'));
assert.ok(all.length > 10 && all.every(function (d) { return d.type && d.source; }));

console.log('check-saved-options.test.js: all assertions passed');
