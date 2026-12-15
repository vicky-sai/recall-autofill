/* Recall Autofill — floating on-page panel (Shadow DOM, so page CSS can't touch it). */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const D = AF.dom;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  .wrap { position: fixed; right: 18px; bottom: 96px; z-index: 2147483646; color: #1f1630; font-size: 13px; line-height: 1.4; }
  .card { width: 320px; background: #fff; border: 1px solid #e6e0ef; border-radius: 14px; box-shadow: 0 12px 40px rgba(40,16,60,.18); overflow: hidden; }
  header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #4b1d3f; color: #fff; cursor: move; user-select: none; touch-action: none; }
  .logo { width: 22px; height: 22px; border-radius: 6px; background: #fff; color: #4b1d3f; font-weight: 800; display: grid; place-items: center; font-size: 13px; }
  .title { font-weight: 700; }
  .job { flex: 1; opacity: .8; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .icon { background: transparent; border: 0; color: #fff; cursor: pointer; font-size: 16px; padding: 0 4px; opacity: .85; }
  .icon:hover { opacity: 1; }
  .body { padding: 12px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; background: #f4f1f8; font-size: 11.5px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  .profile .dot { background: #3b82f6; } .memory .dot { background: #16a34a; } .fuzzy .dot { background: #f59e0b; }
  .need .dot { background: #ef4444; } .learned .dot { background: #8b5cf6; }
  .row { display: flex; gap: 8px; }
  button.btn { flex: 1; padding: 8px 10px; border-radius: 9px; border: 1px solid #d9d1e4; background: #fff; cursor: pointer; font-weight: 600; font-size: 12.5px; color: #1f1630; }
  button.btn:hover { background: #faf8fc; }
  button.primary { background: #4b1d3f; border-color: #4b1d3f; color: #fff; }
  button.primary:hover { background: #3b1532; }
  button:disabled { opacity: .55; cursor: default; }
  .progress { font-size: 11.5px; color: #6b5d7b; margin-top: 8px; min-height: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sec { margin-top: 10px; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #8a7c99; }
  ul { list-style: none; margin: 6px 0 0; padding: 0; max-height: 210px; overflow: auto; }
  li { padding: 6px 8px; border-radius: 8px; cursor: pointer; display: flex; gap: 6px; align-items: flex-start; }
  li:hover { background: #f7f4fa; }
  li .q { flex: 1; }
  li .why { font-size: 11px; color: #8a7c99; display: block; }
  .req { color: #ef4444; font-weight: 700; }
  .hint { margin-top: 10px; font-size: 11.5px; color: #6b5d7b; }
  details { margin-top: 8px; } summary { cursor: pointer; font-size: 12px; color: #4b1d3f; font-weight: 600; }
  .mini { width: 46px; height: 46px; border-radius: 50%; background: #4b1d3f; color: #fff; border: 0; cursor: pointer; font-weight: 800; font-size: 16px; box-shadow: 0 8px 24px rgba(40,16,60,.3); position: relative; }
  .badge { position: absolute; top: -4px; right: -4px; background: #ef4444; color: #fff; border-radius: 999px; font-size: 11px; min-width: 18px; height: 18px; display: grid; place-items: center; padding: 0 4px; }
  .hidden { display: none !important; }
  `;

  const P = AF.panel = { host: null, root: null, open: true, visible: false, busy: false };

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }

  function build() {
    if (P.host && P.host.isConnected) return;
    P.host = el('div', { id: 'af-root', 'data-af-ignore': '' });
    P.root = P.host.attachShadow({ mode: 'open' });
    P.root.append(el('style', {}, CSS));
    const wrap = el('div', { class: 'wrap' });
    P.mini = el('button', { class: 'mini hidden', title: 'Recall autofill', onclick: () => P.setOpen(true) }, 'R');
    P.badge = el('span', { class: 'badge hidden' });
    P.mini.append(P.badge);
    P.card = el('div', { class: 'card' });
    P.job = el('span', { class: 'job' });
    P.wrap = wrap;
    const header = el('header', { title: 'Drag to move' },
      el('span', { class: 'logo' }, 'R'), el('span', { class: 'title' }, 'Recall'), P.job,
      el('button', { class: 'icon', title: 'Minimise', onclick: () => P.setOpen(false) }, '–'),
      el('button', { class: 'icon', title: 'Hide on this page', onclick: () => P.hide() }, '×'));
    P.card.append(header);
    makeDraggable(header, wrap);
    const body = el('div', { class: 'body' });
    P.chips = el('div', { class: 'chips' });
    P.fillBtn = el('button', { class: 'btn primary', onclick: () => AF.engine.fillAll({ auto: false }) }, 'Fill page');
    P.learnBtn = el('button', { class: 'btn', onclick: async () => {
      const n = await AF.engine.learnPage();
      P.note(n ? `Remembered ${n} answer${n === 1 ? '' : 's'}.` : 'Nothing new to remember on this page.');
    } }, 'Remember answers');
    P.prog = el('div', { class: 'progress' });
    P.needHead = el('div', { class: 'sec' }, 'Needs you');
    P.needList = el('ul');
    P.log = el('details', {}, el('summary', {}, 'What was filled'), (P.logList = el('ul')));
    P.hint = el('div', { class: 'hint' });
    body.append(P.chips, el('div', { class: 'row' }, P.fillBtn, P.learnBtn), P.prog, P.needHead, P.needList, P.log, P.hint);
    P.card.append(body);
    wrap.append(P.mini, P.card);
    P.root.append(wrap);
    document.documentElement.appendChild(P.host);
  }

  // Drag the panel anywhere (it starts above the sticky "Save and Continue" bar); position is remembered.
  const POS_KEY = 'af_panel_pos';
  function place(wrap, pos) {
    if (!pos) return;
    const x = Math.min(Math.max(0, pos.x * innerWidth), innerWidth - 60);
    const y = Math.min(Math.max(0, pos.y * innerHeight), innerHeight - 60);
    Object.assign(wrap.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
  }
  function makeDraggable(handle, wrap) {
    try { chrome.storage.local.get(POS_KEY).then(r => place(wrap, r[POS_KEY])).catch(() => {}); } catch (e) { /* ignore */ }
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = wrap.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      handle.setPointerCapture(e.pointerId);
      const move = ev => place(wrap, { x: (ev.clientX - dx) / innerWidth, y: (ev.clientY - dy) / innerHeight });
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        const q = wrap.getBoundingClientRect();
        try { chrome.storage.local.set({ [POS_KEY]: { x: q.left / innerWidth, y: q.top / innerHeight } }); } catch (err) { /* ignore */ }
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
  }

  P.show = function () {
    if (P.dismissed) return;
    build();
    P.host.style.display = '';
    P.visible = true;
    P.update();
  };
  P.hide = function () { P.dismissed = true; P.visible = false; if (P.host) P.host.style.display = 'none'; };
  P.toggle = function () { if (P.visible) P.hide(); else { P.dismissed = false; P.show(); } };
  P.setOpen = function (open) {
    P.open = open;
    if (!P.card) return;
    P.card.classList.toggle('hidden', !open);
    P.mini.classList.toggle('hidden', open);
  };

  P.setBusy = function (b) {
    P.busy = b;
    if (!P.fillBtn) return;
    P.fillBtn.disabled = b; P.learnBtn.disabled = b;
    P.fillBtn.textContent = b ? 'Filling…' : 'Fill page';
    if (!b) P.prog.textContent = '';
  };
  P.progress = function (i, n, q) { if (P.prog) P.prog.textContent = `${i}/${n} · ${q || ''}`; };
  P.note = function (msg) { if (P.prog) { P.prog.textContent = msg; clearTimeout(P._nt); P._nt = setTimeout(() => { if (!P.busy) P.prog.textContent = ''; }, 4000); } };

  function chip(cls, n, label) { return n ? el('span', { class: 'chip ' + cls }, el('span', { class: 'dot' }), `${n} ${label}`) : null; }

  function goTo(f) {
    D.scrollTo(f.container && f.container !== document.body ? f.container : f.el);
    try { (f.inputs ? f.inputs[0] : f.el).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  const WHY = { profile: 'profile', memory: 'your past answer', fuzzy: 'similar past answer', prefilled: 'already filled', learned: 'just learned' };

  P.update = function () {
    if (!P.host || !P.visible) return;
    const E = AF.engine, c = E.summary(), ctx = E.ctx || {};
    P.job.textContent = [ctx.jobTitle, ctx.company].filter(Boolean).join(' · ');
    P.chips.replaceChildren(...[chip('profile', c.profile, 'from profile'), chip('memory', c.memory, 'remembered'),
      chip('fuzzy', c.fuzzy, 'similar'), chip('learned', c.learned, 'learned'), chip('need', c.needs, 'need you')].filter(Boolean));
    if (!P.chips.children.length) P.chips.append(el('span', { class: 'chip' }, `${c.fields} fields found`));

    const needs = E.needs();
    P.needHead.classList.toggle('hidden', !needs.length);
    P.needList.replaceChildren(...needs.slice(0, 30).map(f => {
      const r = E.results.get(f.id) || {};
      const why = r.status === 'nomatch' ? `couldn't find "${r.wanted}" in the options`
        : r.shared ? "reads the same as another question on this page, so it can't be remembered"
        : 'answer once — it will be remembered';
      return el('li', { onclick: () => goTo(f) }, f.required ? el('span', { class: 'req' }, '*') : null,
        el('span', { class: 'q' }, f.question || '(unlabelled field)', el('span', { class: 'why' }, why)));
    }));

    const filled = E.fields.map(f => [f, E.results.get(f.id)]).filter(([, r]) => r && WHY[r.status]);
    P.log.classList.toggle('hidden', !filled.length);
    P.logList.replaceChildren(...filled.slice(0, 80).map(([f, r]) => el('li', { onclick: () => goTo(f) },
      el('span', { class: 'q' }, f.question || '(unlabelled)',
        el('span', { class: 'why' }, `${r.value ? String(r.value).slice(0, 60) : ''} — ${WHY[r.status]}${r.rule ? ' · ' + r.rule : ''}${r.score ? ' · ' + Math.round(r.score * 100) + '%' : ''}`)))));

    P.hint.textContent = needs.length ? 'Answer the red ones yourself — Recall remembers them for every future application.'
      : c.fields ? 'All set. Review the page, then continue.' : '';
    P.badge.textContent = needs.length;
    P.badge.classList.toggle('hidden', !needs.length);
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
