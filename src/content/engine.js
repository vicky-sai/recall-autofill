/*
 * Recall Autofill — the engine.
 *
 * Answer resolution order (deterministic):
 *   1. memory, exact question match   — what YOU answered last time wins
 *   2. profile rule                   — e.g. "First Name" → profile.personal.firstName
 *   3. memory, fuzzy match ≥ threshold (not inside Work Experience / Education blocks)
 *
 * Learning: the engine only learns from fields you actually touched (trusted browser events),
 * never from its own writes. If your answer equals what the profile would give, nothing is
 * stored; if the profile had a blank slot for it, the profile is filled instead.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const N = AF.norm, D = AF.dom, F = AF.fill, X = AF.extract, S = AF.store, R = AF.rules;

  const GENERIC = new Set(['', 'search', 'from', 'to', 'date', 'month', 'year', 'day', 'start date', 'end date',
    'other', 'comment', 'url', 'link', 'value', 'answer', 'type here', 'input']);
  const HL = ['af-hl-profile', 'af-hl-memory', 'af-hl-fuzzy', 'af-hl-unknown', 'af-hl-nomatch', 'af-hl-learned'];

  const isBlank = R.isBlank;
  const ser = v => (typeof v === 'string' ? v : JSON.stringify(v == null ? '' : v));
  const fmt = v => (v && typeof v === 'object' && !Array.isArray(v) && v.date ? [v.date.month, v.date.day, v.date.year].filter(Boolean).join('/')
    : Array.isArray(v) ? v.join(', ') : String(v == null ? '' : v));

  const E = AF.engine = {
    ctx: { companyTokens: [] },
    fields: [],
    results: new Map(),  // field id → { status, source, rule, score, value, reason, options }
    last: new Map(),     // field id → last seen value (serialised)
    touched: new Map(),  // field id → { at }
    handled: new Set(),  // field ids auto-fill already tried
    shared: new Set(),   // memory keys more than one field on this page maps to
    busy: false,
  };

  const sectioned = f => !!(f.section && R.REPEATING.has(f.section.type));

  E.keyFor = function (f) {
    const sig = N.signature(f.question, E.ctx.companyTokens);
    if (sectioned(f)) return sig ? `§${f.section.type}${f.section.index} ${sig}` : null;
    if (!sig || GENERIC.has(sig)) return null;
    return sig;
  };

  /**
   * "previously worked COMPANY" matches "previously worked wells fargo": the employer's name in a
   * remembered question stands for any 1–3 words in the same spot (works in both directions).
   */
  function companyWildcard(a, b) {
    const one = (p, q) => {
      const i = p.indexOf('COMPANY');
      if (i < 0 || p.indexOf('COMPANY', i + 1) >= 0) return false;
      const pre = p.slice(0, i), post = p.slice(i + 1), mid = q.length - pre.length - post.length;
      if (mid < 1 || mid > 3 || pre.length + post.length < 2) return false; // need real context around it
      return pre.every((t, k) => q[k] === t) && post.every((t, k) => q[q.length - post.length + k] === t);
    };
    return one(a, b) || one(b, a);
  }

  E.fuzzy = function (key) {
    const toks = key.split(' ');
    const th = Number(S.settings.fuzzyThreshold) || 0.8;
    let best = null;
    for (const k of Object.keys(S.answers).sort()) {
      if (k.startsWith('§') || k === key) continue;
      const e = S.answers[k];
      if (!e || isBlank(e.a)) continue;
      const kt = k.split(' ');
      const s = companyWildcard(kt, toks) ? 0.95 : N.similarity(toks, kt);
      if (s < th) continue;
      const better = !best || s > best.score ||
        (s === best.score && ((e.hits || 0) > (best.entry.hits || 0) ||
          ((e.hits || 0) === (best.entry.hits || 0) && (e.updated || 0) > (best.entry.updated || 0))));
      if (better) best = { key: k, entry: e, score: s };
    }
    return best;
  };

  /** Explain how a field would be answered, without touching the page. */
  E.resolve = function (f) {
    const key = E.keyFor(f);
    // several questions here read the same to Recall: one remembered answer would land in all of them
    const shared = !!key && E.shared.has(key);
    const r = R.evaluate(f, S.profile, E.ctx);
    // a few answers are computed from your history and must not be overridden by another company's answer
    if (r && r.rule.overMemory && !isBlank(r.value)) return { value: r.value, source: 'profile', rule: r.rule.id, multi: !!r.rule.multi };
    const mem = key && !shared && S.answers[key];
    if (mem && !isBlank(mem.a)) return { value: mem.a, source: 'memory', key, multi: Array.isArray(mem.a) };
    if (r && (r.rule.skip || (r.rule.skipIfBlank && isBlank(r.value)))) return { value: null, source: 'skip', rule: r.rule.id };
    if (r && !isBlank(r.value)) return { value: r.value, source: 'profile', rule: r.rule.id, multi: !!r.rule.multi };
    if (!sectioned(f) && key && !shared) {
      const fz = E.fuzzy(key);
      if (fz) return { value: fz.entry.a, source: 'fuzzy', key: fz.key, score: fz.score, multi: Array.isArray(fz.entry.a) };
    }
    return { value: null, source: null, rule: r && r.rule.id, key, shared };
  };

  // ───────────── highlighting ─────────────
  function hlTarget(f) {
    if (f.kind === 'checkbox') return D.labelOf(f.el) || f.el;
    if (['radio', 'checkboxes', 'multiselect', 'date'].includes(f.kind)) {
      const c = f.container;
      if (c && c !== document.body && c.querySelectorAll('input, select, textarea, button').length <= 12) return c;
      return D.labelOf(f.el) || f.el;
    }
    return f.el;
  }
  E.mark = function (f, status) {
    const t = hlTarget(f);
    if (!t || !t.classList) return;
    t.classList.remove(...HL);
    if (status && S.settings.highlight !== false) t.classList.add('af-hl-' + status);
  };

  // ───────────── scanning ─────────────
  E.rescan = function () {
    const lost = E.fields.filter(f => !f.el.isConnected && E.touched.has(f.id)).map(f => ({ key: E.keyFor(f), last: E.last.get(f.id) }));
    const fields = X.scan();
    E.ctx.hasPhoneCode = fields.some(f => R.isPhoneCodeQuestion(f.question));
    const perKey = new Map();
    for (const f of fields) { const k = E.keyFor(f); if (k) perKey.set(k, (perKey.get(k) || 0) + 1); }
    E.shared = new Set([...perKey].filter(([, n]) => n > 1).map(([k]) => k));
    for (const f of fields) {
      if (E.last.has(f.id)) continue;
      const k = lost.length ? E.keyFor(f) : null;
      const m = k && lost.find(l => l.key === k);
      if (m) { E.last.set(f.id, m.last); E.touched.set(f.id, { at: Date.now() }); } // widget re-rendered under us
      else E.last.set(f.id, ser(F.read(f)));
    }
    E.fields = fields;
    return fields;
  };

  E.baseline = function () { for (const f of E.fields) if (f.el.isConnected) E.last.set(f.id, ser(F.read(f))); };

  // ───────────── Workday: make room for every job / degree / language ─────────────
  function addButton(root) {
    return [...root.querySelectorAll('button, [role="button"]')].find(b => D.isVisible(b) &&
      (b.getAttribute('data-automation-id') === 'add-button' || /^add( another)?\b/i.test(D.textOf(b) || b.getAttribute('aria-label') || '')));
  }
  const SPECS = [
    { head: /^(work experience|employment history|professional experience)$/, group: /^(work experience|employment|experience)\s*\d+$/, want: p => (p.experience || []).length },
    { head: /^education$/, group: /^education\s*\d+$/, want: p => (p.education || []).length },
    { head: /^languages?$/, group: /^languages?\s*\d+$/, want: p => (p.languages || []).length },
    { head: /^websites?$/, group: /^websites?\s*\d+$/, want: p => AF.profileUtil.websites(p).length },
  ];
  const HEADS = 'h2,h3,h4,h5,[role="heading"]';
  function findSection(spec) {
    for (const h of document.querySelectorAll(HEADS)) {
      if (!spec.head.test(N.clean(D.textOf(h, 60)))) continue;
      let a = h.parentElement;
      for (let i = 0; a && i < 6; i++, a = a.parentElement) {
        const others = [...a.querySelectorAll(HEADS)].some(x => x !== h && SPECS.some(s => s !== spec && s.head.test(N.clean(D.textOf(x, 60)))));
        if (others) break; // climbed into a wrapper holding another section
        if (addButton(a)) return a;
      }
    }
    return null;
  }
  const countGroups = (root, re) => [...root.querySelectorAll('h3,h4,h5,h6,[role="heading"]')].filter(h => re.test(N.clean(D.textOf(h, 60)))).length;

  // Auto-fill expands each section once (so deleting a slot yourself sticks);
  // the Fill button always tops the slots back up.
  const expanded = new WeakSet();
  E.expandSections = async function (auto) {
    for (const spec of SPECS) {
      const want = spec.want(S.profile);
      if (!want) continue;
      const sec = findSection(spec);
      if (!sec || (auto && expanded.has(sec))) continue;
      expanded.add(sec);
      for (let guard = 0; guard < 12; guard++) {
        const n = countGroups(sec, spec.group);
        if (n >= want) break;
        const btn = addButton(sec);
        if (!btn) break;
        D.realClick(btn);
        if (!(await D.waitFor(() => countGroups(sec, spec.group) > n, 2500))) break;
        await D.sleep(150);
      }
    }
  };

  // ───────────── filling ─────────────
  const attachedEls = new WeakSet();
  async function fillFile(f, res, auto) {
    res.status = 'skipped';
    if (!S.settings.attachResume) return;
    const txt = N.clean(f.question + ' ' + D.textOf(f.container, 300));
    const resumeLike = /\b(resume|cv|curriculum vitae|upload|attach|drop)\b/.test(txt) &&
      !/\b(cover letter|transcript|photo|picture|certificate|portfolio|id proof|passport|signature)\b/.test(txt);
    if (!resumeLike || E._attached) return;
    if (F.read(f)) { res.status = 'prefilled'; res.value = F.read(f); return; }
    if (auto && attachedEls.has(f.el)) return;
    const resume = await S.getResume();
    if (!resume) { res.status = 'unknown'; res.reason = 'Add your resume file in Recall settings to attach it automatically'; return; }
    const out = await F.fill(f, resume);
    if (out.ok) {
      E._attached = true;
      attachedEls.add(f.el);
      Object.assign(res, { status: 'profile', rule: 'resumeFile', value: out.display });
    }
  }

  E.fillOne = async function (f, auto) {
    const res = { status: 'unknown', question: f.question, required: f.required, kind: f.kind };
    E.results.set(f.id, res);
    if (f.kind === 'file') return fillFile(f, res, auto);
    const r = E.resolve(f);
    Object.assign(res, { source: r.source, rule: r.rule, score: r.score, key: r.key, shared: r.shared, wanted: isBlank(r.value) ? '' : fmt(r.value) });
    if (!F.isEmpty(f) && !S.settings.overwrite) { res.status = 'prefilled'; res.value = fmt(F.read(f)); E.mark(f, null); return; }
    if (r.source === 'skip') { res.status = 'skipped'; return; }
    if (isBlank(r.value)) {
      res.status = f.kind === 'checkbox' && !f.required ? 'skipped' : 'unknown';
      if (res.status === 'unknown') E.mark(f, 'unknown');
      return;
    }
    const out = await F.fill(f, r.value, { multi: r.multi, max: Number(S.settings.maxSkills) || 15 });
    if (out.ok && ['text', 'textarea', 'select', 'radio', 'listbox', 'combobox', 'multiselect'].includes(f.kind) && f.el.isConnected && F.isEmpty(f)) {
      out.ok = false; out.reason = 'value did not stick';
    }
    if (out.ok) {
      Object.assign(res, { status: r.source, value: out.display });
      if (r.key && (r.source === 'memory' || r.source === 'fuzzy')) S.touchAnswer(r.key);
      E.mark(f, r.source);
    } else if (out.reason === 'gone') {
      res.status = 'skipped';
    } else {
      Object.assign(res, { status: 'nomatch', reason: out.reason, options: out.options });
      E.mark(f, 'nomatch');
    }
    if (f.el.isConnected) E.last.set(f.id, ser(F.read(f)));
  };

  E.fillAll = async function (opts) {
    const auto = !!(opts && opts.auto);
    if (E.busy) return E.summary();
    E.busy = true;
    E._attached = false;
    AF.panel && AF.panel.setBusy(true);
    try {
      if (S.settings.expandSections) await E.expandSections(auto);
      const done = new Set();
      for (let pass = 0; pass < 3; pass++) {           // later passes catch questions revealed by earlier answers
        const todo = E.rescan().filter(f => !done.has(f.id));
        if (!todo.length) break;
        for (let i = 0; i < todo.length; i++) {
          const f = todo[i];
          done.add(f.id);
          if (auto && (E.handled.has(f.id) || E.touched.has(f.id))) continue;
          AF.panel && AF.panel.progress(i + 1, todo.length, f.question);
          await E.fillOne(f, auto);
          E.handled.add(f.id);
        }
        await D.sleep(200);
      }
    } finally {
      await S.flush();
      await D.sleep(150);
      E.rescan();
      E.baseline();
      E.busy = false;
      AF.panel && AF.panel.setBusy(false);
      AF.panel && AF.panel.update();
    }
    return E.summary();
  };

  // ───────────── learning ─────────────
  function equivalent(rv, v, f) {
    if (rv && typeof rv === 'object' && !Array.isArray(rv) && rv.date) {
      const a = F.parseDate(v), b = rv.date;
      return !!a && a.year === b.year && (a.month || '') === (b.month || '');
    }
    if (Array.isArray(v)) return v.map(N.clean).sort().join('|') === (Array.isArray(rv) ? rv : [rv]).map(N.clean).sort().join('|');
    if (f.kind === 'checkbox') return N.isYes(rv) === N.isYes(v);
    return N.pickOption(Array.isArray(rv) ? rv : [rv], [String(v)], { fuzzy: 0, numeric: false }) === 0;
  }

  /** Returns 'memory' | 'profile' | null depending on where the answer went. */
  E.learn = function (f, v) {
    if (!S.settings.learn || f.kind === 'file' || isBlank(v)) return null;
    if (f.kind === 'text' && /password/i.test(f.el.type || '')) return null;
    const key = E.keyFor(f);
    if (!key || E.shared.has(key)) return null; // would overwrite the answer to a different question
    const r = R.evaluate(f, S.profile, E.ctx);
    if (r && r.rule.noMemory && !isBlank(r.value)) return null; // computed per company — fix it in the profile instead
    if (r && !isBlank(r.value) && equivalent(r.value, v, f)) {
      if (S.answers[key]) S.deleteAnswer(key); // you went back to the profile answer
      return null;
    }
    if (r && r.rule.learn && isBlank(r.value) && !sectioned(f)) {
      AF.profileUtil.setPath(S.profile, r.rule.learn, Array.isArray(v) ? v.join(', ') : String(v));
      S.saveProfile(S.profile);
      if (S.answers[key]) S.deleteAnswer(key);
      E.flash(f);
      return 'profile';
    }
    S.putAnswer(key, { q: f.question, a: v, kind: f.kind, opts: F.options(f).slice(0, 30), host: location.hostname });
    E.flash(f);
    return 'memory';
  };

  E.flash = function (f) {
    E.mark(f, 'learned');
    const res = E.results.get(f.id);
    if (res) res.status = 'learned';
    AF.panel && AF.panel.update();
  };

  /** Compare every field to its last known value; learn the ones you changed. */
  E.diff = function () {
    if (E.busy) return;
    for (const f of E.fields) {
      if (!f.el.isConnected) continue;
      const v = F.read(f), s = ser(v);
      if (E.last.get(f.id) === s) continue;
      E.last.set(f.id, s);
      if (E.touched.has(f.id)) E.learn(f, v);
    }
  };

  /** "Remember answers": store everything currently on the page (that differs from the profile). */
  E.learnPage = async function () {
    E.rescan();
    let n = 0;
    for (const f of E.fields) {
      const v = F.read(f);
      if (isBlank(v) || f.kind === 'file' || (f.kind === 'checkbox' && v === 'No')) continue;
      if (E.learn(f, v)) n++;
    }
    E.baseline();
    await S.flush();
    AF.panel && AF.panel.update();
    return n;
  };

  E.fieldAt = function (target) {
    if (!target || target.nodeType !== 1) return null;
    let best = null, bestDepth = -1;
    for (const f of E.fields) {
      const c = f.container || f.el;
      const hit = c === target || c.contains(target) || f.el === target ||
        (f.inputs && f.inputs.some(i => i === target || (D.labelOf(i) && D.labelOf(i).contains(target))));
      if (!hit) continue;
      const d = D.depth(c);
      if (d > bestDepth) { best = f; bestDepth = d; }
    }
    if (!best) {
      const l = target.closest && target.closest('label[for]');
      const el = l && document.getElementById(l.htmlFor);
      if (el && el !== target) return E.fieldAt(el);
    }
    return best;
  };

  E.touch = function (f) {
    E.touched.set(f.id, { at: Date.now() });
    const r = E.results.get(f.id);
    if (r && (r.status === 'unknown' || r.status === 'nomatch')) E.mark(f, null);
  };

  /** Questions still waiting for you. */
  E.needs = function () {
    return E.fields.filter(f => {
      const r = E.results.get(f.id);
      if (!r || (r.status !== 'unknown' && r.status !== 'nomatch') || !f.el.isConnected || !F.isEmpty(f)) return false;
      // optional blanks inside a job / degree block come from the profile, not from you on this page
      return f.required || !sectioned(f);
    }).sort((a, b) => (b.required ? 1 : 0) - (a.required ? 1 : 0));
  };

  E.summary = function () {
    const c = { profile: 0, memory: 0, fuzzy: 0, learned: 0, prefilled: 0, unknown: 0, nomatch: 0, skipped: 0 };
    for (const f of E.fields) { const r = E.results.get(f.id); if (r && r.status in c) c[r.status]++; }
    c.needs = E.needs().length;
    c.fields = E.fields.length;
    return c;
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
