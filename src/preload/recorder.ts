// 录音台页面能用的接口
import { contextBridge, ipcRenderer } from 'electron';
import type { RecorderApi } from '../shared/ipc';

const api: RecorderApi = {
  list: () => ipcRenderer.invoke('rec:list'),
  save: (id, data) => ipcRenderer.invoke('rec:save', id, data),
};

contextBridge.exposeInMainWorld('recorder', api);
