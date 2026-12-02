import {readdir,realpath,stat} from 'node:fs/promises'
import {hasBundledManifest} from './extensions'
import {basename,dirname,isAbsolute,join,normalize} from 'node:path'

const canonical = (path:string) => normalize(path).toLowerCase()
async function isFile(path:string) {
  try { return (await stat(path)).isFile() } catch { return false }
}

export async function existingProfileFolder(selected:string):Promise<{directory:string;importedProfile:string}> {
  if (!isAbsolute(selected)) throw new Error('Selecione uma pasta existente no Windows.')
  let resolved:string
  try { resolved=await realpath(selected) } catch {
    throw new Error('Pasta indisponível. Se estiver em um pendrive, confira a conexão e a letra da unidade.')
  }
  if (await hasBundledManifest(resolved)) return {directory:resolved,importedProfile:''}
  if (await isFile(join(resolved,'Local State'))) {
    const entries = await readdir(resolved,{withFileTypes:true})
    for (const entry of entries) {
      if (entry.isDirectory() && await isFile(join(resolved,entry.name,'Preferences'))) {
        return {directory:resolved,importedProfile:''}
      }
    }
  }
  const parent = dirname(resolved)
  if (await isFile(join(resolved,'Preferences')) && await isFile(join(parent,'Local State'))) {
    return {directory:parent,importedProfile:basename(resolved)}
  }
  throw new Error('Selecione a pasta de dados completa que contém Local State e o Browser salvo.')
}

export async function discoverProfiles(root:string):Promise<{name:string;directory:string;portable:boolean}[]|null> {
  let entries
  try {
    if (canonical(await realpath(root))!==canonical(root)) return null
    entries = await readdir(root,{withFileTypes:true})
  } catch { return null }
  const found:{name:string;directory:string;portable:boolean}[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.wise-copy-')) continue
    try {
      const folder = await existingProfileFolder(join(root,entry.name))
      if (!folder.importedProfile && canonical(folder.directory)===canonical(join(root,entry.name))) {
        found.push({name:entry.name,directory:folder.directory,portable:await hasBundledManifest(folder.directory)})
      }
    } catch {}
  }
  return found
}

export async function checkImportedProfile(directory:string,importedProfile:string) {
  const found = await existingProfileFolder(join(directory,importedProfile))
  if (canonical(found.directory)!==canonical(directory) || found.importedProfile!==importedProfile) {
    throw new Error('A pasta do Browser salvo mudou. Confira a unidade e o caminho.')
  }
  return found.directory
}
