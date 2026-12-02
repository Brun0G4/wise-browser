import {createServer, request as httpRequest, type IncomingHttpHeaders} from 'node:http'
import {request as httpsRequest} from 'node:https'
import type {Socket} from 'node:net'

function forwarded(headers:IncomingHttpHeaders) {
  const result = {...headers}
  const connection = String(result.connection ?? '').toLowerCase().split(',').map(value=>value.trim())
  for (const key of [...connection,'connection','proxy-connection','proxy-authorization','proxy-authenticate',
    'keep-alive','transfer-encoding','te','trailer','upgrade']) delete result[key]
  return result
}

export async function startProxyBridge(endpoint:string, authorization:string) {
  const upstream = new URL(endpoint)
  const request = upstream.protocol === 'https:' ? httpsRequest : httpRequest
  const options = {hostname:upstream.hostname.replace(/^\[|\]$/g,''), port:upstream.port || (upstream.protocol==='https:'?443:80), agent:false as const}
  const sockets = new Set<Socket>()
  const server = createServer((incoming,response)=>{
    const path = incoming.url ?? ''
    if (!/^http:\/\/[^/]/i.test(path)) {
      response.writeHead(400).end()
      return
    }
    const outgoing = request({...options,method:incoming.method,path,
      headers:{...forwarded(incoming.headers),'proxy-authorization':authorization}}, result=>{
      if (result.statusCode === 407) {
        result.destroy()
        response.writeHead(502,{'Content-Type':'text/plain; charset=utf-8'}).end('Autenticação recusada pelo proxy.')
        return
      }
      response.writeHead(result.statusCode ?? 502,forwarded(result.headers))
      result.on('error',()=>response.destroy())
      result.pipe(response)
    })
    outgoing.setTimeout(30000,()=>outgoing.destroy())
    outgoing.on('error',()=>{if(response.headersSent)response.destroy();else response.writeHead(502).end()})
    response.on('close',()=>outgoing.destroy())
    incoming.on('error',()=>outgoing.destroy())
    incoming.pipe(outgoing)
  })
  server.on('connect',(incoming,client,head)=>{
    const target = incoming.url ?? ''
    if (!/^(?:\[[a-f0-9:]+\]|[a-z0-9.-]+):\d{1,5}$/i.test(target)) {
      client.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
      return
    }
    const tunnel = request({...options,method:'CONNECT',path:target,
      headers:{host:target,'proxy-authorization':authorization}})
    const fail = ()=>client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    tunnel.setTimeout(30000,()=>tunnel.destroy())
    tunnel.on('error',fail)
    client.on('error',()=>tunnel.destroy())
    client.on('close',()=>tunnel.destroy())
    tunnel.on('connect',(result,remote,initial)=>{
      if (result.statusCode !== 200 || client.destroyed) {
        remote.destroy()
        if (!client.destroyed) fail()
        return
      }
      remote.setTimeout(0)
      remote.on('error',()=>client.destroy())
      client.on('close',()=>remote.destroy())
      remote.on('close',()=>client.destroy())
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (initial.length) client.write(initial)
      if (head.length) remote.write(head)
      client.pipe(remote).pipe(client)
    })
    tunnel.end()
  })
  server.on('connection',socket=>{
    sockets.add(socket)
    socket.on('close',()=>sockets.delete(socket))
  })
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve()})
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Não foi possível iniciar a ponte local do proxy.')
  return {url:'http://127.0.0.1:'+address.port,close:()=>{
    server.close()
    for (const socket of sockets) socket.destroy()
  }}
}
