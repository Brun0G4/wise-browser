import {app} from 'electron'
import {autoUpdater} from 'electron-updater'
import type {UpdateState} from './types'

const enabled = app.isPackaged && process.platform==='win32'
let state:UpdateState = {phase:enabled?'idle':'disabled'}

autoUpdater.autoDownload = false
autoUpdater.autoInstallOnAppQuit = false
autoUpdater.allowPrerelease = false
autoUpdater.allowDowngrade = false
autoUpdater.disableWebInstaller = true
autoUpdater.logger = null
autoUpdater.on('update-available',info=>{state={phase:'available',version:info.version}})
autoUpdater.on('update-not-available',()=>{state={phase:'current'}})
autoUpdater.on('download-progress',progress=>{
  if (state.phase==='downloading') state={...state,percent:Math.floor(Math.min(100,Math.max(0,progress.percent)))}
})
autoUpdater.on('update-downloaded',info=>{state={phase:'ready',version:info.version}})
autoUpdater.on('error',()=>{
  if (state.phase==='installing' && state.version) state={phase:'ready',version:state.version,error:'Não foi possível iniciar o instalador.'}
})

export const updateState = ():UpdateState=>state

export async function checkUpdates() {
  if (!enabled || ['checking','downloading','ready','installing'].includes(state.phase)) return state
  state={phase:'checking'}
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result) state={phase:'current'}
  } catch {
    state={phase:'error',error:'Não foi possível consultar as atualizações no GitHub.'}
  }
  return state
}

export async function downloadUpdate() {
  if (state.phase!=='available' || !state.version) return state
  const version = state.version
  state={phase:'downloading',version,percent:0}
  try { await autoUpdater.downloadUpdate() }
  catch { state={phase:'available',version,error:'Não foi possível baixar a atualização. Tente novamente.'} }
  return state
}

export function installUpdate() {
  if (state.phase!=='ready') return
  state={...state,phase:'installing',error:undefined}
  autoUpdater.quitAndInstall(false,true)
}
