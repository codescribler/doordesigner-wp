// assets/js/designer3/d3-save.js
// Designer 3's "Save my design" box: an email address only, always on screen beside the door.
// It posts the same `save` request as Swipe 2's Review form, through the shared save client
// (assets/js/save/save-client.js), with the same honeypot and the same email checks, and keeps the
// saved record up to date afterwards with `save/{token}` (update(), through save/save-sync.js).
// With no cfg.restUrl (the QA harness) nothing is sent: it says "Preview mode" and still moves
// on, so the flow can be walked.
//
//   var s = HD_DD_D3Save.create({ api, cfg, flow, token?, getDesign(), getCanvas(), whenPainted?(), experiment(), onSaved(body) });
//   whenPainted(): a promise for the latest paint of the canvas; update() waits for it (after the
//   caller's own redraw has started) so the picture it sends is the design it sends.
//   s.render(container); s.saved(); s.update() -> Promise<bool>; s.token(); s.setToken(t)
(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory(require('../save/save-client.js'), require('../save/save-sync.js'));
	} else { root.HD_DD_D3Save = factory(root.HD_DD_SaveClient, root.HD_DD_SaveSync); }
}(typeof self !== 'undefined' ? self : this, function (SaveClient, SaveSync) {
	'use strict';

	var COPY = {
		button: 'Save my design',
		note: 'Just your email. We’ll send you a link to it.',
		label: 'Your email',
		placeholder: 'you@example.com',
		savedLine: '✓ Saved. Any changes you make here are saved too.',
		next: 'Next: get my price',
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
		var client = SaveClient.create({ api: o.api, cfg: cfg, flow: o.flow || 'designer3', pageUrl: o.pageUrl, experiment: o.experiment, getCanvas: o.getCanvas });
		// After saving, the record follows the design on screen. A 409 means it was already sent
		// as an enquiry: that record is closed, so the next save starts a new one.
		var sync = SaveSync.create({
			token: o.token || null,
			getDesign: o.getDesign,
			body: function () { return client.updateBody(o.getDesign()); },
			send: client.update,
			whenPainted: o.whenPainted,
			ready: function () { return !!cfg.restUrl; },
			on409: function () {}
		});
		var busy = false;
		var email = '';

		function message(res) {
			if (SaveClient.isExpired(res)) { return COPY.expired; }
			var f = res && res.body && res.body.data && res.body.data.fields;
			return (f && f.email) || (res && res.body && res.body.message) || COPY.failed;
		}

		// Already saved (back from the saved screen): changes are kept in step by update().
		function savedState(container) {
			var wrap = el('div', 'hd-d3-save hd-d3-save--done');
			wrap.appendChild(el('div', 'hd-d3-save__done', COPY.savedLine));
			var btn = el('button', 'hd-d3-save__btn', COPY.next);
			btn.type = 'button';
			btn.addEventListener('click', function () { update(); if (o.onSaved) { o.onSaved({ ok: true, token: sync.token(), again: true }); } });
			wrap.appendChild(btn);
			container.appendChild(wrap);
		}

		function render(container) {
			container.innerHTML = '';
			if (sync.token()) { savedState(container); return; }
			var f = document.createElement('form');
			f.className = 'hd-d3-save';
			f.setAttribute('novalidate', 'novalidate');
			var row = el('div', 'hd-d3-save__row');
			var lab = el('label', 'hd-d3-save__label');
			lab.appendChild(el('span', 'hd-d3-sr', COPY.label));
			var input = document.createElement('input');
			input.className = 'hd-d3-save__input';
			input.type = 'email'; input.name = 'email'; input.value = email;
			input.setAttribute('placeholder', COPY.placeholder);
			input.setAttribute('autocomplete', 'email');
			input.addEventListener('input', function () { email = input.value; });
			lab.appendChild(input);
			var hp = SaveClient.honeypot();
			var btn = el('button', 'hd-d3-save__btn', COPY.button);
			btn.type = 'submit';
			row.appendChild(lab); row.appendChild(btn);
			f.appendChild(row); f.appendChild(hp);
			f.appendChild(el('div', 'hd-d3-save__note', COPY.note));
			var error = el('div', 'hd-d3-save__error');
			var status = el('div', 'hd-d3-save__status');
			status.setAttribute('role', 'status');
			status.setAttribute('aria-live', 'polite');
			f.appendChild(error); f.appendChild(status);

			f.addEventListener('submit', function (e) {
				if (e && e.preventDefault) { e.preventDefault(); }
				if (busy) { return; }
				email = SaveClient.cleanEmail(input.value);
				error.textContent = ''; status.textContent = '';
				if (!SaveClient.validEmail(email)) { error.textContent = COPY.badEmail; return; }
				if (!cfg.restUrl) {
					status.textContent = COPY.preview;
					if (o.onSaved) { o.onSaved({ ok: true, preview: true, token: null }); }
					return;
				}
				if (sync.token()) { if (o.onSaved) { o.onSaved({ ok: true, token: sync.token() }); } return; } // never a second row
				var body = client.saveBody(email, o.getDesign(), hp.value);
				var key = SaveClient.designKey(o.getDesign());
				busy = true; btn.disabled = true; status.textContent = '…';
				function done(res) {
					busy = false; status.textContent = '';
					var ok = !!(res && res.ok && res.body && res.body.ok && res.body.token);
					if (!ok) { btn.disabled = false; error.textContent = message(res); return; }
					sync.setToken(res.body.token);
					sync.mark(key);
					try { if (o.onSaved) { o.onSaved(res.body); } } catch (err) { /* the save itself worked */ }
				}
				client.save(body).then(done, function () { done(null); });
			});
			container.appendChild(f);
		}

		// Bring the saved record in line with the design on screen, after the latest paint (the
		// caller redraws after calling update()). Resolves true when it matches.
		function update() { return sync.sync(); }

		return {
			render: render,
			saved: function () { return !!sync.token(); },
			token: sync.token,
			// A saved link reopened after the saver was made: work on that record from now on.
			setToken: sync.setToken,
			update: update
		};
	}

	return { create: create, COPY: COPY };
}));
