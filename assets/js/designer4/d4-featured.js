// assets/js/designer4/d4-featured.js
// Featured doors in Designer 4 (server: includes/class-hd-d4-featured.php). An admin saves a door
// under a link (?featured=ID); anyone who opens it gets that door as their OWN door: kept in their
// draft, theirs to change, and stored only when they send their email (d4/lead or d4/door, with
// `featured` naming the door it started from). Opening the link stores nothing.
//
//   HD_DD_D4Featured.load(app, id)          GET d4/featured/{id}, build it, open the door screen.
//                                           Gone, off or failed: the type screen with a sorry line.
//   HD_DD_D4Featured.line(app)              "You're starting from our <name> door…" until their
//                                           first change, else null (the door screen's banner).
//   HD_DD_D4Featured.notice(app, shell)     the sorry line above the type screen, when due.
//   HD_DD_D4Featured.adminBox(app, shell)   the "Save as a featured door" box, only when
//                                           HD_DD_CONFIG.featured.canMake: -> { update() } or null.
//   HD_DD_D4Featured.install(App)           a new door is not the featured one any more.
(function (W) {
	'use strict';

	var COPY = {
		starting: "You're starting from our {name} door. Change anything you like.",
		gone: "Sorry, that door isn't available any more. Pick a door type to start your own.",
		title: 'Featured door',
		tag: 'Admins only',
		help: 'Save this door under its own link, to put under a photo. Visitors get a copy to change; this door stays as it is.',
		name: 'Name visitors see',
		make: 'Save as a featured door',
		makeNew: 'Save as a new featured door',
		change: 'Save changes to this featured door',
		needHandle: 'This door needs a handle first.',
		made: 'Saved. Share this link:',
		changed: 'Changes saved. The link stays the same:',
		link: 'Featured door link',
		copy: 'Copy',
		copied: 'Copied',
		saving: 'Saving…',
		failed: "Couldn't save the featured door. Please try again."
	};

	function trim(s) { return String(s == null ? '' : s).trim(); }
	function el(tag, cls, txt) {
		var n = document.createElement(tag);
		if (cls) { n.className = cls; }
		if (txt != null) { n.textContent = txt; }
		return n;
	}
	function button(cls, txt, onClick) {
		var b = el('button', cls, txt);
		b.type = 'button';
		b.addEventListener('click', onClick);
		return b;
	}

	// ---- The visitor's side -----------------------------------------------------------------------
	function load(app, id) {
		var S = W.HD_DD_D4Saved;
		S.reset(app);              // a new door: featured, the saver and the session token are cleared
		app.reopened = false;      // their own door, so the draft keeps it (d4-draft.js)
		S.loading(app);
		function gone() {
			app.featured = null; app.featuredFresh = false; app.featuredGone = true;
			app.mine = {}; app.auto = {};
			if (W.HD_DD_Wizard) { app.wiz = W.HD_DD_Wizard.create(app.cv, W.HD_DD_StepConfig); }
			app.go('type');
		}
		var call;
		try { call = app.api('d4/featured/' + encodeURIComponent(id), { method: 'GET' }); } catch (e) { call = Promise.reject(e); }
		return Promise.resolve(call).then(function (res) {
			var body = res && res.ok && res.body;
			if (!body || !body.design || S.buildDesign(app, body.design) !== 'built') { gone(); return; }
			// The handle came with the door: it is theirs, so a reload keeps it (d4-draft.js resume).
			var Hd = W.HD_DD_D4Handle;
			if (app.design().Handle && (!Hd || Hd.hasHandle(app.design()))) { app.mine.Handle = app.design().Handle.label; }
			app.featured = { id: String(id), name: trim(body.name) };
			app.featuredFresh = true;
			app.go('door');
		}, gone);
	}

	function line(app) {
		return (app.featured && app.featuredFresh && app.featured.name) ? COPY.starting.replace('{name}', app.featured.name) : null;
	}

	function notice(app, shell) {
		if (!app.featuredGone || !shell) { return; }
		var p = el('p', 'hd-d4-featured-gone', COPY.gone);
		p.setAttribute('role', 'status');
		var kids = shell.children || [];
		shell.insertBefore(p, kids[1] || null);   // under the screen's heading
	}

	// ---- The admin's box ----------------------------------------------------------------------------
	function adminBox(app, shell) {
		var cfg = app.cfg ? app.cfg() : (W.HD_DD_CONFIG || {});
		var SC = W.HD_DD_SaveClient, Enq = W.HD_DD_Enquiry;
		if (!cfg.featured || !cfg.featured.canMake || !SC || !shell) { return null; }
		var client = SC.create({ api: app.api, cfg: cfg });
		var box = el('section', 'hd-d4-featured');
		box.setAttribute('aria-label', COPY.title + ' (' + COPY.tag.toLowerCase() + ')');
		var busy = false, touched = false, typed = '', said = '', saidUrl = '';
		var nameIn, hint, error, status;

		function doorName() { return Enq && Enq.defaultDesignName ? Enq.defaultDesignName(Enq.cleanDesign(app.design())) : ''; }
		function target() { return app.featuredMade || app.featured || null; }
		function linkOf(t) { return t.url || (client.pageUrl() + '?featured=' + encodeURIComponent(t.id)); }

		function copyLink(input, btn) {
			function done() { btn.textContent = COPY.copied; }
			var nav = W.navigator;
			if (nav && nav.clipboard && nav.clipboard.writeText) { nav.clipboard.writeText(input.value).then(done, function () { input.select(); }); return; }
			try { input.select(); if (document.execCommand && document.execCommand('copy')) { done(); } } catch (e) { /* the link is selected to copy by hand */ }
		}

		function draw() {
			box.innerHTML = '';
			var head = el('p', 'hd-d4-featured__title', COPY.title + ' ');
			head.appendChild(el('span', 'hd-d4-featured__tag', COPY.tag));
			box.appendChild(head);
			box.appendChild(el('p', 'hd-d4-featured__help', COPY.help));
			var lab = el('label', 'hd-d4-featured__label', COPY.name);
			nameIn = el('input', 'hd-d4-featured__input');
			nameIn.type = 'text'; nameIn.name = 'hd-d4-featured-name'; nameIn.maxLength = 80;
			nameIn.setAttribute('maxlength', '80'); nameIn.setAttribute('autocomplete', 'off');
			nameIn.value = touched ? typed : (target() ? target().name : doorName());
			nameIn.addEventListener('input', function () { touched = true; typed = nameIn.value; });
			lab.appendChild(nameIn);
			box.appendChild(lab);
			var acts = el('div', 'hd-d4-featured__actions');
			var t = target();
			if (t) { acts.appendChild(button('hd-d4-featured__btn hd-d4-featured__btn--main', COPY.change, function () { send(t); })); }
			acts.appendChild(button('hd-d4-featured__btn' + (t ? '' : ' hd-d4-featured__btn--main'), t ? COPY.makeNew : COPY.make, function () { send(null); }));
			box.appendChild(acts);
			hint = el('p', 'hd-d4-featured__hint');
			error = el('p', 'hd-d4-featured__error');
			error.setAttribute('role', 'alert');
			box.appendChild(hint); box.appendChild(error);
			status = el('p', 'hd-d4-featured__status', said);
			status.setAttribute('role', 'status');
			box.appendChild(status);
			var url = saidUrl || (t ? linkOf(t) : '');
			if (url) {
				var row = el('div', 'hd-d4-featured__link');
				var input = el('input', 'hd-d4-featured__url');
				input.type = 'text'; input.readOnly = true; input.value = url;
				input.setAttribute('readonly', 'readonly'); input.setAttribute('aria-label', COPY.link);
				input.addEventListener('focus', function () { input.select(); });
				var copy = button('hd-d4-featured__copy', COPY.copy, function () { copyLink(input, copy); });
				row.appendChild(input); row.appendChild(copy);
				box.appendChild(row);
				box.copyButton = copy;
			}
			update();
		}

		function update() {
			hint.textContent = app.needHandle ? COPY.needHandle : '';
			if (!touched && nameIn && !target()) { nameIn.value = doorName(); }
		}

		function message(res) {
			var b = res && res.body, f = b && b.data && b.data.fields;
			return (f && (f.handle || f.email)) || (b && b.message) || COPY.failed;
		}

		function send(t) {
			if (busy) { return; }
			error.textContent = '';
			if (app.needHandle) { hint.textContent = COPY.needHandle; return; }
			var body = { name: trim(nameIn.value), design: Enq.cleanDesign(app.design()), pageUrl: client.pageUrl() };
			busy = true; status.textContent = COPY.saving;
			var call;
			try { call = t ? client.changeFeatured(t.id, body) : client.makeFeatured(body); } catch (e) { call = Promise.reject(e); }
			Promise.resolve(call).then(done, function () { done(null); });
			function done(res) {
				busy = false;
				var r = res && res.ok && res.body;
				if (!r || !r.ok || !r.id) { status.textContent = ''; error.textContent = message(res); return; }
				app.featuredMade = { id: String(r.id), name: trim(r.name) || body.name, url: String(r.url || '') };
				touched = false;
				said = t ? COPY.changed : COPY.made;
				saidUrl = app.featuredMade.url;
				draw();
				if (box.copyButton && box.copyButton.focus) { box.copyButton.focus(); }
			}
		}

		draw();
		shell.appendChild(box);   // under the whole door screen: it never covers the door or the options
		return { update: update };
	}

	// ---- A new door is no longer the featured one ---------------------------------------------------
	function install(App) {
		var P = App.prototype;
		var base = { newDoor: P.newDoor, chooseType: P.chooseType, pick: P.pick };
		P.newDoor = function () {
			base.newDoor.call(this);
			this.featured = null; this.featuredFresh = false; this.featuredMade = null;
		};
		P.chooseType = function (label) { this.featuredGone = false; return base.chooseType.call(this, label); };
		// Their first change: the "starting from" line has done its job.
		P.pick = function (section, heading, label) { this.featuredFresh = false; return base.pick.call(this, section, heading, label); };
	}

	W.HD_DD_D4Featured = { load: load, line: line, notice: notice, adminBox: adminBox, install: install, COPY: COPY };
})(typeof window !== 'undefined' ? window : this);
