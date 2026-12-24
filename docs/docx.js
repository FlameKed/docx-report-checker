// Reads the text of a .docx file with nothing but the platform: a .docx is a ZIP archive of XML files.

const END_RECORD = 0x06054b50;
const CENTRAL_ENTRY = 0x02014b50;
const MAX_XML_BYTES = 40_000_000; // for the whole file: stops a small file that unpacks to a huge one
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export class DocxError extends Error {}

/** Find the archive's table of contents, which sits at the very end of the file. */
function centralDirectory(view) {
  const lowest = Math.max(0, view.byteLength - 65_557);
  for (let at = view.byteLength - 22; at >= lowest; at -= 1) {
    if (view.getUint32(at, true) === END_RECORD) return { count: view.getUint16(at + 10, true), start: view.getUint32(at + 16, true) };
  }
  throw new DocxError('not-docx');
}

function findEntry(view, wanted) {
  const { count, start } = centralDirectory(view);
  let at = start;
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(at, true) !== CENTRAL_ENTRY) throw new DocxError('damaged');
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
    const name = new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at + 46, nameLength));
    if (name === wanted) return { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), header: view.getUint32(at + 42, true) };
    at += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

async function inflate(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let total = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.length;
    if (total > limit) { await reader.cancel(); throw new DocxError('too-big'); }
    chunks.push(part.value);
  }
  return new Blob(chunks).text();
}

async function readEntry(view, name, limit = MAX_XML_BYTES) {
  const entry = findEntry(view, name);
  if (!entry) return null;
  const from = entry.header + 30 + view.getUint16(entry.header + 26, true) + view.getUint16(entry.header + 28, true);
  const bytes = new Uint8Array(view.buffer, view.byteOffset + from, entry.size);
  if (entry.size > limit) throw new DocxError('too-big');
  if (entry.method === 0) return new TextDecoder().decode(bytes);
  if (entry.method === 8) return inflate(bytes, limit);
  throw new DocxError('damaged');
}

const decode = (text) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, code) => {
  if (code[0] !== '#') return Object.hasOwn(ENTITIES, code) ? ENTITIES[code] : all;
  return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
});

const SKIPPED = new Set(['w:del', 'w:moveFrom', 'mc:Fallback']);
const SPACES = new Set(['w:tab', 'w:br', 'w:cr']);

/** Text of each paragraph, in order. Deleted or moved-away text, field codes and fallback copies are left out. */
export function paragraphsOf(xml) {
  const paragraphs = [];
  let [current, skipping, inText] = ['', 0, false];
  for (const [, tag, text] of xml.matchAll(/<([^<>]*)>|([^<]+)/g)) {
    if (text !== undefined) { if (inText && !skipping) current += decode(text); continue; }
    const closing = tag[0] === '/';
    const name = tag.slice(closing ? 1 : 0).split(/[\s/]/, 1)[0];
    if (SKIPPED.has(name)) { if (!tag.endsWith('/')) skipping = Math.max(0, skipping + (closing ? -1 : 1)); continue; }
    if (skipping) continue;
    if (name === 'w:t') inText = !closing && !tag.endsWith('/');
    else if (name === 'w:p' && closing) { paragraphs.push(current); current = ''; }
    else if (name === 'w:noBreakHyphen') current += '-';
    else if (SPACES.has(name)) current += ' ';
  }
  return paragraphs.map((p) => p.replace(/\u00a0/g, ' ').trim()).filter(Boolean);
}

/** Body paragraphs followed by footnotes and endnotes. */
export async function readDocx(buffer) {
  try {
    const view = new DataView(buffer);
    const body = await readEntry(view, 'word/document.xml');
    if (body === null) throw new DocxError('not-docx');
    const footnotes = await readEntry(view, 'word/footnotes.xml', MAX_XML_BYTES - body.length) ?? '';
    const endnotes = await readEntry(view, 'word/endnotes.xml', MAX_XML_BYTES - body.length - footnotes.length) ?? '';
    return { body: paragraphsOf(body), notes: [...paragraphsOf(footnotes), ...paragraphsOf(endnotes)] };
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError('damaged', { cause: error });
  }
}
