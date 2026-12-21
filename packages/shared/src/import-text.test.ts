import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertImportByteSize,
  assertImportTextSize,
  decodeImportBytes,
  isWellFormedXml,
  ImportTextError,
  MAX_IMPORT_FILE_BYTES,
  MAX_XML_DEPTH,
  MAX_XML_TAGS,
  parseUtcTimestamp,
} from './import-text.ts';

test('decodes UTF-8 BOM, UTF-16 BOMs and common Windows CSV bytes', () => {
  assert.equal(decodeImportBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x63, 0x61, 0x66, 0xc3, 0xa9])), 'café');
  assert.equal(decodeImportBytes(new Uint8Array([0xff, 0xfe, 0x63, 0x00, 0x61, 0x00])), 'ca');
  assert.equal(decodeImportBytes(new Uint8Array([0xfe, 0xff, 0x00, 0x63, 0x00, 0x61])), 'ca');
  assert.equal(decodeImportBytes(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café');
  const prefix = new TextEncoder().encode('<?xml version="1.0" encoding="windows-1252"?><gpx><name>caf');
  const suffix = new TextEncoder().encode('</name></gpx>');
  const latin1 = new Uint8Array(prefix.length + 1 + suffix.length);
  latin1.set(prefix);
  latin1[prefix.length] = 0xe9;
  latin1.set(suffix, prefix.length + 1);
  assert.equal(decodeImportBytes(latin1), '<?xml version="1.0" encoding="windows-1252"?><gpx><name>café</name></gpx>');
});

test('enforces UTF-8 byte limit before parser allocation', () => {
  assertImportTextSize('abc', 3);
  assert.throws(() => assertImportTextSize('éé', 3), ImportTextError);
  assertImportByteSize(new Uint8Array(3), 3);
  assert.throws(() => assertImportByteSize(new Uint8Array(4), 3), ImportTextError);
});

test('rejects a real oversized import at the configured 32 MiB boundary', () => {
  assert.throws(() => assertImportTextSize('x'.repeat(MAX_IMPORT_FILE_BYTES + 1)), /32 MiB import limit/);
});

test('uses explicit RFC 3339 offsets and rejects invalid or timezone-free flight timestamps', () => {
  assert.equal(parseUtcTimestamp('2026-12-20T11:00:05+01:00'), Date.parse('2026-12-20T10:00:05Z'));
  assert.equal(parseUtcTimestamp('2026-12-20T10:00Z'), Date.parse('2026-12-20T10:00:00Z'));
  assert.equal(parseUtcTimestamp('2026-02-31T10:00:00Z'), null);
  assert.equal(parseUtcTimestamp('2026-12-20T10:00:00'), null);
  assert.equal(parseUtcTimestamp('2026-12-20T25:00:00Z'), null);
});

test('XML validation rejects malformed attributes, duplicate attributes and undefined entities', () => {
  assert.equal(isWellFormedXml('<gpx a="1"><name>CDG &amp; JFK</name></gpx>', 'gpx'), true);
  assert.equal(isWellFormedXml('<gpx malformedAttr><name>ok</name></gpx>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx a="1" a="2"/>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx><name>&bogus;</name></gpx>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx>text]]></gpx>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx><?xml version="1.0"?></gpx>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx></gpx><?xml version="1.0"?>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx><?foo?bar?></gpx>', 'gpx'), false);
  assert.equal(isWellFormedXml('<gpx><?foo bar?></gpx>', 'gpx'), true);
  assert.equal(isWellFormedXml('<gpx:a:b/>', 'gpx:a:b'), false);
});

test('bounds XML tag count, nesting depth and per-tag attributes', () => {
  assert.equal(isWellFormedXml(`<gpx>${'<x/>'.repeat(MAX_XML_TAGS)}</gpx>`, 'gpx'), false);
  assert.equal(isWellFormedXml(`<gpx>${'<x>'.repeat(MAX_XML_DEPTH)}${'</x>'.repeat(MAX_XML_DEPTH)}</gpx>`, 'gpx'), false);
  const attributes = Array.from({ length: 257 }, (_, index) => `a${index}="${index}"`).join(' ');
  assert.equal(isWellFormedXml(`<gpx ${attributes}/>`, 'gpx'), false);
});
