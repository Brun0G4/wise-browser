import {request as httpRequest} from 'node:http'
import {request as httpsRequest} from 'node:https'
import {connect as tlsConnect, type TLSSocket} from 'node:tls'
import type {Duplex} from 'node:stream'
import type {ProxyTestResult} from './types'

export async function testHttpProxy(endpoint:string, authorization:string|null):Promise<ProxyTestResult> {
  const proxy = new URL(endpoint)
  const target = 'example.com'
  const authority = target+':443'
  const request = proxy.protocol === 'https:' ? httpsRequest : httpRequest
  const started = performance.now()
  return new Promise(resolve=>{
    let tunnel:Duplex|undefined
    let secure:TLSSocket|undefined
    let finished = false
    const probe = request({
      hostname:proxy.hostname.replace(/^\[|\]$/g,''), port:proxy.port || (proxy.protocol==='https:'?443:80),
      method:'CONNECT',path:authority,agent:false,
      headers:{host:authority,...(authorization?{'proxy-authorization':authorization}:{})}
    })
    const timer = setTimeout(()=>finish(false,'Tempo limite excedido ao testar o proxy.'),10000)
    function finish(ok:boolean,message?:string) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      secure?.destroy()
      tunnel?.destroy()
      probe.destroy()
      const latencyMs = ok ? Math.round(performance.now()-started) : null
      resolve({ok,latencyMs,message:message ?? 'Proxy funcional. Conexão HTTPS verificada em '+latencyMs+' ms.'})
    }
    probe.on('error',error=>{
      const code = (error as NodeJS.ErrnoException).code
      const message = code==='ENOTFOUND' ? 'O endereço do proxy não foi encontrado.' :
        code==='ECONNREFUSED' ? 'O endereço e a porta do proxy recusaram a conexão.' :
        'Falha ao conectar ao proxy. Confira endereço, porta e protocolo.'
      finish(false,message)
    })
    probe.on('connect',(response,socket,head)=>{
      tunnel = socket
      socket.on('error',()=>finish(false,'A conexão pelo proxy foi interrompida.'))
      const status = response.statusCode
      if (status === 407) {
        finish(false,authorization
          ? 'O proxy recusou a autenticação (407). Confira usuário, senha e permissões no provedor.'
          : 'O proxy exige autenticação (407). Cole a linha completa com usuário e senha.')
        return
      }
      if (status !== 200) {
        finish(false,'O proxy recusou o túnel HTTPS'+(status?' (HTTP '+status+')':'.'))
        return
      }
      if (head.length) socket.unshift(head)
      secure = tlsConnect({socket,servername:target,rejectUnauthorized:true})
      secure.once('error',()=>finish(false,'O túnel abriu, mas a conexão TLS com '+target+' falhou.'))
      secure.once('secureConnect',()=>finish(true))
    })
    probe.end()
  })
}
