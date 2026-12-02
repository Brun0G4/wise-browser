const {app,dialog} = require('electron')
const {createServer} = require('node:http')
const {once} = require('node:events')
const assert = require('node:assert/strict')
const {mkdtempSync, rmSync, readFileSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join,dirname,resolve,basename} = require('node:path')

const temp = mkdtempSync(join(tmpdir(),'wise-smoke-'))
app.setPath('userData',temp)
process.env.LOCALAPPDATA = temp
const plain = join(temp,'publico.json')
const protectedFile = join(temp,'privado.wise')
dialog.showSaveDialog = async options => ({canceled:false,filePath:options.defaultPath.endsWith('.wise')?protectedFile:plain})
dialog.showOpenDialog = async () => ({canceled:false,filePaths:[protectedFile]})
dialog.showMessageBox = async () => ({response:1,checkboxChecked:false})
const token = 'Basic '+Buffer.from('fixture:secret').toString('base64')
let authenticated = false
const upstream = createServer((req,res)=>{
  if (req.headers['proxy-authorization'] !== token) {
    res.writeHead(407,{'Proxy-Authenticate':'Basic realm="fixture"'}).end()
    return
  }
  if (req.url === 'http://wise-proxy-test.invalid/') authenticated = true
  res.end('Wise Browser')
})
upstream.on('connect',(req,socket)=>{
  if (req.url === 'example.com:443') {
    const status = req.headers['proxy-authorization'] === token ? '403 Forbidden' : '407 Proxy Authentication Required'
    socket.end('HTTP/1.1 '+status+'\r\nConnection: close\r\n\r\n')
    return
  }
  if (req.url === 'wise-proxy-test.invalid:443' && req.headers['proxy-authorization'] === token) authenticated = true
  socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
})
upstream.listen(0,'127.0.0.1')
const listening = once(upstream,'listening')
let done = false
const timeout = setTimeout(()=>finish(new Error('Tempo limite do teste de integração.')),120000)
function finish(error) {
  if (done) return
  done = true
  clearTimeout(timeout)
  if (error) console.error(error)
  app.exit(error ? 1 : 0)
}
process.on('exit',()=>{if (dirname(resolve(temp)) !== resolve(tmpdir()) || !basename(temp).startsWith('wise-smoke-')) return; try {rmSync(temp,{recursive:true,force:true})} catch {}})
app.on('browser-window-created',(_event,window)=>{
  window.webContents.once('did-finish-load',async ()=>{
    if (!window.webContents.getURL().endsWith('/index.html')) return
    try {
      await listening
      const port = upstream.address().port
      const result = await window.webContents.executeJavaScript(`
        (async()=>{
          const initial = await wise.snapshot()
          if (initial.profiles.length !== 0) throw Error('Banco do teste já contém perfis.')
          const header = document.querySelector('h1')?.textContent
          await wise.saveGroup(null,'Integração')
          await wise.saveLabel(null,'Local','#6955e7')
          const data = await wise.snapshot()
          await wise.saveProfile(null,{name:'Teste local',group:data.groups[0].id,tags:[data.labels[0].id],notes:'Registro privado de integração',home:'http://wise-proxy-test.invalid/',proxy:'127.0.0.1:${port}:fixture:secret'})
          const [profile] = (await wise.snapshot()).profiles
          if (data.monitoring && profile.status !== 'closed') throw Error('Estado inicial: '+profile.status)
          if (profile.proxy !== 'http://127.0.0.1:${port}' || !profile.proxyCredentialsSaved) throw Error('Indicador de credenciais inválido.')
          const savedTest = await wise.testProxy(profile.id,profile.proxy)
          if (savedTest.ok || !savedTest.message.includes('HTTP 403')) throw Error('O teste não reutilizou as credenciais salvas.')
          let launched = false
          if (data.chrome && data.monitoring) {
            try {
              await wise.launch(profile.id)
              const [active] = (await wise.snapshot()).profiles
              if (active.status !== 'running' || !(active.memory > 0) || !active.last) throw Error('Estado do Chrome inconsistente.')
              await new Promise(resolve=>setTimeout(resolve,4000))
              launched = true
            } finally {
              await wise.close(profile.id)
            }
          }

          let edgeLaunched = false
          if (data.edge && data.monitoring) {
            await wise.saveProfile(null,{name:'Edge celular',browser:'edge',screen:'mobile',group:null,tags:[],notes:'',home:'',proxy:''})
            const mobile = (await wise.snapshot()).profiles.find(p=>p.browser==='edge')
            if (mobile?.screen !== 'mobile' || mobile.directory === profile.directory) throw Error('Perfil móvel do Edge inválido.')
            try {
              await wise.launch(mobile.id)
              const running = (await wise.snapshot()).profiles.find(p=>p.id===mobile.id)
              if (running.status !== 'running') throw Error('O Edge não apareceu como aberto.')
              edgeLaunched = true
            } finally {
              await wise.close(mobile.id)
            }
            await wise.deleteProfile(mobile.id)
          }
          if (!await wise.exportBackup(false) || !await wise.exportBackup(true)) throw Error('Falha na exportação.')
          if (!await wise.importBackup()) throw Error('Falha na restauração.')
          const imported = (await wise.snapshot()).profiles
          if (imported.length !== 2 || imported.some(p=>p.notes !== profile.notes)) throw Error('Dados privados não restaurados.')
          if (data.monitoring) for (const entry of imported) await wise.deleteProfile(entry.id)
          const final = await wise.snapshot()
          return {header,remaining:final.profiles.length,launched,edgeLaunched,monitoring:final.monitoring}
        })()
      `)
      if (result.launched) assert.equal(authenticated,true,'O Chrome não autenticou no proxy de teste.')
      assert.equal(result.header,'Visão geral')
      assert.equal(result.remaining,result.monitoring ? 0 : 2)
      assert.equal(JSON.parse(readFileSync(plain,'utf8')).profiles[0].notes,'')
      assert.ok(readFileSync(protectedFile,'utf8').startsWith('WISE-DPAPI-1\n'))
      assert.ok(!readFileSync(protectedFile,'utf8').includes('Registro privado'))
      console.log('Integração Electron:',JSON.stringify(result))
      finish()
    } catch (error) {finish(error)}
  })
})
require('../out/desktop/main.js')
