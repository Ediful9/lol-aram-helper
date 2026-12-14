// 一条命令启动开发环境：先启动 Vite 开发服务器，再启动 Electron
// 关闭 Electron 窗口会同时停止 Vite；Ctrl+C 会同时关闭两者
import { createServer } from 'vite'
import { spawn } from 'node:child_process'
import electronPath from 'electron'

const server = await createServer({ configFile: 'vite.config.js' })
await server.listen()
server.printUrls()

// 端口被占用时 Vite 会换端口，把实际地址传给 Electron
const url = server.resolvedUrls?.local?.[0] ?? `http://localhost:${server.config.server.port}`

const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
})

let exiting = false
async function shutdown(code = 0) {
  if (exiting) return
  exiting = true
  if (child.exitCode === null) child.kill()
  await server.close()
  process.exit(code)
}

child.on('exit', (code) => shutdown(code ?? 0))
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
