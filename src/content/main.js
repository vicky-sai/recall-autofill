/* Recall Autofill — content-script entry point. */
(function (g) {
  'use strict';
  const AF = g.AF;
  if (!AF || AF.booted) return;
  AF.booted = true;

  const N = AF.norm, D = AF.dom, S = AF.store, E = AF.engine, F = AF.fill;

  const ATS = [
    [/(^|\.)myworkdayjobs\.com$|(^|\.)myworkday\.com$|(^|\.)workday\.com$/, 'workday'],
    [/(^|\.)greenhouse\.io$/, 'greenhouse'], [/(^|\.)lever\.co$/, 'lever'], [/(^|\.)ashbyhq\.com$/, 'ashby'],
    [/(^|\.)smartrecruiters\.com$/, 'smartrecruiters'], [/(^|\.)icims\.com$/, 'icims'], [/(^|\.)taleo\.net$/, 'taleo'],
    [/successfactors\.(com|eu)$|(^|\.)sapsf\./, 'successfactors'], [/(^|\.)oraclecloud\.com$/, 'oracle'],
    [/(^|\.)(jobvite|bamboohr|workable|recruitee|breezy|jazzhr|zohorecruit|freshteam|keka|darwinbox|naukri|instahyre|wellfound|rippling|teamtailor|personio|pinpointhq|applytojob|eightfold|phenompeople|avature|myjobs\.adp|dover|gem)\.(com|co|hr|in|io|ai|net)$/, 'ats'],
  ];
  const GENERIC_HOST = /^(www|careers?|jobs?|apply|talent|recruit\w*|hire|hiring|work|join|boards?|job-boards|app|co|com|org|net|gov|ac)$/;

  function buildContext() {
    const host = location.hostname.toLowerCase();
    const seg = location.pathname.split('/').filter(Boolean);
    let ats = 'generic', company = '';
    for (const [re, name] of ATS) if (re.test(host)) { ats = name; break; }
    if (ats === 'workday' || ats === 'icims' || ats === 'taleo') company = host.split('.')[0].replace(/^careers-/, '');
    else if (['greenhouse', 'lever', 'ashby', 'smartrecruiters'].includes(ats)) {
      company = seg[0] === 'embed' ? new URLSearchParams(location.search).get('for') || '' : seg[0] || '';
    }
    if (!company || GENERIC_HOST.test(company)) {
      const parts = host.split('.').filter(p => !GENERIC_HOST.test(p) && p.length > 2);
      company = parts.length > 1 ? parts[parts.length - 2] : parts[0] || '';
    }

    let jobTitle = '';
    const wd = location.pathname.match(/\/job\/(?:[^/]+\/)?([^/]+?)_[A-Za-z0-9-]+(?:\/|$)/);
    if (wd) { try { jobTitle = decodeURIComponent(wd[1]); } catch (e) { jobTitle = wd[1]; } jobTitle = jobTitle.replace(/[-+_]+/g, ' ').replace(/\s+/g, ' ').trim(); }
    if (!jobTitle) {
      const h = document.querySelector('[data-automation-id="jobPostingHeader"], .posting-headline h2, .app-title, h1.job-title, [data-qa="job-title"], .job__title h1, .job-title, h1');
      const t = h ? D.textOf(h, 140) : '';
      if (t && t.length < 100 && !/apply|application|careers?|sign in|log in/i.test(t)) jobTitle = t;
    }
    if (!jobTitle && document.title) {
      const t = document.title.split(/\s[|\-–—]\s|\sat\s/)[0].trim();
      if (t.length > 3 && t.length < 80 && !/apply|application|careers?|workday|sign in/i.test(t)) jobTitle = t;
    }
    const k = 'af_job:' + host + ':' + company;
    try { if (jobTitle) sessionStorage.setItem(k, jobTitle); else jobTitle = sessionStorage.getItem(k) || ''; } catch (e) { /* sandboxed frame */ }

    return { host, ats, company, jobTitle, companyTokens: N.tokens(company).filter(t => t.length >= 3), hasPhoneCode: false };
  }

  function injectStyles() {
    if (document.getElementById('af-styles')) return;
    const st = document.createElement('style');
    st.id = 'af-styles';
    st.textContent = `
      .af-hl-profile { outline: 2px solid #3b82f6 !important; outline-offset: 1px !important; }
      .af-hl-memory  { outline: 2px solid #16a34a !important; outline-offset: 1px !important; }
      .af-hl-fuzzy   { outline: 2px solid #f59e0b !important; outline-offset: 1px !important; }
      .af-hl-learned { outline: 2px solid #8b5cf6 !important; outline-offset: 1px !important; }
      .af-hl-unknown, .af-hl-nomatch { outline: 2px dashed #ef4444 !important; outline-offset: 2px !important; }`;
    (document.head || document.documentElement).appendChild(st);
  }

  function relevant(fields) {
    if (!fields.length) return false;
    if (E.ctx.ats !== 'generic') return true;
    if (fields.length < 3) return false;
    let hits = 0;
    for (const f of fields) {
      const r = E.resolve(f);
      if (r.source === 'profile' || r.source === 'memory') hits++;
      if (hits >= 3) return true;
    }
    return fields.some(f => /\b(resume|cv|cover letter|linkedin|notice period|ctc|salary|work experience)\b/i.test(f.question)) && hits >= 2;
  }

  const autoOn = () => S.settings.autoFill === 'all' || (S.settings.autoFill === 'ats' && E.ctx.ats !== 'generic');

  async function boot() {
    try { await S.init(); } catch (e) { return; } // extension context gone (e.g. reloaded)
    if ((S.settings.disabledHosts || []).some(h => h && location.hostname.endsWith(h.trim()))) return;
    E.ctx = buildContext();
    injectStyles();
    E.rescan();
    E.baseline();

    // ── learning from you: only real (trusted) user events count ──
    let diffTimer = null;
    const scheduleDiff = ms => { clearTimeout(diffTimer); diffTimer = setTimeout(() => E.diff(), ms); };
    const NAV = /\b(save and continue|continue|next|submit|apply|review|save)\b/i;
    const onUser = e => {
      if (!e.isTrusted || E.busy) return;
      const t = e.target;
      if (!t || t.id === 'af-root') return;
      const f = E.fieldAt(t);
      if (f) E.touch(f);
      if (e.type === 'pointerdown' || e.type === 'keydown') {
        const b = t.closest && t.closest('button, [role="button"], input[type="submit"], a');
        if (b && NAV.test(D.textOf(b, 60) || b.value || '')) E.diff(); // snapshot before the page moves on
      }
      scheduleDiff(e.type === 'pointerdown' ? 700 : 250);
    };
    ['pointerdown', 'keydown', 'input', 'change', 'focusin', 'focusout'].forEach(t => document.addEventListener(t, onUser, true));
    window.addEventListener('pagehide', () => { E.diff(); S.flush(); });

    // ── react to new steps / new questions ──
    let lastRun = 0, timer = null;
    const minGap = E.ctx.ats === 'generic' ? 3000 : 600;
    const evaluate = async () => {
      if (E.busy) { schedule(); return; }
      lastRun = Date.now();
      const fields = E.rescan();
      const rel = relevant(fields);
      if (rel && S.settings.showPanel) AF.panel.show();
      AF.panel.update();
      if (rel && autoOn()) {
        const fresh = fields.some(f => !E.handled.has(f.id) && !E.touched.has(f.id) && F.isEmpty(f) && f.kind !== 'file');
        if (fresh) await E.fillAll({ auto: true });
      }
    };
    function schedule() {
      clearTimeout(timer);
      const wait = Math.max(900, minGap - (Date.now() - lastRun));
      timer = setTimeout(evaluate, wait);
    }
    new MutationObserver(muts => {
      if (muts.every(m => m.target && m.target.id === 'af-root')) return;
      schedule();
    }).observe(document.documentElement, { childList: true, subtree: true });
    schedule();

    S.onChange(ch => { if (ch[S.KEYS.settings]) { if (!S.settings.showPanel) AF.panel.hide(); } AF.panel.update(); });

    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('af:')) return false;
      if (msg.type === 'af:status') {
        if (!E.fields.length) return false; // let a frame that has a form answer
        reply({ host: location.hostname, ats: E.ctx.ats, company: E.ctx.company, jobTitle: E.ctx.jobTitle, summary: E.summary() });
        return false;
      }
      if (msg.type === 'af:panel') { AF.panel.toggle(); reply({ ok: true }); return false; }
      if (!E.rescan().length) return false;
      if (msg.type === 'af:fill') { AF.panel.show(); E.fillAll({ auto: false }).then(s => reply({ summary: s })); return true; }
      if (msg.type === 'af:learn') { E.learnPage().then(n => { AF.panel.note && AF.panel.note(`Remembered ${n} answers.`); reply({ learned: n }); }); return true; }
      return false;
    });
  }

  AF.context = { build: buildContext };
  boot();
})(typeof globalThis !== 'undefined' ? globalThis : self);
