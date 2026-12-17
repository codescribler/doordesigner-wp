// Where the visitor came from goes with the lead. `node tests/js/arrival.test.js`
var assert = require('assert');

function node(tag) {
  var n = {
    tag: tag, className: '', textContent: '', value: '', children: [], attrs: {}, listeners: {}, parentNode: null, elements: {},
    appendChild: function (c) { c.parentNode = n; n.children.push(c); return c; },
    addEventListener: function (type, fn) { n.listeners[type] = fn; },
    setAttribute: function (k, v) { n.attrs[k] = v; },
    querySelector: function () { return node('div'); },
    querySelectorAll: function () { return []; },
    focus: function () {}, contains: function () { return false; }
  };
  return n;
}
function all(n, test, out) {
  out = out || [];
  if (test(n)) { out.push(n); }
  n.children.forEach(function (c) { all(c, test, out); });
  return out;
}
var store = {};
global.document = { createElement: node, createTextNode: function (t) { var n = node('#text'); n.textContent = t; return n; }, activeElement: null };
global.window = {
  location: { origin: 'https://example.test', pathname: '/door-designer/', search: '' },
  localStorage: {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; }
  }
};
var Funnel = window.HD_DD_Funnel = require('../../assets/js/wizard/funnel.js');
var Ask = require('../../assets/js/designer4/d4-ask.js');
var Quote = require('../../assets/js/enquiry-quote.js');
var CAME = { ref: 'https://www.google.com/', utm: '' };
var DESIGN = { 'Door Type': { label: 'Single Door', id: 1 } };

// --- the reporter -------------------------------------------------------------------------------
assert.strictEqual(Funnel.arrival(), null, 'no analytics plugin');
window.hdAnalytics = { _q: [], step: function () {}, lead: function () {} };
assert.strictEqual(Funnel.arrival(), null, 'only the early stub: no arrival() yet');
window.hdAnalytics.arrival = function () { throw new Error('broken'); };
assert.strictEqual(Funnel.arrival(), null, 'a throw is swallowed');
window.hdAnalytics.arrival = function () { return CAME; };
assert.deepStrictEqual(Funnel.arrival(), CAME);
window.location.search = '?notrack=1';
assert.strictEqual(Funnel.arrival(), null, 'the owner\'s own visits are not tracked');
window.location.search = '?notrack=0';
assert.deepStrictEqual(Funnel.arrival(), CAME);

// --- Designer 4: the lead and an added door ---------------------------------------------------------
// The options come from the real d4-app, so this also proves the app passes the reporter on.
window.HD_DD_Designer3App = function () {};
var made = null;
window.HD_DD_D4Ask = { create: function (o) { made = o; return {}; } };
require('../../assets/js/designer4/d4-app.js');
window.HD_DD_Designer4App.prototype.saver.call({ cfg: function () { return {}; }, knownPerson: function () { return false; } });

function d4(known) {
  var sent = null;
  function take(b) { sent = b; return Promise.resolve({ ok: false }); }
  var box = node('div');
  Ask.create({
    store: { lead: take, addDoor: take, setEmail: function () {} }, cfg: { restUrl: 'x' }, known: known, arrival: made.arrival,
    getDesign: function () { return DESIGN; }, getCanvas: function () { return null; }, hasHandle: function () { return true; }, onNoHandle: function () {}
  }).render(box);
  var email = all(box, function (n) { return n.tag === 'input' && n.name === 'email'; })[0];
  if (email) { email.value = 'jo@example.com'; }
  all(box, function (n) { return n.listeners.submit; })[0].listeners.submit({ preventDefault: function () {} });
  return sent;
}

// --- Classic: the original quote form ----------------------------------------------------------------
function classic() {
  var sent = null, box = node('div');
  Quote.create({
    cfg: { restUrl: 'x' }, funnel: Funnel, getDesign: function () { return DESIGN; },
    api: function (path, req) { sent = JSON.parse(req.body); return Promise.resolve({ ok: false }); }
  }).renderForm(box);
  var form = all(box, function (n) { return n.listeners.submit; })[0];
  ['name', 'telephone', 'email', 'postcode', 'consent', 'hd_hp'].forEach(function (k) { form.elements[k] = { value: 'x', checked: true }; });
  form.listeners.submit({ preventDefault: function () {} });
  return sent;
}

[['the Designer 4 lead', function () { return d4(false); }], ['an added door', function () { return d4(true); }], ['the Classic form', classic]].forEach(function (c) {
  window.hdAnalytics.arrival = function () { return CAME; };
  assert.deepStrictEqual(c[1]().arrival, CAME, c[0] + ' sends it');
  delete window.hdAnalytics.arrival;
  assert.ok(!('arrival' in c[1]()), c[0] + ' leaves it out when unknown');
});

console.log('arrival.test.js: all assertions passed');
