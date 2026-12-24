import assert from 'node:assert/strict';
import { test } from 'node:test';
import { align } from '../docs/align.js';
import { compareTexts, numberKey } from '../docs/compare.js';

test('same value in another style is the same number', () => {
  for (const group of [['1,250', '1.250', '1250'], ['3.50', '3.5', '3,5'], ['–5', '-5', '−5'], ['.05', '0.05', '0,05'], ['64%', '%64', '64 %'], ['1,250,000', '1.250.000'], ['1.250,5', '1,250.5']]) {
    assert.equal(new Set(group.map(numberKey)).size, 1, group.join(' '));
  }
  for (const [a, b] of [['64', '64%'], ['0.05', '0.5'], ['-3', '3'], ['0.125', '125'], ['2.5', '25']]) assert.notEqual(numberKey(a), numberKey(b));
});

test('finds a changed number, citation and quotation', () => {
  const before = ['Most users (64%) stayed, as Smith and Jones (2025) wrote: “small steps add up”.'];
  const after = ['Most users (46%) stayed, as Smith and Jones (2024) wrote: “small steps always add up”.'];
  const { alerts } = compareTexts(before, after);
  assert.equal(alerts.length, 1);
  const byKind = Object.fromEntries(alerts[0].facts.map((f) => [f.kind, f]));
  assert.deepEqual([byKind.number.lost, byKind.number.added], [['64%', '2025'], ['46%', '2024']]);
  assert.deepEqual(byKind.citation.added, ['Smith and Jones (2024)']);
  assert.deepEqual(byKind.quote.lost, ['“small steps add up”']);
});

test('rewording with the same facts raises no alarm', () => {
  const result = compareTexts(['In total, 1,250 people answered the survey (p = .05).'], ['The survey was answered by 1250 people in total (p = 0.05).']);
  assert.equal(result.changed, 1);
  assert.deepEqual(result.alerts, []);
});

test('counts repeated numbers', () => {
  const { alerts } = compareTexts(['Group A had 12 users and group B had 12 users.'], ['Group A had 12 users and group B had users.']);
  assert.deepEqual(alerts[0].facts, [{ kind: 'number', lost: ['12'], added: [] }]);
});

test('keeps paragraphs lined up when one is removed or added', () => {
  const [a, b, c] = ['The survey reached many students.', 'Rain was the main reason to wait.', 'Buses kept others off the road.'];
  assert.deepEqual(align([a, b, c], [a, c]), [[a, a], [b, null], [c, c]]);
  assert.deepEqual(align([a, c], [a, b, c]), [[a, a], [null, b], [c, c]]);
  const result = compareTexts([a, b, c], [a, c]);
  assert.deepEqual([result.removed.length, result.alerts.length], [1, 0]);
});

test('the reference list is left out of the comparison', () => {
  const list = (year) => ['Same text here.', 'References', `Smith, T. (${year}). Title.`];
  assert.equal(compareTexts(list(2024), list(2025)).changed, 0);
});

test('facts that only moved to another paragraph are marked as moved', () => {
  const [one, two] = ['The survey reached 412 students in spring.', 'Of these, 64% walked because of rain (Smith, 2025).'];
  const split = compareTexts([`${one} ${two}`], [one, two]);
  assert.ok(split.alerts.length > 0);
  assert.ok(split.alerts.every((a) => a.moved));
  const real = compareTexts([`${one} ${two}`], [one, two.replace('64', '46')]);
  assert.ok(real.alerts.some((a) => !a.moved));
});

test('numbers that swap places inside a paragraph are shown apart', () => {
  const { alerts } = compareTexts(['Women were 64% and men 36%.'], ['Women were 36% and men 64%.']);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].moved, true);
  assert.deepEqual(alerts[0].facts, [{ kind: 'number', lost: ['64%', '36%'], added: ['36%', '64%'], reordered: true }]);
});

test('reads quotation marks in pairs', () => {
  const [before, after] = ['He said "no" and then we asked "why not" again.', 'He said "no" and later we asked "why not" again.'];
  assert.deepEqual(compareTexts([before], [after]).alerts, []);
});

test('knows a minus sign typed as a dash, and lists of numbers', () => {
  assert.equal(compareTexts(['The score fell by 5 points here.'], ['The score fell by –5 points here.']).alerts.length, 1);
  assert.deepEqual(compareTexts(['The score fell by -5 points here.'], ['The score fell by –5 points now.']).alerts, []);
  assert.deepEqual(compareTexts(['Ages 18–25 were asked in weeks 12,14,16.'], ['Ages 18-25 were asked in weeks 12, 14, 16.']).alerts, []);
});

test('an opener before the name is not a changed citation', () => {
  assert.deepEqual(compareTexts(['Kaya (2020) bunu açıkça gösterdi.'], ['Nitekim Kaya (2020) bunu açıkça gösterdi.']).alerts, []);
});

test('a long document is compared in a few seconds', () => {
  const words = (n) => Array.from({ length: 60 }, (_, i) => `w${(n * 7919 + i * 104729) % 5000}`).join(' ');
  const before = Array.from({ length: 3000 }, (_, n) => words(n));
  const after = before.map((p, n) => (n % 10 ? p : `${p} 42`));
  const start = performance.now();
  assert.equal(compareTexts(before, after).alerts.length, 300);
  assert.ok(performance.now() - start < 3000);
});
