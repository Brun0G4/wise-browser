import { contextBridge, ipcRenderer } from 'electron'
import type { Api, Result } from './types'

function route<K extends keyof Api>(channel:K): Api[K] {
  return (async (...args:unknown[]) => {
    const result:Result = await ipcRenderer.invoke('wise:'+channel,...args)
    if (!result.ok) throw new Error(result.error)
    return result.data
  }) as Api[K]
}
const api:Api = {
  updateState:route('updateState'), checkUpdates:route('checkUpdates'), downloadUpdate:route('downloadUpdate'), installUpdate:route('installUpdate'),
  snapshot:route('snapshot'), listUserAgents:route('listUserAgents'), addUserAgents:route('addUserAgents'), deleteUserAgent:route('deleteUserAgent'), testProxy:route('testProxy'), saveProfile:route('saveProfile'), createProfiles:route('createProfiles'), addProxies:route('addProxies'), deleteProxy:route('deleteProxy'), retestProxies:route('retestProxies'), deleteProfile:route('deleteProfile'),
  copyLightProfile:route('copyLightProfile'), profileDiskUsage:route('profileDiskUsage'), launch:route('launch'), openExtension:route('openExtension'), close:route('close'), saveGroup:route('saveGroup'), deleteGroup:route('deleteGroup'),
  saveLabel:route('saveLabel'), deleteLabel:route('deleteLabel'), saveSettings:route('saveSettings'),
  choose:route('choose'), exportBackup:route('exportBackup'), importBackup:route('importBackup')
}
contextBridge.exposeInMainWorld('wise',api)
