// Lines up the paragraphs of two versions of a text.
import { DocxError } from './docx.js';

const LONG_ENOUGH = 0.3;
const MAX_CELLS = 9_000_000; // 3,000 x 3,000 paragraphs without a single unchanged one between them

/** Paragraphs that stand once in both versions and in the same order. They cut the text into short stretches. */
function fixedPoints(before, after) {
  const once = (list) => {
    const at = new Map();
    list.forEach((text, i) => at.set(text, at.has(text) ? -1 : i));
    return at;
  };
  const right = once(after);
  const common = [...once(before)].filter(([text, i]) => i >= 0 && (right.get(text) ?? -1) >= 0).map(([text, i]) => ({ i, j: right.get(text), previous: null }));
  const ends = []; // ends[n]: the best last point of a rising chain of n + 1 points
  for (const point of common) {
    let [low, high] = [0, ends.length];
    while (low < high) { const mid = (low + high) >> 1; if (ends[mid].j < point.j) low = mid + 1; else high = mid; }
    point.previous = ends[low - 1] ?? null;
    ends[low] = point;
  }
  const chain = [];
  for (let point = ends.at(-1) ?? null; point; point = point.previous) chain.push([point.i, point.j]);
  return chain.reverse();
}

/** Each paragraph as a sorted list of word numbers, which can be compared quickly. */
function wordLists(...sides) {
  const numbers = new Map();
  const number = (word) => { if (!numbers.has(word)) numbers.set(word, numbers.size); return numbers.get(word); };
  return sides.map((side) => side.map((text) => Int32Array.from(new Set(text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []), number).sort()));
}

function similarity(x, y) {
  if (!x.length || !y.length || 2 * Math.min(x.length, y.length) < LONG_ENOUGH * (x.length + y.length)) return 0;
  let [i, j, shared] = [0, 0, 0];
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { shared += 1; i += 1; j += 1; } else if (x[i] < y[j]) i += 1; else j += 1;
  }
  return (2 * shared) / (x.length + y.length);
}

/** Keep the order and choose the pairs with the highest total similarity. */
function alignStretch(before, after) {
  if (!before.length) return after.map((b) => [null, b]);
  if (!after.length) return before.map((a) => [a, null]);
  if (before.length * after.length > MAX_CELLS) throw new DocxError('too-big');
  const [left, right] = wordLists(before, after);
  const same = before.map((a, i) => Float64Array.from(after, (b, j) => (a === b ? 1 : similarity(left[i], right[j]))));
  const best = Array.from({ length: before.length + 1 }, () => new Float64Array(after.length + 1));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const pair = same[i][j] >= LONG_ENOUGH ? same[i][j] + best[i + 1][j + 1] : 0;
      best[i][j] = Math.max(pair, best[i + 1][j], best[i][j + 1]);
    }
  }
  const pairs = [];
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    const paired = i < before.length && j < after.length && same[i][j] >= LONG_ENOUGH && best[i][j] === same[i][j] + best[i + 1][j + 1];
    if (paired) pairs.push([before[i++], after[j++]]);
    else if (j >= after.length || (i < before.length && best[i][j] === best[i + 1][j])) pairs.push([before[i++], null]);
    else pairs.push([null, after[j++]]);
  }
  return pairs;
}

/** Pairs of [old paragraph, new paragraph]. One side is null where a paragraph was added or removed. */
export function align(before, after) {
  const points = [...fixedPoints(before, after), [before.length, after.length]];
  return points.flatMap(([i, j], n) => {
    const [fromI, fromJ] = n ? [points[n - 1][0] + 1, points[n - 1][1] + 1] : [0, 0];
    const stretch = alignStretch(before.slice(fromI, i), after.slice(fromJ, j));
    return i < before.length ? [...stretch, [before[i], after[j]]] : stretch;
  });
}
