// 纸条本页面能用的接口
import { contextBridge, ipcRenderer } from 'electron';
import type { BookApi, BookData } from '../shared/ipc';

const api: BookApi = {
  getData: () => ipcRenderer.invoke('book:get'),
  saveSettings: (patch) => ipcRenderer.invoke('book:save-settings', patch),
  setAutostart: (enabled) => ipcRenderer.invoke('book:set-autostart', enabled),
  answerAutostart: (yes) => ipcRenderer.invoke('book:answer-autostart', yes),
  markNotesSeen: (ids) => ipcRenderer.send('book:seen', ids),
  onTab: (cb) => void ipcRenderer.on('book:tab', (_e, tab: BookData['tab']) => cb(tab)),
};

contextBridge.exposeInMainWorld('book', api);
