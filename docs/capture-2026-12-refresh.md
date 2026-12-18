# Endurance capture, 18 December 2026

A full read of Endurance's retail Door Designer: Single, Double and Stable doors (every style in the
Classic, Country and Urban collections) and Avantal (the Avantal collection of the Single Door). It
was taken with `tools/extractor-collections.js`, compared with `tools/diff-capture.js` and brought in
with `tools/ingest-capture.js`. Nothing was saved, quoted or ordered on the portal.

## The headline

**Endurance's door pictures have not changed.** Of the 502 pictures in the old local mirror,
501 are byte-for-byte the same today. The one that differs is
`DoorBlanks/Door Mould 11 Flipped/Thumbnails/White.jpg`. The style layouts (each style's slab) are
identical for all 88 Endurance styles in all three door types, and for all 13 Avantal styles.

**Avantal styles looked the same because of our tile code, not the data.** The style tiles replaced
every cassette with plain glass, which removed the coloured surround that is the only thing that
differs between, say, Antares in Anthracite Grey, Signal Grey and Ulti-Matt Black. Fixed in
`RM.tileLayers` (Designer 3 and 4) and in the Classic wizard's style step.

## What Endurance changed

| | Single | Double | Stable | Avantal |
|---|---|---|---|---|
| Styles | 88 (same) | 88 (same) | 30 (same) | 13 (same) |
| New door colours | Pebble Grey | Pebble Grey | Pebble Grey | Anthracite Grey (Smooth) |
| New frame colours | Pebble Grey/Pebble Grey, Pebble Grey/White | same | same | none |
| New letterplates | none | 3 | 3 | 3 |
| Renamed options (incl. per-style knocker lists) | 24 | 23 | 22 | 15 |
| Options no longer shown | 3 | 1 | 2 | 2, plus the Knocker step |
| Styles whose glass list changed | 6 | 6 | 8 | 0 |

Images in the capture: 49 new, 75 no longer used by the capture, 211 the same.

Other changes:
- Endurance has a new door type, "Single Door (SBD)". The plugin does not offer it.
- Avantal is no longer a door type (it used to be id 5). It is now Single Door, range Avantal,
  collection Avantal. Its 23 Frame Designs have new ids (36 to 69 instead of 1 to 33).
- Glass options have new ids within most styles: 104 in Single and Double, 34 in Stable and 24 in
  Avantal. The names are the same.

## What the plugin now has

The catalogue keeps its baseline, names, ids and every option. The capture only adds to it.

**Added (23):**
- Pebble Grey door colour: Single and Double (outside and inside), and Stable (inside only).
- Anthracite Grey (Smooth) door colour for Avantal.
- Premium Satin Brass, Premium Stainless Steel and Stainless Steel letterplates for Double, Stable
  and Avantal.
- New glass for five stable styles: Vector on Etna, Lomond, Lingmoor and Tove; Clara, Geo and Nova
  on Lingmoor; Harmony on Rushmore.

**Not added: Endurance has no picture for them (19).**
- Pebble Grey frame colours, all types. `DoorFrames/*/Pebble Grey.png` is missing on Endurance's
  own server.
- Pebble Grey outside colour on the Stable Door. Its centre-rail picture is missing.
- Sunburst glass on Jasper, Kyo, Meron and Eiger Stable.
- Ennis and Virtue glass on May.
- Satin glass on Snowdon Georgian Stable.

**Renamed by Endurance; we kept our names (84, 24 of them inside per-style lists):**
- "Quartz Grey" is now "Quartz".
- Chrome furniture now has the finish in its name. For example "Lever/Lever" is now
  "Chrome Lever/Lever", "Letterplate" is "Chrome Letterplate", "Urn" is "Chrome Urn" and
  "Finger Pull" is "Finger Pull Chrome".
- On the Single Door, "Premium Satin Brass Letterplate " has lost its trailing space.

The names are what gets ordered, so Danny should decide whether to adopt them.

**No longer shown by Endurance; we kept them (77, 68 of them inside per-style lists):**
- "Toplight (full)" (Single, Stable, Avantal).
- "Heritage Lever/Pad" (all four types).
- "Premium Matt Black Letterplate" (Single).
- Avantal's whole Knocker step. The step was missing from the capture, but each Avantal style
  still lists knockers, so this may only be because of the style the capture started on.
- Knockers on Rushmore Stable and Sanford Stable. Endurance now lists none for them.
- Clarence glass on Wentwood and Ennis glass on Lingmell (Single and Double).
- Georgian glass on Eiger Stable and Reeded glass on Starling Stable.

Saved designs and emailed links still open: `node tools/check-saved-options.js` finds every option
they use. The one exception is Avantal "Vega (Uni-Matt Black Cassette)", which was already
missing before this capture.

## Images

- The local mirror (`assets/img/endurance/`, not in git) now has 1,390 files and 39.8 MB
  (39,752,463 bytes, "40M"). Before, it had 502 files and 24.8 MB (24,752,429 bytes, "25M").
- The growth is pictures the manifest already listed but that were never downloaded locally.
  Before, 949 of the 1,451 manifest pictures were missing from the mirror.
- The manifest now lists 1,489 pictures. 99 of them have no file because Endurance's server returns
  404 for them too. All 99 were already in the old manifest: they are pictures the build expects
  for combinations Endurance never drew, such as top-light frames in some colours, some glass
  thumbnails and right-hand handles. No new missing picture was introduced.
