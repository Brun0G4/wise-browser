const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createServer} = require('node:http')
const {once} = require('node:events')
const {testHttpProxy} = require('../out/desktop/proxy-test.js')

test('o teste prévio distingue credenciais ausentes e recusadas de um túnel bloqueado',async t=>{
  const authorization = 'Basic '+Buffer.from('fixture:secret').toString('base64')
  const server = createServer()
  server.on('connect',(request,socket)=>{
    socket.on('error',()=>{})
    assert.equal(request.url,'example.com:443')
    const status = request.headers['proxy-authorization'] === authorization ? '403 Forbidden' : '407 Proxy Authentication Required'
    socket.end('HTTP/1.1 '+status+'\r\nConnection: close\r\n\r\n')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const endpoint = 'http://127.0.0.1:'+server.address().port
  assert.match((await testHttpProxy(endpoint,null)).message,/exige autenticação \(407\)/)
  assert.match((await testHttpProxy(endpoint,'Basic invalid')).message,/recusou a autenticação \(407\)/)
  assert.match((await testHttpProxy(endpoint,authorization)).message,/HTTP 403/)
})
