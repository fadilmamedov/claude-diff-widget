# claude-diff-widget

Renders unified diffs with line numbers, add/remove highlighting and syntax highlighting ([shiki](https://shiki.style)) inside Claude's `show_widget` sandbox. The agent passes a raw `git diff` fragment; the script does the layout, so a widget costs about as many tokens as the code it shows.

## Usage

```html
<script type="text/x-diff" data-file="src/app.tsx" data-meta="commit 5f379ed1">
@@ -11,3 +11,3 @@
 const a = 1;
-const b = 2;
+const b = 3;
</script>
<script src="https://cdn.jsdelivr.net/gh/fadilmamedov/claude-diff-widget@v1/diff.js"></script>
```

Each `text/x-diff` block renders in place. Several hunks in one block are separated by `…`; several blocks render one under another.

| Attribute | Meaning |
| --- | --- |
| `data-file` | File path in the header; also picks the language by extension |
| `data-meta` | Any caption in the header, e.g. a commit |
| `data-stats="off"` | Hide the `+N −M` counters |
| `data-lang` | Shiki language id when the extension is missing or ambiguous |

Without `data-file` and `data-meta` the header is omitted.

Notes:

- Write `\u` in code as `\\u`: the tool-call transport turns `\uXXXX` into the character itself, and the script converts `\\u` back.
- The code must not contain `</script>`.

## Local testing

`test/index.html` renders fixtures from `test/fixtures.local.js` (git-ignored): `window.FIXTURES = [{ file, meta, diff }, …]`. Serve the folder over HTTP, e.g. `python3 -m http.server`, and open `/test/`.
