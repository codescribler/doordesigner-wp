// tools/mirror-images.js mirrors every image the designer can ask for: the capture's own URLs AND
// the image manifest (every colour, glass and finish the assembler builds), once each.
// `node tests/js/mirror-urls.test.js`
var assert = require('assert');
var M = require('../../tools/mirror-images.js');

var data = { _imageUrls: ['Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/White.jpg?ver=8.28.27', 'Assets/CompositeDoors/Images/Handles/?ver=1'] };
var manifest = { images: ['Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/White.jpg', 'Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/Black.jpg'] };
var urls = M.urlsToMirror(data, manifest);
assert.deepStrictEqual(urls.map(function (u) { return u.replace(/\?.*$/, ''); }).sort(), [
  'Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/Black.jpg',
  'Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/White.jpg',
  'Assets/CompositeDoors/Images/Handles/'
], 'one entry per file, the manifest included');
assert.deepStrictEqual(M.urlsToMirror(data, null).length, 2, 'no manifest yet: the capture only');

// The check: every manifest URL has a file.
var fs = require('fs'), os = require('os'), path = require('path');
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-'));
fs.mkdirSync(path.join(dir, 'Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails'), { recursive: true });
fs.writeFileSync(path.join(dir, 'Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/White.jpg'), 'x');
assert.deepStrictEqual(M.missingFiles(manifest, dir), ['Assets/CompositeDoors/Images/DoorBlanks/A/Thumbnails/Black.jpg']);

console.log('mirror-urls.test.js: all assertions passed');
