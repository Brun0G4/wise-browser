import {safeStorage} from 'electron'
import {proxy} from './validation'

const separator = '|dpapi|'
const inline = /^(?:(https?):\/\/)?(\[[a-f0-9:]+\]|[a-z0-9.-]+):(\d{1,5}):([^:\r\n]+):([^\r\n]+)$/i

export function proxyEndpoint(stored:string) {
  return stored.split(separator,1)[0]
}

export function saveProxy(value:string, previous='') {
  const match = inline.exec(value)
  if (!match) {
    const endpoint = proxy(value)
    return endpoint && endpoint === proxyEndpoint(previous) ? previous : endpoint
  }
  const endpoint = proxy((match[1] || 'http')+'://'+match[2]+':'+match[3])
  if (!safeStorage.isEncryptionAvailable()) throw new Error('A criptografia de credenciais do Windows está indisponível.')
  return endpoint+separator+safeStorage.encryptString(match[4]+':'+match[5]).toString('base64')
}

export const hasProxyCredentials = (stored:string) => stored.includes(separator)

export function proxyAuthorization(stored:string) {
  const offset = stored.indexOf(separator)
  if (offset === -1) return null
  try {
    const credentials = safeStorage.decryptString(Buffer.from(stored.slice(offset+separator.length),'base64'))
    return 'Basic '+Buffer.from(credentials,'utf8').toString('base64')
  } catch {
    throw new Error('Não foi possível ler as credenciais do proxy. Cole a linha completa novamente.')
  }
}
