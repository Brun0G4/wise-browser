import { isIP } from 'node:net'
import type { ProfileInput, Settings } from './types'

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Dados inválidos.')
  return value as Record<string, unknown>
}
export function string(value: unknown, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()) || value.includes('\0')) {
    throw new Error('Confira os campos e seus limites de tamanho.')
  }
  return value.trim()
}
export function id(value: unknown): string {
  const result = string(value, 36, true)
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(result)) throw new Error('Identificador inválido.')
  return result
}
export function color(value: unknown): string {
  const result = string(value, 7, true)
  if (!/^#[0-9a-f]{6}$/i.test(result)) throw new Error('Cor inválida.')
  return result
}
export function home(value: unknown): string {
  const result = string(value, 2048)
  if (!result) return ''
  try {
    const url = new URL(result)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {}
  throw new Error('Informe uma página inicial HTTP ou HTTPS sem credenciais.')
}
export function proxy(value: unknown): string {
  const result = string(value, 512)
  if (!result) return ''
  const match = /^(https?|socks[45]):\/\/(\[[a-f0-9:]+\]|[a-z0-9.-]+):(\d{1,5})$/i.exec(result)
  if (!match || Number(match[3]) < 1 || Number(match[3]) > 65535 ||
      (match[2].startsWith('[') && isIP(match[2].slice(1,-1)) !== 6)) {
    throw new Error('Use protocolo://host:porta sem credenciais. HTTP, HTTPS, SOCKS4 e SOCKS5 são aceitos.')
  }
  return result.toLowerCase()
}
export function userAgent(value:unknown):string {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.length>512 || /[^\x20-\x7e]/.test(value)) {
    throw new Error('Informe um User-Agent de até 512 caracteres ASCII, em uma única linha.')
  }
  return value.trim()
}
export function profileInput(value: unknown): ProfileInput {
  const row = object(value)
  if (!Array.isArray(row.tags)) throw new Error('Etiquetas inválidas.')
  const browser = row.browser === undefined ? 'chrome' : row.browser
  const screen = row.screen === undefined ? 'desktop' : row.screen
  if (browser !== 'chrome' && browser !== 'edge') throw new Error('Navegador inválido.')
  if (screen !== 'desktop' && screen !== 'mobile') throw new Error('Modo de tela inválido.')
  if (row.clearCacheOnClose!==undefined && typeof row.clearCacheOnClose!=='boolean') throw new Error('Opção de limpeza de cache inválida.')
  return {browser,screen,clearCacheOnClose:row.clearCacheOnClose===true,userAgent:userAgent(row.userAgent),name:string(row.name,120,true), group:row.group === null ? null : id(row.group),
    tags:[...new Set(row.tags.map(id))], notes:string(row.notes,8000), home:home(row.home), proxy:proxy(row.proxy)}
}
export function settingsInput(value: unknown): Settings {
  const row = object(value)
  if (row.theme !== 'light' && row.theme !== 'dark' && row.theme !== 'system' && row.theme !== 'black-dezember') throw new Error('Tema inválido.')
  if (typeof row.login !== 'boolean' || typeof row.reopen !== 'boolean') throw new Error('Preferências de início inválidas.')
  if (row.clearCacheOnCloseByDefault!==undefined && typeof row.clearCacheOnCloseByDefault!=='boolean') throw new Error('Opção global de limpeza de cache inválida.')
  const discoveryBrowser = row.discoveryBrowser ?? 'chrome'
  if (discoveryBrowser !== 'chrome' && discoveryBrowser !== 'edge') throw new Error('Selecione o navegador de origem.')
  return {clearCacheOnCloseByDefault:row.clearCacheOnCloseByDefault===true,chromium:string(row.chromium??'',1024),extensionUrl:string(row.extensionUrl??'',2048),extensionFolder:string(row.extensionFolder??'',1024),discoveryBrowser,theme:row.theme, login:row.login, reopen:row.reopen, chrome:string(row.chrome,1024), root:string(row.root,1024,true), home:home(row.home)}
}
