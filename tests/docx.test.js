import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocxError, paragraphsOf, readDocx } from '../docs/docx.js';
import { wordXml, zip } from './helpers.js';

test('reads body and footnotes, packed or stored', async () => {
  const files = { '[Content_Types].xml': '<x/>', 'word/document.xml': wordXml(['Birinci & <ikinci>', 'Türkiye']), 'word/footnotes.xml': wordXml(['Dipnot']) };
  for (const store of [true, false]) {
    assert.deepEqual(await readDocx(zip(files, { store })), { body: ['Birinci & <ikinci>', 'Türkiye'], notes: ['Dipnot'] });
  }
});

test('joins runs, keeps tabs as spaces, skips deleted text and fallback copies', () => {
  const xml = '<w:p><w:pPr><w:pStyle w:val="a"/></w:pPr><w:r><w:t>Smith </w:t></w:r><w:r><w:t xml:space="preserve">&amp; Jones</w:t></w:r><w:r><w:tab/><w:t>(2025)</w:t></w:r>'
    + '<w:del w:id="1"><w:r><w:delText>eski</w:delText></w:r></w:del><mc:Fallback><w:t>kopya</w:t></mc:Fallback></w:p><w:p/><w:p><w:r><w:t>a&#8217;b</w:t></w:r></w:p>';
  assert.deepEqual(paragraphsOf(xml), ['Smith & Jones (2025)', 'a’b']);
});

test('an empty deleted-paragraph mark does not swallow the text after it', () => {
  const xml = '<w:p><w:pPr><w:rPr><w:del w:id="1"/></w:rPr></w:pPr><w:r><w:t>kalan</w:t></w:r></w:p><w:p><w:del w:id="2"><w:r><w:delText>x</w:delText></w:r></w:del></w:p>';
  assert.deepEqual(paragraphsOf(xml), ['kalan']);
});

test('says clearly when a file is not a Word document', async () => {
  const text = new TextEncoder().encode('bu bir metin dosyası, Word değil').buffer;
  await assert.rejects(readDocx(text), (e) => e instanceof DocxError && e.message === 'not-docx');
  await assert.rejects(readDocx(new ArrayBuffer(0)), (e) => e instanceof DocxError && e.message === 'not-docx');
  await assert.rejects(readDocx(zip({ 'xl/workbook.xml': '<x/>' })), (e) => e.message === 'not-docx');
});

test('a broken archive gives a clear error, not a crash', async () => {
  const broken = new Uint8Array(zip({ 'word/document.xml': wordXml(['a'.repeat(500)]) })).slice();
  broken.fill(255, 50, 60);
  await assert.rejects(readDocx(broken.buffer), DocxError);
});

test('reads moved text once', () => {
  const run = '<w:r><w:t>Sales rose 12%.</w:t></w:r>';
  const xml = `<w:p><w:moveFromRangeStart w:id="1"/><w:moveFrom w:id="2">${run}</w:moveFrom><w:moveFromRangeEnd w:id="1"/></w:p><w:p><w:moveTo w:id="3">${run}</w:moveTo></w:p>`;
  assert.deepEqual(paragraphsOf(xml), ['Sales rose 12%.']);
});

test('a hostile file cannot hang or flood the page', async () => {
  const start = performance.now();
  for (const piece of ['<w:br ', '<w:del>', '<w:t>', '<mc:Fallback ']) paragraphsOf(piece.repeat(100_000));
  assert.ok(performance.now() - start < 2000);
  assert.deepEqual(paragraphsOf('<w:p><w:t>&constructor;&__proto__;</w:t></w:p>'), ['&constructor;&__proto__;']);
  const half = 'a'.repeat(21_000_000);
  await assert.rejects(readDocx(zip({ 'word/document.xml': half, 'word/footnotes.xml': half })), (e) => e.message === 'too-big');
});
