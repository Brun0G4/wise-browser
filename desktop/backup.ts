import { app, dialog, safeStorage } from 'electron'
import { stat, readFile, writeFile } from 'node:fs/promises'
import {proxyEndpoint} from './proxy-auth'
import { Store } from './database'
import { color, id, object, profileInput, settingsInput, string } from './validation'

const marker = 'WISE-DPAPI-1\n'
export async function exportBackup(store:Store, encrypted:boolean): Promise<boolean> {
  if (encrypted) {
    const answer = await dialog.showMessageBox({type:'warning',title:'Backup protegido',
      message:'Autorizar a exportação local das configurações privadas?',
      detail:'Inclui observações, páginas iniciais e endereços de proxy. A restauração depende da sua conta do Windows. Dados do Chrome ficam nas pastas de Browser.',
      buttons:['Cancelar','Autorizar'],defaultId:0,cancelId:0})
    if (answer.response !== 1) return false
    if (process.platform !== 'win32' || !safeStorage.isEncryptionAvailable()) throw new Error('Criptografia do Windows indisponível.')
  }
  const choice = await dialog.showSaveDialog({title:'Exportar backup',defaultPath:'wise-browser.'+(encrypted?'wise':'json'),
    filters:[{name:encrypted?'Backup protegido':'Configurações',extensions:[encrypted?'wise':'json']}]})
  if (choice.canceled || !choice.filePath) return false
  const settings = store.settings()
  const content = JSON.stringify({version:1,protected:encrypted,settings:{theme:settings.theme,home:encrypted?settings.home:'',reopen:settings.reopen,clearCacheOnCloseByDefault:settings.clearCacheOnCloseByDefault},
    groups:store.groups(), labels:store.labels(), profiles:store.profiles().map(({id,name,group,tags,notes,home,proxy,browser,screen,userAgent,clearCacheOnClose}) =>
      ({id,name,group,tags,browser,screen,userAgent,clearCacheOnClose,notes:encrypted?notes:'',home:encrypted?home:'',proxy:encrypted?proxyEndpoint(proxy):''}))},null,2)
  const data = encrypted ? marker+safeStorage.encryptString(content).toString('base64') : content
  await writeFile(choice.filePath,data,{flag:'wx'}).catch(error => {
    if (error.code === 'EEXIST') throw new Error('O arquivo já existe. Selecione um novo nome.')
    throw error
  })
  return true
}
export async function importBackup(store:Store):Promise<boolean> {
  const choice = await dialog.showOpenDialog({title:'Importar backup',properties:['openFile'],
    filters:[{name:'Backup Wise Browser',extensions:['wise','json']}]})
  if (choice.canceled) return false
  const file = choice.filePaths[0]
  if ((await stat(file)).size > 64*1024*1024) throw new Error('O arquivo de backup excede 64 MiB.')
  let data = await readFile(file,'utf8')
  const encrypted = data.startsWith(marker)
  if (encrypted) {
    try {
      if (process.platform !== 'win32' || !safeStorage.isEncryptionAvailable()) throw new Error()
      data = safeStorage.decryptString(Buffer.from(data.slice(marker.length),'base64'))
    } catch { throw new Error('Não foi possível abrir este backup protegido com a conta atual do Windows.') }
  }
  let doc:Record<string,unknown>
  try { doc = object(JSON.parse(data)) } catch { throw new Error('Arquivo de backup inválido.') }
  if (doc.version !== 1 || doc.protected !== encrypted ||
      !Array.isArray(doc.groups) || !Array.isArray(doc.labels) || !Array.isArray(doc.profiles)) {
    throw new Error('Formato de backup incompatível.')
  }
  const groups = doc.groups.map(value => {const row=object(value); return {id:id(row.id),name:string(row.name,120,true)}})
  const labels = doc.labels.map(value => {const row=object(value); return {id:id(row.id),name:string(row.name,120,true),color:color(row.color)}})
  const profiles = doc.profiles.map(value => {
    const row = object(value)
    return profileInput(encrypted ? row : {...row,notes:'',home:'',proxy:''})
  })
  const current = store.settings()
  const imported = object(doc.settings)
  const settings = settingsInput({...current,theme:imported.theme,reopen:imported.reopen,clearCacheOnCloseByDefault:imported.clearCacheOnCloseByDefault??current.clearCacheOnCloseByDefault,home:encrypted?imported.home:current.home})
  const result = await dialog.showMessageBox({type:'question',title:app.name,message:'Importar este backup?',
    detail:'Browsers serão adicionados como novos, com diretórios vazios. Grupos e etiquetas com o mesmo nome serão reutilizados. Preferências compatíveis serão aplicadas.',
    buttons:['Cancelar','Importar'],cancelId:0,defaultId:0})
  if (result.response !== 1) return false
  store.transaction(() => {
    const groupKeys = new Map<string,string>()
    const labelKeys = new Map<string,string>()
    const existingGroups = new Map(store.groups().map(item => [item.name.toLowerCase(),item.id]))
    const existingLabels = new Map(store.labels().map(item => [item.name.toLowerCase(),item.id]))
    for (const group of groups) {
      const name = group.name.toLowerCase()
      const key = existingGroups.get(name) ?? store.group(null,group.name)
      existingGroups.set(name,key)
      groupKeys.set(group.id,key)
    }
    for (const label of labels) {
      const name = label.name.toLowerCase()
      const key = existingLabels.get(name) ?? store.label(null,label.name,label.color)
      existingLabels.set(name,key)
      labelKeys.set(label.id,key)
    }
    for (const profile of profiles) {
      const group = profile.group ? groupKeys.get(profile.group) : null
      const tags = profile.tags.map(tag => labelKeys.get(tag))
      if (group === undefined || tags.some(tag => !tag)) throw new Error('O backup tem referências que não existem.')
      store.writeProfile(null,{...profile,group,tags:tags as string[]})
    }
    store.setSettings(settings)
  })
  return true
}
