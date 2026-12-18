// Keeping the stored design in step with the one on screen: one update at a time, the paint wait
// and its time-out, and the two meanings of a 409. `node tests/js/save-sync.test.js`
var assert = require('assert');
global.window = { location: { origin: 'https://example.test', pathname: '/door-designer/' } };
var Sync = require('../../assets/js/save/save-sync.js');

function tick() { return new Promise(function (r) { setImmediate(r); }); }
function design(colour) { return { 'Door Type': { label: 'Single Door', id: 1 }, 'Door Colour (External)': { label: colour, id: 3 } }; }

function harness(over) {
  var h = { sent: [], replies: [], states: [], closed: 0, d: design('Sage') };
  var o = {
    token: 'tok1',
    getDesign: function () { return h.d; },
    body: function () { return { design: h.d }; },
    send: function (token, body) {
      h.sent.push([token, body.design['Door Colour (External)'].label]);
      return new Promise(function (resolve) { h.replies.push(resolve); });
    },
    onSaving: function () { h.states.push('saving'); },
    onSaved: function () { h.states.push('saved'); },
    onFailed: function () { h.states.push('failed'); }
  };
  Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; });
  h.s = Sync.create(o);
  return h;
}

(async function () {
  // Nothing to do: the design on screen is the one stored.
  var h = harness();
  assert.strictEqual(await h.s.sync(), true);
  assert.strictEqual(h.sent.length, 0, 'an unchanged design sends nothing');
  assert.deepStrictEqual(h.states, ['saved']);

  // A change is sent once, at once (no paint to wait for), and then counts as stored.
  h.d = design('Red');
  var first = h.s.sync();
  assert.deepStrictEqual(h.sent, [['tok1', 'Red']], 'sent in the same tick');
  // A second call while it is in flight waits for it, then looks again.
  h.d = design('Blue');
  var second = h.s.sync();
  assert.strictEqual(h.sent.length, 1, 'one update at a time');
  h.replies[0]({ ok: true, status: 200, body: { ok: true } });
  assert.strictEqual(await first, true);
  await tick();
  assert.deepStrictEqual(h.sent[1], ['tok1', 'Blue'], 'the later change follows');
  h.replies[1]({ ok: true, status: 200, body: { ok: true } });
  assert.strictEqual(await second, true);
  assert.strictEqual(await h.s.sync(), true, 'and is stored');
  assert.strictEqual(h.sent.length, 2);

  // A failed update resolves false, and the next call tries again.
  h.d = design('Grey');
  var failed = h.s.sync();
  h.replies[2]({ ok: false, status: 500, body: null });
  assert.strictEqual(await failed, false);
  assert.strictEqual(h.states[h.states.length - 1], 'failed');
  var again = h.s.sync();
  assert.strictEqual(h.sent.length, 4, 'retried by the next call');
  h.replies[3]({ ok: true, status: 200 });
  assert.strictEqual(await again, true);
  // A rejected request is a failed update too, and a throw from send is never thrown on.
  var hr = harness({ send: function () { return Promise.reject(new Error('offline')); } });
  hr.d = design('Red');
  assert.strictEqual(await hr.s.sync(), false);
  var ht = harness({ send: function () { throw new Error('boom'); } });
  ht.d = design('Red');
  assert.strictEqual(await ht.s.sync(), false);
  assert.deepStrictEqual(ht.states, ['saving', 'failed']);

  // 409 with on409: the record was closed elsewhere; the token goes and on409 is told.
  var h9 = harness({ on409: function () { h9.closed++; } });
  h9.d = design('Red');
  var p9 = h9.s.sync();
  h9.replies[0]({ ok: false, status: 409, body: { code: 'hd_dd_already_enquiry' } });
  assert.strictEqual(await p9, false);
  assert.strictEqual(h9.closed, 1);
  assert.strictEqual(h9.s.token(), null, 'the closed record is dropped');
  assert.strictEqual(await h9.s.sync(), false, 'nothing more is sent under it');
  assert.strictEqual(h9.sent.length, 1);
  // 409 without on409 (Designer 4: closed or removed): just a failed update, the token stays.
  var hk = harness();
  hk.d = design('Red');
  var pk = hk.s.sync();
  hk.replies[0]({ ok: false, status: 409 });
  assert.strictEqual(await pk, false);
  assert.strictEqual(hk.s.token(), 'tok1');
  assert.deepStrictEqual(hk.states, ['saving', 'failed']);

  // No token, or not ready: nothing is sent.
  var none = harness({ token: null });
  assert.strictEqual(await none.s.sync(), false);
  var held = 0, hh = harness({ ready: function () { held++; return false; } });
  hh.d = design('Red');
  assert.strictEqual(await hh.s.sync(), false);
  assert.ok(held === 1 && hh.sent.length === 0, 'ready() holds it');

  // setToken: the design on screen counts as stored. mark(key): this key counts as stored.
  var hs = harness({ token: null });
  hs.s.setToken('tok2');
  assert.strictEqual(await hs.s.sync(), true);
  hs.s.mark('something else');
  var ps = hs.s.sync();
  assert.deepStrictEqual(hs.sent, [['tok2', 'Sage']]);
  hs.replies[0]({ ok: true });
  await ps;

  // The paint wait: the update waits for the picture, after the caller's own task.
  var paints = [], hp = harness({ whenPainted: function () { return new Promise(function (r) { paints.push(r); }); } });
  hp.d = design('Red');
  var pp = hp.s.sync();
  await tick();
  assert.strictEqual(hp.sent.length, 0, 'held until the picture is drawn');
  paints[0]();
  await tick();
  assert.deepStrictEqual(hp.sent, [['tok1', 'Red']]);
  hp.replies[0]({ ok: true });
  assert.strictEqual(await pp, true);
  // A paint that never finishes holds the update for PAINT_WAIT at most.
  assert.strictEqual(Sync.PAINT_WAIT, 4000);
  var realSet = global.setTimeout, waited = null;
  global.setTimeout = function (fn, ms) { waited = ms; return realSet(fn, 0); };
  var hn = harness({ whenPainted: function () { return new Promise(function () {}); } });
  hn.d = design('Red');
  var pn = hn.s.sync();
  global.setTimeout = realSet;
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.strictEqual(waited, 4000, 'the wait is 4 s');
  assert.strictEqual(hn.sent.length, 1, 'then it is sent without the picture being finished');
  hn.replies[0]({ ok: true });
  assert.strictEqual(await pn, true);
  // A paint that fails does not block the save.
  var hf = harness({ whenPainted: function () { return Promise.reject(new Error('no')); } });
  hf.d = design('Red');
  var pf = hf.s.sync();
  await tick(); await tick();
  assert.strictEqual(hf.sent.length, 1);
  hf.replies[0]({ ok: true });
  assert.strictEqual(await pf, true);

  console.log('save-sync.test.js: all assertions passed');
})().catch(function (e) { console.error(e); process.exit(1); });
