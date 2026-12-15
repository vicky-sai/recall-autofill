/* Recall Autofill — read and write every widget kind found by extract.js. */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const D = AF.dom, N = AF.norm, X = AF.extract;

  const asList = v => (Array.isArray(v) ? v : [v]).filter(x => x != null && x !== '');
  const STRICT = { loose: false, numeric: false, fuzzy: 0 };

  // ───────────── reading ─────────────
  function pills(f) {
    const root = f.pillRoot || f.container;
    return [...root.querySelectorAll('[data-automation-id="selectedItem"]')]
      .map(p => (p.getAttribute('title') || D.textOf(p)).trim()).filter(Boolean);
  }

  function comboValue(f) {
    const root = f.container || f.el.parentElement;
    const single = root.querySelector('[class*="single-value" i], [class*="singleValue" i]');
    if (single) return D.textOf(single);
    const multi = [...root.querySelectorAll('[class*="multi-value__label" i], [class*="multiValueLabel" i]')].map(n => D.textOf(n)).filter(Boolean);
    if (multi.length) return multi;
    return (f.el.value || '').trim();
  }

  function dateValue(f) {
    const p = f.parts, v = k => (p[k] && p[k].value || '').trim();
    const m = v('month'), d = v('day'), y = v('year');
    if (!m && !d && !y) return '';
    return [m, d, y].filter(Boolean).join('/');
  }

  function uploadedName(f) {
    const t = D.textOf(f.container, 600);
    const m = t.match(/[\w ()\-.]+\.(pdf|docx?|rtf|txt|odt)\b/i);
    return m ? m[0].trim() : '';
  }

  function read(f) {
    switch (f.kind) {
      case 'text': case 'textarea': return (f.el.value || '').trim();
      case 'select': {
        if (f.el.multiple) return [...f.el.selectedOptions].map(o => o.text.trim()).filter(t => !N.isPlaceholder(t));
        const o = f.el.selectedOptions && f.el.selectedOptions[0];
        if (!o) return '';
        const t = o.text.trim();
        return o.value === '' || N.isPlaceholder(t) ? '' : t;
      }
      case 'radio': { const r = f.inputs.find(i => i.checked); return r ? X.optionLabel(r) : ''; }
      case 'checkbox': return f.el.checked ? 'Yes' : 'No';
      case 'checkboxes': return f.inputs.filter(i => i.checked).map(X.optionLabel);
      case 'listbox': { const t = (D.textOf(f.el) || f.el.value || '').trim(); return N.isPlaceholder(t) ? '' : t; }
      case 'combobox': return comboValue(f);
      case 'multiselect': { const p = pills(f); return p.length ? (p.length === 1 ? p[0] : p) : ''; }
      case 'date': return dateValue(f);
      case 'file': return (f.el.files && f.el.files.length ? f.el.files[0].name : '') || uploadedName(f);
    }
    return '';
  }

  function isEmpty(f) {
    const v = read(f);
    if (f.kind === 'checkbox') return v !== 'Yes';
    return v === '' || v == null || (Array.isArray(v) && !v.length);
  }

  function options(f) {
    if (f.kind === 'select') return [...f.el.options].map(o => o.text.trim()).filter(t => !N.isPlaceholder(t));
    if (f.kind === 'radio' || f.kind === 'checkboxes') return f.inputs.map(X.optionLabel);
    return [];
  }

  // ───────────── dates ─────────────
  function parseDate(v) {
    if (!v) return null;
    if (typeof v === 'object' && v.date) return v.date;
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return { year: m[1], month: m[2].padStart(2, '0'), day: m[3] || '' };
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return { month: m[1].padStart(2, '0'), day: m[2].padStart(2, '0'), year: m[3] };
    if ((m = s.match(/^(\d{1,2})[\/\-. ](\d{4})$/))) return { month: m[1].padStart(2, '0'), year: m[2], day: '' };
    if ((m = s.match(/^(\d{4})$/))) return { year: m[1], month: '', day: '' };
    return null;
  }

  function formatDate(d, el) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const y = d.year || '', m = String(d.month || '').padStart(2, '0'), day = String(d.day || '01').padStart(2, '0');
    if (type === 'date') return y ? `${y}-${d.month ? m : '01'}-${day}` : '';
    if (type === 'month') return y ? `${y}-${d.month ? m : '01'}` : '';
    const hint = ((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-format') || '')).toLowerCase();
    if (!d.month) return y;
    const sep = (hint.match(/(?:mm|dd)([\/\-. ])/) || [])[1] || '/';
    if (/dd.?mm.?yyyy/.test(hint)) return [day, m, y].join(sep);
    if (/mm.?dd.?yyyy/.test(hint)) return [m, day, y].join(sep);
    if (/yyyy.?mm.?dd/.test(hint)) return [y, m, day].join(sep === '/' ? '-' : sep);
    if (/yyyy.?mm/.test(hint)) return [y, m].join(sep === '/' ? '-' : sep);
    if (/mm.?yy(?!yy)/.test(hint)) return [m, y.slice(2)].join(sep);
    return [m, y].join(sep);
  }

  function fits(el, v) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const s = String(v);
    if (type === 'number') {
      const n = N.parseNumber(s);
      if (n == null) return false;
      const step = el.getAttribute('step');
      return step === 'any' || Number.isInteger(n) || (step && !Number.isInteger(Number(step)));
    }
    if (type === 'email') return s.includes('@');
    if (type === 'url') return /^https?:\/\//i.test(s);
    if (type === 'tel') return /\d/.test(s);
    return true;
  }

  // ───────────── writers ─────────────
  function fillText(f, value, opt) {
    const el = f.el;
    let v;
    if (value && typeof value === 'object' && !Array.isArray(value) && value.date) v = formatDate(value.date, el);
    else if (Array.isArray(value)) v = opt.multi ? value.join(', ') : (value.find(x => fits(el, x)) || value[0]);
    else v = value;
    if (v == null || v === '') return { ok: false, reason: 'no value' };
    v = String(v);
    const type = (el.getAttribute('type') || '').toLowerCase();
    if ((type === 'date' || type === 'month') && !/^\d{4}-\d{2}/.test(v)) { const d = parseDate(v); if (d) v = formatDate(d, el); }
    if (type === 'number') {
      let n = N.parseNumber(v);
      if (n == null) return { ok: false, reason: 'not a number' };
      if (!fits(el, n)) n = Math.floor(n);
      v = String(n);
    }
    if (el.maxLength > 0 && v.length > el.maxLength) v = v.slice(0, el.maxLength);
    D.setValue(el, v);
    D.blur(el);
    return { ok: true, display: v };
  }

  function fillSelect(f, value) {
    const el = f.el, opts = [...el.options], texts = opts.map(o => o.text);
    if (el.multiple) {
      const picked = [];
      for (const v of asList(value)) { const i = N.pickOption([v], texts); if (i >= 0) { opts[i].selected = true; picked.push(texts[i]); } }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return picked.length ? { ok: true, display: picked.join(', ') } : { ok: false, reason: 'no matching option', options: texts };
    }
    let i = N.pickOption(asList(value), texts);
    if (i < 0) i = N.pickOption(asList(value), opts.map(o => o.value), STRICT);
    if (i < 0) return { ok: false, reason: 'no matching option', options: texts.filter(t => !N.isPlaceholder(t)).slice(0, 40) };
    D.setValue(el, opts[i].value);
    D.blur(el);
    return { ok: true, display: texts[i].trim() };
  }

  function clickInput(inp) {
    const l = D.labelOf(inp);
    if (!D.isVisible(inp) && l) l.click(); else inp.click();
    if (inp.type === 'radio' && !inp.checked) { inp.checked = true; inp.dispatchEvent(new Event('change', { bubbles: true })); }
  }

  function fillRadio(f, value) {
    const labels = f.inputs.map(X.optionLabel);
    let i = N.pickOption(asList(value), labels);
    if (i < 0) i = N.pickOption(asList(value), f.inputs.map(r => r.value), STRICT);
    if (i < 0) return { ok: false, reason: 'no matching option', options: labels };
    if (!f.inputs[i].checked) clickInput(f.inputs[i]);
    return { ok: f.inputs[i].checked, display: labels[i] };
  }

  function fillCheckbox(f, value) {
    const v = asList(value)[0];
    let want = null;
    if (N.isYes(v)) want = true;
    else if (N.isNo(v)) want = false;
    else if (N.pickOption([v], [X.optionLabel(f.el)]) === 0) want = true;
    if (want === null) return { ok: false, reason: 'answer is not yes/no' };
    if (f.el.checked !== want) clickInput(f.el);
    return { ok: f.el.checked === want, display: want ? 'Yes' : 'No' };
  }

  function fillCheckboxes(f, value) {
    const labels = f.inputs.map(X.optionLabel), want = [];
    for (const v of asList(value)) { const i = N.pickOption([v], labels); if (i >= 0 && !want.includes(i)) want.push(i); }
    if (!want.length) return { ok: false, reason: 'no matching option', options: labels };
    for (const i of want) if (!f.inputs[i].checked) clickInput(f.inputs[i]);
    return { ok: true, display: want.map(i => labels[i]).join(', ') };
  }

  // Workday-style button → floating listbox
  function openListFor(trigger) {
    const id = trigger.getAttribute('aria-controls') || trigger.getAttribute('aria-owns');
    if (id) { const l = document.getElementById(id); if (l && D.isVisible(l) && optionEls(l).length) return l; }
    const lists = [...document.querySelectorAll('[role="listbox"]')].filter(l => D.isVisible(l) && !l.contains(trigger) && optionEls(l).length);
    return lists[lists.length - 1] || null;
  }
  function optionEls(list) { return [...list.querySelectorAll('[role="option"]')].filter(D.isVisible); }
  function clickTarget(opt) { return opt.querySelector('[data-automation-id="promptOption"]') || opt; }

  async function fillListbox(f, value) {
    const btn = f.el, cands = asList(value);
    D.scrollTo(btn);
    D.realClick(btn);
    let list = await D.waitFor(() => openListFor(btn), 1500);
    if (!list) { D.key(btn, 'ArrowDown'); list = await D.waitFor(() => openListFor(btn), 1000); }
    if (!list) return { ok: false, reason: 'dropdown did not open' };
    let opts = optionEls(list), texts = opts.map(o => D.textOf(o));
    let i = N.pickOption(cands, texts);
    // long / virtualised lists: scroll to render more options
    for (let k = 0; i < 0 && k < 20 && list.scrollHeight > list.clientHeight + 4; k++) {
      const before = list.scrollTop;
      list.scrollTop += Math.max(list.clientHeight - 20, 40);
      await D.sleep(80);
      if (list.scrollTop === before) break;
      opts = optionEls(list); texts = opts.map(o => D.textOf(o));
      i = N.pickOption(cands, texts);
    }
    if (i < 0) {
      D.key(document.activeElement || btn, 'Escape');
      if (openListFor(btn)) D.realClick(btn);
      return { ok: false, reason: 'no matching option', options: texts.slice(0, 40) };
    }
    try { opts[i].scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    D.realClick(clickTarget(opts[i]));
    await D.waitFor(() => !list.isConnected || !D.isVisible(list) || read(f), 1000);
    return { ok: true, display: texts[i] };
  }

  // ARIA combobox (react-select, etc.)
  function comboList(input) {
    const id = input.getAttribute('aria-controls') || input.getAttribute('aria-owns');
    if (id) { const l = document.getElementById(id); if (l && D.isVisible(l)) return l; }
    const lists = [...document.querySelectorAll('[role="listbox"]')].filter(D.isVisible);
    return lists[lists.length - 1] || null;
  }

  async function comboPick(f, cands) {
    const input = f.el;
    let sawList = false;
    for (const term of [...new Set(cands)].slice(0, 4)) {
      D.scrollTo(input);
      input.focus();
      D.setValue(input, String(term), { noChange: true });
      const list = await D.waitFor(() => { const l = comboList(input); return l && optionEls(l).length ? l : null; }, 1500);
      if (!list) continue;
      sawList = true;
      await D.sleep(150);
      const opts = optionEls(list), texts = opts.map(o => D.textOf(o));
      const i = N.pickOption(cands, texts);
      if (i >= 0) { D.realClick(opts[i]); await D.sleep(200); return texts[i]; }
    }
    if (!sawList && input.getAttribute('aria-autocomplete')) {
      // plain autocomplete text box with no suggestions: keep the typed text
      D.setValue(input, String(cands[0]));
      D.blur(input);
      return String(cands[0]);
    }
    D.setValue(input, '', { noChange: true });
    D.key(input, 'Escape');
    return null;
  }

  async function fillCombobox(f, value, opt) {
    const cands = asList(value).map(String);
    if (opt.multi) {
      const got = [];
      for (const v of cands.slice(0, opt.max || 50)) { const r = await comboPick(f, [v]); if (r) got.push(r); }
      return got.length ? { ok: true, display: got.join(', ') } : { ok: false, reason: 'no matching option' };
    }
    const r = await comboPick(f, cands);
    return r ? { ok: true, display: r } : { ok: false, reason: 'no matching option' };
  }

  // Workday search prompt (type → Enter → pick from results → pill appears)
  function promptOptions() {
    const out = [];
    const scopes = [...document.querySelectorAll('[data-automation-id="activeListContainer"], [role="listbox"]')].filter(D.isVisible);
    for (const s of scopes) {
      for (const o of s.querySelectorAll('[role="option"], [data-automation-id="promptOption"]')) {
        if (!D.isVisible(o)) continue;
        const top = o.closest('[role="option"]') || o;
        if (!out.includes(top)) out.push(top);
      }
    }
    return out;
  }

  function noResults() {
    return [...document.querySelectorAll('[data-automation-id="activeListContainer"], [role="listbox"]')]
      .some(s => D.isVisible(s) && /\b(no items|no results|no matches|nothing found)\b/i.test(D.textOf(s, 80)));
  }

  function closePrompt(input) {
    D.key(input, 'Escape');
    if (input.value) D.setValue(input, '', { noChange: true });
  }

  async function promptPick(f, terms, cands) {
    const input = f.el;
    for (const term of [...new Set(terms)].slice(0, 4)) {
      D.scrollTo(input);
      input.focus();
      D.realClick(input);
      D.setValue(input, String(term), { noChange: true });
      D.key(input, 'Enter');
      // results arrive asynchronously; stop early on "No Items."
      let opts = await D.waitFor(() => { const o = promptOptions(); return o.length ? o : (noResults() ? 'none' : null); }, 3000);
      if (!opts || opts === 'none') { closePrompt(input); continue; }
      await D.sleep(250);
      for (let level = 0; level < 3; level++) {
        opts = promptOptions();
        const texts = opts.map(o => D.textOf(o));
        const i = N.pickOption(cands, texts);
        if (i < 0) break;
        const before = pills(f).length;
        D.realClick(clickTarget(opts[i]));
        if (await D.waitFor(() => pills(f).length > before, 1200)) { closePrompt(input); return texts[i]; }
        await D.sleep(300); // a category opened a sub-list; match again inside it
      }
      closePrompt(input);
    }
    return null;
  }

  async function fillMulti(f, value, opt) {
    const vals = asList(value).map(String);
    const have = new Set(pills(f).map(N.clean));
    if (opt.multi) {
      const added = [], max = opt.max || 50, deadline = Date.now() + 45000;
      for (const v of vals) {
        if (added.length >= max || have.size >= max || Date.now() > deadline) break;
        if (have.has(N.clean(v))) continue;
        const r = await promptPick(f, [v], [v]);
        if (r) { added.push(r); have.add(N.clean(r)); }
      }
      const now = pills(f);
      return now.length ? { ok: true, display: now.join(', ') } : { ok: false, reason: 'no matching option' };
    }
    if (have.size) return { ok: true, display: pills(f).join(', ') };
    const r = await promptPick(f, vals, vals);
    return r ? { ok: true, display: r } : { ok: false, reason: 'no matching option' };
  }

  async function fillDate(f, value) {
    const d = parseDate(Array.isArray(value) ? value[0] : value);
    if (!d) return { ok: false, reason: 'not a date' };
    const P = f.parts;
    let did = false, last = null;
    for (const [k, inp] of [['month', P.month], ['day', P.day], ['year', P.year]]) {
      if (!inp) continue;
      let v = k === 'year' ? d.year : k === 'month' ? d.month : (d.day || '01');
      if (!v) continue;
      if (k !== 'year') v = String(v).padStart(2, '0');
      const disp = inp.parentElement && inp.parentElement.querySelector('[data-automation-id$="-display"]');
      if (disp) D.realClick(disp);
      D.setValue(inp, v);
      did = true; last = inp;
    }
    if (last) D.blur(last);
    return did ? { ok: true, display: [d.month, d.year].filter(Boolean).join('/') } : { ok: false, reason: 'no date parts' };
  }

  function fillFile(f, resume) {
    if (!resume || !resume.data) return { ok: false, reason: 'no resume stored' };
    const bin = atob(resume.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], resume.name || 'resume.pdf', { type: resume.type || 'application/pdf', lastModified: resume.updatedAt || 0 });
    const dt = new DataTransfer();
    dt.items.add(file);
    f.el.files = dt.files;
    f.el.dispatchEvent(new Event('input', { bubbles: true }));
    f.el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, display: file.name };
  }

  async function fill(f, value, opt) {
    const o = opt || {};
    if (!f.el.isConnected) return { ok: false, reason: 'gone' };
    try {
      switch (f.kind) {
        case 'text': case 'textarea': return fillText(f, value, o);
        case 'select': return fillSelect(f, value);
        case 'radio': return fillRadio(f, value);
        case 'checkbox': return fillCheckbox(f, value);
        case 'checkboxes': return fillCheckboxes(f, value);
        case 'listbox': return await fillListbox(f, value);
        case 'combobox': return await fillCombobox(f, value, o);
        case 'multiselect': return await fillMulti(f, value, o);
        case 'date': return await fillDate(f, value);
        case 'file': return fillFile(f, value);
      }
    } catch (e) {
      return { ok: false, reason: String((e && e.message) || e) };
    }
    return { ok: false, reason: 'unsupported field' };
  }

  AF.fill = { fill, read, isEmpty, options, parseDate, formatDate };
})(typeof globalThis !== 'undefined' ? globalThis : self);
