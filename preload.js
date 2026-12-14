// 预加载脚本：只把白名单内的 IPC 通道暴露给页面，页面本身不再拥有 Node 权限
const { contextBridge, ipcRenderer } = require('electron')

const ON_CHANNELS = [
  'wsClose',
  'loginGame',
  'ownedChampions',
  'rankedStats',
  'skinList',
  'gameZt',
  'gameYes',
  'champSession',
  'subsetChampions',
]

const INVOKE_CHANNELS = [
  'swapBench',
  'pickChampion',
  'acceptMatch',
  'startSearch',
  'stopSearch',
  'getLobby',
  'getPickable',
]

contextBridge.exposeInMainWorld('lcu', {
  on(channel, cb) {
    if (!ON_CHANNELS.includes(channel)) throw new Error('非法通道: ' + channel)
    const listener = (_evt, data) => cb(data)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  },
  invoke(channel, data) {
    if (!INVOKE_CHANNELS.includes(channel)) return Promise.reject(new Error('非法通道: ' + channel))
    return ipcRenderer.invoke(channel, data)
  },
})
