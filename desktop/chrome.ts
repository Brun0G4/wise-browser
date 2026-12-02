import {checkImportedProfile} from './existing-profile'
import {proxyAuthorization, proxyEndpoint} from './proxy-auth'
import {startProxyBridge} from './proxy-bridge'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { stat, realpath, mkdir } from 'node:fs/promises'
import { basename, isAbsolute, join, normalize } from 'node:path'
import { browserNames, type Browser, type Profile, type ProcessState, type Settings } from './types'

const exec = promisify(execFile)
const windows = process.env.SystemRoot || 'C:\\Windows'
const powershell = join(windows,'System32','WindowsPowerShell','v1.0','powershell.exe')
type BrowserProcess = {pid:number; parent:number; bytes:number; args:string|null; stamp:string; visible:boolean|null; startTicks:string|null}
const key = (path:string) => normalize(path).replace(/[\\]+$/,'').toLowerCase()

const browserExecutables = {chrome:'chrome.exe',edge:'msedge.exe'}
const browserFolders = {chrome:['Google','Chrome'],edge:['Microsoft','Edge']}

export async function browserPath(browser:Browser|'chromium',manual = ''): Promise<string|null> {
  if (browser==='chromium') {
    if (!isAbsolute(manual) || !['chrome.exe','chromium.exe'].includes(basename(manual).toLowerCase())) return null
    try {
      const file = await realpath(manual)
      if (!(await stat(file)).isFile()) return null
      const {stdout} = await exec(powershell,['-NoProfile','-NonInteractive','-Command',
        '(Get-Item -LiteralPath $env:WISE_CHROMIUM_CANDIDATE -ErrorAction Stop).VersionInfo.ProductName'],
      {windowsHide:true,timeout:3000,env:{...process.env,WISE_CHROMIUM_CANDIDATE:file}})
      if (stdout.trim()==='Chromium') return file
    } catch {}
    return null
  }
  const executable = browserExecutables[browser]
  const candidates = manual ? [manual] : [
    process.env.ProgramW6432,process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA
  ].filter((value):value is string => Boolean(value)).map(value => join(value,...browserFolders[browser],'Application',executable))
  if (!manual) {
    const queries = await Promise.allSettled(['HKCU','HKLM'].map(hive => exec(join(windows,'System32','reg.exe'),[
      'query',hive+'\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\'+executable,'/ve'
    ],{windowsHide:true,timeout:3000})))
    for (const query of queries) {
      if (query.status === 'fulfilled') {
        const value = /REG_(?:EXPAND_)?SZ\s+([^\r\n]+)/i.exec(query.value.stdout)?.[1].trim()
        if (value) candidates.push(value)
      }
    }
  }
  for (const file of candidates) {
    if (!isAbsolute(file) || basename(file).toLowerCase() !== executable) continue
    try { if ((await stat(file)).isFile()) return await realpath(file) } catch {}
  }
  return null
}

async function scan(): Promise<BrowserProcess[]> {
  const script = "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; " +
    "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe' OR Name='chromium.exe'\" | ForEach-Object { " +
    "$p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; $visible=$null; $startTicks=$null; if ($p) { try { $startTicks=$p.StartTime.ToUniversalTime().Ticks.ToString(); $visible=$p.MainWindowHandle.ToInt64() -ne 0 } catch {} }; " +
    "[pscustomobject]@{pid=[int]$_.ProcessId;parent=[int]$_.ParentProcessId;bytes=[double]$_.WorkingSetSize;args=$_.CommandLine;stamp=$_.CreationDate.ToUniversalTime().ToString('o');visible=$visible;startTicks=$startTicks} | ConvertTo-Json -Compress }"
  const {stdout} = await exec(powershell,['-NoProfile','-NonInteractive','-Command',script],
    {windowsHide:true, timeout:10000, maxBuffer:16*1024*1024})
  return stdout.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line) as BrowserProcess)
}

function usesDirectory(process:BrowserProcess, directory:string) {
  const args = process.args ?? ''
  for (const match of args.matchAll(/(?:^|\s)(?:"--user-data-dir=([^"]+)"|--user-data-dir(?:=|\s+)(?:"([^"]+)"|(\S+)))/gi)) {
    const path = match[1] ?? match[2] ?? match[3]
    if (key(path) === key(directory)) return true
  }
  return false
}
const matches = (process:BrowserProcess,directory:string) =>
  !/(?:^|\s)"?--type=/.test(process.args??'') && usesDirectory(process,directory)

export class Browsers {
  private bridges = new Map<string,{profile:Profile; bridge:Awaited<ReturnType<typeof startProxyBridge>>}>()
  get hasBridges() { return this.bridges.size > 0 }
  private rows:BrowserProcess[]|null = null
  private updated = 0
  private scanning:Promise<void>|undefined
  private pending = new Map<string,number>()
  private executables = new Map<Browser|'chromium',{manual:string; path:string|null; time:number}>()
  async detect(browser:Browser|'chromium',manual = '') {
    const cached = this.executables.get(browser)
    if (cached?.manual === manual && Date.now()-cached.time < 15000) return cached.path
    const path = await browserPath(browser,manual)
    this.executables.set(browser,{manual,path,time:Date.now()})
    return path
  }
  async refresh(force = false,maxAge=2500) {
    if (this.scanning) return this.scanning
    if (!force && Date.now()-this.updated < maxAge) return
    this.scanning = this.scanProcesses()
    try { await this.scanning } finally { this.scanning=undefined }
  }
  private async scanProcesses() {
    try { this.rows = await scan() } catch { this.rows = null }
    this.updated = Date.now()
    for (const [key,{profile,bridge}] of this.bridges) {
      if (this.state(profile).status === 'closed') {
        bridge.close()
        this.bridges.delete(key)
      }
    }
  }
  get available() { return this.rows !== null }
  isStopped(profile:Profile) {
    return this.state(profile).status==='closed' && !this.rows?.some(row=>usesDirectory(row,profile.directory))
  }
  state(profile:Profile): ProcessState {
    const roots = this.rows?.filter(row => matches(row,profile.directory)) ?? []
    if (!roots.length) {
      const pending = (this.pending.get(profile.id) ?? 0) > Date.now()
      if (!pending) this.pending.delete(profile.id)
      return {status:!this.rows || pending ? 'unknown' : 'closed',memory:null}
    }
    this.pending.delete(profile.id)
    const visited = new Set(roots.map(row => row.pid))
    const children = new Map<number,BrowserProcess[]>()
    for (const row of this.rows ?? []) {
      const group = children.get(row.parent) ?? []
      group.push(row)
      children.set(row.parent,group)
    }
    let memory = 0
    for (const row of roots) memory += row.bytes
    for (const pid of visited) {
      for (const child of children.get(pid) ?? []) {
        if (visited.has(child.pid)) continue
        visited.add(child.pid)
        memory += child.bytes
      }
    }
    const status = roots.some(row=>row.visible===true)?'running':roots.every(row=>row.visible===false)?'background':'unknown'
    return {status,memory}
  }
  async launch(profile:Profile, settings:Settings, startPages?:readonly string[], portableExtension?:string) {
    await this.refresh(true)
    if (!this.isStopped(profile)) throw new Error('O Browser está aberto ou seu estado ainda não pôde ser verificado.')
    const name = portableExtension ? 'Chromium' : browserNames[profile.browser]
    const file = await browserPath(portableExtension?'chromium':profile.browser,portableExtension?settings.chromium:profile.browser==='chrome'?settings.chrome:'')
    if (!file) throw new Error(name+' não encontrado neste Windows.')
    if (profile.importedProfile == null) await mkdir(profile.directory,{recursive:true})
    const resolved = profile.importedProfile == null ? await realpath(profile.directory) : await checkImportedProfile(profile.directory,profile.importedProfile)
    if (key(resolved) !== key(profile.directory)) throw new Error('O diretório do Browser aponta para outro local.')
    const args = ['--user-data-dir='+resolved,'--new-window','--disable-background-mode']
    if (portableExtension) args.push('--no-first-run','--load-extension='+portableExtension)
    if (profile.importedProfile) args.push('--profile-directory='+profile.importedProfile)
    if (profile.userAgent) args.push('--user-agent='+profile.userAgent)
    if (profile.screen === 'mobile') args.push('--auto-open-devtools-for-tabs')
    const endpoint = proxyEndpoint(profile.proxy)
    const authorization = proxyAuthorization(profile.proxy)
    const bridge = authorization ? await startProxyBridge(endpoint,authorization) : null
    this.pending.set(profile.id,Date.now()+10000)
    if (bridge) this.bridges.set(profile.id,{profile,bridge})
    if (endpoint) args.push('--proxy-server='+(bridge?.url ?? endpoint))
    args.push(...(startPages ?? [profile.home || settings.home || 'about:blank']))
    await new Promise<void>((resolve,reject) => {
      // Chromium needs the desktop inherited from the Electron process on Windows.
      const child = spawn(file,args,{detached:!portableExtension,stdio:'ignore'})
      child.once('error',() => reject(new Error('Não foi possível iniciar o navegador selecionado.')))
      child.once('spawn',() => { child.unref(); resolve() })
    }).catch(error=>{
      bridge?.close()
      this.bridges.delete(profile.id)
      this.pending.delete(profile.id)
      throw error
    })
    this.pending.set(profile.id,Date.now()+10000)
    for (let attempt=0;attempt<5;attempt++) {
      await this.refresh(true)
      if (this.state(profile).status === 'running') return
      await new Promise(resolve => setTimeout(resolve,350))
    }
    throw new Error('O navegador foi iniciado, mas o processo do Browser ainda não foi confirmado.')
  }
  async stopBackground(profile:Profile) {
    await this.refresh(true)
    const status = this.state(profile).status
    if (status==='closed') return
    if (status!=='background' || !this.rows) throw new Error('O estado mudou. Confira as janelas do Browser antes de continuar.')
    const roots = this.rows.filter(row=>matches(row,profile.directory))
    const commands = roots.map(row=>{
      if (!Number.isSafeInteger(row.pid) || row.pid<1) throw new Error('Identificador de processo inválido.')
      if (row.startTicks === null || !/^\d+$/.test(row.startTicks)) throw new Error('O Windows não identificou com segurança o processo.')
      return "$p=Get-Process -Id "+row.pid+" -ErrorAction SilentlyContinue; if ($p) { " +
        "$null=$p.Handle; if ($p.ProcessName -in @('chrome','msedge','chromium') -and $p.MainWindowHandle.ToInt64() -eq 0 " +
        "-and $p.StartTime.ToUniversalTime().Ticks -eq "+row.startTicks+") { $p.Kill(); [void]$p.WaitForExit(3000) } }"
    })
    try {
      await exec(powershell,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; "+commands.join('; ')],{windowsHide:true,timeout:6000})
    } catch {
      await this.refresh(true)
      if (this.state(profile).status==='closed') return
      throw new Error('O Windows não permitiu encerrar o processo deste Browser.')
    }
    for (let attempt=0;attempt<4;attempt++) {
      await this.refresh(true)
      if (this.state(profile).status==='closed') return
      await new Promise(resolve=>setTimeout(resolve,400))
    }
    throw new Error('O encerramento ainda não foi confirmado pelo Windows.')
  }
  async close(profile:Profile) {
    await this.refresh(true)
    if (!this.rows) throw new Error('Não foi possível verificar os processos dos navegadores.')
    const roots = this.rows.filter(row => matches(row,profile.directory))
    if (!roots.length) {
      if (this.state(profile).status === 'unknown') throw new Error('Aguarde a confirmação da inicialização.')
      return
    }
    const launchTimes = roots.map(row => {
      if (!Number.isSafeInteger(row.pid) || row.pid < 1) throw new Error('Identificador de processo inválido.')
      return '$targets['+row.pid+']=[DateTime]::Parse(\''+new Date(row.stamp).toISOString()+'\').ToUniversalTime()'
    })
    const interop = [
      'using System; using System.Runtime.InteropServices;',
      'public static class WiseWindows {',
      'delegate bool Visitor(IntPtr window, IntPtr state);',
      '[DllImport("user32.dll")] static extern bool EnumWindows(Visitor callback, IntPtr state);',
      '[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);',
      '[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int pid);',
      '[DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);',
      'public static int CloseOwned(int pid) {',
      'int count = 0;',
      'EnumWindows((window, state) => { int owner; GetWindowThreadProcessId(window, out owner);',
      'if (owner == pid && IsWindowVisible(window) && PostMessage(window, 16, IntPtr.Zero, IntPtr.Zero)) count++;',
      'return true; }, IntPtr.Zero); return count; } }'
    ].join(' ')
    const script = "$ErrorActionPreference='Stop'; $targets=@{}; "+launchTimes.join(';')+
      "; Add-Type -TypeDefinition '"+interop+"'; $count=0; foreach ($id in $targets.Keys) { "+
      "$p=Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -in @('chrome','msedge','chromium') "+
      "-and [Math]::Abs(($p.StartTime.ToUniversalTime()-$targets[$id]).TotalMilliseconds) -lt 100) "+
      "{ $count += [WiseWindows]::CloseOwned($id) } }; if ($count -eq 0) { exit 4 }"
    const fallback = "$ErrorActionPreference='Stop'; $targets=@{}; "+launchTimes.join(';')+
      "; foreach ($id in $targets.Keys) { $p=Get-Process -Id $id -ErrorAction SilentlyContinue; "+
      "if ($p -and $p.ProcessName -in @('chrome','msedge','chromium') -and [Math]::Abs(($p.StartTime.ToUniversalTime()-$targets[$id]).TotalMilliseconds) -lt 100) "+
      "{ [void]$p.CloseMainWindow() } }"
    let accepted = false
    for (const command of [script,fallback,script]) {
      try {
        await exec(powershell,['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:12000})
        accepted = true
      } catch {}
      for (let attempt=0;attempt<3;attempt++) {
        await new Promise(resolve => setTimeout(resolve,600))
        await this.refresh(true)
        if (this.state(profile).status === 'closed') return
      }
    }
    if (!accepted && this.state(profile).status!=='background') throw new Error('O navegador não aceitou o fechamento. Feche as janelas desse Browser no navegador.')
    // O navegador pode continuar ativo enquanto grava as preferências do DevTools.
    for (let attempt=0;attempt<6;attempt++) {
      await new Promise(resolve => setTimeout(resolve,800))
      await this.refresh(true)
      if (this.state(profile).status === 'closed') return
    }
    if (this.state(profile).status==='background') return
    throw new Error('O navegador ainda está em execução. Verifique se há outras janelas ou aplicativos em segundo plano.')
  }
}
