// tools/d4-fake-api.js — harness only (tools/d4-test.html), never loaded by the plugin.
// Answers the Designer 4 REST calls from memory, shaped like includes/ d4 routes reply, so every
// screen and state can be reached without WordPress:
//   d4/lead, d4/door, d4/door/{token}, d4/door/{token}/remove, d4/details, d4/designs, design/{token},
//   d4/featured (make), d4/featured/{id} (GET to open, POST to change)
// Starts with four doors: tA waiting for a price with no doorway answered, tB "Estimate sent" with
// a doorway, tC on a closed deal, tD a Double Door (no side or top lights: doorway false, so its
// card asks nothing about the doorway). The designs reply says the postcode is missing and older: true.
// Featured doors: fA is live ("Studio Abbott", Abbott in Chartwell Green with a lever handle), fOff
// is turned off (404, like an unknown id).
//
//   HD_DD_D4FakeApi.create(URLSearchParams) -> api(path, opts) -> Promise<{ ok, status, body }>
//   ?fail=designs,remove,open,details,update,featured makes those calls fail; ?slow=1 answers after 1.5s.
(function (W) {
  'use strict';

  var EMAIL = 'sam@example.com';
  var POSTCODE = /^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$/i;

  function now(daysAgo) {
    var d = new Date(Date.now() - (daysAgo || 0) * 864e5);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':00';
  }
  function L(label, id) { var o = { label: label }; if (id != null) { o.id = id; } return o; }
  function design(style, colour, frameId, frameLabel, type) {
    return { 'Door Type': L(type || 'Single Door'), 'Door Design': L(style), 'Door Colour (External)': L(colour),
      'Handle': L('Lever/Lever'), 'Frame Design': L(frameLabel || 'No Sidelights', frameId || 1) };
  }
  // A stand-in picture (the frame drawing) as a path on this server: the card only takes https
  // or a path, and the real door snapshot is a data URL the server would have turned into a file.
  function picture(frameId) {
    var D = W.HD_DD_D4Doorway, rel = D && D.drawing ? D.drawing(frameId || 1) : '';
    return rel ? new URL('../' + rel, W.location.href).pathname : '';
  }
  function nameOf(d) {
    var s = d['Door Design'] ? d['Door Design'].label : 'Door', c = d['Door Colour (External)'];
    return c && c.label ? s + ' in ' + String(c.label).trim() : s;
  }

  function create(q) {
    var fails = String((q && q.get('fail')) || '').split(',');
    var delay = q && q.get('slow') ? 1500 : 250;
    var seq = 90;
    var st = {
      email: EMAIL, older: true,
      missing: { name: false, postcode: true, phone: false },
      doors: [
        { token: 'tA', status: 'pending', frame: null, savedAt: now(0), design: design('Abbott', 'Anthracite Grey') },
        { token: 'tB', status: 'estimate_sent', frame: { id: 5, label: 'Sidelight Right' }, savedAt: now(3), design: design('Alto', 'Chartwell Green', 5, 'Sidelight Right') },
        { token: 'tC', status: 'closed', frame: { id: 1, label: 'No Sidelights' }, savedAt: now(40), design: design('Aneto', 'Claystone') },
        { token: 'tD', status: 'pending', frame: null, savedAt: now(5), design: design('Abbott', 'Quartz Grey', 1, 'No Sidelights', 'Double Door') }
      ]
    };
    st.doors.forEach(function (d, i) { d.reference = 'HD-2026-0000' + (80 + i); });
    st.featured = {
      fA: { name: 'Studio Abbott', on: true, design: design('Abbott', 'Chartwell Green') },
      fOff: { name: 'Old door', on: false, design: design('Alto', 'Claystone') }
    };
    W.__api = [];

    function find(t) { return st.doors.filter(function (d) { return d.token === t; })[0] || null; }
    function reply(status, body) { return { ok: status >= 200 && status < 300, status: status, body: body }; }
    function failing(k) { return fails.indexOf(k) !== -1; }
    function listed(d) {
      var f = d.frame ? d.frame.id : 1;
      return { token: d.token, reference: d.reference, name: nameOf(d.design), image: picture(f), savedAt: d.savedAt,
        frame: d.frame, sideGlass: '', status: d.status, doorway: d.design['Door Type'].label !== 'Double Door' };
    }
    function addDoor(body) {
      var t = 't' + (++seq), d = body.design || {};
      st.doors.unshift({ token: t, reference: 'HD-2026-0000' + seq, status: 'pending', frame: null, savedAt: now(0), design: d });
      if (body.email) { st.email = body.email; }
      return reply(200, { ok: true, token: t, reference: 'HD-2026-0000' + seq });
    }
    function update(d, body) {
      if (failing('update')) { return reply(500, { ok: false, message: 'Something went wrong. Please try again.' }); }
      if (!d) { return reply(409, { ok: false, code: 'door_removed', message: 'That door has been removed.' }); }
      if (d.status === 'closed') { return reply(409, { ok: false, code: 'deal_closed', message: 'That door can no longer be changed.' }); }
      if (body.design) { d.design = body.design; }
      var f = d.design['Frame Design'];
      if (body.doorway === 'picked' && f) { d.frame = { id: Number(f.id), label: String(f.label || '').trim() }; }
      return reply(200, { ok: true });
    }
    function details(body) {
      if (failing('details')) { return reply(500, { ok: false, message: 'Something went wrong. Please try again.' }); }
      if (body.postcode && !POSTCODE.test(String(body.postcode).trim())) {
        return reply(422, { ok: false, code: 'bad_postcode', data: { fields: { postcode: 'Please enter a valid UK postcode.' } } });
      }
      if (body.name) { st.missing.name = false; }
      if (body.postcode) { st.missing.postcode = false; }
      if (body.telephone) { st.missing.phone = false; }
      return reply(200, { ok: true });
    }

    function featured(path, method, body) {
      var m = /^d4\/featured(?:\/([^/]+))?$/.exec(path), id = m && m[1] ? decodeURIComponent(m[1]) : '';
      if (method === 'GET') {
        var f = !failing('featured') && st.featured[id];
        return f && f.on ? reply(200, { ok: true, name: f.name, design: JSON.parse(JSON.stringify(f.design)) }) : reply(404, { code: 'hd_dd_featured_not_found', message: 'Sorry, that door isn\'t available any more.' });
      }
      if (failing('featured')) { return reply(403, { code: 'hd_dd_forbidden', message: 'Only a signed-in admin can save featured doors.' }); }
      if (id && !st.featured[id]) { return reply(404, { code: 'hd_dd_featured_not_found', message: 'Sorry, that door isn\'t available any more.' }); }
      if (!id) { id = 'f' + (++seq); }
      st.featured[id] = { name: body.name || nameOf(body.design || {}), on: true, design: body.design || {} };
      var url = new URL(W.location.href); url.search = '?featured=' + id; url.hash = '';
      return reply(200, { ok: true, id: id, url: url.href, name: st.featured[id].name });
    }

    function answer(path, body, method) {
      var m;
      if (/^d4\/featured/.test(path)) { return featured(path, method, body); }
      if (path === 'd4/lead' || path === 'd4/door') { return addDoor(body); }
      if (path === 'd4/designs') {
        if (failing('designs')) { return reply(500, { ok: false }); }
        return reply(200, { ok: true, email: st.email, owner: true, doors: st.doors.map(listed), missing: st.missing, older: st.older });
      }
      if (path === 'd4/details') { return details(body); }
      if ((m = /^d4\/door\/([^/]+)\/remove$/.exec(path))) {
        if (failing('remove')) { return reply(500, { ok: false }); }
        var t = decodeURIComponent(m[1]);
        st.doors = st.doors.filter(function (d) { return d.token !== t; });
        return reply(200, { ok: true });
      }
      if ((m = /^d4\/door\/([^/]+)$/.exec(path))) { return update(find(decodeURIComponent(m[1])), body); }
      if ((m = /^design\/([^/]+)$/.exec(path))) {
        var d = failing('open') ? null : find(decodeURIComponent(m[1]));
        return d ? reply(200, { ok: true, design: JSON.parse(JSON.stringify(d.design)), kind: 'enquiry' }) : reply(404, { ok: false });
      }
      return reply(404, { ok: false, message: 'Not in the fake API: ' + path });
    }

    return function api(path, opts) {
      var body = {};
      try { body = opts && opts.body ? JSON.parse(opts.body) : {}; } catch (e) { body = {}; }
      var res = answer(String(path), body, (opts && opts.method) || 'GET');
      W.__api.push({ path: path, method: (opts && opts.method) || 'GET', body: body, status: res.status });
      console.log('[fake api]', (opts && opts.method) || 'GET', path, res.status);
      return new Promise(function (done) { setTimeout(function () { done(res); }, delay); });
    };
  }

  W.HD_DD_D4FakeApi = { create: create };
})(typeof window !== 'undefined' ? window : this);
