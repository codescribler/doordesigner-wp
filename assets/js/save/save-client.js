// assets/js/save/save-client.js
// Saving, in the browser: the one place a designer's save requests are built and sent. A designer
// keeps its own screens and copy; it hands this client the design, the email and what it knows,
// and the client adds the shared parts (the page the visitor is on, the flow, the A/B arm, the
// honeypot, the door picture and where they came from) and posts to the plugin's REST routes.
// The server side is HD_DD_Design_Store (includes/class-hd-design-store.php). Two ways to save:
//   save first, price later:      save -> update -> quote | callback      (Swipe 2, Designer 3)
//   the email is the lead:        lead -> addDoor / changeDoor / removeDoor / details / designs  (Designer 4)
// Classic posts `enquiry` itself (enquiry-quote.js); enquiry(body) is the same call.
//
//   var c = HD_DD_SaveClient.create({ api, cfg?, flow?, pageUrl?, experiment?(), arrival?(), getCanvas?() });
//   Bodies:  c.saveBody(email, design, honeypotValue)   c.updateBody(design, effort?)
//            c.quoteBody({name, postcode, telephone})   c.callbackBody({name, telephone})
//            c.leadBody(design, {email?, hd_hp?, effort?, featured?})
//   Calls:   c.save(body) c.update(token, body) c.quote(token, body) c.callback(token, body) c.enquiry(body)
//            c.lead(body) c.addDoor(body) c.changeDoor(token, body) c.removeDoor(token, body?) c.details(body) c.designs(body?)
//            c.makeFeatured(body) c.changeFeatured(id, body)   (admins only: a featured door, not a save)
//   Each call resolves to the api's {ok, status, body}; a throw from the api is a rejected promise.
//   Shared: cleanEmail, validEmail, designKey, isExpired(res), honeypot(), COPY.
(function (root, factory) {
	if (typeof module === 'object' && module.exports) { module.exports = factory(require('../enquiry.js')); }
	else { root.HD_DD_SaveClient = factory(root.HD_DD_Enquiry); }
}(typeof self !== 'undefined' ? self : this, function (Enquiry) {
	'use strict';

	// The error lines every save form shares.
	var COPY = {
		badEmail: 'Please enter a valid email address.',
		failed: 'Something went wrong. Please try again.',
		expired: 'Your session had expired. Please reload the page and try again.',
		preview: 'Preview mode \u2014 not sent.'
	};

	function cleanEmail(s) { return String(s == null ? '' : s).trim(); }
	function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail(s)); }
	function designKey(design) { return JSON.stringify(Enquiry.cleanDesign(design || {})); }

	// The page's nonce had run out (HD_DD_ApiClient could not renew it).
	function isExpired(res) {
		var AC = typeof window !== 'undefined' && window.HD_DD_ApiClient;
		return !!(res && AC && AC.isNonceFailure && AC.isNonceFailure(res));
	}

	// The hidden field bots fill and people never see. A filled one is kept, and flagged.
	function honeypot() {
		var hp = document.createElement('input');
		hp.type = 'text'; hp.name = 'hd_hp'; hp.className = 'hd-dd__hp'; hp.tabIndex = -1;
		hp.setAttribute('autocomplete', 'off');
		hp.setAttribute('aria-hidden', 'true');
		return hp;
	}

	function create(o) {
		o = o || {};

		function pageUrl() {
			if (o.pageUrl) { return o.pageUrl; }
			var loc = typeof window !== 'undefined' && window.location;
			return loc ? loc.origin + loc.pathname : '';
		}
		// The door as drawn, or null (no canvas, a tainted one, or a throw).
		function picture() {
			try { return Enquiry.snapshot(o.getCanvas ? o.getCanvas() : null); } catch (e) { return null; }
		}
		function experiment() { return o.experiment ? o.experiment() : null; }
		function arrival() { return o.arrival ? o.arrival() : null; }
		function withPicture(body) {
			var shot = picture();
			if (shot) { body.image = shot; }
			return body;
		}

		function post(path, body) {
			try { return Promise.resolve(o.api(path, { method: 'POST', body: JSON.stringify(body) })); }
			catch (e) { return Promise.reject(e); }
		}
		function door(token) { return 'd4/door/' + encodeURIComponent(token); }
		function saved(token) { return 'save/' + encodeURIComponent(token); }
		// A lead-flow call names the page once: the caller's, else the one this client was given.
		function withPage(body) {
			var out = {};
			Object.keys(body || {}).forEach(function (k) { out[k] = body[k]; });
			if (!out.pageUrl && o.pageUrl) { out.pageUrl = o.pageUrl; }
			return out;
		}

		return {
			pageUrl: pageUrl,
			picture: picture,

			// ---- Request bodies ----------------------------------------------------------------
			saveBody: function (email, design, hp) {
				var body = { email: email, design: Enquiry.cleanDesign(design), pageUrl: pageUrl(), flow: o.flow || '', hd_hp: hp || '' };
				var exp = experiment();
				if (exp) { body.experiment = exp; }
				return withPicture(body);
			},
			updateBody: function (design, effort) {
				var body = { design: Enquiry.cleanDesign(design) };
				if (effort) { body.effort = effort; }
				return withPicture(body);
			},
			quoteBody: function (f) { return { name: f.name, postcode: f.postcode, telephone: f.telephone, pageUrl: pageUrl() }; },
			callbackBody: function (f) { return { name: f.name, telephone: f.telephone, pageUrl: pageUrl() }; },
			// f.email is left out for a person already known (a door added from My designs).
			leadBody: function (design, f) {
				f = f || {};
				var body = { design: Enquiry.cleanDesign(design), pageUrl: pageUrl() };
				if (f.email != null) { body.email = f.email; body.hd_hp = f.hd_hp || ''; }
				var exp = experiment();
				if (exp) { body.experiment = exp; }
				if (f.effort) { body.effort = f.effort; }
				if (f.featured) { body.featured = String(f.featured); }   // the featured door it started from
				var came = arrival();   // where they first came from (funnel.js)
				if (came) { body.arrival = came; }
				return withPicture(body);
			},

			// ---- Save first, price later -----------------------------------------------------------
			save: function (body) { return post('save', body); },
			update: function (token, body) { return post(saved(token), body); },
			quote: function (token, body) { return post(saved(token) + '/quote', body); },
			callback: function (token, body) { return post(saved(token) + '/callback', body); },
			enquiry: function (body) { return post('enquiry', body); },

			// ---- The email is the lead, then My designs -----------------------------------------------
			lead: function (body) { return post('d4/lead', withPage(body)); },
			addDoor: function (body) { return post('d4/door', withPage(body)); },
			changeDoor: function (token, body) { return post(door(token), body); },
			removeDoor: function (token, body) { return post(door(token) + '/remove', body || {}); },
			details: function (body) { return post('d4/details', body); },
			designs: function (body) { return post('d4/designs', body || {}); },

			// ---- Featured doors (an admin's door under a ?featured= link; class-hd-d4-featured.php) ----
			makeFeatured: function (body) { return post('d4/featured', body); },
			changeFeatured: function (id, body) { return post('d4/featured/' + encodeURIComponent(id), body); }
		};
	}

	return { create: create, COPY: COPY, cleanEmail: cleanEmail, validEmail: validEmail, designKey: designKey, isExpired: isExpired, honeypot: honeypot };
}));
