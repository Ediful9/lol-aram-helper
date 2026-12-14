const { app, BrowserWindow, screen } = require('electron')
const path = require('path')
const { execFile } = require('child_process')
const lcuHook = require('./hook.js')
const { parseClientArgs } = require('./lcu-utils.js')

const POLL_INTERVAL = 2000

let win = null
let pollTimer = null
let quitting = false

function createWindow() {
  const area = screen.getPrimaryDisplay().workArea

  win = new BrowserWindow({
    title: 'LoL 大乱斗抢英雄助手',
    width: 460,
    height: 800,
    x: area.x,
    y: area.y + area.height - 800, // 窗口左下角
    maximizable: false,
    resizable: false,
    icon: path.join(__dirname, 'src-render', 'assets', 'ico.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  })
  win.setMenuBarVisibility(false)

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, 'src-render', 'dist-render', 'index.html'))
  } else {
    // 解决终端中文乱码
    if (process.platform === 'win32') {
      require('child_process').execSync('chcp 65001 > nul', { stdio: 'ignore' })
    }
    win.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173')
  }
}

function schedulePoll(delay = POLL_INTERVAL) {
  clearTimeout(pollTimer)
  if (quitting) return
  pollTimer = setTimeout(pollClient, delay)
}

// 查找 LeagueClientUx.exe 并读取命令行中的端口和 token
function pollClient() {
  execFile(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty CommandLine",
    ],
    { windowsHide: true },
    (err, out) => {
      if (quitting) return
      const info = err ? null : parseClientArgs(String(out).trim())
      if (info) {
        // 连接断开（客户端关闭 / 连接失败）后继续轮询
        lcuHook.startLcuHook(info.port, info.token, () => schedulePoll())
      } else {
        schedulePoll()
      }
    },
  )
}

app.whenReady().then(() => {
  createWindow()
  lcuHook.setMainWindow(win)
  schedulePoll(1000)
})

app.on('window-all-closed', () => {
  quitting = true
  clearTimeout(pollTimer)
  lcuHook.stopWs()
  if (process.platform !== 'darwin') app.quit()
})
