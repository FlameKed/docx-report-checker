// Compares two versions of a text and reports facts that changed: numbers, citations and quotations.
import { align } from './align.js';
import { citationsIn, splitReferences } from './citations.js';

const NUMBER = /(?<![\p{L}\d])[-−]?(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?|[.,]\d+)(?:\s?%)?|%\s?\d+(?:[.,]\d+)?/gu;
const DASH_AS_MINUS = /(?<=^|[([=<>]|(?<!\d)\s)–(?=[.,]?\d)/gu; // Word turns "-5" into "–5"
const NUMBER_LIST = /(?<![\d.,])\d{1,2}(?:,\d{1,2}){2,}(?![\d,])/g; // "12,14,16" is three numbers, not "12.14" and ".16"
const QUOTE = /[“„«"]([^“”„«»"]*)[”“»"]/gu;
const SHORTEST_QUOTE = 3;

/** Same value, same key: "1,250", "1.250" and "1250" are equal, and so are "p = .05" and "p = 0.05", "%64" and "64%". */
export function numberKey(raw) {
  const percent = raw.includes('%');
  const sign = /^[-−–]/.test(raw) ? '-' : '';
  const digits = raw.replace(/[%\s−–-]/g, '');
  const grouped = /^[1-9]\d{0,2}(?:([.,])\d{3})(?:\1\d{3})*(?!\d)/.exec(digits);
  const whole = grouped ? grouped[0].replace(/[.,]/g, '') + digits.slice(grouped[0].length) : digits;
  const [left, right = ''] = whole.replace(',', '.').split('.');
  const decimals = right.replace(/0+$/, '');
  return `${sign}${left.replace(/^0+(?=\d)/, '') || '0'}${decimals ? `.${decimals}` : ''}${percent ? '%' : ''}`;
}

const numbersIn = (text) => [...text.replace(DASH_AS_MINUS, '-').replace(NUMBER_LIST, (list) => list.replaceAll(',', ', ')).matchAll(NUMBER)]
  .map(([raw]) => ({ key: numberKey(raw), show: raw.trim() }));
const quotesIn = (text) => [...text.matchAll(QUOTE)].map(([, q]) => q.replace(/\s+/g, ' ').trim()).filter((q) => q.length >= SHORTEST_QUOTE)
  .map((q) => ({ key: q, show: `“${q}”` }));
// The surname alone is the key, so "Moreover Smith (2020)" and "Smith (2020)" are the same citation.
const citesIn = (text) => citationsIn(text).map((c) => ({ key: `${c.author.split(' ').at(-1)}|${c.year}`, show: c.text }));
const FINDERS = [['number', numbersIn], ['citation', citesIn], ['quote', quotesIn]];

/** Items of `from` that have no partner in `without`. Two equal items need two partners. */
function difference(from, without) {
  const left = new Map();
  for (const { key } of without) left.set(key, (left.get(key) ?? 0) + 1);
  return from.filter(({ key }) => {
    const count = left.get(key) ?? 0;
    left.set(key, count - 1);
    return count <= 0;
  });
}

function factsOf(before, after) {
  return FINDERS.flatMap(([kind, find]) => {
    const [old, now] = [find(before ?? ''), find(after ?? '')];
    const [lost, added] = [difference(old, now), difference(now, old)];
    if (lost.length || added.length) return [{ kind, lost, added }];
    const swapped = old.map((x, i) => i).filter((i) => old[i].key !== now[i].key);
    return kind === 'number' && swapped.length ? [{ kind, lost: swapped.map((i) => old[i]), added: swapped.map((i) => now[i]), reordered: true }] : [];
  });
}

/** Mark a change as moved when its facts are all still there: in another order, or on the other side in another paragraph. */
function markMoved(changes) {
  const all = (side) => changes.flatMap((c) => c.facts.filter((f) => !f.reordered).flatMap((f) => f[side].map((x) => ({ key: `${f.kind}|${x.key}` }))));
  const [lost, added] = [all('lost'), all('added')];
  const unbalanced = new Set([...difference(lost, added), ...difference(added, lost)].map((x) => x.key));
  const show = (items) => items.map((x) => x.show);
  return changes.map((c) => ({
    ...c,
    moved: c.facts.length > 0 && c.facts.every((f) => f.reordered || [...f.lost, ...f.added].every((x) => !unbalanced.has(`${f.kind}|${x.key}`))),
    facts: c.facts.map((f) => ({ ...f, lost: show(f.lost), added: show(f.added) })),
  }));
}

export function compareTexts(beforeParagraphs, afterParagraphs) {
  const pairs = align(splitReferences(beforeParagraphs).text, splitReferences(afterParagraphs).text);
  const changes = markMoved(pairs.filter(([a, b]) => a !== b).map(([a, b]) => ({ before: a, after: b, facts: factsOf(a, b) })));
  return {
    paragraphs: pairs.length,
    changed: changes.length,
    alerts: changes.filter((c) => c.facts.length > 0),
    removed: changes.filter((c) => c.after === null && !c.facts.length),
    added: changes.filter((c) => c.before === null && !c.facts.length),
  };
}
