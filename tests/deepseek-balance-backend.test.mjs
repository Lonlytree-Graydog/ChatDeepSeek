import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../server.js'

test('queries DeepSeek balance with the backend key and never returns the key', async (t) => {
  let received = null
  const upstream = http.createServer((request, response) => {
    received = {
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
    }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(
      JSON.stringify({
        is_available: true,
        balance_infos: [
          {
            currency: 'CNY',
            total_balance: '110.00',
            granted_balance: '10.00',
            topped_up_balance: '100.00',
          },
        ],
      })
    )
  })
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => upstream.close(resolve)))

  const address = upstream.address()
  assert.equal(typeof address, 'object')
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'chatdeepseek-balance-test-'))
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ apiKey: 'balance-key' }))
  const backend = await startServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    distDir: path.resolve('dist'),
    upstreamOrigin: `http://127.0.0.1:${address.port}`,
  })
  t.after(() => new Promise((resolve) => backend.server.close(resolve)))

  const response = await fetch(`http://${backend.host}:${backend.port}/api/user/balance`)
  assert.equal(response.status, 200)
  assert.deepEqual(received, {
    method: 'GET',
    url: '/user/balance',
    authorization: 'Bearer balance-key',
  })
  const body = await response.json()
  assert.equal(body.is_available, true)
  assert.equal(body.balance_infos[0].total_balance, '110.00')
  assert.equal(JSON.stringify(body).includes('balance-key'), false)
})
