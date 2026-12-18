// assets/js/save/save-sync.js
// Keeps a stored design in step with the one on screen, for every designer that saves more than
// once: it remembers the design last stored (by designKey), sends one update at a time, waits for
// the door's picture to finish drawing (never longer than PAINT_WAIT) so the picture sent is the
// design sent, and says what a 409 means.
//
//   var s = HD_DD_SaveSync.create({
//     send(token, body),   // the update call, e.g. client.update or store.update
//     getDesign(),         // the design on screen
//     body(),              // the update body for it (client.updateBody(...): design, picture, extras)
//     token?,              // the stored record, when there already is one
//     whenPainted?(),      // a promise for the latest paint; waited for after the current task
//     ready?(),            // false to hold the update (no REST url, no handle yet)
//     on409?(res),         // given: a 409 means the record was closed elsewhere, so the token is
//                          // dropped and this is called; not given: a 409 is just a failed update
//     onSaving?(), onSaved?(), onFailed?()
//   });
//   s.sync() -> Promise<bool>  true when the stored design matches the one on screen
//   s.token(); s.setToken(t)   (the design on screen counts as stored); s.mark(key)
//   HD_DD_SaveSync.afterPaint(whenPainted) -> Promise: the paint wait on its own
(function (root, factory) {
	if (typeof module === 'object' && module.exports) { module.exports = factory(require('./save-client.js')); }
	else { root.HD_DD_SaveSync = factory(root.HD_DD_SaveClient); }
}(typeof self !== 'undefined' ? self : this, function (SaveClient) {
	'use strict';

	var PAINT_WAIT = 4000;   // never hold a save longer than this for a picture

	function call(fn, arg) { if (fn) { fn(arg); } }

	// The latest paint, waited for after the current task (the caller redraws after asking), and
	// never for longer than PAINT_WAIT. Also used by a save that is not an update (the doorway pick).
	function afterPaint(whenPainted) {
		return new Promise(function (done) {
			var t = setTimeout(done, PAINT_WAIT);
			function fin() { clearTimeout(t); done(); }
			Promise.resolve().then(function () { return whenPainted(); }).then(fin, fin);
		});
	}

	function create(o) {
		var token = o.token || null;
		var savedKey = token ? SaveClient.designKey(o.getDesign()) : null;
		var pending = null;   // the update in flight, if any

		function sync() {
			if (!token) { return Promise.resolve(false); }
			if (o.ready && !o.ready()) { return Promise.resolve(false); }
			if (!o.whenPainted) { return Promise.resolve(send()); }
			return afterPaint(o.whenPainted).then(send);
		}

		// One update at a time: a call while one is in flight waits for it, then looks again.
		function send() {
			if (!token) { return false; }
			if (pending) { return pending.then(function (ok) { return ok ? sync() : false; }); }
			var key = SaveClient.designKey(o.getDesign());
			if (key === savedKey) { call(o.onSaved); return Promise.resolve(true); }
			var body = o.body();
			call(o.onSaving);
			var sent;
			try { sent = Promise.resolve(o.send(token, body)); } catch (e) { sent = Promise.reject(e); }   // a throw is a failed update
			var p = sent.then(function (res) {
				pending = null;
				if (res && res.ok) { savedKey = key; call(o.onSaved); return true; }
				if (res && res.status === 409 && o.on409) { token = null; savedKey = null; o.on409(res); return false; }
				call(o.onFailed);
				return false;
			}, function () { pending = null; call(o.onFailed); return false; });
			pending = p;
			return p;
		}

		return {
			sync: sync,
			token: function () { return token; },
			setToken: function (t) { token = t || null; savedKey = token ? SaveClient.designKey(o.getDesign()) : null; },
			mark: function (key) { savedKey = key; }
		};
	}

	return { create: create, afterPaint: afterPaint, PAINT_WAIT: PAINT_WAIT };
}));
