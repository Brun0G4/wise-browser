const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createServer, get, request} = require('node:http')
const {once} = require('node:events')
const {startProxyBridge} = require('../out/desktop/proxy-bridge.js')

test('o proxy local autentica HTTP e CONNECT sem expor desafios ao Chrome',async t=>{
  const token = 'Basic '+Buffer.from('fixture:secret').toString('base64')
  const upstream = createServer((incoming,response)=>{
    if (incoming.headers['proxy-authorization'] !== token) {
      response.writeHead(407,{'Proxy-Authenticate':'Basic realm="fixture"'}).end()
      return
    }
    response.end(incoming.url)
  })
  upstream.on('connect',(incoming,socket)=>{
    if (incoming.headers['proxy-authorization'] !== token) {
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n')
      return
    }
    socket.on('data',data=>socket.write(data))
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
  })
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  const endpoint = 'http://127.0.0.1:'+upstream.address().port
  const bridge = await startProxyBridge(endpoint,token)
  const invalid = await startProxyBridge(endpoint,'Basic invalid')
  t.after(()=>{bridge.close();invalid.close();upstream.close()})

  function fetch(url) {
    return new Promise((resolve,reject)=>{
      get(url,{path:'http://example.invalid/test',headers:{'Proxy-Authorization':'Basic ignored'}},async response=>{
        try {
          let body = ''
          for await (const chunk of response) body += chunk
          resolve({status:response.statusCode,challenge:response.headers['proxy-authenticate'],contentType:response.headers['content-type'],body})
        } catch(error) {reject(error)}
      }).on('error',reject)
    })
  }
  assert.deepEqual(await fetch(bridge.url),{status:200,challenge:undefined,contentType:undefined,body:'http://example.invalid/test'})
  const refused = await fetch(invalid.url)
  assert.equal(refused.status,502)
  assert.equal(refused.challenge,undefined)
  assert.equal(refused.contentType,'text/plain; charset=utf-8')
  assert.match(refused.body,/Autenticação recusada/)

  const connect = request(bridge.url,{method:'CONNECT',path:'example.invalid:443'})
  const connected = once(connect,'connect')
  connect.end()
  const [response,socket] = await connected
  assert.equal(response.statusCode,200)
  const data = once(socket,'data')
  socket.write('bytes de teste')
  assert.equal(String((await data)[0]),'bytes de teste')
  socket.destroy()
})
