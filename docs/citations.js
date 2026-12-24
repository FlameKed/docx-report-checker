// Finds author-year citations and compares them with the reference list. Works for English and Turkish APA texts.

const PARTICLE = '(?:van|von|de|der|den|del|della|di|da|dos|la|le|el|al|bin|ten|ter)';
// A full stop belongs to a name only after "St" or an initial, otherwise a sentence ends there.
const WORD = String.raw`(?:(?:St|Jr|(?:\p{Lu}\.)*\p{Lu})\.|\p{Lu}[\p{L}\p{M}'’-]*)`;
const NAME = `(?:${PARTICLE}[ -]){0,3}${WORD}(?:[ -]${WORD}){0,9}`;
const GROUP = '(?: et al\\.?| vd\\.?| ve ark\\.?| ve diğerleri| ve arkadaşları| and (?:his |her |their )?colleagues)';
const AUTHORS = `${NAME}(?:(?:(?:, ${NAME}){1,20},?)? (?:&|and|ve) ${NAME}|${GROUP})?`;
const YEAR = String.raw`(?:(?:19|20)\d{2}[a-z]?|n\.d\.|t\.y\.|in press|baskıda)`;
const REFERENCE_HEADING = /^(?:\d+[.)]?\s*)?(?:references|reference list|bibliography|works cited|kaynakça|kaynaklar|referanslar|b[iİ]bl[iİ]yografya)\s*:?$/iu;
const APPENDIX = /^(?:appendix|appendices|ekler|ek)(?![\p{L}\p{M},]).{0,90}$/iu;
const DATED = new RegExp(`\\(${YEAR}`, 'iu');
const LEAD_IN = /^(?:see also|see|e\.g\.,?|i\.e\.,?|cf\.|as cited in|cited in|adapted from|bkz\.?|örn\.?,?|akt\.?|aktaran|ayrıca bkz\.?)\s+/iu;

/** Compare names without case, accents or the dot of the Turkish i. */
export const fold = (text) => text.replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'");

// Words with a capital that can open a sentence right before a name: "Since Smith (2025)", "The World Bank (2021)".
const OPENING_WORDS = ['in', 'since', 'until', 'from', 'by', 'between', 'after', 'before', 'during', 'the', 'as', 'while', 'when', 'whereas', 'although',
  'though', 'however', 'for', 'and', 'but', 'both', 'that', 'if', 'unlike', 'like', 'similarly', 'recently', 'also', 'ayrıca', 'ancak', 've', 'ise'];
const OPENERS = new RegExp(`^(?:(?:${OPENING_WORDS.join('|')})\\s+)+`, 'iu');
// Words that stand before a year without being an author: "(May 2024)". "(March, 1991)" with a comma can still be a person.
const NOT_AUTHORS = new Set([...OPENING_WORDS, 'table', 'figure', 'section', 'chapter', 'appendix', 'tablo', 'şekil', 'bölüm', 'ek', 'january', 'february',
  'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep',
  'sept', 'oct', 'nov', 'dec', 'ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık',
  'spring', 'summer', 'autumn', 'fall', 'winter'].map(fold));
// "(data from Eurostat, 2025)": small words before the name, unless they belong to it, as in "van der Berg".
const SMALL_WORDS = new RegExp(`^(?:(?!${PARTICLE}\\s)\\p{Ll}[\\p{L}]*:?\\s+)+`, 'u');
const NAME_ENDINGS = new Set(['al', 'al.', 'vd', 'vd.', 'ark', 'ark.', 'diğerleri', 'arkadaşları', 'colleagues', 'others']);
const CASE_ENDING = /'(?:s|n?[iu]n|y?[aeiu]|[dt][ae]n?|y?l[ae])$/u;

const firstAuthor = (authors) => fold(authors)
  .split(/\s*(?:,|&|;|\bet al\b|\bvd\b|\bve ark|\band\b|\bve\b)\s*/u)[0]
  .replace(CASE_ENDING, '').replace(/[.\s]+$/u, '').trim();

/** `sure` is false for a form that is also used for other things. Such a citation counts only if the reference list knows it. */
function makeCitation(authors, year, text, comma = true) {
  const names = authors.replace(SMALL_WORDS, '').replace(OPENERS, '').trim();
  const author = firstAuthor(names);
  // In "In China, Smith and Jones (2025)" the first name is not an author. The reference list decides which one is.
  const others = names.split(',').slice(1).map(firstAuthor).filter(Boolean);
  return { author, others, year: fold(year), text: text.replace(/\s+/g, ' ').trim(), sure: comma && !NOT_AUTHORS.has(author) };
}

/** False for "Ankara, 15 Mart", "COVID-19 began in", "J. Smith, personal communication, May 5" and a bare "May". */
function looksLikeAuthors(authors, comma) {
  const words = authors.trim().split(/[\s,]+/).filter(Boolean);
  const last = words.at(-1) ?? '';
  if (!/\p{Lu}/u.test(authors) || words.some((w) => /^\d/.test(w))) return false;
  if (/^\p{Ll}/u.test(last) && !NAME_ENDINGS.has(last)) return false;
  return !NOT_AUTHORS.has(fold(last)) || (comma && words.length === 1);
}

/** "(Smith & Jones, 2025; Eurostat, 2019a, 2019b)" */
function parenthetical(text) {
  const inside = [...text.matchAll(/[([]([^()[\]]*?(?:(?:19|20)\d{2}|n\.d\.|t\.y\.|in press|baskıda)[^()[\]]*)[)\]]/giu)].map((m) => m[1]);
  return inside.flatMap((all) => all.split(';')).flatMap((part) => {
    const clean = part.trim().replace(LEAD_IN, '');
    const found = clean.match(new RegExp(`^(\\p{L}.*?)(,?)\\s+(${YEAR}(?:\\s*,\\s*(?:${YEAR}|[a-z]\\b))*)(?:\\s*[,:].*)?$`, 'iu'));
    if (!found || !looksLikeAuthors(found[1], found[2] === ',')) return [];
    const base = found[3].slice(0, 4);
    return found[3].split(/\s*,\s*/).map((y) => makeCitation(found[1], /^[a-z]$/i.test(y) ? base + y : y, `(${clean})`, found[2] === ','));
  });
}

/** "Smith and Jones (2025)", "Smith et al. (2020: 45)", "Yılmaz ve arkadaşları (2021)", "Yılmaz'a göre (2021)" */
function narrative(text) {
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}])(${AUTHORS})(?:['’]\\p{L}+)?(?: göre)?\\s*\\((${YEAR}(?:\\s*,\\s*${YEAR})*)(?:\\s*[,:][^()]*)?\\)`, 'gu');
  return [...text.matchAll(pattern)].flatMap(([all, authors, years]) => years.split(/\s*,\s*/).map((y) => makeCitation(authors, y, all)));
}

export function citationsIn(text) {
  const plain = text.replace(/\s*\[\p{Lu}[\p{L}\d]{1,11}\](?=\s*[,)(])/gu, ''); // "(World Health Organization [WHO], 2021)"
  return [...parenthetical(plain), ...narrative(plain)].filter((c) => c.author.length > 1);
}

/** Split the paragraphs into running text and reference list. The last matching heading wins, so a table of contents does no harm. */
export function splitReferences(paragraphs) {
  const start = paragraphs.findLastIndex((p) => REFERENCE_HEADING.test(p));
  if (start < 0) return { text: paragraphs, references: [] };
  const length = paragraphs.slice(start + 1).findIndex((p) => APPENDIX.test(p) && !DATED.test(p));
  const end = length < 0 ? paragraphs.length : start + 1 + length;
  return { text: [...paragraphs.slice(0, start), ...paragraphs.slice(end)], references: paragraphs.slice(start + 1, end) };
}

/** "Smith, T., & Jones, S. (2025). Title..." gives { author: 'smith', year: '2025' } */
export function parseReference(entry) {
  const found = entry.match(new RegExp(`^(.+?)\\s*\\((${YEAR})[^)]*\\)`, 'iu'));
  if (!found) return { author: null, year: null, text: entry };
  const shorts = [...found[1].matchAll(/[([]([^()[\]]{2,15})[)\]]/g)].map((m) => fold(m[1]));
  const name = found[1].replace(/\s*[([][^()[\]]*[)\]]/g, '').replace(/[.\s]+$/, '');
  return { author: firstAuthor(name), full: fold(name), shorts, year: fold(found[2]), text: entry };
}

// Short forms that are not simply the first letters of the name.
const SHORT_FORMS = new Map([['tuik', 'turkiye istatistik kurumu'], ['yok', 'yuksekogretim kurulu'], ['tubitak', 'turkiye bilimsel ve teknolojik arastirma kurumu']]);
const SMALL = new Set(['for', 'of', 'and', 'the', 've', 'ile', 'icin', '&']);
const initials = (name) => name.split(/\s+/).filter((w) => !SMALL.has(w)).map((w) => w[0]).join('');

/** Short forms the text itself explains: "Turkish Statistical Institute (TurkStat)". */
function explainedShortForms(texts) {
  const long = String.raw`\p{Lu}[\p{L}'’-]*(?:\s+(?:\p{Lu}[\p{L}'’-]*|for|of|and|the|ve|için)){1,10}`;
  const pattern = new RegExp(`(?<![\\p{L}'’-])(${long})\\s*[([](\\p{Lu}[\\p{L}\\d]*\\p{Lu}[\\p{L}\\d]*)(?:,[^()[\\]]*)?[)\\]]`, 'gu');
  return new Map(texts.flatMap((t) => [...t.matchAll(pattern)]).map(([, name, short]) => [fold(short), fold(name.replace(OPENERS, ''))]));
}

function sameAuthor(cited, listed, explained) {
  const short = cited.replaceAll('.', '');
  const meaning = [explained.get(short), SHORT_FORMS.get(short)].filter(Boolean);
  return cited === listed.author || listed.author.startsWith(`${cited} `) || cited.startsWith(`${listed.author} `)
    || listed.shorts.includes(short) || meaning.includes(listed.full)
    || (!listed.full.includes(',') && short.length > 1 && short === initials(listed.full))
    || [explained.get(listed.author), SHORT_FORMS.get(listed.author)].includes(cited);
}

/** The listed source a citation points to. Tries the first name, then the names after it, then the name without its first words. */
function findSource(citation, sources, explained) {
  const words = citation.author.split(' ');
  const endings = words.slice(1).map((_, i) => words.slice(i + 1).join(' '));
  for (const name of [citation.author, ...citation.others]) {
    const hit = sources.find((s) => sameAuthor(name, s, explained));
    if (hit) return hit;
  }
  return sources.find((s) => endings.includes(s.author)) ?? null;
}

const unique = (list) => [...new Map(list.map((c) => [`${c.author}|${c.year}`, c])).values()];

export function checkReferences(paragraphs, notes = []) {
  const { text, references } = splitReferences(paragraphs);
  const listed = references.map(parseReference);
  const readable = listed.filter((r) => r.author);
  const explained = explainedShortForms([...text, ...notes]);
  const found = [...text, ...notes].flatMap(citationsIn).map((c) => {
    const exact = findSource(c, readable.filter((r) => r.year === c.year), explained);
    const source = exact ?? findSource(c, readable, explained);
    return { ...c, author: source?.author ?? c.author, listed: exact !== null };
  });
  // A text that never puts a comma before the year, "(Smith 2020)", means those as citations.
  const withoutComma = found.filter((c) => !c.sure).length > found.filter((c) => c.sure).length;
  const cited = unique(found.filter((c) => c.sure || c.listed || withoutComma));
  return {
    citedCount: cited.length,
    listedCount: listed.length,
    missing: cited.filter((c) => !c.listed).map((c) => ({ ...c, otherYears: readable.filter((r) => r.author === c.author).map((r) => r.year) })),
    uncited: readable.filter((r) => !cited.some((c) => c.listed && c.author === r.author && c.year === r.year)),
    unreadable: listed.filter((r) => !r.author),
  };
}
