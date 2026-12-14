# claude-diff-widget

Renders code inside Claude's `show_widget` sandbox with line numbers and syntax highlighting ([shiki](https://shiki.style)) in two forms: unified diffs with add/remove highlighting, and plain file fragments with marked lines. The agent passes raw `git diff` output or file lines; the script does the layout, so a widget costs about as many tokens as the code it shows.

## Usage

```html
<script type="text/x-diff" data-file="src/app.tsx">
@@ -11,3 +11,3 @@ >> App
 const a = 1;
-const b = 2;
+const b = 3;
</script>
<script type="text/x-code" data-file="src/app.tsx" data-mark="41,87-88">
@@ 40 @@
function load() {
  const a = 1;
@@ 86 @@
function save() {
  const b = 2;
  return b;
</script>
<script src="https://cdn.jsdelivr.net/gh/fadilmamedov/claude-diff-widget@v12/dist/diff.js"></script>
```

Each block renders in place; a widget can hold several blocks of both kinds. Several hunks of a diff, or several fragments of a file (each starting with an `@@ N @@` line, N being its first line number), are separated by a row with the number of skipped lines. Text after `>>` in an `@@` line becomes a label in that row, e.g. the name of the enclosing function. The header shows the file path on one line, with the directory truncated first when it does not fit, a copy icon, the full path on hover, and a menu that wraps long lines and copies the code.

| Attribute | Meaning |
| --- | --- |
| `data-file` | File path in the header; also picks the language by extension |
| `data-start` | Code only: first line number when the block has no `@@ N @@` lines |
| `data-mark` | Code only: lines and ranges to mark, comma-separated, e.g. `41-42,45` |
| `data-mark-blue` | Code only: the same in a second color, blue; a line listed in both stays yellow |
| `data-lang` | Shiki language id when the extension is missing or ambiguous |

Without `data-file` the header is omitted.

To underline part of the code, such as a variable or an expression, wrap it in `⟦…⟧`. This works in both kinds of blocks:

```
const timer = setTimeout(abort, ⟦timeout⟧);
```

The script removes the brackets before highlighting, so they affect neither the colors nor the copied code. A bracket without a pair is shown as is.

Notes:

- Write `\u` in code as `\\u`: the tool-call transport turns `\uXXXX` into the character itself, and the script converts `\\u` back.
- The code must not contain `</script>`.

## Build

The source lives in `src/` as TypeScript modules. `npm run build` bundles `src/index.ts` with the shiki core, the JavaScript regex engine and the `github-light` theme into `dist/diff.js`, and copies shiki's language grammars to `dist/langs/`. The script loads a grammar on demand from the `langs/` folder next to its own URL, so the script and its languages always come from the same tag. `dist` is committed because jsDelivr serves files straight from the repository.

## Tests

Screenshot tests run in Chromium with Playwright and compare the widget against reference images in `test/visual/snapshots`. They work offline: the page loads the built `dist/diff.js`, and fonts come from `node_modules`.

```bash
npm install && npx playwright install chromium
npm test
npm run test:update   # rewrite reference images after an intended change
```
