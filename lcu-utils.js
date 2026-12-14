// 主进程用的纯函数（无 Electron 依赖，便于单元测试）

/**
 * 从 LeagueClientUx.exe 的命令行中解析 LCU 端口和 token
 * @param {string} cmdLine
 * @returns {{port: string, token: string} | null}
 */
function parseClientArgs(cmdLine) {
  if (!cmdLine) return null
  const port = cmdLine.match(/--app-port=(\d+)/)?.[1]
  const token = cmdLine.match(/--remoting-auth-token=([^"\s]+)/i)?.[1]
  if (!port || !token) return null
  return { port, token }
}

/** 生成 LCU Basic 认证头 */
function getAuthHeader(token) {
  return 'Basic ' + Buffer.from(`riot:${token}`).toString('base64')
}

module.exports = { parseClientArgs, getAuthHeader }
