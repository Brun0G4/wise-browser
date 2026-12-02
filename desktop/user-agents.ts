import {userAgent} from './validation'

export function parseUserAgents(content:string) {
  const entries = new Set<string>()
  let ignored = 0
  for (const line of content.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)) {
    if (!line.trim()) continue
    try {
      const value = userAgent(line.trim())
      if (entries.has(value)) ignored++
      else entries.add(value)
    } catch { ignored++ }
  }
  if (!entries.size) throw new Error('O arquivo precisa ter ao menos um User-Agent válido, um por linha.')
  return {entries:[...entries],ignored}
}
