import { checkReferences } from './citations.js';
import { compareTexts } from './compare.js';
import { DocxError, readDocx } from './docx.js';

const $ = (id) => document.getElementById(id);
const PROBLEMS = {
  'not-docx': 'This is not a .docx file. In Word, use “Save as” to save it as .docx, then choose it again.',
  damaged: 'The file could not be read. Try opening it in Word and saving it again. Files with a password cannot be read.',
  'too-big': 'The text is too large for this tool.',
};
const KINDS = { number: 'Number', citation: 'Citation', quote: 'Quotation' };
const PREVIEW = 260;

/** Small element builder. Document text always goes in as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
const short = (text) => (text.length > PREVIEW ? `${text.slice(0, PREVIEW)}…` : text);
const list = (items) => el('ul', {}, ...items.map((item) => el('li', {}, item)));

function block(title, count, help, ...content) {
  return el('section', { className: count ? 'issues' : 'clean' }, el('h3', {}, el('b', {}, String(count)), ` ${title}`), help ? el('p', {}, help) : null, ...content);
}

function message(target, text) {
  target.replaceChildren(el('p', { className: 'warning', role: 'alert' }, text));
}

/** Run one check and put its result, or a readable error, on the page. */
async function run(target, work) {
  target.replaceChildren(el('p', {}, 'Reading…'));
  try {
    target.replaceChildren(...await work());
  } catch (error) {
    if (!(error instanceof DocxError)) console.error('Unexpected fault', error);
    message(target, error instanceof DocxError ? PROBLEMS[error.message] : 'Something went wrong. Your file was not changed.');
  }
}

const read = async (input) => readDocx(await input.files[0].arrayBuffer());

function showReferences(result) {
  if (!result.listedCount) {
    return [el('p', { className: 'warning' }, `The text has ${result.citedCount} different ${plural(result.citedCount, 'citation')}, but no reference list was found. Its heading must be “References”, “Bibliography”, “Works Cited” or “Kaynakça”, on a line of its own.`)];
  }
  if (!result.citedCount) {
    return [el('p', { className: 'warning' }, `The reference list has ${result.listedCount} ${plural(result.listedCount, 'entry', 'entries')}, but the text has no citation like “(Smith, 2021)”. This tool cannot read numbered citations such as [1].`)];
  }
  return [
    el('p', { className: 'summary' }, `Compared ${result.citedCount} different ${plural(result.citedCount, 'citation')} with ${result.listedCount} ${plural(result.listedCount, 'entry', 'entries')} in the reference list.`),
    block(plural(result.missing.length, 'citation is missing from the reference list', 'citations are missing from the reference list'), result.missing.length, null, list(result.missing.map((m) => el('span', {}, el('code', {}, m.text),
      m.otherYears.length ? ` The reference list has this author with ${m.otherYears.join(', ')}` : null)))),
    block(plural(result.uncited.length, 'source is never cited', 'sources are never cited'), result.uncited.length, null, list(result.uncited.map((r) => short(r.text)))),
    result.unreadable.length ? block(plural(result.unreadable.length, 'entry could not be read', 'entries could not be read'), result.unreadable.length, 'No author followed by a year in brackets was found. Check these yourself.', list(result.unreadable.map((r) => short(r.text)))) : null,
  ].filter(Boolean);
}

function showFact({ kind, lost, added, reordered }) {
  return el('tr', {}, el('th', { scope: 'row' }, reordered ? 'Order of numbers' : KINDS[kind]), el('td', {}, lost.join(', ') || 'none'), el('td', {}, added.join(', ') || 'none'));
}

function showAlert(change) {
  return el('article', {},
    el('table', {}, el('thead', {}, el('tr', {}, ...['Type', 'Old version', 'New version'].map((t) => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...change.facts.map(showFact))),
    el('details', {}, el('summary', {}, 'Show the paragraph'),
      el('p', {}, el('b', {}, 'Old: '), change.before ?? '(this paragraph did not exist)'), el('p', {}, el('b', {}, 'New: '), change.after ?? '(this paragraph was removed)')));
}

function showComparison(result) {
  const [real, moved] = [result.alerts.filter((a) => !a.moved), result.alerts.filter((a) => a.moved)];
  const plain = (title, items, key) => (items.length ? block(title, items.length, null, list(items.map((c) => short(c[key])))) : null);
  return [
    el('p', { className: 'summary' }, result.changed ? `${result.changed} of ${result.paragraphs} paragraphs changed.` : 'The text of both versions is the same.'),
    block(plural(real.length, 'paragraph with a changed number, citation or quotation', 'paragraphs with changed numbers, citations or quotations'), real.length, null, ...real.map(showAlert)),
    moved.length ? el('details', { className: 'moved', open: real.length === 0 }, el('summary', {}, `${moved.length} ${plural(moved.length, 'paragraph')} where facts moved`),
      el('p', {}, 'Nothing was lost: a sentence was reordered, or a paragraph was split or moved. Check that two numbers have not swapped places.'), ...moved.map(showAlert)) : null,
    plain(plural(result.removed.length, 'paragraph removed', 'paragraphs removed'), result.removed, 'before'), plain(plural(result.added.length, 'paragraph added', 'paragraphs added'), result.added, 'after'),
  ].filter(Boolean);
}

function setUp(formId, inputIds, resultId, work) {
  const inputs = inputIds.map($);
  const start = () => { if (inputs.every((i) => i.files.length)) run($(resultId), () => work(inputs)); };
  inputs.forEach((input) => input.addEventListener('change', start));
  $(formId).addEventListener('submit', (event) => {
    event.preventDefault();
    if (inputs.every((i) => i.files.length)) start();
    else message($(resultId), inputs.length > 1 ? 'Choose both files first.' : 'Choose a file first.');
  });
}

setUp('references-form', ['references-file'], 'references-result', async ([file]) => {
  const { body, notes } = await read(file);
  return showReferences(checkReferences(body, notes));
});
setUp('versions-form', ['old-file', 'new-file'], 'versions-result', async (files) => {
  // Notes go first: whatever follows the reference list would be left out of the comparison.
  const [before, after] = await Promise.all(files.map(read));
  return showComparison(compareTexts([...before.notes, ...before.body], [...after.notes, ...after.body]));
});
