/* Recall Autofill — service worker: seeds storage, keyboard shortcuts, right-click menu. */
importScripts('shared/normalize.js', 'shared/defaults.js');

chrome.runtime.onInstalled.addListener(async () => {
  const r = await chrome.storage.local.get(['af_profile', 'af_settings', 'af_answers']);
  const seed = {};
  if (!r.af_profile) seed.af_profile = self.AF.defaults.profile();
  if (!r.af_settings) seed.af_settings = self.AF.defaults.settings();
  if (!r.af_answers) seed.af_answers = {};
  if (Object.keys(seed).length) await chrome.storage.local.set(seed);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'af:fill', title: 'Recall: fill this page', contexts: ['page', 'editable', 'frame'] });
    chrome.contextMenus.create({ id: 'af:learn', title: 'Recall: remember answers on this page', contexts: ['page', 'editable', 'frame'] });
  });
});

function send(tabId, type) {
  chrome.tabs.sendMessage(tabId, { type }).catch(() => { /* no form on this page */ });
}

chrome.contextMenus.onClicked.addListener((info, tab) => { if (tab && tab.id != null) send(tab.id, info.menuItemId); });

chrome.commands.onCommand.addListener(async cmd => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id != null) send(tab.id, cmd === 'fill-page' ? 'af:fill' : 'af:learn');
});
