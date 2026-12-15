/* Recall Autofill — DOM helpers that work with React/Workday-style controlled inputs. */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function waitFor(fn, timeout = 2000, every = 50) {
    const end = Date.now() + timeout;
    for (;;) {
      let v = null;
      try { v = fn(); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(every);
    }
  }

  function isVisible(el) {
    if (!el || !el.isConnected || el.nodeType !== 1) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    if (el.closest('[hidden]')) return false;
    return el.getClientRects().length > 0;
  }

  const NOISE = 'script,style,select,option,input,textarea,button[aria-haspopup],svg,noscript,[role="listbox"],[data-af-ignore],[aria-hidden="true"]';

  /** Visible text of a node, without nested controls / option lists. */
  function textOf(node, maxLen = 400) {
    if (!node) return '';
    let t;
    if (node.nodeType === 3) t = node.textContent;
    else if (!node.querySelector || !node.querySelector(NOISE)) t = node.textContent;
    else {
      const c = node.cloneNode(true);
      c.querySelectorAll(NOISE).forEach(n => n.remove());
      t = c.textContent;
    }
    t = (t || '').replace(/\s+/g, ' ').trim();
    return t.length > maxLen ? t.slice(0, maxLen) : t;
  }

  /** Set a value so React / Angular / Vue all notice (native setter bypasses React's value tracker). */
  function setValue(el, value, opts) {
    const o = opts || {};
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (!o.noFocus && document.activeElement !== el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    desc.set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (!o.noChange) el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function blur(el) {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
    try { el.blur(); } catch (e) { /* ignore */ }
  }

  /** Full pointer + mouse sequence; some widgets listen to mousedown, others to click. */
  function realClick(el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0,
      clientX: r.left + Math.min(r.width / 2, 20), clientY: r.top + r.height / 2 };
    const P = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
    el.dispatchEvent(new P('pointerover', base));
    el.dispatchEvent(new P('pointerdown', Object.assign({ pointerType: 'mouse', isPrimary: true }, base)));
    el.dispatchEvent(new MouseEvent('mousedown', base));
    el.dispatchEvent(new P('pointerup', Object.assign({ pointerType: 'mouse', isPrimary: true }, base)));
    el.dispatchEvent(new MouseEvent('mouseup', base));
    el.dispatchEvent(new MouseEvent('click', base));
  }

  const KEYCODES = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, Backspace: 8, ' ': 32 };
  function key(el, k) {
    const code = KEYCODES[k] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
    const init = { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, keyCode: code, which: code, bubbles: true, cancelable: true, composed: true };
    el.dispatchEvent(new KeyboardEvent('keydown', init));
    if (k.length === 1 || k === 'Enter') el.dispatchEvent(new KeyboardEvent('keypress', init));
    el.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  function scrollTo(el) {
    try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
  }

  function depth(el) { let d = 0; for (let a = el; a; a = a.parentElement) d++; return d; }

  function labelOf(input) {
    if (!input) return null;
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l) return l;
    }
    return input.closest('label');
  }

  AF.dom = { sleep, waitFor, isVisible, textOf, setValue, blur, realClick, key, scrollTo, depth, labelOf };
})(typeof globalThis !== 'undefined' ? globalThis : self);
