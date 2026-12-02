import {cp,lstat,open,readdir,realpath} from 'node:fs/promises'
import {isAbsolute,join,relative,sep} from 'node:path'

const portableFolder = 'wise-extension'

export async function hasBundledManifest(profile:string):Promise<boolean> {
  try { return (await lstat(join(profile,portableFolder,'manifest.json'))).isFile() } catch { return false }
}

async function checkExtensionTree(folder:string) {
  for (const entry of await readdir(folder,{withFileTypes:true})) {
    const path = join(folder,entry.name)
    if (relative(folder,await realpath(path)).toLowerCase()!==entry.name.toLowerCase() ||
        (!entry.isDirectory() && !entry.isFile())) {
      throw new Error('A extensão portátil deve conter apenas pastas e arquivos locais, sem atalhos ou links.')
    }
    if (entry.isDirectory()) await checkExtensionTree(path)
  }
}

export async function bundledExtension(profile:string):Promise<string|null> {
  const folder = join(profile,portableFolder)
  const info = await lstat(folder).catch(error=>{
    if (error.code==='ENOENT') return null
    throw error
  })
  if (!info) return null
  const resolved = await extensionFolder(folder)
  if (!info.isDirectory() || relative(await realpath(profile),resolved)!==portableFolder || resolved.includes(',')) {
    throw new Error('A pasta da extensão portátil deve estar dentro do perfil e seu caminho não pode conter vírgulas.')
  }
  await checkExtensionTree(resolved)
  return resolved
}

export async function bundleExtension(source:string,profile:string) {
  const folder = await extensionFolder(source)
  const target = join(profile,portableFolder)
  const inside = relative(folder,target)
  if (!inside || (inside!=='..' && !inside.startsWith('..'+sep) && !isAbsolute(inside))) {
    throw new Error('A pasta da extensão deve estar separada da pasta que recebe os Browsers.')
  }
  await checkExtensionTree(folder)
  await cp(folder,target,{recursive:true,force:false,errorOnExist:true})
  await bundledExtension(profile)
}

export function extensionStoreUrl(value:string):string {
  if (!value) return ''
  try {
    const url = new URL(value)
    const id = /^(?:\/(?:[a-z]{2}(?:-[a-z]{2})?))?\/detail\/(?:[^/]+\/)?([a-p]{32})\/?$/i.exec(url.pathname)?.[1]
    if (url.origin==='https://chromewebstore.google.com' && !url.username && !url.password && id) {
      return url.origin+url.pathname
    }
  } catch {}
  throw new Error('Informe a URL da página de uma extensão na Chrome Web Store.')
}

export async function extensionFolder(value:string):Promise<string> {
  if (!value) return ''
  if (!isAbsolute(value)) throw new Error('Selecione uma pasta de extensão no Windows.')
  try {
    const folder = await realpath(value)
    const file = await open(join(folder,'manifest.json'),'r')
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size>1024*1024) throw new Error()
      const manifest = JSON.parse(await file.readFile('utf8').then(text=>text.replace(/^\uFEFF/,'')))
      if (manifest?.manifest_version !== 3 || typeof manifest.name!=='string' || !manifest.name.trim() ||
          typeof manifest.version!=='string' || !manifest.version.trim()) throw new Error()
      return folder
    } finally { await file.close() }
  } catch { throw new Error('Selecione a pasta descompactada de uma extensão Manifest V3 válida, com manifest.json.') }
}
