import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('pc', {
  load: () => ipcRenderer.invoke('load'),
  save: (v: unknown) => ipcRenderer.send('save', v),
  run: (c: unknown) => ipcRenderer.send('run', c),
  begin: (labels: unknown) => ipcRenderer.send('begin', labels),
  share: () => ipcRenderer.send('share'),
  finish: () => ipcRenderer.send('finish'),
  show: () => ipcRenderer.send('show'),
  hide: () => ipcRenderer.send('hide'),
  login: (on: boolean) => ipcRenderer.send('login', on),
  copy: (text: string) => ipcRenderer.send('copy', text),
  paste: () => ipcRenderer.invoke('paste') as Promise<string>,
  openLink: (url: string) => ipcRenderer.send('openLink', url),
  resize: (mode: 'home' | 'android' | 'windows') => ipcRenderer.send('resize', mode),
  setCapture: (on: boolean) => ipcRenderer.invoke('setCapture', on) as Promise<boolean>,
  setFullscreen: (on: boolean) => ipcRenderer.send('setFullscreen', on),
  stop: () => ipcRenderer.send('stop'),
  onStop: (f: () => void) => ipcRenderer.on('stop', () => f()),
  onScreen: (f: (s: unknown) => void) => ipcRenderer.on('screen', (_e, s) => f(s)),
  onLabels: (f: (l: unknown) => void) => ipcRenderer.on('labels', (_e, l) => f(l)),
  onRemoteKey: (f: (code: string, down: boolean) => void) =>
    ipcRenderer.on('remote-key', (_e, code: string, down: boolean) => f(code, down)),
  onCaptureEscape: (f: () => void) => ipcRenderer.on('capture-escape', () => f()),
  onBlurRelease: (f: () => void) => ipcRenderer.on('blur-release', () => f()),
  onFullscreen: (f: (on: boolean) => void) => ipcRenderer.on('fullscreen', (_e, on: boolean) => f(on)),
});
