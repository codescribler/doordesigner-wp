// assets/js/designer4/d4-ask.js
// Designer 4's ask: the visitor types their email beside the finished door. That email IS the price
// request and the lead. Same surface as HD_DD_D3Save (render/update/saved/token/setToken). The
// request is built by the shared save client (save/save-client.js: honeypot, email checks, page,
// A/B arm, arrival, picture) and sent by the store; autosave is save/save-sync.js (one update at a
// time, the paint wait).
//
//   HD_DD_D4Ask.create({ store, cfg, known, getDesign(), getCanvas(), whenPainted?(), experiment(), arrival?(),
//                        hasHandle(), onNoHandle(), onLead(body), nextStep?(), featured?() })
//   featured(): the featured door's id this door started from (d4-featured.js), sent with the lead.
//   known: reached from My designs, so the person is already known: no email input, store.addDoor.
//   After the lead the form gives way to one slim line (hd-d4-saved): what autosave is doing
//   (saved / saving / failed / held for no handle) and a link on, "Next: your doorway" when
//   nextStep() is 'doorway', else "See my designs" (it calls onLead({again: true})).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../save/save-client.js'), require('../save/save-sync.js'));
  } else { root.HD_DD_D4Ask = factory(root.HD_DD_SaveClient, root.HD_DD_SaveSync); }
}(typeof self !== 'undefined' ? self : this, function (SaveClient, SaveSync) {
  'use strict';

  var COPY = {
    button: 'Email me this design and its price',
    knownButton: 'Add this door to my estimate',
    note: "We'll send a link to your design now. Your price follows by email within 1 working day.",
    label: 'Your email',
    placeholder: 'you@example.com',
    noHandle: 'Oops, your door needs a handle to be saved.',
    saved: '✓ Saved. Changes save automatically.',
    saving: 'Saving…',
    saveFailed: 'Couldn\'t save just now. We\'ll try again when you change something.',
    next: 'Next: your doorway',
    designs: 'See my designs',
    badEmail: SaveClient.COPY.badEmail,
    failed: SaveClient.COPY.failed,
    expired: SaveClient.COPY.expired,
    preview: SaveClient.COPY.preview
  };

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (txt != null) { n.textContent = txt; }
    return n;
  }

  function create(o) {
    var cfg = o.cfg || {};
    var store = o.store;
    var client = SaveClient.create({ cfg: cfg, flow: 'designer4', pageUrl: o.pageUrl, experiment: o.experiment, arrival: o.arrival, getCanvas: o.getCanvas });
    function effort() { return o.effort ? o.effort() : null; }
    function featured() { return o.featured ? o.featured() : null; }
    // After the lead, autosave keeps the stored door in step with the one on screen. A 409 (closed
    // or removed) is a failed save and clears nothing. With no handle the save is held (the
    // server refuses such a door); the next change after a handle pick sends it.
    var sync = SaveSync.create({
      getDesign: o.getDesign,
      body: function () { return client.updateBody(o.getDesign(), effort()); },
      send: function (t, body) { return store.update(t, body); },
      whenPainted: o.whenPainted,
      ready: function () {
        if (!cfg.restUrl) { return false; }
        if (!o.hasHandle()) { show('held'); return false; }
        return true;
      },
      onSaving: function () { show('saving'); },
      onSaved: function () { show('saved'); },
      onFailed: function () { show('failed'); }
    });
    var busy = false;
    var email = '';
    var saveState = 'saved';   // after the lead: saved | saving | failed | held (no handle)
    var line = null;           // the slim line's status text, once drawn
    var STATE_TEXT = { saved: COPY.saved, saving: COPY.saving, failed: COPY.saveFailed, held: COPY.noHandle };

    function onPage(n) {
      var b = document.body;
      return !b || !b.contains || b.contains(n);
    }
    function message(res) {
      if (SaveClient.isExpired(res)) { return COPY.expired; }
      var f = res && res.body && res.body.data && res.body.data.fields;
      return (f && (f.handle || f.email)) || (res && res.body && res.body.message) || COPY.failed;
    }

    // The slim line's status: only its text and class change, so focus stays where it is.
    function show(s) {
      saveState = s;
      if (!line) { return; }
      line.textContent = STATE_TEXT[s];
      line.className = 'hd-d4-saved__text' + (s === 'held' || s === 'failed' ? ' hd-d4-saved__text--error' : '');
    }

    function savedLine(container) {
      var wrap = el('div', 'hd-d4-saved');
      line = el('span', 'hd-d4-saved__text');
      line.setAttribute('role', 'status');
      line.setAttribute('aria-live', 'polite');
      wrap.appendChild(line);
      var to = o.nextStep ? o.nextStep() : 'doorway';
      var btn = el('button', 'hd-d3-textlink hd-d4-saved__next', to === 'doorway' ? COPY.next : COPY.designs);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        if (!o.hasHandle()) {   // the same check as the email button: no handle, nothing sent
          show('held');
          if (o.onNoHandle) { o.onNoHandle(); }
          return;
        }
        update();
        if (o.onLead) { o.onLead({ ok: true, token: sync.token(), again: true }); }
      });
      wrap.appendChild(btn);
      show(!o.hasHandle() ? 'held' : (saveState === 'held' ? 'saved' : saveState));
      container.appendChild(wrap);
      return btn;
    }

    function emailField(row, hp) {
      var lab = el('label', 'hd-d4-ask__label');
      lab.appendChild(el('span', 'hd-d3-sr', COPY.label));
      var input = document.createElement('input');
      input.className = 'hd-d4-ask__input';
      input.type = 'email'; input.name = 'email'; input.value = email;
      input.setAttribute('placeholder', COPY.placeholder);
      input.setAttribute('autocomplete', 'email');
      input.addEventListener('input', function () { email = input.value; });
      lab.appendChild(input);
      row.appendChild(lab);
      return input;
    }

    // Phones: the box starts as just the button so the door and its options keep the screen. The
    // first tap opens the email field; the next one sends. Open from the start once an email is typed.
    function phone() {
      try { return !!(window.matchMedia && window.matchMedia('(max-width: 719px)').matches); } catch (e) { return false; }
    }

    function render(container) {
      container.innerHTML = '';
      line = null;
      if (sync.token()) { return savedLine(container); }
      var f = document.createElement('form');
      f.className = 'hd-d4-ask';
      f.setAttribute('novalidate', 'novalidate');
      var open = o.known || !!email;
      f.setAttribute('data-open', open ? 'true' : 'false');
      var row = el('div', 'hd-d4-ask__row');
      var hp = SaveClient.honeypot();
      var input = o.known ? null : emailField(row);
      var btn = el('button', 'hd-d4-ask__btn', o.known ? COPY.knownButton : COPY.button);
      btn.type = 'submit';
      row.appendChild(btn);
      f.appendChild(row); f.appendChild(hp);
      if (!o.known) { f.appendChild(el('div', 'hd-d4-ask__note', COPY.note)); }
      var error = el('div', 'hd-d4-ask__error');
      error.setAttribute('aria-live', 'polite');   // announced when a message is set (no handle, bad email)
      var status = el('div', 'hd-d4-ask__status');
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      f.appendChild(error); f.appendChild(status);

      f.addEventListener('submit', function (e) {
        if (e && e.preventDefault) { e.preventDefault(); }
        if (busy) { return; }
        error.textContent = ''; status.textContent = '';
        // The handle check comes first: with no handle nothing is sent, whatever the email box holds.
        if (!o.hasHandle()) {
          error.textContent = COPY.noHandle;
          if (o.onNoHandle) { o.onNoHandle(); }
          return;
        }
        if (input && !open && phone()) {
          open = true;
          f.setAttribute('data-open', 'true');
          if (input.focus) { input.focus(); }
          return;
        }
        if (input) {
          open = true;
          f.setAttribute('data-open', 'true');
          email = SaveClient.cleanEmail(input.value);
          if (!SaveClient.validEmail(email)) { error.textContent = COPY.badEmail; return; }
        }
        if (!cfg.restUrl) {
          status.textContent = COPY.preview;
          if (o.onLead) { o.onLead({ ok: true, preview: true, token: null }); }
          return;
        }
        var body = client.leadBody(o.getDesign(), input ? { email: email, hd_hp: hp.value, effort: effort(), featured: featured() } : { effort: effort(), featured: featured() });
        var key = SaveClient.designKey(o.getDesign());
        busy = true; btn.disabled = true; status.textContent = '…';
        function done(res) {
          busy = false; status.textContent = '';
          var ok = !!(res && res.ok && res.body && res.body.ok && res.body.token);
          if (!ok) { btn.disabled = false; error.textContent = message(res); return; }
          sync.setToken(res.body.token);
          sync.mark(key);
          saveState = 'saved';
          if (input) { store.setEmail(email); }
          var a = document.activeElement, hadFocus = !!(a && f.contains && f.contains(a));
          try { if (o.onLead) { o.onLead(res.body); } } catch (err) { /* the lead itself worked */ }
          // Still on this screen (the app did not move on): the form turns into the slim line here.
          if (f.parentNode === container && onPage(container)) {
            var next = render(container);
            if (hadFocus && next && next.focus) { next.focus(); }
          }
        }
        var call;
        try { call = o.known ? store.addDoor(body) : store.lead(body); } catch (err) { call = Promise.reject(err); }
        Promise.resolve(call).then(done, function () { done(null); });
      });
      container.appendChild(f);
    }

    // Bring the stored door in line with the design on screen. Resolves true when it matches.
    function update() { return sync.sync(); }

    return {
      render: render,
      saved: function () { return !!sync.token(); },
      token: sync.token,
      setToken: function (t) { sync.setToken(t); saveState = 'saved'; },
      update: update
    };
  }

  return { create: create, COPY: COPY };
}));
