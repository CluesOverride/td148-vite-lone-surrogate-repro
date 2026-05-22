# Vite 8.0.14 dep-optimizer corrupts lone-surrogate Unicode escapes

Minimal reproduction for a Vite 8.0.14 regression. The dep-optimizer corrupts
lone-surrogate escape sequences (`\uD800-\uDBFF` and `\uDC00-\uDFFF`) in
CommonJS-imported string literals.

## TL;DR

| Vite version | `node_modules/.vite/deps/@vscode_markdown-it-katex.js` | Result |
|--------------|--------------------------------------------------------|--------|
| 8.0.11 / 8.0.12 / 8.0.13 (rolldown `1.0.0-rc.18`) | escapes preserved as `\uD800-\uDBFF` | KaTeX renders `\sqrt{x}` correctly |
| **8.0.14** (rolldown `1.0.2`) | `\u` prefix replaced with U+FFFD; lone-surrogate ranges become `[<FFFD>d800-<FFFD>dbff]` | KaTeX's lexer breaks; `\sqrt` renders as `\s` + literal `qrt` |

## Steps

```bash
npm install
npx vite dev
# open http://localhost:5173/
```

Then:

1. Open `node_modules/.vite/deps/@vscode_markdown-it-katex.js` and search for
   `dbff` — you will see `<U+FFFD>d800-<U+FFFD>dbff` instead of `\uD800-\uDBFF`.
2. In the page, the **`SOURCE PRESERVED?` row** is `NO`, and `\sqrt{x}` is
   rendered as `\s` (red) followed by literal math-italic `qrtx` instead of
   a square-root glyph.
3. Re-install with `npm install vite@8.0.13 --save-exact` and re-run
   `npx vite dev` — same source code renders correctly; cache file contains
   `\uD800` escape sequences with zero U+FFFD bytes.

## What's actually corrupted

KaTeX's `tokenRegexString` (loaded transitively through
`@vscode/markdown-it-katex`) contains the character-class fragment:

```js
"|[\uD800-\uDBFF][\uDC00-\uDFFF]"
```

Vite 8.0.14's dep-optimizer turns this into:

```text
|[<FFFD>d800-<FFFD>dbff][<FFFD>dc00-<FFFD>dfff]
```

The other Unicode escapes in the same string (`‧`, `‪`, `퟿`,
`豈`, `￿`) survive because their decoded values are valid Unicode
codepoints. Only the lone-surrogate escapes are corrupted, consistent with a
UTF-8 round-trip step that doesn't handle lone surrogates (UTF-8 cannot
represent them; encoders substitute U+FFFD).

## Suspected change in 8.0.14

The Vite 8.0.14 changelog lists two suspect changes:
- `update rolldown to 1.0.2` ([#22484](https://github.com/vitejs/vite/issues/22484))
- `optimizer: pass oxc jsx options to transformSync in dependency scan` ([#22342](https://github.com/vitejs/vite/issues/22342))

Either could be the source. Direct `import katex from 'katex'` is **not**
corrupted (different optimization unit), so the bug appears specific to
the chained CJS-from-CJS scan path through `@vscode/markdown-it-katex`.

## License

This repro is licensed under CC0 — free for Vite maintainers to use however
helps the upstream fix.
