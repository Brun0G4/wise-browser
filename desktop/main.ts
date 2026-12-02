import {bundleExtension, bundledExtension, extensionFolder, extensionStoreUrl} from './extensions'
import { clipboard, app, BrowserWindow, dialog, ipcMain, nativeTheme, screen, session } from 'electron'
import {discoverProfiles} from './existing-profile'
import {parseUserAgents} from './user-agents'
import {clearProfileCaches,deleteProfileFiles,profileDiskUsage,copyLightProfile} from './profile-files'
import {randomInt,randomUUID} from 'node:crypto'
import { mkdir, realpath, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Store } from './database'
import {updateState,checkUpdates,downloadUpdate,installUpdate} from './updates'
import { Browsers, browserPath } from './chrome'
import { exportBackup, importBackup } from './backup'
import {selectProxies} from './proxy-pool'
import {testHttpProxy} from './proxy-test'
import {hasProxyCredentials, proxyAuthorization, proxyEndpoint, saveProxy} from './proxy-auth'
import { object, color, id, profileInput, settingsInput, string, userAgent } from './validation'
import { browserBatchLimit, type Api, type Profile, type ProfileInput, type Result, type Settings, type Snapshot } from './types'

const file = join(__dirname,'../../dist/index.html')
const appIcon = join(__dirname,'../../dist/ninja.ico')
let window:BrowserWindow|null = null
let splash:BrowserWindow|null = null
let queue = Promise.resolve()
const browsers = new Browsers()
const browserIconCache = new Map<string,Promise<string|undefined>>()
function browserIcon(executable:string|null) {
  if (!executable) return undefined
  let icon = browserIconCache.get(executable)
  if (!icon) {
    icon = app.getFileIcon(executable,{size:'normal'}).then(image=>image.isEmpty()?undefined:image.toDataURL()).catch(()=>undefined)
    browserIconCache.set(executable,icon)
  }
  return icon
}
let store:Store
let quitting = false
let bridgeMonitor:ReturnType<typeof setInterval>|undefined
const cacheOnClose = new Map<string,Profile>()
const profileOperations = new Set<string>()
const launchWaiters:Array<()=>void> = []
let activeLaunches = 0
let folderScan: {root:string; started:number; pending:boolean; result:ReturnType<typeof discoverProfiles>}|undefined
let registeredScan:ReturnType<typeof discoverProfiles>|undefined
let monitorActive = false
let folderRetry = false

function discoverCached(root:string,force:boolean) {
  if (folderScan?.root===root && folderScan.pending) return folderScan.result
  if (force || !folderScan || folderScan.root!==root || Date.now()-folderScan.started>=(folderRetry?4000:30000)) {
    const scan = {root,started:Date.now(),pending:true,result:discoverProfiles(root)}
    folderScan = scan
    void scan.result.then(folders=>{scan.pending=false;if(folderScan===scan) folderRetry=!folders})
  }
  return folderScan.result
}
async function withProfileOperation<T>(raw:unknown,action:(p:Profile)=>Promise<T>):Promise<T> {
  const p = profile(raw)
  if (profileOperations.has(p.id)) throw new Error('Já existe uma operação em andamento para este Browser.')
  profileOperations.add(p.id)
  try { return await action(p) }
  finally { profileOperations.delete(p.id) }
}
async function withLaunch<T>(raw:unknown,action:(p:Profile,settings:Settings)=>Promise<T>):Promise<T> {
  return withProfileOperation(raw,async p=>{
    const settings = store.settings()
    if (activeLaunches>=2) await new Promise<void>(resolve=>launchWaiters.push(resolve))
    else activeLaunches++
    try { return await action(p,settings) }
    finally {
      const next = launchWaiters.shift()
      if (next) next()
      else activeLaunches--
    }
  })
}
function serialize<T>(operation:()=>Promise<T>|T):Promise<T> {
  const next = queue.then(operation)
  queue = next.then(()=>{},()=>{})
  return next
}
const pathKey = (value:string) => normalize(value).toLowerCase()
const inFolder = (directory:string,root:string) => pathKey(dirname(directory))===pathKey(root)
function isNativeDataFolder(directory:string) {
  const local = process.env.LOCALAPPDATA
  return Boolean(local && [join(local,'Google','Chrome','User Data'),join(local,'Microsoft','Edge','User Data'),join(local,'Chromium','User Data')]
    .some(path=>pathKey(directory)===pathKey(path)))
}
function profile(raw:unknown) {
  const key = id(raw)
  const root = store.settings().root
  const result = store.profile(key)
  if (!result || !inFolder(result.directory,root)) throw new Error('Browser não encontrado.')
  return result
}
const optionalId = (value:unknown) => value === null ? null : id(value)
function handler<K extends keyof Api>(key:K, action:(...args:unknown[])=>unknown, queued=true) {
  ipcMain.handle('wise:'+key,(event,...args):Promise<Result>|Result => {
    if (!window || event.sender !== window.webContents || !event.senderFrame ||
        event.senderFrame.parent !== null || event.senderFrame.url !== pathToFileURL(file).href) {
      return {ok:false,error:'Origem não autorizada.'}
    }
    const execute = async ():Promise<Result> => {
      try { return {ok:true,data:await action(...args)} }
      catch (error) {
        if (error instanceof Error) {
          if (/UNIQUE constraint/.test(error.message)) return {ok:false,error:'Já existe um registro com esse nome.'}
          if (/FOREIGN KEY/.test(error.message)) return {ok:false,error:'O grupo ou a etiqueta já foi removido.'}
          if ('code' in error) return {ok:false,error:'Falha de acesso aos dados locais. Verifique as permissões e o espaço em disco.'}
          return {ok:false,error:error.message}
        }
        return {ok:false,error:'Falha inesperada.'}
      }
    }
    return queued ? serialize(execute) : execute()
  })
}
async function openSplash() {
  const {workArea} = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const margin = 16
  const width = Math.min(300,Math.max(1,workArea.width-margin*2))
  const height = Math.min(70,Math.max(1,workArea.height-margin*2))
  const start = new BrowserWindow({
    width,height,x:workArea.x+workArea.width-width-margin,y:workArea.y+workArea.height-height-margin,
    show:false,icon:appIcon,frame:false,resizable:false,skipTaskbar:true,
    backgroundColor:'#180d13',title:'Wise Browser · Iniciando',
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
  splash = start
  start.on('closed',()=>{if(splash===start)splash=null})
  start.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  start.webContents.on('will-navigate',event=>event.preventDefault())
  start.once('ready-to-show',()=>{if(!start.isDestroyed())start.showInactive()})
  await start.loadFile(join(__dirname,'../../dist/splash.html')).catch(()=>{if(!start.isDestroyed())start.destroy()})
}
function reportStartupFailure(error:unknown) {
  splash?.destroy()
  dialog.showErrorBox('Falha ao iniciar o Wise Browser',error instanceof Error?error.message:'Falha inesperada.')
  app.exit(1)
}
async function openWindow() {
  window = new BrowserWindow({width:1390,height:880,minWidth:730,minHeight:590,autoHideMenuBar:true,show:false,icon:appIcon,
    backgroundColor:nativeTheme.shouldUseDarkColors?'#141722':'#f4f6fa',
    webPreferences:{preload:join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}})
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  window.webContents.on('will-navigate', event=>event.preventDefault())
  window.webContents.on('will-attach-webview', event=>event.preventDefault())
  window.on('closed',()=>{window=null})
  const main = window
  main.once('ready-to-show',()=>{
    if (main.isDestroyed()) return
    main.show()
    splash?.destroy()
  })
  await main.loadFile(file)
}
async function requireBrowsersFolder(root:string) {
  try {
    const resolved = await realpath(root)
    if (pathKey(resolved)===pathKey(root) && (await stat(resolved)).isDirectory()) return
  } catch {}
  throw new Error('A pasta com os Browsers está indisponível. Confira o caminho ou conecte a unidade.')
}
async function cleanClosedProfile(p:Profile) {
  if (!cacheOnClose.has(p.id) || !browsers.isStopped(p)) return
  cacheOnClose.delete(p.id)
  await clearProfileCaches(p.directory,p.importedProfile)
}
function monitorClosures() {
  if (bridgeMonitor) return
  let checking = false
  bridgeMonitor = setInterval(()=>{
    if (checking) return
    checking = true
    void serialize(async ()=>{
      await browsers.refresh()
      for (const p of cacheOnClose.values()) {
        if (profileOperations.has(p.id) || !browsers.isStopped(p)) continue
        profileOperations.add(p.id)
        try { await cleanClosedProfile(p) }
        catch {}
        finally { profileOperations.delete(p.id) }
      }
      if (!cacheOnClose.size && !profileOperations.size && (window || !browsers.hasBridges)) {
        clearInterval(bridgeMonitor)
        bridgeMonitor = undefined
        if (!window && !splash) app.quit()
      }
    }).finally(()=>{checking=false})
  },4000)
}
function cacheEnabled(p:Profile,settings:Settings) {
  return p.clearCacheOnClose===true || settings.clearCacheOnCloseByDefault===true
}
function trackCache(p:Profile,settings:Settings) {
  if (!cacheEnabled(p,settings)) return
  cacheOnClose.set(p.id,p)
  monitorClosures()
}
async function reconcileCacheTracking(settings:Settings) {
  await browsers.refresh(true)
  for (const p of store.profiles()) {
    if (!cacheEnabled(p,settings)) cacheOnClose.delete(p.id)
    else if (browsers.available && !browsers.isStopped(p)) trackCache(p,settings)
  }
}
async function launchBrowser(p:Profile,settings:Settings,pages?:readonly string[],extension?:string) {
  if (cacheOnClose.has(p.id)) {
    await browsers.refresh(true)
    await cleanClosedProfile(p)
  }
  try { await browsers.launch(p,settings,pages,extension) }
  finally { if (browsers.available && !browsers.isStopped(p)) trackCache(p,store.settings()) }
}
async function createProfiles(input:ProfileInput,count:number,automaticName:boolean,proxies?:readonly string[],userAgents?:readonly string[]) {
  const settings = store.settings()
  await requireBrowsersFolder(settings.root)
  const directories:string[] = []
  try {
    if (settings.extensionFolder && settings.chromium) {
      if (!await browserPath('chromium',settings.chromium)) throw new Error('Selecione o executável do Chromium nas Configurações.')
      for (let index=0;index<count;index++) {
        const directory = join(settings.root,randomUUID())
        await mkdir(directory)
        directories.push(directory)
        await bundleExtension(settings.extensionFolder,directory)
      }
    }
    store.createProfiles(input,count,automaticName,proxies,userAgents,directories)
    if (directories.length) folderScan = undefined
  } catch (error) {
    await Promise.allSettled(directories.map(directory=>rm(directory,{recursive:true,force:true})))
    throw error
  }
}
function needsPortableApproval(p:Profile,portable:string|null,approvedPath:unknown) {
  return portable!==null && p.importedProfile!=null && !store.hasPortableApproval(p.id,portable) && approvedPath!==portable
}
function runProfile(raw:unknown,approvedPath?:unknown) {
  return withLaunch(raw,async (p,settings)=>{
    await requireBrowsersFolder(settings.root)
    const portable = await bundledExtension(p.directory)
    if (portable && needsPortableApproval(p,portable,approvedPath)) return {approvalPath:portable}
    const url = extensionStoreUrl(settings.extensionUrl??'')
    const local = portable ? '' : settings.extensionFolder??''
    const signature = JSON.stringify([url,local])
    const showGuide = Boolean(url||local) && !store.hasExtensionGuide(p.id,signature)
    const pages = showGuide ? [
      p.home || settings.home || 'about:blank',
      ...(url?[url]:[]),
      ...(local?[p.browser==='edge'?'edge://extensions/':'chrome://extensions/']:[])
    ] : undefined
    if (portable && p.importedProfile!=null && approvedPath===portable) store.rememberPortableApproval(p.id,portable)
    await launchBrowser(p,settings,pages,portable??undefined)
    if (showGuide) store.rememberExtensionGuide(p.id,signature)
    store.used(p.id)
  })
}
function savedProxyValue(raw:unknown) {
  const key = id(raw)
  const proxy = store.proxies().find(entry=>entry.id===key)
  if (!proxy) throw new Error('O proxy selecionado foi removido da lista.')
  return proxy.value
}
function endpoints() {
  handler('updateState',updateState,false)
  handler('checkUpdates',checkUpdates,false)
  handler('downloadUpdate',downloadUpdate,false)
  handler('installUpdate',async ()=>{
    if (updateState().phase!=='ready') return
    await browsers.refresh(true)
    if (profileOperations.size || !browsers.available || store.profiles().some(p=>!browsers.isStopped(p))) {
      throw new Error('Feche os Browsers em execução e aguarde o monitoramento antes de instalar.')
    }
    await writeFile(join(app.getPath('userData'),'last-open.json'),'[]')
    if (profileOperations.size) throw new Error('Aguarde as operações dos Browsers antes de instalar.')
    quitting = true
    installUpdate()
  })
  handler('listUserAgents',()=>store.userAgents())
  handler('addUserAgents',raw=>{
    const text = string(raw,1024*1024,true)
    if (Buffer.byteLength(text,'utf8')>1024*1024) throw new Error('A lista excede 1 MiB.')
    const {entries,ignored} = parseUserAgents(text)
    const added = store.addUserAgents(entries)
    return {entries:store.userAgents(),added,ignored:ignored+entries.length-added}
  })
  handler('deleteUserAgent',raw=>{
    const value = userAgent(raw)
    if (!value) throw new Error('Selecione um User-Agent cadastrado.')
    store.removeUserAgent(value)
    return store.userAgents()
  })
  async function snapshot(force=false):Promise<Snapshot> {
    const settings = store.settings()
    const scan = discoverCached(settings.root,force)
    const [,chrome,edge,chromium,folders] = await Promise.all([browsers.refresh(force,monitorActive||activeLaunches?2500:12000),browsers.detect('chrome',settings.chrome),browsers.detect('edge'),browsers.detect('chromium',settings.chromium),scan])
    if (store.settings().root!==settings.root || folderScan?.result!==scan) return snapshot(false)
    if (folders && registeredScan!==scan) {
      const known = new Set([...store.profiles().map(p=>p.directory),...store.hiddenDirectories()].map(pathKey))
      for (const folder of folders) {
        if (!known.has(pathKey(folder.directory)) && !isNativeDataFolder(folder.directory)) store.registerProfile(folder.name.slice(0,120),settings.discoveryBrowser??'chrome',folder.directory,'')
      }
      registeredScan = scan
    }
    const portableDirs = new Set(folders?.filter(folder=>folder.portable).map(folder=>pathKey(folder.directory)))
    const profiles = store.profiles().filter(p=>inFolder(p.directory,settings.root)).map(p=>{
      const state = browsers.state(p)
      if (state.status==='running' || state.status==='background') trackCache(p,settings)
      return {...p,portableExtension:portableDirs.has(pathKey(p.directory)),proxy:proxyEndpoint(p.proxy),proxyCredentialsSaved:hasProxyCredentials(p.proxy),...state}
    })
    const [chromeIcon,edgeIcon,chromiumIcon] = await Promise.all([browserIcon(chrome),browserIcon(edge),browserIcon(chromium)])
    monitorActive = profiles.some(p=>p.status==='running'||p.status==='background'||p.status==='unknown'&&p.memory!==null)
    return {settings,chrome,edge,chromium,browserIcons:{chrome:chromeIcon,edge:edgeIcon,chromium:chromiumIcon},folderAvailable:folders!==null,monitoring:browsers.available,
      profiles,groups:store.groups(),labels:store.labels(),
      proxies:store.proxies().map(({id,endpoint,value,latencyMs,testOk})=>({id,endpoint,hasCredentials:hasProxyCredentials(value),latencyMs,testOk:testOk===null?null:testOk===1}))}
  }
  handler('snapshot',force=>snapshot(force===true),false)
  handler('testProxy',(raw,value,savedProxyId)=>{
    const key = optionalId(raw)
    const previous = key ? profile(key).proxy : ''
    const stored = key && savedProxyId!==undefined ? savedProxyValue(savedProxyId) : saveProxy(string(value,512),previous)
    const endpoint = proxyEndpoint(stored)
    if (!endpoint) throw new Error('Informe o endereço do proxy antes de testar.')
    if (!/^https?:\/\//.test(endpoint)) throw new Error('O teste integrado é compatível com proxies HTTP e HTTPS.')
    return testHttpProxy(endpoint,proxyAuthorization(stored))
  })
  handler('addProxies',async raw=>{
    const lines = string(raw,512000,true).split(/\r?\n/)
    const known = new Set(store.proxies().map(entry=>entry.endpoint))
    const approved:{endpoint:string;value:string;latencyMs:number|null}[] = []
    let duplicates = 0
    let invalid = 0
    let failed = 0
    for (const line of lines) {
      const text = line.trim()
      if (!text) continue
      let entry:{endpoint:string;value:string}
      try {
        const value = saveProxy(string(/^([a-z0-9.-]+|\[[a-f0-9:]+\]):\d+$/i.test(text)?'http://'+text:text,512))
        const endpoint = new URL(proxyEndpoint(value))
        if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') throw new Error()
        entry = {endpoint:endpoint.origin,value}
      } catch { invalid++; continue }
      if (known.has(entry.endpoint)) {duplicates++;continue}
      known.add(entry.endpoint)
      try {
        const result = await testHttpProxy(entry.endpoint,proxyAuthorization(entry.value))
        if (result.ok) {approved.push({...entry,latencyMs:result.latencyMs});continue}
      } catch {}
      failed++
    }
    return {added:store.addProxies(approved),failed,duplicates,invalid}
  })
  handler('retestProxies',async raw=>{
    const key = optionalId(raw)
    const candidates = store.proxies().filter(entry=>!key || entry.id===key)
    if (key && !candidates.length) throw new Error('Proxy não encontrado.')
    let passed = 0
    const concurrency = 8
    for (let offset=0;offset<candidates.length;offset+=concurrency) {
      const results = await Promise.all(candidates.slice(offset,offset+concurrency).map(async entry=>{
        try {
          const result = await testHttpProxy(entry.endpoint,proxyAuthorization(entry.value))
          return {id:entry.id,ok:result.ok,latencyMs:result.latencyMs}
        } catch { return {id:entry.id,ok:false,latencyMs:null} }
      }))
      store.recordProxyTests(results)
      passed += results.filter(result=>result.ok).length
    }
    return {passed,failed:candidates.length-passed}
  })
  handler('deleteProxy',raw=>store.removeProxy(id(raw)))
  handler('createProfiles',async (input,count,automaticName,options)=>{
    if (typeof count !== 'number' || !Number.isInteger(count) || count<1 || count>browserBatchLimit || typeof automaticName !== 'boolean') {
      throw new Error('Informe uma quantidade entre 1 e '+browserBatchLimit+'.')
    }
    const fields = input && typeof input === 'object' ? input as Record<string,unknown> : {}
    const pool = options === undefined ? null : object(options)
    if (pool && typeof pool.repeatOnFailure !== 'boolean') throw new Error('Opção de repetição inválida.')
    const stored = pool ? '' : saveProxy(string(fields.proxy,512))
    const validated = profileInput({...fields,name:automaticName||count>1?'Browser':fields.name,proxy:proxyEndpoint(stored)})
    if (fields.randomUserAgent !== undefined && typeof fields.randomUserAgent !== 'boolean') throw new Error('Modo de User-Agent inválido.')
    const catalog = fields.randomUserAgent ? store.userAgents() : null
    if (catalog && !catalog.length) throw new Error('Cadastre uma lista antes de sortear User-Agents.')
    const selected = catalog ? Array.from({length:count},()=>catalog[randomInt(catalog.length)]) : undefined
    await requireBrowsersFolder(store.settings().root)
    if (!pool) {
      await createProfiles({...validated,proxy:stored},count,automaticName,undefined,selected)
      return {created:count,failed:0,reused:0}
    }
    const used = new Set(store.profiles().flatMap(p=>{
      try { return [new URL(proxyEndpoint(p.proxy)).origin] } catch { return [] }
    }))
    const candidates = store.proxies().filter(entry=>!used.has(entry.endpoint))
    const result = await selectProxies(candidates,count,pool.repeatOnFailure===true,async entry=>{
      try {return (await testHttpProxy(entry.endpoint,proxyAuthorization(entry.value))).ok} catch {return false}
    })
    if (result.values.length) await createProfiles(validated,result.values.length,automaticName||count>1,result.values,selected)
    return {created:result.values.length,failed:result.failed,reused:result.reused}
  })
  handler('saveProfile',async (raw,input,savedProxyId)=>{
    const key = optionalId(raw)
    const fields = input && typeof input === 'object' ? input as Record<string,unknown> : {}
    const previous = key ? profile(key) : null
    const stored = previous && savedProxyId!==undefined ? savedProxyValue(savedProxyId) : saveProxy(string(fields.proxy,512),previous?.proxy ?? '')
    const validated = profileInput({...fields,browser:previous?.importedProfile == null ? previous?.browser ?? fields.browser : fields.browser ?? previous.browser,proxy:proxyEndpoint(stored)})
    if (previous && validated.browser!==previous.browser) {
      await browsers.refresh(true)
      if (browsers.state(previous).status!=='closed') throw new Error('Feche o Browser para alterar seu navegador de origem.')
    }
    if (key) {
      if (profileOperations.has(key)) throw new Error('Aguarde a operação atual do Browser.')
      store.saveProfile(key,{...validated,proxy:stored})
      if (previous) {
        const updated = {...previous,clearCacheOnClose:validated.clearCacheOnClose}
        const settings = store.settings()
        if (!cacheEnabled(updated,settings)) cacheOnClose.delete(key)
        else if (browsers.available && !browsers.isStopped(updated)) trackCache(updated,settings)
      }
    }
    else await createProfiles({...validated,proxy:stored},1,false)
  })
  handler('deleteProfile',raw=>withProfileOperation(raw,async p=>{
    await browsers.refresh(true)
    if (!browsers.isStopped(p)) throw new Error('Feche o Browser e aguarde a confirmação do monitoramento.')
    if (isNativeDataFolder(p.directory)) throw new Error('A pasta principal do navegador instalado não pode ser excluída pelo Wise.')
    const settings = store.settings()
    await deleteProfileFiles(settings.root,p.directory,p.importedProfile,
      [app.getPath('userData'),app.getAppPath(),app.getPath('exe'),settings.chrome,settings.chromium??'',settings.extensionFolder??''])
    folderScan = undefined
    store.removeProfile(p.id)
    cacheOnClose.delete(p.id)
  }))
  handler('copyLightProfile',raw=>withProfileOperation(raw,async p=>{
    const choice = await dialog.showOpenDialog({title:'Destino da cópia leve',properties:['openDirectory','createDirectory']})
    if (choice.canceled || !choice.filePaths[0]) return null
    await browsers.refresh(true)
    if (!browsers.isStopped(p)) throw new Error('Feche o Browser antes de copiar a pasta.')
    if (p.importedProfile) throw new Error('A cópia leve exige uma pasta de dados independente para o Browser.')
    return copyLightProfile(p.directory,choice.filePaths[0])
  }),false)
  handler('profileDiskUsage',raw=>{
    const p = profile(raw)
    return profileDiskUsage(p.directory,p.importedProfile)
  })
  handler('openExtension',(raw,source,approvedPath)=>withLaunch(raw,async (p,settings)=>{
    await requireBrowsersFolder(settings.root)
    if (source!=='store' && source!=='local') throw new Error('Origem de extensão inválida.')
    const portable = await bundledExtension(p.directory)
    if (portable && needsPortableApproval(p,portable,approvedPath)) return {approvalPath:portable}
    let page:string
    let localPath = ''
    if (source==='store') {
      page = extensionStoreUrl(settings.extensionUrl??'')
      if (!page) throw new Error('Cadastre a URL da extensão nas Configurações.')
    } else {
      const folder = portable ?? await extensionFolder(settings.extensionFolder??'')
      if (!folder) throw new Error('Cadastre a pasta da extensão nas Configurações.')
      localPath = folder
      page = !portable && p.browser==='edge'?'edge://extensions/':'chrome://extensions/'
    }
    if (portable && p.importedProfile!=null && approvedPath===portable) store.rememberPortableApproval(p.id,portable)
    await launchBrowser(p,settings,[page],portable??undefined)
    if (localPath) clipboard.writeText(localPath)
    store.used(p.id)
  }),false)
  handler('launch',runProfile,false)
  handler('close',raw=>withProfileOperation(raw,async p=>{
    await browsers.refresh(true)
    if (browsers.state(p).status==='background') {
      const confirmation = await dialog.showMessageBox({type:'warning',title:'Encerrar processo em segundo plano',
        message:p.name+' ainda tem um processo ativo sem janela.',detail:'Encerrar o processo pode interromper tarefas e gravações em andamento.',
        buttons:['Cancelar','Encerrar processo'],defaultId:0,cancelId:0})
      if (confirmation.response!==1) return false
      await browsers.stopBackground(p)
    } else await browsers.close(p)
    await cleanClosedProfile(p)
    return true
  }))
  handler('saveGroup',(raw,name)=>{store.group(optionalId(raw),string(name,120,true))})
  handler('deleteGroup',raw=>store.removeGroup(id(raw)))
  handler('saveLabel',(raw,name,hex)=>{store.label(optionalId(raw),string(name,120,true),color(hex))})
  handler('deleteLabel',raw=>store.removeLabel(id(raw)))
  handler('choose',async (kind)=>{
    if (kind !== 'chrome' && kind !== 'chromium' && kind !== 'root') throw new Error('Seletor inválido.')
    const result = await dialog.showOpenDialog({title:kind==='root'?'Selecionar pasta':kind==='chromium'?'Selecionar Chromium':'Selecionar Google Chrome',
      properties:[kind==='root'?'openDirectory':'openFile'],filters:kind!=='root'?[{name:'Executável',extensions:['exe']}]:undefined})
    return result.canceled ? null : result.filePaths[0]
  })
  handler('saveSettings',async value=>{
    const settings = settingsInput(value)
    settings.extensionUrl = extensionStoreUrl(settings.extensionUrl??'')
    settings.extensionFolder = await extensionFolder(settings.extensionFolder??'')
    if (settings.chromium) {
      const executable = await browserPath('chromium',settings.chromium)
      if (!executable) throw new Error('Selecione o chrome.exe ou chromium.exe da distribuição Chromium.')
      settings.chromium = executable
    }
    if (settings.chrome) {
      const executable = await browserPath('chrome',settings.chrome)
      if (!executable) throw new Error('Selecione um arquivo chrome.exe existente.')
      settings.chrome = executable
    }
    if (!isAbsolute(settings.root)) throw new Error('Informe um caminho absoluto para os Browsers.')
    settings.root = await realpath(settings.root)
    await requireBrowsersFolder(settings.root)
    if (isNativeDataFolder(settings.root)) throw new Error('Selecione uma pasta que reúna os Browsers salvos, separada da pasta principal do navegador instalado.')
    const inside = relative(await realpath(app.getPath('userData')),settings.root)
    if (!inside || (!inside.startsWith('..'+sep) && inside !== '..' && !isAbsolute(inside))) {
      throw new Error('Escolha uma pasta fora do diretório interno do aplicativo.')
    }
    app.setLoginItemSettings({openAtLogin:settings.login})
    const cacheDefaultChanged = Boolean(settings.clearCacheOnCloseByDefault)!==Boolean(store.settings().clearCacheOnCloseByDefault)
    store.setSettings(settings)
    if (cacheDefaultChanged) await reconcileCacheTracking(settings)
    nativeTheme.themeSource = settings.theme==='black-dezember'?'dark':settings.theme
  })
  handler('exportBackup',value=>{
    if (typeof value !== 'boolean') throw new Error('Tipo de backup inválido.')
    return exportBackup(store,value)
  })
  handler('importBackup',async ()=>{
    const result = await importBackup(store)
    const theme = store.settings().theme
    if (result) await reconcileCacheTracking(store.settings())
    nativeTheme.themeSource = theme==='black-dezember'?'dark':theme
    return result
  })
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{
    if (!window && store) void openWindow().catch(reportStartupFailure)
    if (!window) splash?.focus()
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(async ()=>{
    app.setAppUserModelId('local.wise.browser')
    await openSplash()
    const root = join(process.env.LOCALAPPDATA || app.getPath('home'),'WiseBrowser','Perfis')
    await mkdir(root,{recursive:true})
    await mkdir(app.getPath('userData'),{recursive:true})
    store = new Store(join(app.getPath('userData'),'wise.sqlite'),
      {theme:'dark',chrome:'',root:await realpath(root),home:'',login:false,reopen:false})
    const theme = store.settings().theme
    nativeTheme.themeSource = theme==='black-dezember'?'dark':theme
    session.defaultSession.setPermissionRequestHandler((_contents,_permission,reply)=>reply(false))
    session.defaultSession.setPermissionCheckHandler(()=>false)
    endpoints()
    await openWindow()
    if (app.isPackaged && process.platform==='win32') {
      void checkUpdates()
      setInterval(()=>void checkUpdates(),30*60*1000).unref()
    }
    if (store.settings().reopen) {
      void serialize(async ()=>{
        const previous:unknown = JSON.parse(await readFile(join(app.getPath('userData'),'last-open.json'),'utf8').catch(()=>'[]'))
        if (!Array.isArray(previous)) return
        for (const key of previous) await runProfile(key).catch(()=>{})
      }).catch(()=>{})
    }
  }).catch(reportStartupFailure)
  app.on('window-all-closed',()=>{ void serialize(()=>{
    if (window || splash || !store) return
    if (browsers.hasBridges || cacheOnClose.size || profileOperations.size) monitorClosures()
    else app.quit()
  }) })
  app.on('before-quit',event=>{
    if (!store || quitting || !store.settings().reopen) return
    event.preventDefault()
    void serialize(async ()=>{
      await browsers.refresh(true)
      if (!browsers.available) return
      const opened = store.profiles().filter(p=>browsers.state(p).status==='running').map(p=>p.id)
      await writeFile(join(app.getPath('userData'),'last-open.json'),JSON.stringify(opened))
    }).catch(()=>{}).finally(()=>{quitting=true; app.quit()})
  })
}
