# Interface messages

One file per locale. `en.json` is the source; the other four were written by Claude (machine
translation) and need a native speaker's review before launch (decision P14). The slogans are
copied from `docs/slogan.md`. `i18n/messages.test.ts` checks that every file has exactly the keys
of `en.json`.

Guide texts are not here: they come from `content/`, and a guide is shown wholly in English until its
translation into the locale is complete and current (M7). The public markdown of a guide step
(`lib/markdown.ts`) takes its headings from the `guide` and `markdown` messages of the guide's
language.
