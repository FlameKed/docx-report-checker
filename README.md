# Report checker for Word files

A web page that checks two things in a Word report before you hand it in:

- **Citations and references:** lists citations that are missing from the reference list and sources that are never cited. If the author matches but the year differs, it shows the year in the list.
- **Changes between two versions:** after someone edited your text, it finds the numbers, citations and quotations that changed. It reports "64%" turned into "46%", and stays quiet about "1,250" turned into "1250".

Site: https://flameked.github.io/docx-report-checker/

## What happens to your file

The file stays on your device. Your browser opens the `.docx` file and runs the check. No part of the code sends the file, and the page's security policy (`Content-Security-Policy`) also blocks ordinary network requests and form submissions. No AI is involved. Your file is not changed; the result is only shown on the screen.

## Which citations it reads

It reads styles that use author and year, such as APA: `(Smith & Jones, 2023)`, `Smith et al. (2023)`, `(Eurostat, 2024a, 2024b)`, `(see Smith, 2023)`. It knows the English and the Turkish forms (`et al.`, `vd.`, `ve ark.`). The reference list must start with a heading such as "References", "Bibliography", "Works Cited" or "Kaynakça" on a line of its own. Citations in footnotes count too.

Reports in other languages can work as far as their citations look like the examples above, but this has not been tested.

## What it cannot do

- It does not check whether a source exists or whether it is cited in the right place.
- It does not read numbered citations such as `[1]`, or text inside images.
- It cannot tell apart two sources with the same surname and year.
- It does not compare numbers written as words ("twenty").
- It does not open old `.doc` files or files with a password.

An empty result does not mean that the report is free of mistakes.

## Running it locally

There is nothing to install. Python 3 is enough to open the page, and Node 22 runs the tests.

```
python -m http.server --directory docs
node --test tests/*.test.js
```

`docs/docx.js` reads the file, `docs/citations.js` finds the citations, `docs/align.js` pairs the paragraphs of the two versions, and `docs/compare.js` lists the facts that changed. Their tests are in `tests/`.

## Contributing

If it misses a citation or reports a wrong one, [open an issue](../../issues/new) with that sentence only, not your whole report. Issues are public.

## Licence

[MIT](LICENSE)
