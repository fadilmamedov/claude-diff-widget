// Ядро shiki, движок регулярок и тема вшиваются в сборку, а языки лежат
// отдельными файлами в папке langs рядом со скриптом и загружаются по требованию.
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import githubLight from '@shikijs/themes/github-light';

(() => {
  const THEME = 'github-light';
  // Адрес скрипта известен только во время его первого выполнения.
  const scriptSrc = document.currentScript && document.currentScript.src;
  const LANGS_BASE = scriptSrc ? new URL('langs/', scriptSrc).href : null;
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
.dv{font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:13px;line-height:1.55;color:#1f2328;border:0.5px solid var(--border,rgba(0,0,0,.1));border-radius:8px;background:#fff}
.dv~.dv{margin-top:16px}
.dv-h{position:relative;display:flex;align-items:center;gap:6px;font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;color:var(--text-secondary,#5f5e5a);padding:6px 48px 6px 12px;background:var(--bg-neutral,#f4f3ef);border-bottom:0.5px solid var(--border,rgba(0,0,0,.1));border-radius:8px 8px 0 0}
.dv-path{display:flex;min-width:0;white-space:nowrap}
.dv-dir,.dv-name{overflow:hidden;text-overflow:ellipsis;min-width:0}
.dv-dir{flex:0 1 auto}
.dv-name{flex:0 0 auto;max-width:100%}
.dv-copy{flex:none;cursor:pointer;color:var(--text-muted,#888780);font-size:13px;line-height:1}
.dv-copy:hover{color:var(--text-primary,#1f1e1d)}
.dv-copy.ti-check{color:#1a7f37}.dv-copy.ti-x{color:#cf222e}
.dv-tip{display:none;position:absolute;z-index:2;top:calc(100% + 4px);left:8px;max-width:calc(100% - 16px);padding:4px 8px;border-radius:6px;background:#2c2c2a;color:#fff;font-size:12px;line-height:1.5;white-space:normal;overflow-wrap:anywhere;pointer-events:none}
.dv-h.dv-cut .dv-tip{display:block}
.dv-b{overflow-x:auto;border-radius:0 0 8px 8px}
.dv-b:first-child{border-radius:8px}
.dv-t{display:grid;min-width:100%;width:max-content}
.dv-r{display:grid;grid-template-columns:var(--dv-cols)}
.dv-r>span{white-space:pre;padding:0 4px}
.dv-n{text-align:right;color:var(--text-muted,#888780);user-select:none}
.dv-m{text-align:center;color:var(--text-muted,#888780);user-select:none}
.dv-c{padding-right:12px!important}
.dv-add{background:rgba(29,158,117,.14)}.dv-add .dv-m{color:#1a7f37}
.dv-del{background:rgba(226,75,74,.14)}.dv-del .dv-m{color:#cf222e}
.dv-mark{background:rgba(250,199,117,.28)}.dv-mark .dv-n{color:#854F0B}
.dv-gap{color:var(--text-muted,#888780);background:var(--bg-neutral,#f4f3ef)}
.dv-gap .dv-c{font-size:12px}
.dv-gap .ti{font-size:14px;display:block;text-align:right;line-height:20px}
`;

  let highlighterPromise;
  const loadedLangs = new Map();

  window.renderDiff = function renderDiff({ file = '', lang, diff }, anchor = document.currentScript) {
    const hunks = parseUnifiedDiff(diff || '');
    mount({ anchor, file, lang, rows: buildDiffRows(hunks), columns: 2, segments: hunks.flatMap(diffSegments) });
  };

  window.renderCode = function renderCode({ file = '', lang, code, start = 1, mark = '' }, anchor = document.currentScript) {
    const fragments = parseFragments(code || '', start);
    const marked = parseRanges(mark);
    const rows = [];
    const segments = [];
    fragments.forEach((fragment, index) => {
      if (index > 0) {
        const prev = fragments[index - 1];
        rows.push({ kind: 'gap', hidden: fragment.start - (prev.start + prev.lines.length) });
      }
      const segment = { lines: fragment.lines, map: [] };
      fragment.lines.forEach((text, i) => {
        const no = fragment.start + i;
        segment.map.push(rows.length);
        rows.push({ kind: 'line', type: marked.has(no) ? 'mark' : ' ', newNo: no, text });
      });
      segments.push(segment);
    });
    mount({ anchor, file, lang, rows, columns: 1, segments });
  };

  function mount({ anchor, file, lang, rows, columns, segments }) {
    injectStyles();
    const root = document.createElement('div');
    root.className = 'dv';
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(root, anchor);
    else document.body.appendChild(root);

    const maxNo = rows.reduce((max, r) => Math.max(max, Number(r.oldNo) || 0, Number(r.newNo) || 0), 1);
    const nw = `calc(${String(maxNo).length}ch + 12px)`;
    root.style.setProperty('--dv-cols', columns === 2 ? `${nw} ${nw} 18px auto` : `${nw} 10px auto`);
    root.innerHTML = renderHeader(file) + '<div class="dv-b"><div class="dv-t"></div></div>';
    bindHeader(root, file);

    const table = root.querySelector('.dv-t');
    const draw = (html) => { table.innerHTML = rows.map((row, i) => renderRow(row, columns, html ? html[i] : escapeHtml(row.text || ''))).join(''); };
    draw();

    const resolvedLang = lang || langFromPath(file);
    if (!resolvedLang) return;
    getHighlighter(resolvedLang)
      .then((highlighter) => {
        const html = rows.map((row) => escapeHtml(row.text || ''));
        for (const segment of segments) {
          const tokens = tokenize(highlighter, segment.lines, resolvedLang);
          segment.map.forEach((rowIndex, i) => { if (rowIndex != null) html[rowIndex] = tokens[i]; });
        }
        draw(html);
      })
      .catch((error) => console.warn('diff-widget: highlighting skipped', error));
  }

  function renderBlocks() {
    for (const block of document.querySelectorAll('script[type="text/x-diff"]:not([data-rendered]), script[type="text/x-code"]:not([data-rendered])')) {
      block.setAttribute('data-rendered', '');
      const d = block.dataset;
      const text = block.textContent.replace(/^\n/, '').replace(/\\\\u/g, '\\u');
      if (block.type === 'text/x-code') {
        window.renderCode({ file: d.file, lang: d.lang, code: text, start: Number(d.start) || 1, mark: d.mark }, block);
      } else {
        window.renderDiff({ file: d.file, lang: d.lang, diff: text }, block);
      }
    }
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
      h.oldCount = h.lines.filter((l) => l.type === ' ' || l.type === '-').length;
    }
    return hunks;
  }

  function parseFragments(code, start) {
    const fragments = [];
    let fragment = null;
    for (const raw of code.replace(/\r\n/g, '\n').split('\n')) {
      const header = raw.match(/^@@ (\d+) @@\s*$/);
      if (header) {
        fragment = { start: +header[1], lines: [] };
        fragments.push(fragment);
        continue;
      }
      if (!fragment) {
        fragment = { start, lines: [] };
        fragments.push(fragment);
      }
      fragment.lines.push(raw);
    }
    for (const f of fragments) {
      while (f.lines.length && f.lines[f.lines.length - 1] === '') f.lines.pop();
    }
    return fragments;
  }

  function buildDiffRows(hunks) {
    const rows = [];
    hunks.forEach((hunk, index) => {
      if (index > 0) {
        const prev = hunks[index - 1];
        rows.push({ kind: 'gap', hidden: hunk.oldStart - (prev.oldStart + prev.oldCount) });
      }
      let oldNo = hunk.oldStart;
      let newNo = hunk.newStart;
      hunk.rowStart = rows.length;
      for (const line of hunk.lines) {
        rows.push({
          kind: 'line',
          type: line.type,
          text: line.text,
          oldNo: line.type === '+' ? '' : oldNo++,
          newNo: line.type === '-' ? '' : newNo++,
        });
      }
    });
    return rows;
  }

  function diffSegments(hunk) {
    const oldSide = { lines: [], map: [] };
    const newSide = { lines: [], map: [] };
    let rowIndex = hunk.rowStart;
    for (const line of hunk.lines) {
      if (line.type !== '+') { oldSide.lines.push(line.text); oldSide.map.push(line.type === '-' ? rowIndex : null); }
      if (line.type !== '-') { newSide.lines.push(line.text); newSide.map.push(rowIndex); }
      rowIndex++;
    }
    return [oldSide, newSide];
  }

  function tokenize(highlighter, lines, lang) {
    return highlighter.codeToTokensBase(lines.join('\n'), { lang, theme: THEME }).map((lineTokens) =>
      lineTokens.map((t) => `<span style="color:${t.color}">${escapeHtml(t.content)}</span>`).join(''),
    );
  }

  async function getHighlighter(lang) {
    if (!LANGS_BASE) throw new Error('script URL is unknown, languages cannot be loaded');
    if (!highlighterPromise) {
      highlighterPromise = createHighlighterCore({
        themes: [githubLight],
        langs: [],
        engine: createJavaScriptRegexEngine(),
      });
    }
    const highlighter = await highlighterPromise;
    if (!loadedLangs.has(lang)) {
      loadedLangs.set(lang, highlighter.loadLanguage(import(`${LANGS_BASE}${lang}.js`)));
    }
    await loadedLangs.get(lang);
    return highlighter;
  }

  function renderHeader(file) {
    if (!file) return '';
    const slash = file.lastIndexOf('/') + 1;
    const dir = file.slice(0, slash);
    const name = file.slice(slash);
    return `<div class="dv-h"><span class="dv-path">${dir ? `<span class="dv-dir">${escapeHtml(dir)}</span>` : ''}<span class="dv-name">${escapeHtml(name)}</span></span>`
      + '<i class="ti ti-copy dv-copy" role="button" tabindex="0" title="Скопировать путь" aria-label="Скопировать путь"></i>'
      + `<span class="dv-tip">${escapeHtml(file)}</span></div>`;
  }

  function bindHeader(root, file) {
    const header = root.querySelector('.dv-h');
    if (!header) return;
    const path = header.querySelector('.dv-path');
    path.addEventListener('mouseenter', () => {
      const cut = [...path.children].some((el) => el.scrollWidth > el.clientWidth);
      header.classList.toggle('dv-cut', cut);
    });
    path.addEventListener('mouseleave', () => header.classList.remove('dv-cut'));

    const icon = header.querySelector('.dv-copy');
    let timer;
    icon.addEventListener('click', async () => {
      const ok = await copyText(file);
      icon.className = `ti ${ok ? 'ti-check' : 'ti-x'} dv-copy`;
      clearTimeout(timer);
      timer = setTimeout(() => { icon.className = 'ti ti-copy dv-copy'; }, 1500);
    });
  }

  function renderRow(row, columns, codeHtml) {
    const numbers = (r) => (columns === 2 ? `<span class="dv-n">${r.oldNo}</span><span class="dv-n">${r.newNo}</span>` : `<span class="dv-n">${r.newNo}</span>`);
    if (row.kind === 'gap') {
      const label = row.hidden > 0 ? `${row.hidden} ${plural(row.hidden, 'строка', 'строки', 'строк')}` : '';
      return `<div class="dv-r dv-gap">${'<span class="dv-n"><i class="ti ti-dots" aria-hidden="true"></i></span>'.repeat(columns)}<span></span><span class="dv-c">${label}</span></div>`;
    }
    const cls = row.type === '+' ? ' dv-add' : row.type === '-' ? ' dv-del' : row.type === 'mark' ? ' dv-mark' : '';
    const mark = columns === 1 ? '' : row.type === '-' ? '−' : row.type === '+' ? '+' : '';
    return `<div class="dv-r${cls}">${numbers(row)}<span class="dv-m">${mark}</span><span class="dv-c">${codeHtml || ' '}</span></div>`;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'absolute';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
      return ok;
    }
  }

  function parseRanges(spec) {
    const set = new Set();
    for (const part of String(spec || '').split(',')) {
      const [from, to] = part.split('-').map((n) => Number(n.trim()));
      if (!from) continue;
      for (let n = from; n <= (to || from); n++) set.add(n);
    }
    return set;
  }

  function plural(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function langFromPath(file) {
    const name = (file || '').split('/').pop().toLowerCase();
    if (name === 'dockerfile') return 'docker';
    return LANG_BY_EXT[name.split('.').pop()];
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  function injectStyles() {
    if (document.getElementById('dv-styles')) return;
    const style = document.createElement('style');
    style.id = 'dv-styles';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderBlocks);
  else renderBlocks();
})();
