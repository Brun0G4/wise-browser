import {cp,lstat,mkdir,readdir,realpath,rename,rm,rmdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {basename,dirname,isAbsolute,join,normalize,relative,sep} from 'node:path'

import type {ProfileDiskUsage} from './types'

const key = (path:string) => normalize(path).toLowerCase()

async function localDirectory(path:string):Promise<string|null> {
  const info = await lstat(path).catch(error=>{
    if (error.code==='ENOENT') return null
    throw error
  })
  if (!info) return null
  if (!info.isDirectory() || info.isSymbolicLink() || key(await realpath(path))!==key(path)) {
    throw new Error('A pasta aponta para outro local ou deixou de ser um diretório.')
  }
  return path
}

function childPath(parent:string,name:string) {
  const path = join(parent,name)
  if (!name || key(dirname(path))!==key(parent)) throw new Error('Diretório de Browser inválido.')
  return path
}

export async function clearProfileCaches(directory:string,subprofile:string|null) {
  const root = await localDirectory(directory)
  if (!root) return
  const profiles = subprofile ? [subprofile] : (await readdir(root,{withFileTypes:true}))
    .filter(entry=>entry.isDirectory() && /^(Default|Profile \d+)$/.test(entry.name)).map(entry=>entry.name)
  for (const name of profiles) {
    const profile = await localDirectory(childPath(root,name))
    if (!profile) continue
    for (const cache of ['Cache','Code Cache','GPUCache']) {
      const path = await localDirectory(childPath(profile,cache))
      if (path) await rm(path,{recursive:true,force:true,maxRetries:2,retryDelay:150})
    }
  }
}

export async function deleteProfileFiles(root:string,directory:string,subprofile:string|null,protectedPaths:readonly string[]) {
  if (!await localDirectory(root) || key(dirname(directory))!==key(root)) throw new Error('Pasta dos Browsers indisponível ou diretório fora dela.')
  const profile = await localDirectory(directory)
  if (!profile) return
  const target = subprofile ? await localDirectory(childPath(profile,subprofile)) : profile
  if (!target) return
  for (const path of protectedPaths) {
    if (!path || !isAbsolute(path)) continue
    const inside = relative(target,await realpath(path).catch(()=>path))
    if (!inside || (inside!=='..' && !inside.startsWith('..'+sep) && !isAbsolute(inside))) {
      throw new Error('O diretório contém arquivos usados pelo Wise Browser ou pelo navegador.')
    }
  }
  await rm(target,{recursive:true,force:true,maxRetries:2,retryDelay:150})
}

export async function profileDiskUsage(directory:string,subprofile:string|null):Promise<ProfileDiskUsage|null> {
  const root = await localDirectory(directory)
  if (!root) return null
  const target = subprofile ? await localDirectory(childPath(root,subprofile)) : root
  if (!target) return null
  const result = {bytes:0,files:0,partial:false}
  const pending = [target]
  while (pending.length) {
    const folder = pending.pop()!
    try {
      const local = await localDirectory(folder)
      if (!local) { result.partial = true; continue }
      for (const entry of await readdir(local,{withFileTypes:true})) {
        if (entry.isSymbolicLink()) continue
        const path = join(local,entry.name)
        if (entry.isDirectory()) pending.push(path)
        else if (entry.isFile()) {
          try {
            const info = await lstat(path)
            if (info.isFile()) { result.bytes+=info.size; result.files++ }
          } catch { result.partial = true }
        }
      }
    } catch { result.partial = true }
  }
  return result
}

const localCaches = new Set(['cache','code cache','gpucache'])
const rootCaches = new Set(['component_crx_cache','gpupersistentcache'])

export async function copyLightProfile(directory:string,destination:string) {
  const source = await localDirectory(directory)
  if (!source) throw new Error('A pasta do Browser está indisponível.')
  const parent = await realpath(destination)
  const location = relative(source,parent)
  if (!location || (!location.startsWith('..'+sep) && location!=='..' && !isAbsolute(location))) {
    throw new Error('Escolha um destino fora da pasta do Browser.')
  }
  const temp = join(parent,'.wise-copy-'+randomUUID())
  const target = join(parent,basename(source)+' - copia '+randomUUID().slice(0,8))
  await mkdir(temp)
  const stagedProfile = join(temp,'data')
  let omittedBytes = 0
  const omittedFolders:{name:string;bytes:number}[] = []
  try {
    await cp(source,stagedProfile,{recursive:true,force:false,errorOnExist:true,filter:async path=>{
      const info = await lstat(path)
      if (info.isSymbolicLink() || (info.isDirectory() && !await localDirectory(path))) {
        throw new Error('A pasta contém um link ou foi alterada durante a cópia.')
      }
      const segments = relative(source,path).toLowerCase().split(sep)
      const omit = info.isDirectory() &&
        (segments.length===1 && rootCaches.has(segments[0]) ||
          segments.length===2 && /^(default|profile \d+)$/.test(segments[0]) && localCaches.has(segments[1]))
      if (omit) {
        const bytes = (await profileDiskUsage(path,null))?.bytes??0
        omittedBytes += bytes
        omittedFolders.push({name:relative(source,path),bytes})
      }
      return !omit
    }})
    await rename(stagedProfile,target)
    await rmdir(temp).catch(()=>{})
    return {directory:target,omittedBytes,omittedFolders}
  } catch(error) {
    await rm(temp,{recursive:true,force:true}).catch(()=>{})
    throw error
  }
}
