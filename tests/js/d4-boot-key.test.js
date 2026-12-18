// boot.js and the emailed My designs link (?designs=TOKEN&k=KEY): once k has been read it is taken
// out of the address bar with history.replaceState, keeping designs= and every other parameter.
// A featured link (?featured=ID) opens Designer 4 whatever the A/B arm, with no assignment, sends
// `opened` with the choice `featured`, and takes featured= out of the address so a reload brings
// back the visitor's edited door (the draft) rather than the original.
// boot.js runs here in a sandbox with a stub page. `node tests/js/d4-boot-key.test.js`
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var src = fs.readFileSync(path.join(__dirname, '..', '..', 'assets/js/boot.js'), 'utf8');

function run(href, over) {
  over = over || {};
  var u = new URL(href);
  var replaced = [], opened = [], ready = null, steps = [], exposed = [], resolved = [], launched = [];
  function D4(root, cv, rm, cats, opts) { launched.push(opts.experiment); }
  D4.prototype.loadFeatured = function (id) { opened.push(['featured', id]); };
  D4.prototype.resume = function () { return false; };
  D4.prototype.loadDesigns = function (t, k) { opened.push(['designs', t, k]); };
  D4.prototype.loadCopy = function (t) { opened.push(['copy', t]); };
  D4.prototype.render = function () { opened.push(['render']); };
  var root = { getAttribute: function () { return ''; }, innerHTML: '', textContent: '' };
  var win = {
    location: { href: href, search: u.search, pathname: u.pathname, hash: u.hash, origin: u.origin },
    history: { state: null, replaceState: function (s, t, url) { replaced.push(String(url)); } },
    HD_DD_CONFIG: { restUrl: 'https://example.test/wp-json/hd/', catalogueUrl: 'cat', renderModelUrl: 'rm' },
    HD_DD_Experiment: { canRunSwipe: function () { return false; }, canRunDesigner3: function () { return true; }, canRunDesigner4: function () { return over.canD4 !== false; },
      forcedFlow: function () { return ''; }, expose: function () { exposed.push(1); return Promise.resolve(); },
      resolve: function () { resolved.push(1); return over.arm || { flow: 'designer4', counted: false }; } },
    HD_DD_Funnel: { create: function () { return { step: function (k, c) { steps.push([k, c]); }, lead: function () {} }; }, attach: function (f) { steps.push(['ATTACH', !!f]); }, muted: function () { return false; } },
    HD_DD_Designer4App: D4,
    console: console
  };
  var doc = {
    addEventListener: function (k, f) { if (k === 'DOMContentLoaded') { ready = f; } },
    querySelectorAll: function () { return [root]; },
    querySelector: function () { return null; },
    createElement: function () { return { style: {} }; },
    body: { appendChild: function () {} }
  };
  var ctx = {
    window: win, document: doc, URLSearchParams: URLSearchParams, URL: URL, Promise: Promise, console: console,
    fetch: function (url) { return Promise.resolve({ json: function () { return url === 'cat' ? { catalogue: { byType: { 'Single Door': {} } } } : { available: true, model: {} }; } }); }
  };
  vm.runInNewContext(src, ctx);
  ready();
  return new Promise(function (r) { setTimeout(r, 20); }).then(function () { return { replaced: replaced, opened: opened, steps: steps, exposed: exposed, resolved: resolved, launched: launched }; });
}

(async function () {
  var a = await run('https://example.test/door-designer/?designs=T1&k=K1&utm_source=email#top');
  assert.deepStrictEqual(a.opened, [['designs', 'T1', 'K1']], 'the owner pair is still handed to the app');
  assert.strictEqual(a.replaced.length, 1, 'the address is replaced once');
  var after = new URL(a.replaced[0], 'https://example.test');
  assert.strictEqual(after.searchParams.get('k'), null, 'k is gone from the address bar');
  assert.strictEqual(after.searchParams.get('designs'), 'T1', 'designs= is kept');
  assert.strictEqual(after.searchParams.get('utm_source'), 'email', 'other parameters are kept');
  assert.strictEqual(after.pathname, '/door-designer/', 'the path is kept');
  assert.strictEqual(after.hash, '#top', 'the hash is kept');

  var b = await run('https://example.test/door-designer/?designs=T1');
  assert.deepStrictEqual(b.replaced, [], 'no k: the address is left alone');
  var c = await run('https://example.test/door-designer/?design=T2');
  assert.deepStrictEqual(c.replaced, [], 'a design link is left alone');
  assert.deepStrictEqual(c.opened, [['copy', 'T2']], 'and opens as a copy');

  // ---- ?featured=ID -------------------------------------------------------------------------------
  var arm = { flow: 'classic', counted: true, experimentId: 'e1', visitorId: 'v1', arm: 'control' };
  var f = await run('https://example.test/door-designer/?featured=3f9a1c0e7b2d4a6f&utm_source=photo#x', { arm: arm });
  assert.deepStrictEqual(f.opened, [['featured', '3f9a1c0e7b2d4a6f']], 'Designer 4 opens the featured door, even for a visitor in the Classic arm');
  assert.deepStrictEqual(f.launched, [null], 'with no A/B assignment');
  assert.deepStrictEqual(f.resolved, [], 'the visitor is never put in a test');
  assert.deepStrictEqual(f.exposed, [], 'no exposure');
  assert.ok(!f.steps.some(function (s) { return s[0] === 'ATTACH' && s[1]; }), 'no experiment steps are attached');
  assert.deepStrictEqual(f.steps.filter(function (s) { return s[0] === 'opened'; }), [['opened', 'featured']], 'opened goes out once, with the choice featured');
  assert.strictEqual(f.replaced.length, 1, 'the address is replaced');
  var fa = new URL(f.replaced[0], 'https://example.test');
  assert.strictEqual(fa.searchParams.get('featured'), null, 'featured= is gone from the address bar');
  assert.strictEqual(fa.searchParams.get('utm_source'), 'photo', 'other parameters are kept');
  assert.strictEqual(fa.hash, '#x', 'the hash is kept');

  var both = await run('https://example.test/door-designer/?designs=T1&k=K1&featured=3f9a1c0e7b2d4a6f');
  assert.deepStrictEqual(both.opened, [['designs', 'T1', 'K1']], 'a My designs link wins over featured');

  var noD4 = await run('https://example.test/door-designer/?featured=3f9a1c0e7b2d4a6f', { canD4: false, arm: { flow: 'classic', counted: false } });
  assert.deepStrictEqual(noD4.opened, [], 'without Designer 4 the link is ignored');
  assert.deepStrictEqual(noD4.resolved, [1], 'and the normal route runs');

  var plain = await run('https://example.test/door-designer/');
  assert.deepStrictEqual(plain.steps.filter(function (s) { return s[0] === 'opened'; }), [['opened', undefined]], 'an ordinary visit: opened with no choice, as before');
  console.log('d4-boot-key.test.js: all assertions passed');
})().catch(function (e) { console.error(e); process.exit(1); });
