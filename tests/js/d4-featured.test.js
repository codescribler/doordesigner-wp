// Featured doors in Designer 4 (d4-featured.js): a ?featured=ID link opens the admin's door as the
// visitor's own door (kept in their draft, sent with their email, tagged with the id), a link that
// is gone shows a line above the type screen, and only an admin gets the "Save as a featured door"
// box. `node tests/js/d4-featured.test.js`
var assert = require('assert');

function node(tag) {
  var n = {
    tag: tag, className: '', textContent: '', children: [], attrs: {}, style: {}, listeners: {}, parentNode: null, value: '', disabled: false, hidden: false,
    appendChild: function (c) { n.children.push(c); c.parentNode = n; return c; },
    insertBefore: function (c, ref) { var i = n.children.indexOf(ref); if (i < 0) { return n.appendChild(c); } n.children.splice(i, 0, c); c.parentNode = n; return c; },
    removeChild: function (c) { n.children = n.children.filter(function (x) { return x !== c; }); c.parentNode = null; return c; },
    addEventListener: function (k, f) { (n.listeners[k] = n.listeners[k] || []).push(f); },
    setAttribute: function (k, v) { n.attrs[k] = v; },
    getAttribute: function (k) { return n.attrs[k]; },
    contains: function (x) { return x === n || n.children.some(function (c) { return c.contains && c.contains(x); }); },
    focus: function () {}, select: function () {}, scrollIntoView: function () {}
  };
  Object.defineProperty(n, 'innerHTML', { set: function () { n.children = []; }, get: function () { return ''; } });
  Object.defineProperty(n, 'firstChild', { get: function () { return n.children[0] || null; } });
  return n;
}
function all(n, pred, out) {
  out = out || [];
  if (pred(n)) { out.push(n); }
  n.children.forEach(function (c) { all(c, pred, out); });
  return out;
}
function byTag(n, tag) { return all(n, function (x) { return x.tag === tag; }); }
function byText(n, re) { return all(n, function (x) { return re.test(x.textContent || ''); }); }
function click(b) { (b.listeners.click || []).forEach(function (f) { f({ preventDefault: function () {} }); }); }
function submit(f) { (f.listeners.submit || []).forEach(function (h) { h({ preventDefault: function () {} }); }); }
global.document = { createElement: node, body: null };

var model = require('../../data/render-model.json');
var table = require('../../data/designer3-defaults.json');
var fx = require('./fixtures/customer-view.js');
var CFG = { d3Defaults: table, restUrl: 'https://example.test/wp-json/hd/v1/' };
global.window = {
  HD_DD_CONFIG: CFG,
  HD_DD_StepConfig: require('../../assets/js/wizard/step-config.js'),
  HD_DD_Wizard: require('../../assets/js/wizard/wizard-controller.js'),
  HD_DD_Shared: require('../../assets/js/design-shared.js'),
  HD_DD_RenderModel: require('../../assets/js/render-model.js'),
  HD_DD_D3Defaults: require('../../assets/js/designer3/d3-defaults.js'),
  HD_DD_D3Hotspots: require('../../assets/js/designer3/d3-hotspots.js'),
  HD_DD_D3Nudge: require('../../assets/js/designer3/d3-nudge.js'),
  HD_DD_D3Frame: require('../../assets/js/designer3/d3-frame.js'),
  HD_DD_D3Screens: { type: function () {}, style: function () {}, door: function () { return { refresh: function () {} }; }, placeholder: function () {}, loading: function (app) { app.loadingShown = true; } },
  HD_DD_D4Door: { door: function () { return { refresh: function () {}, destroy: function () {} }; } },
  HD_DD_D4Steps: {},
  HD_DD_D4MyDesigns: {},
  location: { origin: 'https://example.test', pathname: '/door-designer/' }
};
window.HD_DD_D3Toolbox = require('../../assets/js/designer3/d3-toolbox.js');
window.HD_DD_D4Handle = require('../../assets/js/designer4/d4-handle.js');
window.HD_DD_Enquiry = require('../../assets/js/enquiry.js');
window.HD_DD_SaveClient = require('../../assets/js/save/save-client.js');
window.HD_DD_D4Ask = require('../../assets/js/designer4/d4-ask.js');
window.HD_DD_D4Draft = require('../../assets/js/designer4/d4-draft.js');
require('../../assets/js/designer3/d3-app.js');
require('../../assets/js/designer4/d4-saved.js');
require('../../assets/js/designer4/d4-extras.js');
require('../../assets/js/designer4/d4-featured.js');
require('../../assets/js/designer4/d4-app.js');
var App = window.HD_DD_Designer4App;
var F = window.HD_DD_D4Featured;
assert.ok(F && typeof F.load === 'function', 'd4-featured defines HD_DD_D4Featured');

function memory() {
  var m = {};
  return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } };
}
function fakeStore() {
  var s = { tokens: [], mail: '', leads: [], added: [], updates: [] };
  s.addToken = function (t) { s.tokens.push(t); };
  s.setOwner = function () {};
  s.auth = function () { return { tokens: s.tokens.slice() }; };
  s.email = function () { return s.mail; };
  s.setEmail = function (e) { s.mail = e; };
  s.list = function () { return Promise.resolve({ ok: true, body: { doors: [], missing: {} } }); };
  s.update = function (t, b) { s.updates.push(t); return Promise.resolve({ ok: true }); };
  s.lead = function (b) { s.leads.push(b); return Promise.resolve({ ok: true, body: { ok: true, token: 'tokLead' } }); };
  s.addDoor = function (b) { s.added.push(b); return Promise.resolve({ ok: true, body: { ok: true, token: 'tokAdd' } }); };
  return s;
}
function make(opts) {
  var log = [], calls = [];
  var o = { funnel: { step: function (k, c) { log.push([k, c]); }, lead: function () { log.push(['LEAD()']); } }, store: fakeStore(), draft: null, history: false };
  Object.keys(opts || {}).forEach(function (k) { o[k] = opts[k]; });
  var reply = o.reply;
  o.api = function (path, req) { calls.push([path, req && req.method, req && req.body ? JSON.parse(req.body) : null]); return Promise.resolve(typeof reply === 'function' ? reply(path, req) : reply); };
  var app = new App(node('div'), fx.customerView(), model, null, o);
  app.log = log; app.calls = calls;
  return app;
}
function tick() { return new Promise(function (r) { setImmediate(r); }); }
async function settle() { for (var i = 0; i < 6; i++) { await tick(); } }

// The admin's door: built in a scratch app with a real handle and a colour that is not the default.
var scratch = make({ reply: { ok: false } });
scratch.select('Door Type', 'Single Door'); scratch.select('Door Design', 'Abbott');
scratch.pick('handle', 'Handle', 'Lever/Lever');
var colours = scratch.stepFor('Door Colour (External)').choices.map(function (c) { return c.label; });
var navy = colours.filter(function (l) { return l !== scratch.design()['Door Colour (External)'].label; })[0];
scratch.pick('colour', 'Door Colour (External)', navy);
var DESIGN = window.HD_DD_Enquiry.cleanDesign(scratch.design());
var LIVE = { ok: true, status: 200, body: { ok: true, name: 'Studio Abbott', design: DESIGN } };
var ID = '3f9a1c0e7b2d4a6f';

(async function () {
  // ---- Loading a featured door: their own door, on the door screen ------------------------------
  var storage = memory();
  var a = make({ reply: LIVE, draft: window.HD_DD_D4Draft.create({ storage: storage }) });
  a.loadFeatured(ID);
  assert.ok(a.loadingShown, 'the usual loading screen while it is fetched');
  await settle();
  assert.deepStrictEqual(a.calls[0].slice(0, 2), ['d4/featured/' + ID, 'GET'], 'the door is read from GET d4/featured/{id}');
  assert.strictEqual(a.calls.length, 1, 'nothing else is called: nothing is stored on opening');
  assert.strictEqual(a.screen, 'door', 'it opens on the door screen');
  assert.strictEqual(a.design().Handle.label, 'Lever/Lever', 'with its handle');
  assert.strictEqual(a.design()['Door Colour (External)'].label, navy, 'and its colour');
  assert.strictEqual(a.needHandle, false);
  assert.deepStrictEqual(a.featured, { id: ID, name: 'Studio Abbott' });
  assert.strictEqual(a.copy, false, 'not a copy: the draft keeps it');
  assert.strictEqual(a.reopened, false);
  assert.strictEqual(a.savedToken, null, 'not one of anyone\'s stored doors');
  assert.deepStrictEqual(a.store.tokens, [], 'no session token');
  assert.strictEqual(a.previewDue, false, 'no handle preview');
  assert.strictEqual(a.experiment, null, 'no A/B arm');
  assert.strictEqual(F.line(a), "You're starting from our Studio Abbott door. Change anything you like.");
  assert.strictEqual(a.log.filter(function (s) { return s[0] === 'opened'; }).length, 0, 'the app sends no opened step (boot.js does, with featured)');

  // The draft keeps it, with the featured id; a pick is theirs and the line goes.
  var kept = JSON.parse(storage.getItem(window.HD_DD_D4Draft.KEY));
  assert.deepStrictEqual(kept.featured, { id: ID, name: 'Studio Abbott' }, 'the draft keeps featured');
  var other = colours.filter(function (l) { return l !== navy; })[1];
  a.pick('colour', 'Door Colour (External)', other);
  assert.strictEqual(F.line(a), null, 'after their first change the line goes');
  kept = JSON.parse(storage.getItem(window.HD_DD_D4Draft.KEY));
  assert.strictEqual(kept.design['Door Colour (External)'].label, other, 'their change is in the draft');
  assert.deepStrictEqual(a.calls.filter(function (c) { return c[1] === 'POST'; }), [], 'editing sends nothing to the featured door');

  // A reload (boot.js took ?featured= out of the address): their edited door comes back.
  var b = make({ reply: { ok: false }, draft: window.HD_DD_D4Draft.create({ storage: storage }) });
  assert.strictEqual(b.resume(), true, 'the draft resumes');
  assert.strictEqual(b.design()['Door Colour (External)'].label, other, 'with their change, not the original');
  assert.strictEqual(b.design().Handle.label, 'Lever/Lever', 'and the handle it came with');
  assert.deepStrictEqual(b.featured, { id: ID, name: 'Studio Abbott' }, 'still tagged');

  // Sending their email: a normal d4/lead with the featured id.
  var box = node('div');
  b.saver().render(box);
  var input = byTag(box, 'input').filter(function (i) { return i.name === 'email'; })[0];
  input.value = 'sam@example.com';
  submit(byTag(box, 'form')[0]);
  await settle();
  assert.strictEqual(b.store.leads.length, 1, 'one d4/lead');
  assert.strictEqual(b.store.leads[0].featured, ID, 'the lead names the featured door');
  assert.strictEqual(b.store.leads[0].email, 'sam@example.com');
  assert.ok(!b.store.leads[0].experiment, 'no A/B arm on the lead');
  assert.strictEqual(storage.getItem(window.HD_DD_D4Draft.KEY), null, 'once sent, the draft is cleared');

  // A known person (this tab already sent a door): "Add this door" carries it too.
  var k = make({ reply: LIVE });
  k.store.mail = 'sam@example.com';
  k.loadFeatured(ID);
  await settle();
  var kbox = node('div');
  k.saver().render(kbox);
  submit(byTag(kbox, 'form')[0]);
  await settle();
  assert.strictEqual(k.store.added.length, 1, 'd4/door add');
  assert.strictEqual(k.store.added[0].featured, ID, 'the added door names the featured door');

  // A new door (another type, Design another door) is no longer the featured one.
  k.startDoor();
  assert.strictEqual(k.featured, null, 'startDoor drops featured');
  var t = make({ reply: LIVE });
  t.loadFeatured(ID); await settle();
  t.select('Door Type', 'Double Door');
  assert.strictEqual(t.featured, null, 'another type is a new door');

  // ---- Gone, off, unknown or failed: a line above the type screen, nothing stored -------------------
  for (var reply of [{ ok: false, status: 404, body: { code: 'hd_dd_featured_not_found' } }, { ok: false, status: 0 }, { ok: true, body: { ok: true, name: 'x', design: { 'Door Type': { label: 'Nope' } } } }]) {
    var g = make({ reply: reply, draft: window.HD_DD_D4Draft.create({ storage: memory() }) });
    g.loadFeatured(ID);
    await settle();
    assert.strictEqual(g.screen, 'type', 'the type screen');
    assert.strictEqual(g.featured, null);
    assert.strictEqual(g.featuredGone, true);
    assert.strictEqual(g.calls.length, 1, 'nothing else is called');
    var sh = node('div'); sh.appendChild(node('div'));
    F.notice(g, sh);
    var line = byText(sh, /isn't available/)[0];
    assert.ok(line, 'the sorry line is drawn');
    assert.strictEqual(line.textContent, "Sorry, that door isn't available any more. Pick a door type to start your own.");
    assert.strictEqual(line.attrs.role, 'status');
  }
  var thrown = make({ reply: function () { throw new Error('offline'); } });
  thrown.loadFeatured(ID); await settle();
  assert.strictEqual(thrown.screen, 'type', 'a throw: the type screen too');
  var sh2 = node('div');
  F.notice(make({ reply: LIVE }), sh2);
  assert.strictEqual(sh2.children.length, 0, 'no line for an ordinary visit');
  thrown.select('Door Type', 'Single Door');
  assert.strictEqual(thrown.featuredGone, false, 'picking a type clears it');

  // ---- The admin box: only with canMake -------------------------------------------------------------
  var plain = make({ reply: LIVE });
  plain.select('Door Type', 'Single Door'); plain.select('Door Design', 'Abbott');
  var ps = node('div');
  assert.strictEqual(F.adminBox(plain, ps), null, 'no box without canMake');
  assert.strictEqual(ps.children.length, 0);
  CFG.featured = { canMake: false };
  assert.strictEqual(F.adminBox(plain, ps), null, 'no box when canMake is false');

  CFG.featured = { canMake: true };
  var made = { ok: true, status: 200, body: { ok: true, id: 'aaaaaaaaaaaaaaaa', url: 'https://example.test/door-designer/?featured=aaaaaaaaaaaaaaaa', name: 'Studio' } };
  var adm = make({ reply: made });
  adm.select('Door Type', 'Single Door'); adm.select('Door Design', 'Abbott');
  var as = node('div');
  var view = F.adminBox(adm, as);
  assert.ok(view && typeof view.update === 'function', 'an admin gets the box');
  var btns = byTag(as, 'button');
  var saveBtn = btns.filter(function (x) { return x.textContent === 'Save as a featured door'; })[0];
  assert.ok(saveBtn, 'with the save button');
  assert.ok(!btns.some(function (x) { return /Save changes/.test(x.textContent); }), 'no "Save changes" on an ordinary door');
  var nameIn = byTag(as, 'input').filter(function (i) { return i.name === 'hd-d4-featured-name'; })[0];
  assert.ok(nameIn && /^Abbott/.test(nameIn.value), 'the name defaults to the door\'s name: ' + (nameIn && nameIn.value));
  assert.ok(byText(as, /needs a handle first/).length, 'without a handle it says so');
  click(saveBtn);
  await settle();
  assert.deepStrictEqual(adm.calls.filter(function (c) { return c[1] === 'POST'; }), [], 'without a handle nothing is sent');
  adm.pick('handle', 'Handle', 'Lever/Lever');
  view.update();
  assert.ok(!byText(as, /needs a handle first/).length, 'with a handle the line goes');
  nameIn.value = 'Studio';
  click(saveBtn);
  await settle();
  var post = adm.calls.filter(function (c) { return c[1] === 'POST'; });
  assert.strictEqual(post.length, 1, 'one POST');
  assert.strictEqual(post[0][0], 'd4/featured', 'to d4/featured');
  assert.strictEqual(post[0][2].name, 'Studio');
  assert.strictEqual(post[0][2].design.Handle.label, 'Lever/Lever');
  assert.strictEqual(post[0][2].pageUrl, 'https://example.test/door-designer/');
  var link = byTag(as, 'input').filter(function (i) { return i.value === made.body.url; })[0];
  assert.ok(link, 'the link is shown');
  assert.ok(byTag(as, 'button').some(function (x) { return x.textContent === 'Copy'; }), 'with a Copy button');
  assert.ok(byTag(as, 'button').some(function (x) { return x.textContent === 'Save changes to this featured door'; }), 'and the door just made can be changed');
  assert.ok(byTag(as, 'button').some(function (x) { return x.textContent === 'Save as a new featured door'; }), 'or saved again as a new one');
  assert.strictEqual(adm.store.leads.length, 0, 'it is not a lead');

  // On a featured door's own link: "Save changes" goes to d4/featured/{id}.
  var own = make({ reply: function (path, req) { return req.method === 'GET' ? LIVE : { ok: true, body: { ok: true, id: ID, url: 'https://example.test/door-designer/?featured=' + ID, name: 'Studio Abbott' } }; } });
  own.loadFeatured(ID); await settle();
  var os = node('div');
  F.adminBox(own, os);
  var change = byTag(os, 'button').filter(function (x) { return x.textContent === 'Save changes to this featured door'; })[0];
  assert.ok(change, 'an extra "Save changes" button');
  assert.strictEqual(byTag(os, 'input').filter(function (i) { return i.name === 'hd-d4-featured-name'; })[0].value, 'Studio Abbott', 'named as saved');
  click(change); await settle();
  var up = own.calls.filter(function (c) { return c[1] === 'POST'; });
  assert.strictEqual(up.length, 1);
  assert.strictEqual(up[0][0], 'd4/featured/' + ID, 'the update goes to its own id');

  // A refused save shows a plain error line.
  var bad = make({ reply: { ok: false, status: 403, body: { code: 'hd_dd_forbidden', message: 'Only a signed-in admin can save featured doors.' } } });
  bad.select('Door Type', 'Single Door'); bad.select('Door Design', 'Abbott'); bad.pick('handle', 'Handle', 'Lever/Lever');
  var bs = node('div');
  F.adminBox(bad, bs);
  click(byTag(bs, 'button').filter(function (x) { return x.textContent === 'Save as a featured door'; })[0]);
  await settle();
  assert.ok(byText(bs, /^Only a signed-in admin/).length, 'the error line');
  delete CFG.featured;

  console.log('d4-featured.test.js: all assertions passed');
})().catch(function (e) { console.error(e); process.exit(1); });
