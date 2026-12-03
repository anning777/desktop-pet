// 小人页面能用的接口
import { contextBridge, ipcRenderer } from 'electron';
import type { BubbleMsg, Effect, PetApi, PetInit, PetView } from '../shared/ipc';

const api: PetApi = {
  onInit: (cb) => void ipcRenderer.on('pet:init', (_e, init: PetInit) => cb(init)),
  onView: (cb) => void ipcRenderer.on('pet:view', (_e, view: PetView) => cb(view)),
  onEffect: (cb) => void ipcRenderer.on('pet:effect', (_e, effect: Effect) => cb(effect)),
  onBubble: (cb) => void ipcRenderer.on('pet:bubble', (_e, bubble: BubbleMsg | null) => cb(bubble)),
  onPlay: (cb) => void ipcRenderer.on('pet:play', (_e, url: string, volume: number) => cb(url, volume)),
  onStopVoice: (cb) => void ipcRenderer.on('pet:stop-voice', () => cb()),
  onTilt: (cb) => void ipcRenderer.on('pet:tilt', (_e, deg: number) => cb(deg)),
  onRoom: (cb) => void ipcRenderer.on('pet:room', (_e, room: { left: number; right: number; top: number }) => cb(room)),
  onPassthrough: (cb) => void ipcRenderer.on('pet:passthrough', (_e, ignore: boolean) => cb(ignore)),
  onPressed: (cb) => void ipcRenderer.on('pet:pressed', () => cb()),
  onMouseAt: (cb) => void ipcRenderer.on('pet:mouse-at', (_e, p: { x: number; y: number } | null) => cb(p)),
  setHover: (hover) => ipcRenderer.send('pet:hover', hover),
  pointer: (kind, at) => ipcRenderer.send('pet:pointer', kind, at),
  contextMenu: () => ipcRenderer.send('pet:menu'),
  ready: () => ipcRenderer.send('pet:ready'),
};

contextBridge.exposeInMainWorld('pet', api);
