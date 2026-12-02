const {test} = require('node:test')
const assert = require('node:assert/strict')
const {join} = require('node:path')
const {Store} = require('../out/desktop/database.js')
const {profileInput,proxy,home,color} = require('../out/desktop/validation.js')

const settings = {theme:'system',chrome:'',root:join(process.cwd(),'perfis'),home:'',login:false,reopen:false}
const profile = {name:'Pesquisa',group:null,tags:[],notes:'',home:'',proxy:''}

test('remove da lista sem alterar os User-Agents gravados em perfis existentes',()=>{
  const store = new Store(':memory:',settings)
  assert.equal(store.addUserAgents(['Teste/1.0','Teste/2.0','Teste/1.0']),2)
  assert.equal(store.addUserAgents(['Teste/2.0']),0)
  store.saveProfile(null,{...profile,userAgent:'Teste/1.0'})
  store.removeUserAgent('Teste/1.0')
  assert.deepEqual(store.userAgents(),['Teste/2.0'])
  assert.equal(store.profiles()[0].userAgent,'Teste/1.0')
})

test('perfis recebem diretórios exclusivos e registram última utilização',()=>{
  const store = new Store(':memory:',settings)
  const first = store.saveProfile(null,profile)
  const second = store.saveProfile(null,profile)
  const rows = store.profiles()
  assert.notEqual(first,second)
  assert.notEqual(rows[0].directory,rows[1].directory)
  assert.deepEqual(store.profile(first),rows.find(row=>row.id===first))
  assert.equal(store.profile('ausente'),undefined)
  assert.equal(rows[0].last,null)
  store.used(first)
  assert.ok(store.profiles().find(p=>p.id===first).last)
})

test('grupos e etiquetas removidos preservam o perfil',()=>{
  const store = new Store(':memory:',settings)
  const group = store.group(null,'Trabalho')
  const tag = store.label(null,'Pesquisa','#6955e7')
  store.saveProfile(null,{...profile,group,tags:[tag]})
  store.removeGroup(group)
  store.removeLabel(tag)
  const [saved] = store.profiles()
  assert.equal(saved.group,null)
  assert.deepEqual(saved.tags,[])
})

test('alteração com etiqueta inválida é desfeita integralmente',()=>{
  const store = new Store(':memory:',settings)
  const label = store.label(null,'Ativa','#000000')
  const key = store.saveProfile(null,{...profile,tags:[label]})
  assert.throws(()=>store.saveProfile(key,{...profile,name:'Nova',tags:['123']}),/FOREIGN KEY/)
  assert.equal(store.profiles()[0].name,profile.name)
  assert.deepEqual(store.profiles()[0].tags,[label])
})

test('somente URLs de navegação e proxies sem credenciais são aceitos',()=>{
  assert.equal(home('https://example.com'),'https://example.com/')
  assert.equal(proxy('socks5://[::1]:1080'),'socks5://[::1]:1080')
  for (const value of ['http://user:pass@proxy:80','http://proxy:0','http://proxy:65536','ftp://proxy:21','http://proxy:80;direct://']) {
    assert.throws(()=>proxy(value))
  }
  for (const value of ['file:///tmp/dados','javascript:alert(1)','https://user:pass@example.com']) {
    assert.throws(()=>home(value))
  }
  assert.throws(()=>profileInput({...profile,name:' '}))
  assert.throws(()=>color('red'))
})

test('navegador e modo de tela persistem por perfil com padrão compatível',()=>{
  const store = new Store(':memory:',settings)
  const old = store.saveProfile(null,profileInput(profile))
  const edge = store.saveProfile(null,profileInput({...profile,browser:'edge',screen:'mobile'}))
  const rows = new Map(store.profiles().map(p=>[p.id,p]))
  assert.equal(rows.get(old).browser,'chrome')
  assert.equal(rows.get(old).screen,'desktop')
  assert.equal(rows.get(edge).browser,'edge')
  assert.equal(rows.get(edge).screen,'mobile')
  store.saveProfile(edge,{...rows.get(edge),browser:'chrome',screen:'desktop'})
  const edited = store.profiles().find(p=>p.id===edge)
  assert.equal(edited.browser,'edge')
  assert.equal(edited.screen,'desktop')
  assert.equal(edited.directory,rows.get(edge).directory)
  assert.throws(()=>profileInput({...profile,browser:'other'}),/Navegador/)
})
test('lotes atribuem nomes sequenciais e diretórios exclusivos',()=>{
  const store = new Store(':memory:',settings)
  const payload = profileInput(profile)
  store.saveProfile(null,{...payload,name:'Browser 7'})
  store.createProfiles(payload,3,true)
  const rows = store.profiles()
  assert.deepEqual(rows.map(p=>p.name).sort(),['Browser 10','Browser 7','Browser 8','Browser 9'])
  assert.equal(new Set(rows.map(p=>p.directory)).size,4)
  assert.throws(()=>store.createProfiles({...payload,tags:['missing']},3,true),/FOREIGN KEY/)
  assert.equal(store.profiles().length,4)
  store.createProfiles({...payload,name:'Nome personalizado'},1,false)
  assert.ok(store.profiles().some(p=>p.name==='Nome personalizado'))
})

test('a lista de proxies persiste sem duplicar endereços e guarda atribuições por perfil',()=>{
  const store = new Store(':memory:',settings)
  assert.equal(store.addProxies([
    {endpoint:'http://192.0.2.1:8080',value:'http://192.0.2.1:8080'},
    {endpoint:'http://192.0.2.2:8080',value:'http://192.0.2.2:8080'}
  ]),2)
  assert.equal(store.addProxies([{endpoint:'http://192.0.2.1:8080',value:'duplicado'}]),0)
  const entries = store.proxies()
  store.createProfiles(profileInput(profile),2,true,entries.map(entry=>entry.value))
  assert.deepEqual(store.profiles().map(p=>p.proxy).sort(),entries.map(entry=>entry.value))
  store.removeProxy(entries[0].id)
  assert.equal(store.proxies().length,1)
  assert.ok(store.profiles().some(p=>p.proxy===entries[0].value))
})

test('a latência da lista é gravada no cadastro e atualizada no reteste',()=>{
  const store = new Store(':memory:',settings)
  store.addProxies([{endpoint:'http://192.0.2.1:8080',value:'http://192.0.2.1:8080',latencyMs:185}])
  const [entry] = store.proxies()
  assert.equal(entry.latencyMs,185)
  assert.equal(entry.testOk,1)
  store.recordProxyTests([{id:entry.id,ok:false,latencyMs:null}])
  assert.equal(store.proxies()[0].latencyMs,null)
  assert.equal(store.proxies()[0].testOk,0)
  store.recordProxyTests([{id:entry.id,ok:true,latencyMs:92}])
  assert.equal(store.proxies()[0].latencyMs,92)
  assert.equal(store.proxies()[0].testOk,1)
})

test('User-Agents diferentes são armazenados por Browser no mesmo lote',()=>{
  const store = new Store(':memory:',settings)
  const agent = 'Mozilla/5.0 (Teste de compatibilidade)'
  const payload = profileInput({...profile,userAgent:agent})
  const other = 'Mozilla/5.0 (Outro teste)'
  store.createProfiles(payload,2,true,undefined,[agent,other])
  assert.deepEqual(store.profiles().map(p=>p.userAgent).sort(),[agent,other].sort())
  assert.throws(()=>profileInput({...profile,userAgent:'Mozilla/5.0\r\nX-Test: inválido'}),/User-Agent/)
})
