// The shared save client: every request body and route a designer's save makes.
// `node tests/js/save-client.test.js`
var assert = require('assert');

function node(tag) {
  return { tag: tag, attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } };
}
global.document = { createElement: node };
global.window = { location: { origin: 'https://example.test', pathname: '/door-designer/' } };
var SC = require('../../assets/js/save/save-client.js');

var design = { 'Door Type': { label: 'Single Door', id: 1 }, 'Door Design': { label: 'Etna', id: 2 }, _ui: { x: 1 } };
var clean = { 'Door Type': { label: 'Single Door', id: 1 }, 'Door Design': { label: 'Etna', id: 2 } };
var ref = { experimentId: 'exp_1', visitorId: 'v', arm: 'challenger' };
var canvas = {
  width: 400, height: 800,
  getContext: function () { return { fillStyle: '', fillRect: function () {}, drawImage: function () {} }; }
};
global.document.createElement = function (tag) {
  if (tag === 'canvas') { return { width: 0, height: 0, getContext: canvas.getContext, toDataURL: function () { return 'data:image/png;base64,AAAA'; } }; }
  return node(tag);
};

function harness(over) {
  var h = { calls: [] };
  h.reply = { ok: true, status: 200, body: { ok: true } };
  var o = { api: function (path, opts) { h.calls.push([path, opts.method, JSON.parse(opts.body)]); return Promise.resolve(h.reply); } };
  Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; });
  h.c = SC.create(o);
  return h;
}

(async function () {
  // The shared helpers.
  assert.strictEqual(SC.cleanEmail('  jo@example.com '), 'jo@example.com');
  assert.ok(SC.validEmail(' jo@example.com') && !SC.validEmail('jo@') && !SC.validEmail(null));
  assert.strictEqual(SC.designKey(design), JSON.stringify(clean), 'the design key ignores UI-only keys');
  assert.strictEqual(SC.COPY.preview, 'Preview mode \u2014 not sent.');
  assert.strictEqual(SC.COPY.failed, 'Something went wrong. Please try again.');
  var hp = SC.honeypot();
  assert.ok(hp.name === 'hd_hp' && hp.className === 'hd-dd__hp' && hp.tabIndex === -1 && hp.attrs['aria-hidden'] === 'true' && hp.attrs.autocomplete === 'off', 'the honeypot field');
  assert.strictEqual(SC.isExpired({ status: 403 }), false, 'not expired without the api client');
  global.window.HD_DD_ApiClient = { isNonceFailure: function (r) { return r.status === 403; } };
  assert.strictEqual(SC.isExpired({ status: 403 }), true, 'a nonce failure is an expired session');
  delete global.window.HD_DD_ApiClient;

  // Save first, price later: the bodies Swipe 2 and Designer 3 send, key for key.
  var h = harness({ flow: 'designer3', experiment: function () { return ref; }, getCanvas: function () { return canvas; } });
  assert.deepStrictEqual(Object.keys(h.c.saveBody('jo@example.com', design, '')), ['email', 'design', 'pageUrl', 'flow', 'hd_hp', 'experiment', 'image']);
  var save = h.c.saveBody('jo@example.com', design, 'bot');
  assert.deepStrictEqual(save.design, clean);
  assert.strictEqual(save.pageUrl, 'https://example.test/door-designer/');
  assert.ok(save.flow === 'designer3' && save.hd_hp === 'bot' && save.experiment === ref && /^data:image\/png/.test(save.image));
  var bare = harness().c.saveBody('jo@example.com', design);
  assert.deepStrictEqual(Object.keys(bare), ['email', 'design', 'pageUrl', 'flow', 'hd_hp'], 'no arm and no picture: left out');
  assert.ok(bare.flow === '' && bare.hd_hp === '');
  assert.deepStrictEqual(Object.keys(h.c.updateBody(design)), ['design', 'image']);
  assert.deepStrictEqual(Object.keys(h.c.updateBody(design, { changes: 2 })), ['design', 'effort', 'image']);
  assert.deepStrictEqual(h.c.quoteBody({ name: 'Jo', postcode: 'AL1', telephone: '', extra: 1 }), { name: 'Jo', postcode: 'AL1', telephone: '', pageUrl: 'https://example.test/door-designer/' });
  assert.deepStrictEqual(h.c.callbackBody({ name: 'Jo', telephone: '0123' }), { name: 'Jo', telephone: '0123', pageUrl: 'https://example.test/door-designer/' });
  assert.strictEqual(harness({ pageUrl: 'https://example.test/other/' }).c.quoteBody({}).pageUrl, 'https://example.test/other/', 'a given page wins');
  assert.strictEqual(harness({ getCanvas: function () { throw new Error('no'); } }).c.updateBody(design).image, undefined, 'a throwing canvas sends no picture');

  // The email is the lead: Designer 4's body, with and without an email.
  var d4 = harness({ experiment: function () { return ref; }, arrival: function () { return { ref: 'g', utm: '' }; }, getCanvas: function () { return canvas; } });
  assert.deepStrictEqual(Object.keys(d4.c.leadBody(design, { email: 'jo@example.com', hd_hp: '', effort: { changes: 1 } })), ['design', 'pageUrl', 'email', 'hd_hp', 'experiment', 'effort', 'arrival', 'image']);
  assert.deepStrictEqual(Object.keys(d4.c.leadBody(design, {})), ['design', 'pageUrl', 'experiment', 'arrival', 'image'], 'a known person: no email, no honeypot');
  assert.deepStrictEqual(Object.keys(harness().c.leadBody(design)), ['design', 'pageUrl']);

  // Every route, and what each call resolves to.
  h = harness({ pageUrl: 'https://example.test/door-designer/' });
  var res = await h.c.save({ a: 1 });
  assert.deepStrictEqual(res, h.reply, 'a call resolves to the api reply');
  await h.c.update('t/1', { b: 1 });
  await h.c.quote('t1', {});
  await h.c.callback('t1', {});
  await h.c.enquiry({ form: 'quote' });
  await h.c.lead({ design: {} });
  await h.c.addDoor({ design: {}, pageUrl: 'https://example.test/mine/' });
  await h.c.changeDoor('t1', { auth: {} });
  await h.c.removeDoor('t1', { auth: {} });
  await h.c.details({ name: 'Jo' });
  await h.c.designs({ auth: {} });
  assert.deepStrictEqual(h.calls.map(function (c) { return c[0]; }), ['save', 'save/t%2F1', 'save/t1/quote', 'save/t1/callback', 'enquiry', 'd4/lead', 'd4/door', 'd4/door/t1', 'd4/door/t1/remove', 'd4/details', 'd4/designs']);
  assert.ok(h.calls.every(function (c) { return c[1] === 'POST'; }), 'all POST');
  assert.strictEqual(h.calls[5][2].pageUrl, 'https://example.test/door-designer/', 'a lead names the page it was given');
  assert.strictEqual(h.calls[6][2].pageUrl, 'https://example.test/mine/', 'and keeps one the caller named');
  assert.strictEqual(harness().c.lead({}).constructor, Promise);

  // A throw from the api is a rejected promise, never a throw.
  var thrower = SC.create({ api: function () { throw new Error('offline'); } });
  var caught = null;
  await thrower.save({}).catch(function (e) { caught = e; });
  assert.ok(caught && caught.message === 'offline');

  console.log('save-client.test.js: all assertions passed');
})().catch(function (e) { console.error(e); process.exit(1); });
