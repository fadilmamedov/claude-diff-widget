(() => {
  const SHIKI_VERSION = '4.6.1';
  const THEME = 'github-light';
  const LANG_BY_EXT = {
    ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
    json: 'json', css: 'css', scss: 'scss', less: 'less', html: 'html', vue: 'vue', svelte: 'svelte',
    md: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'toml', xml: 'xml', svg: 'xml',
    sh: 'shellscript', bash: 'shellscript', zsh: 'shellscript',
    py: 'python', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift',
    rb: 'ruby', php: 'php', sql: 'sql', graphql: 'graphql', dockerfile: 'docker',
  };

  const CSS = `
.dv{font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:13px;line-height:1.55;color:#1f2328;border:0.5px solid var(--border,rgba(0,0,0,.1));border-radius:8px;overflow:hidden;background:#fff}
.dv~.dv{margin-top:16px}
.dv-h{display:flex;gap:12px;align-items:baseline;font-family:'JetBrains Mono',var(--font-mono,monospace);font-size:12px;color:var(--text-secondary,#5f5e5a);padding:6px 12px;background:var(--bg-neutral,#f4f3ef);border-bottom:0.5px solid var(--border,rgba(0,0,0,.1))}
.dv-path{flex:1;min-width:0;overflow-wrap:anywhere}
.dv-meta{white-space:nowrap}
.dv-plus{color:#1a7f37}.dv-minus{color:#cf222e}
.dv-b{overflow-x:auto}
.dv-t{display:grid;min-width:100%;width:max-content}
.dv-r{display:grid;grid-template-columns:var(--dv-nw) var(--dv-nw) 18px auto}
.dv-r>span{white-space:pre;padding:0 4px}
.dv-n{text-align:right;color:var(--text-muted,#888780);user-select:none}
.dv-m{text-align:center;color:var(--text-muted,#888780);user-select:none}
.dv-c{padding-right:12px!important}
.dv-add{background:rgba(29,158,117,.14)}.dv-add .dv-m{color:#1a7f37}
.dv-del{background:rgba(226,75,74,.14)}.dv-del .dv-m{color:#cf222e}
.dv-gap{color:var(--text-muted,#888780);background:var(--bg-neutral,#f4f3ef)}
`;

  let highlighterPromise;
  const loadedLangs = new Map();

  window.renderDiff = function renderDiff({ file = '', meta = '', stats = true, lang, diff }, anchor = document.currentScript) {
    injectStyles();
    const hunks = parseUnifiedDiff(diff || '');
    const root = createContainer(anchor);
    const resolvedLang = lang || langFromPath(file);
    const rows = buildRows(hunks);

    root.innerHTML = renderHeader(file, meta, stats, hunks) + '<div class="dv-b"><div class="dv-t"></div></div>';
    root.style.setProperty('--dv-nw', numberColumnWidth(hunks));
    const table = root.querySelector('.dv-t');
    table.innerHTML = rows.map((row) => renderRow(row, escapeHtml(row.text))).join('');

    if (resolvedLang) {
      highlightRows(hunks, rows, resolvedLang)
        .then((html) => { table.innerHTML = rows.map((row, i) => renderRow(row, html[i])).join(''); })
        .catch((error) => console.warn('renderDiff: highlighting skipped', error));
    }
  };

  function renderDiffBlocks() {
    for (const block of document.querySelectorAll('script[type="text/x-diff"]:not([data-rendered])')) {
      block.setAttribute('data-rendered', '');
      window.renderDiff(
        {
          file: block.dataset.file,
          meta: block.dataset.meta,
          stats: block.dataset.stats !== 'off',
          lang: block.dataset.lang,
          diff: block.textContent.replace(/^\n/, '').replace(/\\\\u/g, '\\u'),
        },
        block,
      );
    }
  }

  function createContainer(anchor) {
    const root = document.createElement('div');
    root.className = 'dv';
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(root, anchor);
    else document.body.appendChild(root);
    return root;
  }

  function parseUnifiedDiff(diff) {
    const hunks = [];
    let hunk = null;
    for (const raw of diff.replace(/\r\n/g, '\n').split('\n')) {
      const header = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (header) {
        hunk = { oldStart: +header[1], newStart: +header[2], lines: [] };
        hunks.push(hunk);
        continue;
      }
      if (!hunk || raw.startsWith('\\')) continue;
      const mark = raw[0];
      if (mark === '+' || mark === '-') hunk.lines.push({ type: mark, text: raw.slice(1) });
      else hunk.lines.push({ type: ' ', text: mark === ' ' ? raw.slice(1) : raw });
    }
    for (const h of hunks) {
      while (h.lines.length && h.lines[h.lines.length - 1].type === ' ' && h.lines[h.lines.length - 1].text === '') h.lines.pop();
    }
    return hunks;
  }

  function buildRows(hunks) {
    const rows = [];
    hunks.forEach((hunk, index) => {
      if (index > 0) rows.push({ gap: true, text: '' });
      let oldNo = hunk.oldStart;
      let newNo = hunk.newStart;
      for (const line of hunk.lines) {
        rows.push({
          type: line.type,
          text: line.text,
          oldNo: line.type === '+' ? '' : oldNo++,
          newNo: line.type === '-' ? '' : newNo++,
        });
      }
    });
    return rows;
  }

  async function highlightRows(hunks, rows, lang) {
    const highlighter = await getHighlighter(lang);
    const html = [];
    hunks.forEach((hunk, index) => {
      if (index > 0) html.push('');
      const oldSide = hunk.lines.filter((l) => l.type !== '+');
      const newSide = hunk.lines.filter((l) => l.type !== '-');
      const oldTokens = tokenize(highlighter, oldSide, lang);
      const newTokens = tokenize(highlighter, newSide, lang);
      let oldIndex = 0;
      let newIndex = 0;
      for (const line of hunk.lines) {
        if (line.type === '-') html.push(oldTokens[oldIndex++]);
        else if (line.type === '+') html.push(newTokens[newIndex++]);
        else { oldIndex++; html.push(newTokens[newIndex++]); }
      }
    });
    return html.length === rows.length ? html : rows.map((row) => escapeHtml(row.text));
  }

  function tokenize(highlighter, lines, lang) {
    const code = lines.map((l) => l.text).join('\n');
    return highlighter.codeToTokensBase(code, { lang, theme: THEME }).map((lineTokens) =>
      lineTokens.map((t) => `<span style="color:${t.color}">${escapeHtml(t.content)}</span>`).join(''),
    );
  }

  async function getHighlighter(lang) {
    if (!highlighterPromise) {
      highlighterPromise = (async () => {
        const base = `https://esm.sh/shiki@${SHIKI_VERSION}`;
        const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
          import(`${base}/core`),
          import(`${base}/engine/javascript`),
        ]);
        return createHighlighterCore({
          themes: [import(`https://esm.sh/@shikijs/themes@${SHIKI_VERSION}/${THEME}`)],
          langs: [],
          engine: createJavaScriptRegexEngine(),
        });
      })();
    }
    const highlighter = await highlighterPromise;
    if (!loadedLangs.has(lang)) {
      loadedLangs.set(lang, highlighter.loadLanguage(import(`https://esm.sh/@shikijs/langs@${SHIKI_VERSION}/${lang}`)));
    }
    await loadedLangs.get(lang);
    return highlighter;
  }

  function renderHeader(file, meta, stats, hunks) {
    if (!file && !meta) return '';
    const parts = [];
    if (meta) parts.push(escapeHtml(meta));
    if (stats) {
      let plus = 0;
      let minus = 0;
      for (const h of hunks) for (const l of h.lines) { if (l.type === '+') plus++; if (l.type === '-') minus++; }
      parts.push(`<span class="dv-plus">+${plus}</span> <span class="dv-minus">−${minus}</span>`);
    }
    return `<div class="dv-h"><span class="dv-path">${escapeHtml(file || '')}</span><span class="dv-meta">${parts.join(' · ')}</span></div>`;
  }

  function renderRow(row, codeHtml) {
    if (row.gap) return '<div class="dv-r dv-gap"><span class="dv-n">…</span><span class="dv-n">…</span><span></span><span></span></div>';
    const cls = row.type === '+' ? ' dv-add' : row.type === '-' ? ' dv-del' : '';
    const mark = row.type === ' ' ? '' : row.type === '-' ? '−' : '+';
    return `<div class="dv-r${cls}"><span class="dv-n">${row.oldNo}</span><span class="dv-n">${row.newNo}</span><span class="dv-m">${mark}</span><span class="dv-c">${codeHtml || ' '}</span></div>`;
  }

  function numberColumnWidth(hunks) {
    let max = 1;
    for (const h of hunks) max = Math.max(max, h.oldStart + h.lines.length, h.newStart + h.lines.length);
    return `calc(${String(max).length}ch + 12px)`;
  }

  function langFromPath(file) {
    const name = file.split('/').pop().toLowerCase();
    if (name === 'dockerfile') return 'docker';
    return LANG_BY_EXT[name.split('.').pop()];
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  function injectStyles() {
    if (document.getElementById('dv-styles')) return;
    const font = document.createElement('link');
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap';
    document.head.appendChild(font);
    const style = document.createElement('style');
    style.id = 'dv-styles';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderDiffBlocks);
  else renderDiffBlocks();
})();
