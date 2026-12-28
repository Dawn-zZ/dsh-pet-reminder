import test from 'node:test'
import assert from 'node:assert/strict'
import { isLoopbackRequest, isSameOriginRequest } from '../src/runtime/app.js'

const request = ({ address = '127.0.0.1', headers = {} } = {}) => ({
  socket: { remoteAddress: address },
  headers: { host: '127.0.0.1:60898', ...headers },
})

test('重载路由只接受回环地址与同源请求', () => {
  assert.equal(isLoopbackRequest(request()), true)
  assert.equal(isLoopbackRequest(request({ address: '::ffff:127.0.0.1' })), true)
  assert.equal(isLoopbackRequest(request({ headers: { host: 'localhost:60898' } })), true)
  assert.equal(isLoopbackRequest(request({ address: '192.168.1.5' })), false)
  assert.equal(isLoopbackRequest(request({ headers: { host: 'evil.example:60898' } })), false)

  assert.equal(isSameOriginRequest(request({ headers: { origin: 'http://127.0.0.1:60898' } })), true)
  assert.equal(isSameOriginRequest(request({ headers: { origin: 'http://localhost:60898' } })), true)
  assert.equal(isSameOriginRequest(request({ headers: { 'sec-fetch-site': 'same-origin' } })), true)
  assert.equal(isSameOriginRequest(request({ headers: { origin: 'http://127.0.0.1:60999' } })), false)
  assert.equal(isSameOriginRequest(request({ headers: { origin: 'https://evil.example' } })), false)
  assert.equal(isSameOriginRequest(request({ headers: { origin: 'not-a-url' } })), false)
  assert.equal(isSameOriginRequest(request({ headers: { 'sec-fetch-site': 'cross-site', origin: 'http://127.0.0.1:60898' } })), false)
})
