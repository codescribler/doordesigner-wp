/*
 * Door Collection add-on for tools/endurance-catalogue-extractor.js
 * ==================================================================
 * In late 2026 Endurance split the door styles into Door Collections (Classic, Country, Urban)
 * and moved Avantal from a Door Type to a Door Range / Collection of the Single Door. The Door
 * Design list now only shows ONE collection's styles at a time, so the plain extractor would
 * capture a third of the styles and no Avantal at all.
 *
 * This walks every collection and merges them back into the plugin's four types (Single, Double,
 * Stable, Avantal), each with its full style list, per-style glazing and knockers, each style's
 * full slab (styleSlabs) and the sidelit composites: the whole of data/endurance-catalogue-full.json
 * in one run.
 *
 * HOW TO RUN (logged in, Door Designer open, F12 → Console):
 *   paste tools/endurance-catalogue-extractor.js, then this file, then
 *     await EXTC.captureAll();      // ~15 minutes
 *     EXTC.download();              // saves endurance-catalogue-full.json
 *   then:  node tools/ingest-capture.js <downloaded file>
 *
 * Read-only: it changes the in-progress design only. Never click Quote / Order while it runs.
 */
(function (root) {
  'use strict';

  // The plugin's types, and where each now lives in Endurance's designer.
  var PLUGIN_TYPES = {
    'Single Door': { type: 'Single Door', collections: ['Classic', 'Country', 'Urban'] },
    'Double Door': { type: 'Double Door', collections: ['Classic', 'Country', 'Urban'] },
    'Stable Door': { type: 'Stable Door', collections: ['Classic', 'Country', 'Urban'] },
    'Avantal': { type: 'Single Door', collections: ['Avantal'] }
  };

  // Merge one type's per-collection captures. parts[0] is a full type capture (every field);
  // the rest carry only the style data (Door Design choices, glazing/knocker lists, slabs).
  function mergeCollections(key, parts) {
    var base = JSON.parse(JSON.stringify(parts[0].node));
    base.doorType = key;
    var dd = base.fields['Door Design'];
    var seen = {};
    dd.choices.forEach(function (c) { seen[c.label] = true; });
    ['glazingByStyle', 'knockerByStyle', 'styleSlabs'].forEach(function (k) { base[k] = base[k] || {}; });
    parts.slice(1).forEach(function (p) {
      var n = p.node;
      ((n.fields && n.fields['Door Design'] && n.fields['Door Design'].choices) || []).forEach(function (c) {
        if (!seen[c.label]) { seen[c.label] = true; dd.choices.push(c); }
      });
      ['glazingByStyle', 'knockerByStyle', 'styleSlabs'].forEach(function (k) {
        Object.keys(n[k] || {}).forEach(function (s) { base[k][s] = n[k][s]; });
      });
    });
    base.collections = parts.map(function (p) {
      return { collection: p.collection, styles: ((p.node.fields['Door Design'] || {}).choices || []).map(function (c) { return c.label; }) };
    });
    return base;
  }

  var api = { PLUGIN_TYPES: PLUGIN_TYPES, mergeCollections: mergeCollections };
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (typeof window === 'undefined' || !root.EXT) { return; }

  // ── Browser part ──────────────────────────────────────────────────────────
  var EXT = root.EXT;
  var job = function () { return root.mJobState.Job; };
  var field = function (h) { return job().Options.find(function (o) { return o.Heading === h; }); };
  var sel = function (f) { return (f.SubOptions || []).find(function (s) { return s.ID === f.CurrentID; }) || null; };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function readImage(im) {
    return { url: im.ImageURL, urlRight: im.OnRightImageURL || '', cx: im.CX, cy: im.CY, w: im.W, h: im.H,
      rotation: im.Rotation || 0, flipH: !!im.FlipH, leftSlab: im.DrawOnLeftSlab !== false, excludeDouble: !!im.ExcludeFromDoubleDoorSelector };
  }
  function images(f) { var s = f && sel(f); return ((s && s.Images) || []).filter(function (i) { return i && i.ImageURL; }).map(readImage); }
  function fullComposite() {
    var best = [];
    job().Options.forEach(function (o) { var i = images(o); if (i.length > best.length) { best = i; } });
    return best;
  }
  async function choose(heading, label) {
    var f = field(heading);
    var s = f && f.SubOptions.find(function (x) { return x.Description === label; });
    if (!s) { throw new Error('[EXTC] no "' + label + '" in ' + heading); }
    if (f.CurrentID !== s.ID) { root.SelectOption(f.Category, s.ID); }
    for (var t = 0; t < 80; t++) { await sleep(150); if (field(heading).CurrentID === s.ID) { break; } }
    await sleep(700);
  }

  // Each style's FULL slab in the current collection (blank + every cassette), as capturePatchStyles.
  async function slabs() {
    var dd = field('Door Design'), baseId = dd.CurrentID, out = {};
    var list = dd.SubOptions.slice();
    for (var i = 0; i < list.length; i++) {
      root.SelectOption(dd.Category, list[i].ID);
      for (var t = 0; t < 80; t++) { await sleep(150); if (field('Door Design').CurrentID === list[i].ID) { break; } }
      await sleep(120);
      out[list[i].Description] = images(field('Door Design'));
    }
    root.SelectOption(dd.Category, baseId);
    await sleep(600);
    return out;
  }

  // The style data of the collection now selected (Door Design choices + lists + slabs).
  async function styleData() {
    var keys = new Set(fullComposite().map(EXT.layerKey));
    var dd = await EXT.walkField('Door Design', keys);
    var per = await EXT.walkPerStyle();
    return { fields: { 'Door Design': dd }, glazingByStyle: per.glazingByStyle, knockerByStyle: per.knockerByStyle, styleSlabs: await slabs() };
  }

  async function captureType(key) {
    var spec = PLUGIN_TYPES[key];
    await choose('Door Type', spec.type);
    var parts = [];
    for (var c = 0; c < spec.collections.length; c++) {
      await choose('Door Collection', spec.collections[c]);
      var node;
      if (c === 0) {
        node = await EXT.captureCurrentType();           // every field, glazing, knockers, sidelights
        node.styleSlabs = await slabs();
        node.sidelitComposites = await EXT.captureSidelitComposites();
      } else {
        node = await styleData();
      }
      // The designer can reset itself to its default door mid-walk; a capture taken after that
      // would mix two types, so stop and say so.
      var now = field('Door Type').CurrentOption + ' / ' + field('Door Collection').CurrentOption;
      if (job().IsOpenedQuote) { throw new Error('[EXTC] a saved quote was opened in this login while capturing ' + key + ' — stopped'); }
      if (now !== spec.type + ' / ' + spec.collections[c]) { throw new Error('[EXTC] the designer switched to ' + now + ' while capturing ' + key); }
      parts.push({ collection: spec.collections[c], node: node });
      console.log('[EXTC] ' + key + ' / ' + spec.collections[c] + ': ' + node.fields['Door Design'].choices.length + ' styles');
    }
    await choose('Door Collection', spec.collections[0]);
    return mergeCollections(key, parts);
  }

  api.captureAll = async function (only) {
    root.__extc = root.__extc || {};
    var keys = (only && only.length) ? only : Object.keys(PLUGIN_TYPES);
    for (var i = 0; i < keys.length; i++) {
      root.__extc[keys[i]] = await captureType(keys[i]);
      console.log('[EXTC] captured ' + keys[i]);
    }
    await choose('Door Type', 'Single Door');
    await choose('Door Collection', 'Classic');
    console.log('[EXTC] done. Run EXTC.download().');
    return root.__extc;
  };

  api.download = function (filename) {
    var data = Object.assign({}, root.__extc || {});
    data._assetBase = root.location.origin;
    data._capturedAt = new Date().toISOString();
    data._schema = 'v3-delta';
    var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    var a = root.document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename || 'endurance-catalogue-full.json';
    root.document.body.appendChild(a); a.click(); a.remove();
  };

  root.EXTC = api;
  console.log('[EXTC] ready: await EXTC.captureAll(); EXTC.download();');
}(typeof window !== 'undefined' ? window : this));
