import test from 'node:test'
import assert from 'node:assert/strict'
import utils from '../lcu-utils.js'

const { parseClientArgs, getAuthHeader } = utils

test('parseClientArgs 解析端口和 token', () => {
  const cmd = '"C:/Riot Games/LeagueClientUx.exe" "--remoting-auth-token=AbC_123-x" "--app-port=54321" "--app-pid=1"'
  assert.deepEqual(parseClientArgs(cmd), { port: '54321', token: 'AbC_123-x' })
})

test('parseClientArgs 无引号参数', () => {
  const cmd = 'LeagueClientUx.exe --app-port=1234 --remoting-auth-token=tok'
  assert.deepEqual(parseClientArgs(cmd), { port: '1234', token: 'tok' })
})

test('parseClientArgs 缺少参数返回 null', () => {
  assert.equal(parseClientArgs(''), null)
  assert.equal(parseClientArgs(undefined), null)
  assert.equal(parseClientArgs('--app-port=1234'), null)
})

test('getAuthHeader', () => {
  assert.equal(getAuthHeader('abc'), 'Basic ' + Buffer.from('riot:abc').toString('base64'))
})
