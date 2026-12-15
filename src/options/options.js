/* Recall Autofill — settings page: profile editor, answer memory, resume file, tester, backup. */
(async function () {
  'use strict';
  const S = AF.store, N = AF.norm, U = AF.profileUtil;
  await S.init();
  const $ = id => document.getElementById(id);

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const flash = (node, msg) => { node.textContent = msg; clearTimeout(node._t); node._t = setTimeout(() => (node.textContent = ''), 2500); };

  // ───────── tabs ─────────
  function showTab() {
    const id = (location.hash || '#profile').slice(1);
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === id));
    document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    if (id === 'answers') renderAnswers();
  }
  window.addEventListener('hashchange', showTab);

  // ───────── profile ─────────
  let P = JSON.parse(JSON.stringify(S.profile));
  const GROUPS = [
    { title: 'Personal', path: 'personal', fields: [
      ['firstName', 'First name'], ['middleName', 'Middle name'], ['lastName', 'Last name'], ['preferredName', 'Preferred name'],
      ['email', 'Email', 'email'], ['phoneCountryCode', 'Phone country code (e.g. +91)'], ['phoneCountry', 'Phone country (e.g. India)'],
      ['phoneNumber', 'Phone number (without country code)'], ['phoneType', 'Phone type'], ['dateOfBirth', 'Date of birth', 'date'],
      ['nationality', 'Nationality'], ['pronouns', 'Pronouns']] },
    { title: 'Address', path: 'address', fields: [
      ['line1', 'Address line 1'], ['line2', 'Address line 2'], ['city', 'City'], ['state', 'State / province'],
      ['postalCode', 'Postal / PIN code'], ['country', 'Country']] },
    { title: 'Links', path: 'links', fields: [
      ['linkedin', 'LinkedIn', 'url'], ['website', 'Website', 'url'], ['github', 'GitHub', 'url'], ['portfolio', 'Portfolio', 'url'], ['twitter', 'Twitter / X', 'url']] },
    { title: 'Summary', path: 'summary', fields: [
      ['headline', 'Headline'], ['yearsOfExperience', 'Total years of experience — blank = auto (currently ' + U.years(P).decimal + ')'],
      ['about', 'About / professional summary', 'textarea']] },
    { title: 'Screening answers', path: 'preferences', hint: 'Blank = Recall learns it from the first form you answer.', fields: [
      ['noticePeriod', 'Notice period'], ['currentCtc', 'Current CTC / salary'], ['expectedCtc', 'Expected CTC / salary'],
      ['willingToRelocate', 'Willing to relocate? (Yes / No)'], ['workFromOffice', 'OK working from office / client site? (Yes / No)'],
      ['authorizedToWork', 'Authorised to work in the job country? (Yes / No)'], ['requiresSponsorship', 'Need visa sponsorship? (Yes / No)'],
      ['howDidYouHear', 'How did you hear about us? (e.g. LinkedIn)']] },
    { title: 'Voluntary disclosures', path: 'eeo', hint: 'Only used if you fill them in.', fields: [
      ['gender', 'Gender'], ['ethnicity', 'Ethnicity'], ['veteran', 'Veteran status'], ['disability', 'Disability status']] },
  ];

  const LISTS = {
    experience: { title: 'Work experience', blank: { company: '', title: '', location: '', start: '', end: '', current: false, description: '' }, label: e => [e.title, e.company].filter(Boolean).join(' · '),
      fields: [['title', 'Job title'], ['company', 'Company'], ['location', 'Location'], ['start', 'From', 'month'], ['end', 'To', 'month'], ['current', 'I currently work here', 'checkbox'], ['description', 'Description', 'textarea']] },
    education: { title: 'Education', blank: { school: '', degree: '', degreeAliases: [], field: '', fieldAliases: [], start: '', end: '', gpa: '', gpaScale: '', educationType: 'Full Time', city: '', state: '', country: '', rollNumber: '' }, label: e => [e.degree, e.school].filter(Boolean).join(' · '),
      fields: [['school', 'School / university'], ['degree', 'Degree'], ['degreeAliases', 'Other names for this degree (comma separated — tried in order on dropdowns)', 'list'],
        ['field', 'Field of study'], ['fieldAliases', 'Other names for the field (comma separated)', 'list'], ['start', 'Start year'], ['end', 'End year'],
        ['gpa', 'GPA / percentage'], ['gpaScale', 'GPA scale (e.g. 10)'], ['educationType', 'Type (Full Time / Part Time / Distance)'],
        ['city', 'Institution city'], ['state', 'Institution state'], ['country', 'Institution country'], ['rollNumber', 'Roll / registration number']] },
    languages: { title: 'Languages', blank: { name: '', proficiency: 'Fluent' }, label: l => l.name,
      fields: [['name', 'Language'], ['proficiency', 'Proficiency', 'select', ['Native', 'Fluent', 'Advanced', 'Intermediate', 'Basic']]] },
  };

  let uid = 0;
  function input(obj, key, label, type, extra) {
    const id = 'p_' + (++uid);
    const v = obj[key];
    let ctl;
    if (type === 'textarea') ctl = el('textarea', { id, rows: 4, oninput: e => (obj[key] = e.target.value) }, v || '');
    else if (type === 'checkbox') return el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!v, onchange: e => (obj[key] = e.target.checked) }), label);
    else if (type === 'list') ctl = el('input', { id, value: (v || []).join(', '), oninput: e => (obj[key] = e.target.value.split(',').map(s => s.trim()).filter(Boolean)) });
    else if (type === 'select') ctl = el('select', { id, onchange: e => (obj[key] = e.target.value) }, extra.map(o => el('option', { value: o, selected: o === v ? true : null }, o)));
    else ctl = el('input', { id, type: type || 'text', value: v || '', oninput: e => (obj[key] = e.target.value) });
    return el('label', { for: id, class: type === 'textarea' ? 'wide' : null }, el('span', {}, label), ctl);
  }

  function renderProfile() {
    const root = $('profileForm');
    root.replaceChildren();
    for (const g of GROUPS) {
      const obj = P[g.path] || (P[g.path] = {});
      root.append(el('div', { class: 'card' }, el('h2', {}, g.title), g.hint ? el('p', { class: 'muted' }, g.hint) : null,
        el('div', { class: 'grid2' }, g.fields.map(([k, label, type]) => input(obj, k, label, type)))));
    }
    for (const [key, spec] of Object.entries(LISTS)) {
      const list = P[key] || (P[key] = []);
      const card = el('div', { class: 'card' }, el('div', { class: 'cardhead' }, el('h2', {}, spec.title),
        el('button', { onclick: () => { list.push(JSON.parse(JSON.stringify(spec.blank))); renderProfile(); } }, '+ Add')));
      list.forEach((item, i) => {
        card.append(el('details', { class: 'item', open: list.length <= 2 ? true : null },
          el('summary', {}, `${i + 1}. ${spec.label(item) || '(empty)'}`,
            el('span', { class: 'itemActions' },
              i > 0 ? el('button', { title: 'Move up', onclick: e => { e.preventDefault(); [list[i - 1], list[i]] = [list[i], list[i - 1]]; renderProfile(); } }, '↑') : null,
              el('button', { class: 'danger', onclick: e => { e.preventDefault(); list.splice(i, 1); renderProfile(); } }, 'Remove'))),
          el('div', { class: 'grid2' }, spec.fields.map(([k, label, type, extra]) => input(item, k, label, type, extra)))));
      });
      root.append(card);
    }
    const skills = el('textarea', { rows: 4, oninput: e => (P.skills = e.target.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean)) }, (P.skills || []).join(', '));
    root.append(el('div', { class: 'card' }, el('h2', {}, 'Skills'), el('p', { class: 'muted' }, 'Comma separated. Short names match skill pickers best (e.g. “PyTorch”, not “PyTorch (deep learning)”).'), skills));
  }

  $('saveProfile').onclick = async () => {
    await S.saveProfile(P);
    flash($('profileSaved'), 'Saved ✓');
  };

  // ───────── answers ─────────
  const show = a => (Array.isArray(a) ? a.join('; ') : a && typeof a === 'object' ? JSON.stringify(a) : String(a == null ? '' : a));
  const parse = (s, prev) => (Array.isArray(prev) || s.includes(';') ? s.split(';').map(x => x.trim()).filter(Boolean) : s);

  function renderAnswers() {
    const q = N.clean($('answerSearch').value);
    const rows = Object.entries(S.answers)
      .filter(([k, e]) => e && (!q || N.clean(e.q + ' ' + show(e.a)).includes(q)))
      .sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0));
    $('answerCount').textContent = Object.keys(S.answers).length || '';
    $('answersEmpty').style.display = rows.length ? 'none' : '';
    $('answerRows').replaceChildren(...rows.map(([k, e]) => {
      const ans = el('input', { value: show(e.a), onchange: ev => { S.putAnswer(k, { q: e.q, a: parse(ev.target.value, e.a), kind: e.kind }); S.flush(); } });
      return el('tr', {},
        el('td', { class: 'q' }, e.q, k.startsWith('§') ? el('small', {}, ' (' + k.split(' ')[0].slice(1).replace(/(\d+)$/, ' #$1').replace(/#(\d+)/, (m, n) => '#' + (+n + 1)) + ')') : null),
        el('td', {}, ans, e.opts && e.opts.length ? el('small', { class: 'muted' }, 'options: ' + e.opts.slice(0, 6).join(' / ') + (e.opts.length > 6 ? ' …' : '')) : null),
        el('td', { class: 'num' }, String(e.hits || 0)),
        el('td', { class: 'muted' }, (e.hosts || []).slice(-2).join(', ')),
        el('td', {}, el('button', { class: 'danger', onclick: async () => { S.deleteAnswer(k); await S.flush(); renderAnswers(); } }, 'Delete')));
    }));
  }
  $('answerSearch').oninput = renderAnswers;
  $('addAnswer').onclick = async () => {
    const q = $('newQ').value.trim(), a = $('newA').value.trim();
    if (!q || !a) return;
    const key = N.signature(q, []);
    if (!key) return;
    S.putAnswer(key, { q, a: parse(a), kind: 'text', host: 'added manually' });
    await S.flush();
    $('newQ').value = $('newA').value = '';
    renderAnswers();
  };
  S.onChange(ch => { if (ch[S.KEYS.answers] && location.hash === '#answers') renderAnswers(); $('answerCount').textContent = Object.keys(S.answers).length || ''; });

  // ───────── resume file ─────────
  async function renderResume() {
    const r = await S.getResume();
    $('resumeInfo').textContent = r ? `${r.name} · ${(r.size / 1024).toFixed(0)} KB · saved ${new Date(r.updatedAt).toLocaleString()}` : 'No resume stored.';
  }
  $('resumeFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    await S.setResume({ name: file.name, type: file.type || 'application/pdf', size: file.size, data: btoa(bin), updatedAt: Date.now() });
    renderResume();
  };
  $('removeResume').onclick = async () => { await S.setResume(null); renderResume(); };

  // ───────── tester ─────────
  function runTest() {
    const q = $('testQ').value.trim();
    if (!q) { $('testOut').textContent = ''; return; }
    const kind = $('testKind').value;
    const company = $('testCompany').value.trim();
    const E = AF.engine;
    E.ctx = { companyTokens: N.tokens(company).filter(t => t.length >= 3), jobTitle: '(job title from the page)', hasPhoneCode: false };
    const f = { question: q, kind, section: null, el: null };
    const r = E.resolve(f);
    const rule = AF.rules.evaluate(f, S.profile, E.ctx);
    const lines = [];
    lines.push('Question key : ' + (E.keyFor(f) || '(too generic to remember)'));
    lines.push('Profile rule : ' + (rule ? `${rule.rule.id}${rule.rule.learn ? '  (learns into ' + rule.rule.learn + ')' : ''}` : 'none'));
    const fz = E.keyFor(f) ? E.fuzzy(E.keyFor(f)) : null;
    lines.push('Similar saved: ' + (fz ? `"${fz.entry.q}"  (${Math.round(fz.score * 100)}%)` : 'none above threshold'));
    lines.push('');
    if (r.value == null || r.value === '') lines.push('→ No answer yet. It will be flagged red; answer it once on the form and Recall remembers it.');
    else {
      const val = r.value && r.value.date ? [r.value.date.month, r.value.date.year].filter(Boolean).join('/') : Array.isArray(r.value) ? r.value.join(' | ') : r.value;
      lines.push(`→ Answer: ${val}`);
      lines.push(`  source: ${r.source === 'memory' ? 'remembered answer (exact question)' : r.source === 'fuzzy' ? 'remembered answer (similar question)' : 'profile'}`);
      const opts = $('testOptions').value.split(',').map(s => s.trim()).filter(Boolean);
      if (opts.length) {
        const i = N.pickOption(r.value && r.value.date ? [] : r.value, opts);
        lines.push(`  dropdown pick: ${i >= 0 ? opts[i] : '(no option matches — would be flagged)'}`);
      }
    }
    $('testOut').textContent = lines.join('\n');
  }
  ['testQ', 'testKind', 'testCompany', 'testOptions'].forEach(id => $(id).addEventListener('input', runTest));

  // ───────── settings ─────────
  function renderSettings() {
    document.querySelectorAll('[data-s]').forEach(c => {
      const k = c.dataset.s, v = S.settings[k];
      if (c.type === 'checkbox') c.checked = !!v;
      else if (k === 'disabledHosts') c.value = (v || []).join('\n');
      else c.value = v;
    });
    $('thVal').textContent = Number(S.settings.fuzzyThreshold).toFixed(2);
  }
  document.querySelectorAll('[data-s]').forEach(c => c.addEventListener('change', async () => {
    const k = c.dataset.s;
    const v = c.type === 'checkbox' ? c.checked : k === 'disabledHosts' ? c.value.split('\n').map(s => s.trim()).filter(Boolean)
      : (k === 'fuzzyThreshold' || k === 'maxSkills') ? Number(c.value) : c.value;
    await S.saveSettings(Object.assign({}, S.settings, { [k]: v }));
    renderSettings();
    flash($('settingsSaved'), 'Saved ✓');
  }));
  document.querySelector('[data-s="fuzzyThreshold"]').addEventListener('input', e => ($('thVal').textContent = Number(e.target.value).toFixed(2)));

  // ───────── backup ─────────
  $('exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'recall-autofill', version: 1, exported: new Date().toISOString(), profile: S.profile, answers: S.answers, settings: S.settings }, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'recall-backup.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('importFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.profile) await S.saveProfile(data.profile);
      if (data.answers) await S.replaceAnswers(Object.assign({}, S.answers, data.answers));
      if (data.settings) await S.saveSettings(data.settings);
      P = JSON.parse(JSON.stringify(S.profile));
      renderProfile(); renderSettings();
      $('backupMsg').textContent = `Imported ${Object.keys(data.answers || {}).length} answers.`;
    } catch (err) { $('backupMsg').textContent = 'Could not read that file: ' + err.message; }
  };
  $('resetProfile').onclick = async () => {
    if (!confirm('Replace your profile with the original resume defaults? Remembered answers are kept.')) return;
    await S.saveProfile(AF.defaults.profile());
    P = JSON.parse(JSON.stringify(S.profile));
    renderProfile();
    $('backupMsg').textContent = 'Profile reset.';
  };
  $('clearAnswers').onclick = async () => {
    if (!confirm('Delete every remembered answer?')) return;
    await S.replaceAnswers({});
    renderAnswers();
    $('backupMsg').textContent = 'All remembered answers deleted.';
  };

  renderProfile();
  renderSettings();
  renderResume();
  $('answerCount').textContent = Object.keys(S.answers).length || '';
  showTab();
})();
