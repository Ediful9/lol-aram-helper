const WebSocket = require('ws')
const axios = require('axios')
const https = require('https')
const { ipcMain } = require('electron')
const { getAuthHeader } = require('./lcu-utils.js')

let ws = null
let lolPort = null
let lolToken = null
let onCloseCb = null
let win = null
let loadedSummonerId = null // 已拉取过附加数据（英雄/段位/皮肤）的账号，避免重复请求

// 忽略 LCU 自签名证书
const agent = new https.Agent({ rejectUnauthorized: false })

// main 调用，把窗口传进来
function setMainWindow(windowInstance) {
  win = windowInstance
}

function winAlive() {
  return win && !win.isDestroyed()
}

// 安全地给前端发消息（窗口关闭后不再发送）
function send(channel, data) {
  if (winAlive()) win.webContents.send(channel, data)
}

/**
 * 入口：main.js 传入 port、token 和断开回调
 * onClose 在当前连接每次断开（包括连接失败）时都会被调用
 */
function startLcuHook(port, token, onClose) {
  if (!port || !token) {
    console.log('[Hook] port/token不能为空')
    return
  }
  stopWs()
  lolPort = port
  lolToken = token
  onCloseCb = onClose
  connectWs(port, token)
}

// axios 简易封装调用 LCU 接口
async function lcuHttp(method, path, data = null) {
  if (!lolPort || !lolToken) return { status: false, data: '未连接客户端' }
  const cfg = {
    method,
    url: `https://127.0.0.1:${lolPort}${path}`,
    headers: { Authorization: getAuthHeader(lolToken) },
    httpsAgent: agent,
    timeout: 5000,
  }
  if (data) cfg.data = data
  try {
    const res = await axios(cfg)
    return { status: true, data: res.data }
  } catch (err) {
    console.log('[LCU HTTP] 请求失败', method, path, err.message)
    return { status: false, data: err.message }
  }
}

// 拉取账号相关数据推给前端；summoner 可直接传入（来自 WS 事件），否则主动请求
async function loadSummoner(summoner) {
  if (!summoner) {
    const res = await lcuHttp('GET', '/lol-summoner/v1/current-summoner')
    if (!res.status) return // 客户端尚未登录，等待 current-summoner 事件
    summoner = res.data
  }
  if (!summoner?.summonerId) return
  send('loginGame', { data: summoner })

  if (loadedSummonerId === summoner.summonerId) return
  loadedSummonerId = summoner.summonerId

  const [champs, ranked, skins] = await Promise.all([
    lcuHttp('GET', '/lol-champions/v1/owned-champions-minimal'),
    lcuHttp('GET', '/lol-ranked/v1/current-ranked-stats'),
    lcuHttp('GET', `/lol-champions/v1/inventories/${summoner.summonerId}/skins-minimal`),
  ])
  if (champs.status) send('ownedChampions', champs)
  if (ranked.status) send('rankedStats', ranked)
  if (skins.status) send('skinList', skins)
}

// 连接建立后主动同步一次当前状态（无论先开客户端还是先开助手）
async function syncState() {
  await loadSummoner()

  const phase = await lcuHttp('GET', '/lol-gameflow/v1/gameflow-phase')
  if (phase.status) send('gameZt', phase)

  const lobby = await lcuHttp('GET', '/lol-lobby/v2/lobby')
  if (lobby.status) send('gameYes', { eventType: 'Update', data: lobby.data })

  const session = await lcuHttp('GET', '/lol-champ-select/v1/session')
  if (session.status) send('champSession', { eventType: 'Update', data: session.data })
}

function handlePhase(phase) {
  if (!winAlive()) return
  if (phase === 'ChampSelect') {
    win.setAlwaysOnTop(true) // 窗口置顶
    win.restore() // 恢复最小化
  } else if (phase === 'GameStart' || phase === 'InProgress') {
    win.setAlwaysOnTop(false)
    win.minimize()
  } else {
    win.setAlwaysOnTop(false)
  }
}

// WS 连接
function connectWs(port, token) {
  const socket = new WebSocket(`wss://127.0.0.1:${port}`, ['wamp'], {
    headers: { Authorization: getAuthHeader(token) },
    rejectUnauthorized: false,
  })
  ws = socket

  socket.on('open', () => {
    if (socket !== ws) return
    console.log('[Hook WS] 连接成功，订阅 OnJsonApiEvent')
    socket.send('[5,"OnJsonApiEvent"]') // 订阅所有消息
    syncState().catch((e) => console.log('[Hook] 同步状态失败', e.message))
  })

  socket.on('message', (msg) => {
    if (socket !== ws) return
    let res
    try {
      res = JSON.parse(msg.toString())[2]
    } catch {
      return // 非 JSON（如订阅确认），忽略
    }
    if (!res?.uri) return

    switch (res.uri) {
      case '/lol-lobby-team-builder/champ-select/v1/subset-champion-list':
        send('subsetChampions', res)
        break
      case '/lol-lobby/v2/lobby':
        send('gameYes', res)
        break
      case '/lol-summoner/v1/current-summoner':
        if (res.data) loadSummoner(res.data).catch(() => {})
        break
      case '/lol-gameflow/v1/gameflow-phase':
        send('gameZt', res)
        handlePhase(res.data)
        break
      case '/lol-champ-select/v1/session':
        send('champSession', res)
        break
    }
  })

  socket.on('close', () => {
    // 只处理当前连接；被替换掉的旧连接关闭时不影响新连接
    if (socket !== ws) return
    console.log('[Hook WS] 连接断开')
    ws = null
    lolPort = null
    lolToken = null
    loadedSummonerId = null
    send('wsClose', {})
    const cb = onCloseCb
    onCloseCb = null
    if (cb) cb()
  })

  socket.on('error', (e) => {
    console.log('[Hook WS] 错误：', e.message)
    // 'error' 之后 ws 库会触发 'close'，重连在 close 中处理
  })
}

// 主动停止（关闭窗口 / 切换连接时）：不触发重连回调
function stopWs() {
  onCloseCb = null
  if (ws) {
    const old = ws
    ws = null
    old.terminate()
  }
  lolPort = null
  lolToken = null
  loadedSummonerId = null
}

// ========= IPC：页面发来的指令 =========

// 大乱斗：与板凳席英雄交换
ipcMain.handle('swapBench', async (_evt, { championId }) => {
  return lcuHttp('POST', '/lol-champ-select/v1/session/bench/swap/' + Number(championId))
})

// 选择并锁定英雄（actionId 必须是选人会话中的 action.id，而不是 cellId）
ipcMain.handle('pickChampion', async (_evt, { actionId, championId }) => {
  return lcuHttp('PATCH', '/lol-champ-select/v1/session/actions/' + Number(actionId), {
    championId: Number(championId),
    completed: true,
  })
})

ipcMain.handle('acceptMatch', async () => {
  return lcuHttp('POST', '/lol-matchmaking/v1/ready-check/accept')
})

ipcMain.handle('startSearch', async () => {
  return lcuHttp('POST', '/lol-lobby/v2/lobby/matchmaking/search')
})

ipcMain.handle('stopSearch', async () => {
  return lcuHttp('DELETE', '/lol-lobby/v2/lobby/matchmaking/search')
})

ipcMain.handle('getLobby', async () => {
  return lcuHttp('GET', '/lol-lobby/v2/lobby')
})

// 本局可选英雄 ID（包含周免）
ipcMain.handle('getPickable', async () => {
  return lcuHttp('GET', '/lol-champ-select/v1/pickable-champion-ids')
})

module.exports = {
  startLcuHook,
  stopWs,
  lcuHttp,
  setMainWindow,
}
