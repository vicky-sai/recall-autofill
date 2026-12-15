/* Recall Autofill — toolbar popup. */
(async function () {
  'use strict';
  const S = AF.store;
  await S.init();
  const $ = id => document.getElementById(id);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  const send = type => new Promise(res => {
    if (!tab || tab.id == null) return res(null);
    chrome.tabs.sendMessage(tab.id, { type }, r => { void chrome.runtime.lastError; res(r || null); });
  });

  function renderStatus(r) {
    if (!r) {
      $('status').textContent = 'No application form detected on this page.';
      $('fill').disabled = $('learn').disabled = true;
      return;
    }
    const s = r.summary || {};
    const job = [r.jobTitle, r.company].filter(Boolean).join(' · ');
    $('status').innerHTML = '';
    const line1 = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = String(s.fields || 0);
    line1.append(b, ` fields on ${r.ats !== 'generic' ? r.ats : r.host}`);
    $('status').append(line1);
    if (job) { const j = document.createElement('div'); j.textContent = job; $('status').append(j); }
    const filled = (s.profile || 0) + (s.memory || 0) + (s.fuzzy || 0) + (s.learned || 0);
    if (filled || s.needs) {
      const l = document.createElement('div');
      l.textContent = `${filled} filled · ${s.needs || 0} need you`;
      $('status').append(l);
    }
  }

  renderStatus(await send('af:status'));

  $('fill').onclick = async () => {
    $('fill').disabled = true; $('fill').textContent = 'Filling…';
    const r = await send('af:fill');
    $('fill').disabled = false; $('fill').textContent = 'Fill this page';
    renderStatus(r ? Object.assign({}, await send('af:status'), r) : await send('af:status'));
  };
  $('learn').onclick = async () => {
    const r = await send('af:learn');
    $('learn').textContent = r ? `Remembered ${r.learned}` : 'Nothing to remember';
    renderStats();
  };
  $('panel').onclick = () => send('af:panel');
  $('options').onclick = e => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

  $('auto').checked = S.settings.autoFill !== 'off';
  $('auto').onchange = async () => {
    await S.saveSettings(Object.assign({}, S.settings, { autoFill: $('auto').checked ? (S.settings.autoFill === 'all' ? 'all' : 'ats') : 'off' }));
  };

  function renderStats() {
    const n = Object.keys(S.answers).length;
    $('stats').textContent = `${n} remembered answer${n === 1 ? '' : 's'} stored locally.`;
  }
  renderStats();
})();
