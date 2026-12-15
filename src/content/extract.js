/*
 * Recall Autofill — finds every question on the page and works out its text,
 * its widget type, and which repeating block (Work Experience 2, Education 1…) it sits in.
 *
 * Field kinds: text, textarea, select, radio, checkbox, checkboxes, listbox (Workday-style
 * button dropdown), combobox (react-select & co.), multiselect (Workday search prompt),
 * date (Workday split month/year), file.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const D = AF.dom;

  const TEXT_TYPES = new Set(['', 'text', 'email', 'tel', 'url', 'number', 'date', 'month', 'week', 'datetime-local']);
  const CONTROL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]), select, textarea, button[aria-haspopup="listbox"]';

  let seq = 0;
  const ids = new WeakMap();
  const fid = el => { let v = ids.get(el); if (!v) { v = 'f' + (++seq); ids.set(el, v); } return v; };

  function tidy(t) {
    let s = String(t || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/\(\s*(required|optional)\s*\)/ig, ' ');
    for (let i = 0; i < 3; i++) s = s.replace(/\s*(\*|select one|required)\s*$/i, '').trim();
    return s.replace(/\s*\*\s*/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function textByIds(list, self) {
    return list.split(/\s+/).map(id => id && document.getElementById(id))
      .filter(n => n && n !== self).map(n => D.textOf(n)).filter(Boolean).join(' ');
  }

  /** Nearest label-ish text inside a small ancestor that holds only this one control. */
  function containerLabel(el, maxUp) {
    let a = el.parentElement;
    for (let i = 0; a && i < (maxUp || 4); i++, a = a.parentElement) {
      if (a === document.body || a.tagName === 'FORM') break;
      const controls = a.querySelectorAll(CONTROL);
      if (controls.length > 1 && [...controls].some(c => c !== el && c.type !== 'hidden' && !el.contains(c))) {
        // more than one question in here → stop climbing
        const allSameGroup = el.type === 'radio' || el.type === 'checkbox';
        if (!allSameGroup) break;
      }
      const l = a.querySelector('label, legend, [data-automation-id*="label" i], [class*="label" i]:not(input):not(select)');
      if (l && !l.contains(el)) { const t = D.textOf(l); if (t) return t; }
    }
    return '';
  }

  // Instructions and validation messages that sit between a question and its options, never the question itself.
  const NOT_A_QUESTION = /^(error\b.*|(this (field|question) is )?required\.?|\(?\s*(please\s+)?(click|select|check|tick|choose|mark)\s+(all|any|as many as)\s+(that|which)?\s*(you\s+)?apply\s*\)?[.!:]?|(please\s+)?(select|choose)\s+(one|an option)[.!:]?)$/i;
  const questionish = t => t.length > 1 && !NOT_A_QUESTION.test(t);

  /** Text that sits right before the control (stops if it runs into another control). */
  function precedingText(el) {
    let cur = el;
    for (let level = 0; cur && level < 4; level++) {
      let sib = cur.previousSibling, hops = 0;
      while (sib && hops < 4) {
        if (sib.nodeType === 3) {
          const t = sib.textContent.replace(/\s+/g, ' ').trim();
          if (questionish(t)) return t;
        } else if (sib.nodeType === 1) {
          if (sib.matches(CONTROL) || sib.querySelector(CONTROL)) return '';
          if (!sib.matches('script,style,br,hr')) { const t = D.textOf(sib, 300); if (questionish(t)) return t; }
        }
        sib = sib.previousSibling; hops++;
      }
      cur = cur.parentElement;
      if (!cur || cur === document.body || cur.tagName === 'FORM') break;
    }
    return '';
  }

  function rawLabel(el) {
    let t = '';
    const lb = el.getAttribute('aria-labelledby');
    if (lb) t = textByIds(lb, el);
    if (!t && el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) t = D.textOf(l);
    }
    if (!t) { const l = el.closest('label'); if (l) t = D.textOf(l); }
    if (!t) {
      const ff = el.closest('[data-automation-id^="formField"]');
      if (ff) { const l = ff.querySelector('label, legend'); if (l) t = D.textOf(l); }
    }
    if (!t) t = containerLabel(el);
    if (!t) t = el.getAttribute('aria-label') || '';
    if (!t) t = precedingText(el);
    if (!t) t = el.getAttribute('placeholder') || el.getAttribute('title') || '';
    if (!t) t = AF.norm.cleanAttr(el.getAttribute('name') || el.id || '');
    return t;
  }

  function optionLabel(input) {
    const l = D.labelOf(input);
    if (l) { const t = D.textOf(l); if (t) return t; }
    const al = input.getAttribute('aria-label');
    if (al) return al;
    const lb = input.getAttribute('aria-labelledby');
    if (lb) { const t = textByIds(lb, input); if (t) return t; }
    let n = input.nextSibling;
    while (n && n.nodeType === 3 && !n.textContent.trim()) n = n.nextSibling;
    if (n) { const t = D.textOf(n, 120); if (t) return t; }
    return input.value || '';
  }

  function commonAncestor(els) {
    let a = els[0].parentElement;
    while (a && !els.every(e => a.contains(e))) a = a.parentElement;
    return a || document.body;
  }

  /**
   * True when `box` also holds other questions' controls, i.e. it is a form section
   * ("Position Specific Questions") rather than this one question. One free-text box
   * among the options ("Other — please specify") still counts as part of the question.
   */
  function holdsOtherQuestions(box, inputs) {
    const near = commonAncestor(inputs);
    let extra = 0;
    for (const c of box.querySelectorAll(CONTROL)) {
      if (inputs.includes(c) || c.type === 'hidden') continue;
      if (!near.contains(c) || c.matches('select, button, input[type=radio], input[type=checkbox]') || ++extra > 1) return true;
    }
    return false;
  }

  /** The element holding just this radio / checkbox group: its own fieldset or (radio)group if it has one, else the options' common ancestor. */
  function groupBox(inputs) {
    for (let a = inputs[0].parentElement; a && a !== document.body; a = a.parentElement) {
      if (!inputs.every(i => a.contains(i))) continue;
      if (holdsOtherQuestions(a, inputs)) break;
      if (a.matches('fieldset, [role="radiogroup"], [role="group"]')) return a;
    }
    return commonAncestor(inputs);
  }

  /** Question for a radio / checkbox group. */
  function groupQuestion(inputs, container) {
    const first = inputs[0];
    // A legend or group name titles this question only if nothing else lives in that group;
    // a fieldset wrapping a whole section would otherwise name every question in it.
    const fs = first.closest('fieldset');
    if (fs && inputs.every(i => fs.contains(i)) && !holdsOtherQuestions(fs, inputs)) {
      const lg = fs.querySelector('legend');
      if (lg) { const t = D.textOf(lg); if (t) return t; }
    }
    const rg = first.closest('[role="radiogroup"], [role="group"]');
    if (rg && inputs.every(i => rg.contains(i)) && !holdsOtherQuestions(rg, inputs)) {
      const lb = rg.getAttribute('aria-labelledby');
      const t = (lb && textByIds(lb, rg)) || rg.getAttribute('aria-label');
      if (t) return t;
    }
    // Text inside the container that isn't one of the option labels.
    const c = container.cloneNode(true);
    const optLabels = new Set(inputs.map(i => D.labelOf(i)).filter(Boolean));
    const strip = (orig, copy) => {
      // walk both trees in parallel and drop option labels / inputs from the copy
      const o = [...orig.children], k = [...copy.children];
      for (let i = 0; i < o.length; i++) {
        if (optLabels.has(o[i]) || inputs.includes(o[i])) k[i].remove();
        else strip(o[i], k[i]);
      }
    };
    strip(container, c);
    const own = D.textOf(c, 400);
    if (own && own.length < 300 && questionish(own)) return own;
    return precedingText(container) || '';
  }

  // ───────── repeating blocks ─────────
  const SEC_NUM = [
    ['experience', /^(work experience|professional experience|employment( history)?|experience|job|position|employer)\s*(\d+)$/],
    ['education', /^(education|academic|qualification)s?\s*(\d+)$/],
    ['language', /^languages?\s*(\d+)$/],
    ['website', /^(websites?|links?|urls?)\s*(\d+)$/],
    ['certification', /^certifications?\s*(\d+)$/],
  ];
  const SEC_PLAIN = [
    ['experience', /^(work experience|professional experience|employment( history)?|experience)$/],
    ['education', /^(education|educational (background|qualifications?)|academic (background|details|qualifications?))$/],
  ];

  function classify(text) {
    const t = AF.norm.clean(text);
    if (!t || t.length > 60) return null;
    for (const [type, re] of SEC_NUM) { const m = t.match(re); if (m) return { type, index: Math.max(0, parseInt(m[m.length - 1], 10) - 1), label: t }; }
    for (const [type, re] of SEC_PLAIN) if (re.test(t)) return { type, index: 0, label: t };
    return null;
  }

  function sectionFor(node) {
    for (let a = node.parentElement, d = 0; a && d < 12; a = a.parentElement, d++) {
      if (a === document.body || a === document.documentElement) break;
      const lb = a.getAttribute('aria-labelledby');
      if (lb && /^(group|region)$/.test(a.getAttribute('role') || '')) {
        const s = classify(textByIds(lb, a));
        if (s) return s;
      }
      const h = a.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"],legend');
      if (!h || h.contains(node)) continue;
      const firstControl = a.querySelector(CONTROL);
      // the heading must come before every control in this block (i.e. it's the block's title)
      if (firstControl && (h.compareDocumentPosition(firstControl) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
      // …and must not be the title of a sibling sub-block that doesn't hold this field
      let branch = h;
      while (branch.parentElement && branch.parentElement !== a) branch = branch.parentElement;
      if (branch !== h && !branch.contains(node) && (branch.querySelector(CONTROL) || branch.querySelector('[role="group"], button'))) continue;
      const s = classify(D.textOf(h, 80));
      if (s) return s;
    }
    return null;
  }

  function isRequired(el, container, raw) {
    if (el.required || el.getAttribute('aria-required') === 'true') return true;
    if (container && container !== el && container.querySelector && container.querySelector('[aria-required="true"], [required]')) return true;
    return /\*/.test(raw || '');
  }

  function make(kind, el, extra) {
    const f = Object.assign({ id: fid(el), kind, el, container: el }, extra || {});
    const raw = f.rawQuestion != null ? f.rawQuestion : rawLabel(el);
    f.rawQuestion = raw;
    f.question = tidy(raw);
    f.required = isRequired(el, f.container, raw);
    f.section = sectionFor(f.container || el);
    return f;
  }

  const visibleish = el => D.isVisible(el) || (D.labelOf(el) && D.isVisible(D.labelOf(el)));

  function scan(root) {
    root = root || document;
    const out = [];
    const used = new Set();
    const own = document.getElementById('af-root');
    const ok = el => !used.has(el) && !(own && own.contains(el)) && !el.closest('[data-af-ignore]') && !el.disabled;

    // A. Workday search prompts (single or multi select with search box)
    for (const input of root.querySelectorAll('input[data-automation-id="searchBox"], [data-automation-id="multiSelectContainer"] input:not([type=hidden])')) {
      if (!ok(input) || !D.isVisible(input)) continue;
      const container = input.closest('[data-automation-id="multiSelectContainer"]') || input.closest('[data-automation-id^="formField"]') || input.parentElement;
      const pillRoot = input.closest('[data-automation-id^="formField"]') || container.parentElement || container;
      container.querySelectorAll('input, button').forEach(e => used.add(e));
      used.add(input);
      out.push(make('multiselect', input, { container, pillRoot }));
    }

    // B. Workday split date inputs
    const dateGroups = new Map();
    for (const inp of root.querySelectorAll('input[data-automation-id^="dateSection"]')) {
      if (!ok(inp)) continue;
      const w = inp.closest('[data-automation-id="dateInputWrapper"]') || inp.closest('[data-automation-id^="formField"]') || inp.parentElement.parentElement;
      if (!dateGroups.has(w)) dateGroups.set(w, []);
      dateGroups.get(w).push(inp);
    }
    for (const [w, parts] of dateGroups) {
      parts.forEach(p => used.add(p));
      if (!D.isVisible(w)) continue;
      const pick = n => parts.find(p => (p.getAttribute('data-automation-id') || '').toLowerCase().includes(n));
      out.push(make('date', parts[0], { container: w, parts: { month: pick('month'), day: pick('day'), year: pick('year') } }));
    }

    // C. Button dropdowns (Workday "Select One")
    for (const btn of root.querySelectorAll('button[aria-haspopup="listbox"], [role="button"][aria-haspopup="listbox"]')) {
      if (!ok(btn) || !D.isVisible(btn)) continue;
      used.add(btn);
      out.push(make('listbox', btn));
    }

    // D. ARIA comboboxes (react-select, downshift, headless UI…)
    for (const inp of root.querySelectorAll('input[role="combobox"], [role="combobox"] input:not([type=hidden])')) {
      if (!ok(inp) || !D.isVisible(inp)) continue;
      used.add(inp);
      const container = inp.closest('[class*="control" i]') || inp.closest('[role="combobox"]') || inp.parentElement;
      out.push(make('combobox', inp, { container }));
    }

    // E. Native selects (including ones hidden behind select2 / chosen)
    for (const s of root.querySelectorAll('select')) {
      if (!ok(s)) continue;
      const proxy = s.nextElementSibling;
      const proxied = proxy && D.isVisible(proxy) && /select2|chosen|selectize|choices/i.test(proxy.className || '');
      if (!D.isVisible(s) && !proxied) continue;
      used.add(s);
      out.push(make('select', s, { container: proxied ? proxy : s }));
    }

    // F. Radio groups
    const radioGroups = new Map();
    for (const r of root.querySelectorAll('input[type="radio"]')) {
      if (!ok(r)) continue;
      const k = r.name ? 'n:' + (r.form ? fid(r.form) : '') + ':' + r.name : 'c:' + fid(r.closest('fieldset, [role="radiogroup"]') || r.parentElement);
      if (!radioGroups.has(k)) radioGroups.set(k, []);
      radioGroups.get(k).push(r);
    }
    for (const inputs of radioGroups.values()) {
      inputs.forEach(i => used.add(i));
      if (!inputs.some(visibleish)) continue;
      const container = groupBox(inputs);
      out.push(make('radio', inputs[0], { inputs, container, rawQuestion: groupQuestion(inputs, container) }));
    }

    // G. Checkboxes: groups (same name or same fieldset w/ legend) vs single
    const boxes = [...root.querySelectorAll('input[type="checkbox"]')].filter(c => ok(c) && visibleish(c));
    const byGroup = new Map();
    for (const c of boxes) {
      const fs = c.closest('fieldset');
      const k = c.name && boxes.filter(b => b.name === c.name).length > 1 ? 'n:' + c.name
        : fs && fs.querySelector('legend') && fs.querySelectorAll('input[type="checkbox"]').length > 1 ? 'f:' + fid(fs) : 's:' + fid(c);
      if (!byGroup.has(k)) byGroup.set(k, []);
      byGroup.get(k).push(c);
    }
    for (const inputs of byGroup.values()) {
      inputs.forEach(i => used.add(i));
      if (inputs.length === 1) {
        const c = inputs[0];
        let q = optionLabel(c);
        // "[ ] Yes" / "[ ] I agree" → the real question is the text before it
        if (!q || /^(yes|no|i agree|agree|i accept|accept|i confirm|confirm|ok)\.?$/i.test(q.trim())) {
          const before = groupQuestion([c], commonAncestor([c]).parentElement || c.parentElement);
          q = [before, q].filter(Boolean).join(' — ');
        }
        out.push(make('checkbox', c, { container: D.labelOf(c) && D.labelOf(c).contains(c) ? D.labelOf(c) : c, rawQuestion: q || rawLabel(c) }));
      } else {
        const container = groupBox(inputs);
        out.push(make('checkboxes', inputs[0], { inputs, container, rawQuestion: groupQuestion(inputs, container) }));
      }
    }

    // H. Text inputs & textareas
    for (const el of root.querySelectorAll('input, textarea')) {
      if (!ok(el)) continue;
      if (el.tagName === 'INPUT') {
        const t = (el.getAttribute('type') || '').toLowerCase();
        if (!TEXT_TYPES.has(t) || el.readOnly) continue;
        if (/captcha|otp|one-time/i.test((el.name || '') + (el.id || '') + (el.autocomplete || ''))) continue;
      }
      if (!D.isVisible(el) || el.closest('[role="listbox"]')) continue;
      used.add(el);
      out.push(make(el.tagName === 'TEXTAREA' ? 'textarea' : 'text', el));
    }

    // I. File inputs (usually visually hidden behind a drop zone)
    for (const el of root.querySelectorAll('input[type="file"]')) {
      if (!ok(el)) continue;
      used.add(el);
      let container = el.parentElement || el;
      for (let i = 0; i < 4 && container.parentElement && D.textOf(container, 200).length < 12; i++) container = container.parentElement;
      const own = rawLabel(el), around = D.textOf(container, 200);
      out.push(make('file', el, { container, rawQuestion: around.includes(own) ? around : [own, around].filter(Boolean).join(' ') }));
    }

    out.sort((a, b) => (a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return out;
  }

  AF.extract = { scan, optionLabel, tidy, sectionFor, fid };
})(typeof globalThis !== 'undefined' ? globalThis : self);
