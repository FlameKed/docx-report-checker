import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkReferences, citationsIn, parseReference, splitReferences } from '../docs/citations.js';

const found = (text) => citationsIn(text).map((c) => `${c.author} ${c.year}`);

test('finds citations in brackets', () => {
  assert.deepEqual(found('Few people agreed (41%; Eurostat, 2019b).'), ['eurostat 2019b']);
  assert.deepEqual(found('(Smith & Jones, 2025; Brown et al., 2024, p. 12)'), ['smith 2025', 'brown 2024']);
  assert.deepEqual(found('(see also Eurostat, 2019a, 2019b)'), ['eurostat 2019a', 'eurostat 2019b']);
  assert.deepEqual(found('(Eurostat, 2019a, b)'), ['eurostat 2019a', 'eurostat 2019b']);
  assert.deepEqual(found('(Turkish Statistical Institute, 2025)'), ['turkish statistical institute 2025']);
  assert.deepEqual(found('(van der Berg, 2019)'), ['van der berg 2019']);
});

test('finds citations in running text', () => {
  assert.deepEqual(found('Smith and Jones (2025) found that'), ['smith 2025']);
  assert.deepEqual(found('Miller, Taylor, and St. James (2005) wrote'), ['miller 2005']);
  assert.deepEqual(found("Miller et al.'s (2005) model"), ['miller 2005']);
  assert.deepEqual(found('Wilson et al. (2003, 2012)'), ['wilson 2003', 'wilson 2012']);
});

test('finds Turkish forms', () => {
  assert.deepEqual(found('(bkz. Yılmaz ve Şahin, 2021)'), ['yilmaz 2021']);
  assert.deepEqual(found('Yılmaz vd. (2021) çalışmasında'), ['yilmaz 2021']);
  assert.deepEqual(found("Çelik'in (2020) modeli"), ['celik 2020']);
  assert.deepEqual(found('(TÜİK, 2025)'), ['tuik 2025']);
});

test('does not take dates, tables or plain years for citations', () => {
  for (const text of ['(2024)', '(May 2024)', '(in 2024)', '(Table 2, 2024)', 'Since the crisis (2008)', '(n = 2024)', '(Mayıs 2024)', '(from 2019 to 2024)']) {
    assert.deepEqual(found(text), [], text);
  }
});

test('the last heading starts the list and an appendix ends it', () => {
  const parts = splitReferences(['Contents', 'References', 'Intro (Smith, 2025)', 'References', 'Smith, T. (2025). Title.', 'Appendix A', 'Survey']);
  assert.deepEqual(parts.references, ['Smith, T. (2025). Title.']);
  assert.deepEqual(parts.text.at(-1), 'Survey');
  assert.deepEqual(splitReferences(['Metin', 'KAYNAKÇA', 'Çelik, H. (2020). Ad.']).references, ['Çelik, H. (2020). Ad.']);
});

test('reads author and year of an entry', () => {
  const read = (t) => { const { author, year } = parseReference(t); return [author, year]; };
  assert.deepEqual(read('Smith, T., & Jones, S. (2025). Examining…'), ['smith', '2025']);
  assert.deepEqual(read('Eurostat. (2025, March 3). Internet use.'), ['eurostat', '2025']);
  assert.deepEqual(read('Turkish Statistical Institute. (2019b). AI.'), ['turkish statistical institute', '2019b']);
  assert.deepEqual(read('https://example.org'), [null, null]);
});

test('reports both directions', () => {
  const result = checkReferences([
    'People walk (Smith & Jones, 2025). Brown et al. (2024) disagree.', 'So does Demir (2024).', 'References',
    'Demir, Ü. (2026). Students.', 'Smith, T., & Jones, S. (2025). Examining.', 'Clark, M. (2024). Factors.', 'www.example.org'], ['Dipnot (Çelik, 2020)']);
  assert.deepEqual(result.missing.map((m) => [m.author, m.year, m.otherYears]), [['brown', '2024', []], ['demir', '2024', ['2026']], ['celik', '2020', []]]);
  assert.deepEqual(result.uncited.map((u) => u.author), ['demir', 'clark']);
  assert.equal(result.unreadable.length, 1);
});

test('accepts the short form of an organisation', () => {
  const clean = (text, entry) => { const r = checkReferences([text, 'References', entry]); return r.missing.length + r.uncited.length; };
  assert.equal(clean('(TÜİK, 2025)', 'Türkiye İstatistik Kurumu. (2025). Yapay zekâ.'), 0);
  assert.equal(clean('(TÜİK, 2025)', 'Türkiye İstatistik Kurumu (TÜİK). (2025). Yapay zekâ.'), 0);
  assert.equal(clean('(WHO, 2021)', 'World Health Organization. (2021). Report.'), 0);
  assert.equal(clean('(OECD, 2020)', 'Organisation for Economic Co-operation and Development. (2020). Report.'), 0);
  assert.equal(clean('(TOBB, 2022)', 'Türkiye Odalar ve Borsalar Birliği. (2022). Rapor.'), 0);
  assert.equal(clean('(Turkish Statistical Institute [TurkStat], 2025) and (TurkStat, 2025)', 'Turkish Statistical Institute. (2025). AI.'), 0);
  assert.equal(clean('The Turkish Statistical Institute (TÜİK) says so (TÜİK, 2025).', 'Turkish Statistical Institute. (2025). AI.'), 0);
  assert.equal(clean('(TÜİK, 2025)', 'Turkish Statistical Institute. (2025). AI.'), 2);
});

test('a surname that starts with "Ek" does not end the reference list', () => {
  const entries = ['Ekşi, A. (2020). Kitap.', 'Ek, B. (2019). Ad.', 'Smith, C. (2018). T.'];
  assert.deepEqual(splitReferences(['Metin', 'Kaynakça', ...entries]).references, entries);
  for (const end of ['Ekler', 'EK 1', 'Ek-1: Anket', 'Ek A. Sorular', 'Appendix B: Survey', 'APPENDICES']) {
    assert.deepEqual(splitReferences(['Metin', 'Kaynakça', ...entries, end, 'Soru 1']).references, entries, end);
  }
});

test('finds "and colleagues", colon pages and Turkish case endings', () => {
  assert.deepEqual(found('Yılmaz ve arkadaşları (2021) buldu'), ['yilmaz 2021']);
  assert.deepEqual(found("Yılmaz ve arkadaşları'nın (2021) çalışması"), ['yilmaz 2021']);
  assert.deepEqual(found('Smith and colleagues (2020) found'), ['smith 2020']);
  assert.deepEqual(found('Smith et al. (2020: 45)'), ['smith 2020']);
  assert.deepEqual(found('Yılmaz’a göre (2021)'), ['yilmaz 2021']);
  assert.deepEqual(found("Kaya'dan (2020) ve O'Brien (2019)"), ['kaya 2020', "o'brien 2019"]);
});

test('a sentence opener before the name does not hide the source', () => {
  for (const opener of ['Örneğin', 'Nitekim', 'Moreover']) {
    const result = checkReferences([`${opener} Kaya (2020) bunu gösterdi.`, 'Kaynakça', 'Kaya, B. (2020). Ad.']);
    assert.deepEqual([result.missing.length, result.uncited.length], [0, 0], opener);
    const wrongYear = checkReferences([`${opener} Kaya (2021) bunu gösterdi.`, 'Kaynakça', 'Kaya, B. (2020). Ad.']);
    assert.deepEqual(wrongYear.missing[0].otherYears, ['2020'], opener);
  }
  assert.equal(checkReferences(['(J. Smith, 2020)', 'References', 'Smith, J. (2020). T.']).missing.length, 0);
});

test('does not invent citations from other brackets', () => {
  for (const text of ['(In 2020)', '(Since 2019)', '(COVID-19 began in 2020)', '(Ankara, 15 Mart 2024)', '(J. Smith, personal communication, May 5, 2020)', '(A. Kaya, kişisel iletişim, 5 Mayıs 2020)']) {
    assert.deepEqual(found(text), [], text);
  }
});

test('without a comma, a name counts only if it is listed or the whole text is written that way', () => {
  const list = ['References', 'Smith, J. (2020). T.', 'Kaya, B. (2019). T.'];
  assert.deepEqual(checkReferences(['EU money (Horizon 2020) and (Smith, 2020; Kaya, 2019)', ...list]).missing, []);
  assert.equal(checkReferences(['(Smith 2020) (Kaya 2019) (Chen 2018)', ...list]).missing.length, 1);
});

test('a name does not reach back into the sentence before it', () => {
  assert.deepEqual(found('They compared it with Excel. Smith and Jones (2025) found'), ['smith 2025']);
  assert.deepEqual(found('Since Smith (2025) and in Brown et al. (2024)'), ['smith 2025', 'brown 2024']);
  assert.deepEqual(found('used in China, and Esawe (2024) agrees'), ['esawe 2024']);
  assert.deepEqual(found('The World Bank (2021) reports'), ['world bank 2021']);
  assert.deepEqual(found('(data from Eurostat, 2025)'), ['eurostat 2025']);
});

test('does not take access dates for citations', () => {
  for (const text of ['(read on 3 Dec 2026)', '(accessed December 2026)', '(Dec 2026)', '(erişim: 3 Aralık 2026)']) assert.deepEqual(found(text), [], text);
});

test('a place name before the authors does not hide the source', () => {
  const list = ['References', 'Smith, T., & Jones, S. (2025). Examining.'];
  assert.equal(checkReferences(['In China, Smith and Jones (2025) found', ...list]).missing.length, 0);
  assert.equal(checkReferences(['In China, Smith and Jones (2025) found', ...list]).uncited.length, 0);
  assert.equal(checkReferences(['In China, Chen and Jones (2025) found', ...list]).missing.length, 1);
});
