/*
 * Recall Autofill — local key-value store on chrome.storage.local.
 *   af_profile  : structured profile (seeded from the resume)
 *   af_answers  : { [questionSignature]: { q, a, kind, opts, hosts, hits, created, updated } }
 *   af_settings : behaviour switches
 *   af_resume   : { name, type, size, data(base64), updatedAt } — loaded only when attaching
 * Nothing leaves the browser.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const K = { profile: 'af_profile', answers: 'af_answers', settings: 'af_settings', resume: 'af_resume' };

  const dirty = new Set();
  let timer = null;

  const S = AF.store = {
    KEYS: K,
    profile: null,
    answers: {},
    settings: null,
    listeners: new Set(),
    ready: false,

    async init() {
      const r = await chrome.storage.local.get([K.profile, K.answers, K.settings]);
      S.profile = r[K.profile] || AF.defaults.profile();
      S.answers = r[K.answers] || {};
      S.settings = Object.assign(AF.defaults.settings(), r[K.settings] || {});
      if (!r[K.profile]) await chrome.storage.local.set({ [K.profile]: S.profile });
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area !== 'local') return;
        if (ch[K.profile]) S.profile = ch[K.profile].newValue || AF.defaults.profile();
        if (ch[K.settings]) S.settings = Object.assign(AF.defaults.settings(), ch[K.settings].newValue || {});
        if (ch[K.answers]) {
          const fresh = ch[K.answers].newValue || {};
          for (const k of dirty) if (S.answers[k]) fresh[k] = S.answers[k];
          S.answers = fresh;
        }
        S.listeners.forEach(fn => { try { fn(ch); } catch (e) { /* ignore */ } });
      });
      S.ready = true;
      return S;
    },

    onChange(fn) { S.listeners.add(fn); return () => S.listeners.delete(fn); },

    async saveProfile(p) { S.profile = p; await chrome.storage.local.set({ [K.profile]: p }); },
    async saveSettings(s) { S.settings = Object.assign(AF.defaults.settings(), s); await chrome.storage.local.set({ [K.settings]: S.settings }); },

    putAnswer(key, entry) {
      const now = Date.now();
      const prev = S.answers[key];
      const hosts = new Set((prev && prev.hosts) || []);
      if (entry.host) hosts.add(entry.host);
      S.answers[key] = {
        q: entry.q || (prev && prev.q) || key,
        a: entry.a,
        kind: entry.kind || (prev && prev.kind) || 'text',
        opts: entry.opts && entry.opts.length ? entry.opts : (prev && prev.opts) || [],
        hosts: [...hosts].slice(-10),
        hits: (prev && prev.hits) || 0,
        created: (prev && prev.created) || now,
        updated: now,
      };
      S._queue(key);
    },

    touchAnswer(key) {
      const e = S.answers[key];
      if (!e) return;
      e.hits = (e.hits || 0) + 1;
      e.used = Date.now();
      S._queue(key);
    },

    deleteAnswer(key) {
      if (!(key in S.answers)) return;
      S.answers[key] = undefined;
      delete S.answers[key];
      S._queue(key, true);
    },

    _deleted: new Set(),
    _queue(key, del) {
      dirty.add(key);
      if (del) S._deleted.add(key); else S._deleted.delete(key);
      clearTimeout(timer);
      timer = setTimeout(S.flush, 400);
    },

    /** Merge with what's stored so two tabs learning at once don't overwrite each other. */
    async flush() {
      if (!dirty.size) return;
      const keys = [...dirty];
      dirty.clear();
      const cur = (await chrome.storage.local.get(K.answers))[K.answers] || {};
      for (const k of keys) {
        if (S._deleted.has(k)) { delete cur[k]; S._deleted.delete(k); } else if (S.answers[k]) cur[k] = S.answers[k];
      }
      for (const k of dirty) if (S.answers[k]) cur[k] = S.answers[k]; // learned while we awaited
      S.answers = cur;
      await chrome.storage.local.set({ [K.answers]: cur });
    },

    async replaceAnswers(obj) { S.answers = obj || {}; await chrome.storage.local.set({ [K.answers]: S.answers }); },

    async getResume() { return (await chrome.storage.local.get(K.resume))[K.resume] || null; },
    async setResume(r) { if (r) await chrome.storage.local.set({ [K.resume]: r }); else await chrome.storage.local.remove(K.resume); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
