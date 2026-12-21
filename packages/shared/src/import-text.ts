/** Shared limits and byte decoding for user-selected text imports. */
export const MAX_IMPORT_FILE_BYTES = 32 * 1024 * 1024;
/** Includes malformed/ignored rows and tags, before normalized valid points are known. */
export const MAX_IMPORTED_RAW_RECORDS = 300_000;
/** Prevents one adversarial delimiter-heavy line from becoming a huge cell array. */
export const MAX_IMPORTED_CELLS_PER_RECORD = 1_024;
/** Limits for a small XML scanner used by the GPX/KML parsers. */
export const MAX_XML_TAGS = MAX_IMPORTED_RAW_RECORDS;
export const MAX_XML_DEPTH = 256;
const MAX_XML_ATTRIBUTES_PER_TAG = 256;
const MAX_XML_NAME_LENGTH = 256;

export class ImportTextError extends Error {
  override name = 'ImportTextError';
}

function utf8SizeAtMost(text: string, maximum: number): boolean {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes++;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
    if (bytes > maximum) return false;
  }
  return true;
}

/** Guard direct parser calls as well as picker-based imports before allocating parsed rows. */
export function assertImportTextSize(text: string, maximum = MAX_IMPORT_FILE_BYTES): void {
  if (!utf8SizeAtMost(text, maximum)) {
    throw new ImportTextError(`file exceeds the ${Math.floor(maximum / (1024 * 1024))} MiB import limit`);
  }
}

export function assertImportByteSize(bytes: Uint8Array, maximum = MAX_IMPORT_FILE_BYTES): void {
  if (bytes.byteLength > maximum) {
    throw new ImportTextError(`file exceeds the ${Math.floor(maximum / (1024 * 1024))} MiB import limit`);
  }
}

function isXmlCharacter(code: number): boolean {
  return code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff);
}

function validXmlCharactersRange(text: string, start: number, end: number): boolean {
  for (let index = start; index < end; index++) {
    const first = text.charCodeAt(index);
    let code = first;
    if (first >= 0xd800 && first <= 0xdbff) {
      const second = text.charCodeAt(index + 1);
      if (second < 0xdc00 || second > 0xdfff) return false;
      code = 0x10000 + ((first - 0xd800) << 10) + (second - 0xdc00);
      index++;
    } else if (first >= 0xdc00 && first <= 0xdfff) return false;
    if (!isXmlCharacter(code)) return false;
  }
  return true;
}

function validNumericReference(text: string, start: number, end: number): boolean {
  if (end - start < 2 || text.charCodeAt(start) !== 0x23) return false;
  const isHex = text[start + 1] === 'x' || text[start + 1] === 'X';
  let index = start + (isHex ? 2 : 1);
  if (index === end || end - start > 16) return false;
  let code = 0;
  for (; index < end; index++) {
    const digit = text.charCodeAt(index);
    let value: number;
    if (digit >= 0x30 && digit <= 0x39) value = digit - 0x30;
    else if (isHex && digit >= 0x41 && digit <= 0x46) value = digit - 0x41 + 10;
    else if (isHex && digit >= 0x61 && digit <= 0x66) value = digit - 0x61 + 10;
    else return false;
    code = code * (isHex ? 16 : 10) + value;
    if (code > 0x10ffff) return false;
  }
  return isXmlCharacter(code);
}

function validXmlTextRange(text: string, start: number, end: number): boolean {
  let index = start;
  while (index < end) {
    const code = text.charCodeAt(index);
    if (code === 0x26) {
      const entityStart = index + 1;
      let entityEnd = entityStart;
      while (entityEnd < end && text[entityEnd] !== ';' && entityEnd - entityStart <= 16) entityEnd++;
      if (entityEnd >= end || text[entityEnd] !== ';') return false;
      const length = entityEnd - entityStart;
      const known = (length === 3 && text.startsWith('amp', entityStart)) ||
        (length === 2 && text.startsWith('lt', entityStart)) ||
        (length === 2 && text.startsWith('gt', entityStart)) ||
        (length === 4 && text.startsWith('quot', entityStart)) ||
        (length === 4 && text.startsWith('apos', entityStart));
      if (!known && !validNumericReference(text, entityStart, entityEnd)) return false;
      index = entityEnd + 1;
      continue;
    }
    if (code === 0x5d && text[index + 1] === ']' && text[index + 2] === '>') return false;
    let charCode = code;
    if (code >= 0xd800 && code <= 0xdbff) {
      const second = text.charCodeAt(index + 1);
      if (index + 1 >= end || second < 0xdc00 || second > 0xdfff) return false;
      charCode = 0x10000 + ((code - 0xd800) << 10) + (second - 0xdc00);
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
    if (!isXmlCharacter(charCode)) return false;
    index++;
  }
  return true;
}

function isXmlNameStart(char: string | undefined): boolean {
  return Boolean(char && /[A-Za-z_]/.test(char));
}

function isXmlNamePart(char: string | undefined): boolean {
  return Boolean(char && /[A-Za-z0-9_.:-]/.test(char));
}

function scanXmlName(text: string, start: number, end: number): number {
  if (!isXmlNameStart(text[start])) return -1;
  let index = start + 1;
  while (index < end && isXmlNamePart(text[index])) {
    if (index - start >= MAX_XML_NAME_LENGTH) return -1;
    index++;
  }
  return index;
}

function validXmlQName(text: string, start: number, end: number): boolean {
  let colon = -1;
  for (let index = start; index < end; index++) {
    if (text[index] === ':') {
      if (colon >= 0 || index === start || index === end - 1) return false;
      colon = index;
    }
  }
  return true;
}

function validXmlAttributesRange(text: string, start: number, end: number): boolean {
  const names = new Set<string>();
  let index = start;
  let count = 0;
  while (index < end) {
    while (index < end && /\s/.test(text[index]!)) index++;
    if (index >= end) return true;
    const nameEnd = scanXmlName(text, index, end);
    if (nameEnd < 0 || !validXmlQName(text, index, nameEnd) || ++count > MAX_XML_ATTRIBUTES_PER_TAG) return false;
    const name = text.slice(index, nameEnd);
    if (names.has(name)) return false;
    names.add(name);
    index = nameEnd;
    while (index < end && /\s/.test(text[index]!)) index++;
    if (text[index] !== '=') return false;
    index++;
    while (index < end && /\s/.test(text[index]!)) index++;
    const quote = text[index];
    if (quote !== '"' && quote !== "'") return false;
    const valueStart = ++index;
    while (index < end && text[index] !== quote) {
      if (text[index] === '<') return false;
      index++;
    }
    if (index >= end || !validXmlTextRange(text, valueStart, index)) return false;
    index++;
    if (index < end && !/\s/.test(text[index]!)) return false;
  }
  return true;
}

/** Conservative GPX/KML well-formedness check: bounded ASCII QNames, no DTDs or custom entities. */
export function isWellFormedXml(xml: string, expectedRoot: string): boolean {
  const stack: string[] = [];
  let root: string | null = null;
  let tagCount = 0;
  let index = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
  const documentStart = index;
  let xmlDeclarationSeen = false;
  while (index < xml.length) {
    if (xml[index] !== '<') {
      const next = xml.indexOf('<', index);
      const end = next < 0 ? xml.length : next;
      if (!stack.length) {
        for (let cursor = index; cursor < end; cursor++) if (!/\s/.test(xml[cursor]!)) return false;
      } else if (!validXmlTextRange(xml, index, end)) return false;
      index = end;
      continue;
    }
    if (xml.startsWith('<!--', index)) {
      const end = xml.indexOf('-->', index + 4);
      if (end < 0 || !validXmlCharactersRange(xml, index + 4, end)) return false;
      for (let cursor = index + 4; cursor + 1 < end; cursor++) if (xml[cursor] === '-' && xml[cursor + 1] === '-') return false;
      index = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', index)) {
      if (!stack.length) return false;
      const end = xml.indexOf(']]>', index + 9);
      if (end < 0 || !validXmlCharactersRange(xml, index + 9, end)) return false;
      index = end + 3;
      continue;
    }
    if (xml.startsWith('<?', index)) {
      const end = xml.indexOf('?>', index + 2);
      if (end < 0) return false;
      if (!validXmlCharactersRange(xml, index + 2, end)) return false;
      const targetEnd = scanXmlName(xml, index + 2, end);
      if (targetEnd < 0 || !validXmlQName(xml, index + 2, targetEnd) || (targetEnd < end && !/\s/.test(xml[targetEnd]!))) return false;
      const target = xml.slice(index + 2, targetEnd);
      if (target.toLowerCase() === 'xml') {
        if (xmlDeclarationSeen || root !== null || stack.length || index !== documentStart) return false;
        if (end - targetEnd > 1024) return false;
        const declaration = xml.slice(targetEnd, end);
        const version = /^\s+version\s*=\s*["']([^"']+)["']/.exec(declaration)?.[1];
        if ((version !== '1.0' && version !== '1.1') || !validXmlAttributesRange(xml, targetEnd, end)) return false;
        xmlDeclarationSeen = true;
      }
      index = end + 2;
      continue;
    }
    if (xml.startsWith('<!', index)) return false;

    let quote = '';
    let end = index + 1;
    for (; end < xml.length; end++) {
      const char = xml[end]!;
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === '"' || char === "'") quote = char;
      else if (char === '>') break;
    }
    if (end >= xml.length || quote) return false;
    if (++tagCount > MAX_XML_TAGS) return false;
    const closing = xml[index + 1] === '/';
    const nameStart = index + (closing ? 2 : 1);
    const nameEnd = scanXmlName(xml, nameStart, end);
    if (nameEnd < 0 || !validXmlQName(xml, nameStart, nameEnd)) return false;
    const name = xml.slice(nameStart, nameEnd);
    let contentEnd = end;
    while (contentEnd > nameEnd && /\s/.test(xml[contentEnd - 1]!)) contentEnd--;
    const selfClosing = !closing && contentEnd > nameEnd && xml[contentEnd - 1] === '/';
    if (closing) {
      for (let cursor = nameEnd; cursor < end; cursor++) if (!/\s/.test(xml[cursor]!)) return false;
      if (stack.pop() !== name) return false;
    } else {
      const attributesEnd = selfClosing ? contentEnd - 1 : end;
      if (!validXmlAttributesRange(xml, nameEnd, attributesEnd)) return false;
      if (!stack.length) {
        if (root !== null) return false;
        root = name;
      }
      if (!selfClosing) {
        if (stack.length >= MAX_XML_DEPTH) return false;
        stack.push(name);
      }
    }
    index = end + 1;
  }
  return root === expectedRoot && stack.length === 0;
}

/** Decode UTF-8, BOM-marked UTF-16, and common Windows CSV exports without losing accents. */
export function decodeImportBytes(bytes: Uint8Array): string {
  assertImportByteSize(bytes);

  let offset = 0;
  let encoding = 'utf-8';
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;
  else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le';
    offset = 2;
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be';
    offset = 2;
  } else {
    const declaration = Array.from(bytes.subarray(0, 256), (byte) => (byte < 0x80 ? String.fromCharCode(byte) : ' ')).join('');
    const declared = /<\?xml\b[^?]*\bencoding\s*=\s*["']([a-z0-9._-]+)["']/i.exec(declaration)?.[1];
    if (declared) encoding = declared.toLowerCase();
  }

  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes.subarray(offset));
  } catch (error) {
    if (encoding !== 'utf-8') throw new ImportTextError(`unsupported or invalid text encoding: ${encoding}`);
    try {
      // CSV exporters commonly use the Windows 1252 code page without a BOM.
      return new TextDecoder('windows-1252', { fatal: true }).decode(bytes);
    } catch {
      throw new ImportTextError(error instanceof Error ? error.message : 'invalid text encoding');
    }
  }
}

const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})$/i;

/** Parses RFC 3339 timestamps only; offset-free times are rejected to avoid device-timezone drift. */
export function parseUtcTimestamp(value: string): number | null {
  const text = value.trim();
  const match = RFC3339.exec(text);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText ?? 0);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  calendar.setUTCHours(hour, minute, second, 0);
  if (
    month < 1 || month > 12 || day < 1 || calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59
  ) return null;

  if (!zone) return null;
  if (zone.toUpperCase() !== 'Z') {
    const digits = zone.slice(1).replace(':', '');
    if (Number(digits.slice(0, 2)) > 23 || Number(digits.slice(2)) > 59) return null;
  }
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? timestamp : null;
}
