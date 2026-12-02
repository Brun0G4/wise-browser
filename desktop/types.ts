export type Settings = {theme: 'light'|'dark'|'system'|'black-dezember'; chrome: string; chromium?:string; root: string; clearCacheOnCloseByDefault?:boolean; extensionUrl?:string; extensionFolder?:string; discoveryBrowser?:Browser; home: string; login: boolean; reopen: boolean}
export type Label = {id: string; name: string; color: string}
export type Group = {id: string; name: string}
export type Browser = 'chrome'|'edge'
export type ScreenMode = 'desktop'|'mobile'
export const browserNames:Record<Browser,string> = {chrome:'Google Chrome',edge:'Microsoft Edge'}
export function nextBrowserNumber(profiles:readonly {name:string}[]):number {
  return profiles.reduce((next,{name})=>{
    const match = /^Browser (\d{1,12})$/i.exec(name.trim())
    return match ? Math.max(next,Number(match[1])+1) : next
  },1)
}
export const browserBatchLimit = 100
export type ProfileInput = {browser:Browser; screen:ScreenMode; userAgent?:string; randomUserAgent?:boolean; clearCacheOnClose?:boolean; name: string; group: string|null; tags: string[]; notes: string; home: string; proxy: string}
export type Profile = Omit<ProfileInput,'userAgent'|'randomUserAgent'> & {userAgent:string; importedProfile:string|null; id: string; created: string; last: string|null; directory: string}
export type ProcessState = {status: 'running'|'background'|'closed'|'unknown'; memory: number|null}
export type ProxyEntry = {id:string; endpoint:string; hasCredentials:boolean; latencyMs:number|null; testOk:boolean|null}
export type PoolOptions = {repeatOnFailure:boolean}
export type CreationResult = {created:number; failed:number; reused:number}
export type Snapshot = {settings:Settings; profiles:(Profile & ProcessState & {proxyCredentialsSaved:boolean; portableExtension?:boolean})[]; groups:Group[]; labels:Label[]; proxies:ProxyEntry[]; chrome:string|null; edge:string|null; chromium:string|null; browserIcons?:Partial<Record<Browser|'chromium',string>>; monitoring:boolean; folderAvailable:boolean}
export type ProxyImportResult = {added:number; failed:number; duplicates:number; invalid:number}
export type ProxyTestResult = {ok:boolean; message:string; latencyMs:number|null}
export type ProxyRetestResult = {passed:number; failed:number}
export type Result = {ok:true; data:unknown}|{ok:false; error:string}
export type LaunchResult = {approvalPath:string}|void
export type ProfileDiskUsage = {bytes:number; files:number; partial:boolean}
export type UpdateState = {phase:'disabled'|'idle'|'checking'|'current'|'available'|'downloading'|'ready'|'installing'|'error'; version?:string; percent?:number; error?:string}
export interface Api {
  updateState(): Promise<UpdateState>
  checkUpdates(): Promise<UpdateState>
  downloadUpdate(): Promise<UpdateState>
  installUpdate(): Promise<void>
  copyLightProfile(id:string): Promise<{directory:string; omittedBytes:number; omittedFolders:{name:string;bytes:number}[]}|null>
  profileDiskUsage(id:string): Promise<ProfileDiskUsage|null>
  listUserAgents(): Promise<string[]>
  addUserAgents(text:string): Promise<{entries:string[]; added:number; ignored:number}>
  deleteUserAgent(value:string): Promise<string[]>
  snapshot(force?:boolean): Promise<Snapshot>
  testProxy(id:string|null, value:string, savedProxyId?:string): Promise<ProxyTestResult>
  createProfiles(input:ProfileInput, count:number, automaticName:boolean, pool?:PoolOptions): Promise<CreationResult>
  addProxies(lines:string): Promise<ProxyImportResult>
  retestProxies(id:string|null): Promise<ProxyRetestResult>
  deleteProxy(id:string): Promise<void>
  saveProfile(id:string|null, input:ProfileInput, savedProxyId?:string): Promise<void>
  deleteProfile(id:string): Promise<void>
  openExtension(id:string, source:'store'|'local', approvedPath?:string): Promise<LaunchResult>
  launch(id:string, approvedPath?:string): Promise<LaunchResult>
  close(id:string): Promise<boolean>
  saveGroup(id:string|null, name:string): Promise<void>
  deleteGroup(id:string): Promise<void>
  saveLabel(id:string|null, name:string, color:string): Promise<void>
  deleteLabel(id:string): Promise<void>
  saveSettings(settings:Settings): Promise<void>
  choose(kind:'chrome'|'chromium'|'root'): Promise<string|null>
  exportBackup(protectedBackup:boolean): Promise<boolean>
  importBackup(): Promise<boolean>
}
