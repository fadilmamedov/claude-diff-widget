# claude-diff-widget

Renders code inside Claude's `show_widget` sandbox with line numbers and syntax highlighting ([shiki](https://shiki.style)) in two forms: unified diffs with add/remove highlighting, and plain file fragments with marked lines. The agent passes raw `git diff` output or file lines; the script does the layout, so a widget costs about as many tokens as the code it shows.

## Usage

```html
<script type="text/x-diff" data-file="src/app.tsx" data-meta="commit 5f379ed1">
@@ -11,3 +11,3 @@
 const a = 1;
-const b = 2;
+const b = 3;
</script>
<script type="text/x-code" data-file="src/app.tsx" data-start="40" data-mark="41-42,45">
function load() {
  const a = 1;
  const b = 2;
  …
</script>
<script src="https://cdn.jsdelivr.net/gh/fadilmamedov/claude-diff-widget@v2/diff.js"></script>
```

Each block renders in place; any number of blocks of both kinds can share one widget. Several hunks in one `text/x-diff` block are separated by a row with the number of skipped lines.

| Attribute | Meaning |
| --- | --- |
| `data-file` | File path in the header, with a copy button; also picks the language by extension |
| `data-meta` | Any caption in the header, e.g. a commit |
| `data-stats="off"` | Diff only: hide the `+N −M` counters |
| `data-start` | Code only: number of the first line |
| `data-mark` | Code only: lines and ranges to mark, comma-separated, e.g. `41-42,45` |
| `data-lang` | Shiki language id when the extension is missing or ambiguous |

Without `data-file` and `data-meta` the header is omitted.

Notes:

- Write `\u` in code as `\\u`: the tool-call transport turns `\uXXXX` into the character itself, and the script converts `\\u` back.
- The code must not contain `</script>`.

## Local testing

`test/index.html` renders fixtures from `test/fixtures.local.js` (git-ignored): `window.FIXTURES = [{ file, meta, diff }, …]`. Serve the folder over HTTP, e.g. `python3 -m http.server`, and open `/test/`.
