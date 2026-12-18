// Style tiles show each aperture as Endurance's own style picker does: the grey "no glass" inside
// and the cassette's coloured surround. Avantal's cassette colour (Anthracite Grey, Signal Grey,
// Ulti-Matt Black) lives only in that surround, so swapping it for "no glass" too drew the three
// colours of every Avantal style as the same picture.
// `node tests/js/style-tile-cassettes.test.js`
var assert = require('assert');
var RM = require('../../assets/js/render-model.js');
var model = require('../../data/render-model.json');

function tile(type, style) {
  var T = model.types[type];
  var d = { 'Door Type': { label: type }, 'Door Design': { label: style }, 'Door Colour (External)': { label: T.baselineColour } };
  return RM.tileLayers(RM.assemble(model, type, d));
}
var cass = function (ls) { return ls.filter(function (l) { return l.slot === 'DoorCassettes'; }); };

// Each aperture: the smaller (inner) layer becomes "no glass", the surround keeps its colour.
var abbott = cass(tile('Single Door', 'Abbott'));
assert.ok(abbott.length >= 2, 'Abbott has cassettes');
var inner = abbott.filter(function (l) { return /\/NoGlass\.png$/.test(l.url); });
var outer = abbott.filter(function (l) { return !/\/NoGlass\.png$/.test(l.url); });
assert.strictEqual(inner.length, outer.length, 'one no-glass inside per surround');
inner.forEach(function (l) {
  var o = outer.find(function (x) { return Math.abs(x.cx - l.cx) < 0.1 && Math.abs(x.cy - l.cy) < 0.1; });
  assert.ok(o && o.w * o.h > l.w * l.h, 'the surround is the larger layer at the same centre');
});

// Every Avantal style and cassette colour draws its own picture. The "no glass" picture is the same
// grey whatever the cassette, so it is compared as one picture.
var av = Object.keys(model.types.Avantal.styles);
var same = function (u) { return u.replace(/DoorCassettes\/[^/]+\/Thumbnails\/NoGlass\.png$/, 'NoGlass'); };
var pics = av.map(function (s) { return tile('Avantal', s).map(function (l) { return same(l.url) + '@' + l.cx + ',' + l.cy + ',' + l.w + ',' + l.h; }).join('|'); });
av.forEach(function (s, i) {
  av.forEach(function (s2, j) { if (j > i) { assert.notStrictEqual(pics[i], pics[j], s + ' and ' + s2 + ' draw the same tile'); } });
});

// The input is not changed (the full preview still uses the coloured cassette for both layers).
var raw = RM.assemble(model, 'Single Door', { 'Door Type': { label: 'Single Door' }, 'Door Design': { label: 'Abbott' } });
var before = JSON.stringify(raw);
RM.tileLayers(raw);
assert.strictEqual(JSON.stringify(raw), before, 'tileLayers copies, it does not edit the assembled layers');

// Classic: every Avantal design sits on the same blank, so its style tiles are composited too
// (they used to be the one blank picture, thirteen times).
global.window = { HD_DD_Shared: require('../../assets/js/design-shared.js'), HD_DD_RenderModel: RM, HD_DD_CONFIG: {} };
global.document = { addEventListener: function () {}, readyState: 'loading', querySelectorAll: function () { return []; } };
require('../../assets/js/hd-door-designer.js');
var App = window.HD_DD_App;
function classicTile(type, style) {
  var app = { renderModel: model, wiz: { state: function () { return { design: { 'Door Type': { label: type } } }; } } };
  app.assetBase = function () { return 'http://x'; };
  app.activeType = function () { return type; };
  return App.prototype.thumbFor.call(app, { key: 'style' }, { label: style });
}
var cl = av.map(function (s) { var t = classicTile('Avantal', s); assert.strictEqual(t.kind, 'layers', s + ' is a composited tile'); return t; });
var clPics = cl.map(function (t) { return t.layers.map(function (l) { return same(l.url) + '@' + l.cx + ',' + l.cy + ',' + l.w + ',' + l.h; }).join('|'); });
av.forEach(function (s, i) {
  av.forEach(function (s2, j) { if (j > i) { assert.notStrictEqual(clPics[i], clPics[j], 'Classic: ' + s + ' and ' + s2 + ' draw the same tile'); } });
});
assert.strictEqual(classicTile('Double Door', 'Abbott').kind, 'layers', 'double doors stay composited');
assert.strictEqual(classicTile('Single Door', 'Abbott').kind, 'img', 'single doors keep the blank picture');

console.log('style-tile-cassettes.test.js: all assertions passed');
