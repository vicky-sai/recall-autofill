// Minimal chrome.* shim so the content scripts run on a plain test page (storage → localStorage).
(function () {
  const KEY = '__af_test_storage';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const save = d => localStorage.setItem(KEY, JSON.stringify(d));
  const listeners = [];
  const local = {
    async get(keys) {
      const d = load();
      if (keys == null) return d;
      const o = {};
      (Array.isArray(keys) ? keys : [keys]).forEach(k => { if (k in d) o[k] = d[k]; });
      return JSON.parse(JSON.stringify(o));
    },
    async set(obj) {
      const d = load(), ch = {};
      for (const k in obj) { ch[k] = { oldValue: d[k], newValue: JSON.parse(JSON.stringify(obj[k])) }; d[k] = obj[k]; }
      save(d);
      listeners.forEach(fn => fn(ch, 'local'));
    },
    async remove(k) { const d = load(); (Array.isArray(k) ? k : [k]).forEach(x => delete d[x]); save(d); },
  };
  window.chrome = {
    storage: { local, onChanged: { addListener: fn => listeners.push(fn) } },
    runtime: { onMessage: { addListener: fn => (window.__afOnMessage = fn) } },
  };
  window.afSend = type => new Promise(res => {
    const keep = window.__afOnMessage({ type }, {}, res);
    if (keep !== true) setTimeout(() => res(null), 0);
  });
})();
