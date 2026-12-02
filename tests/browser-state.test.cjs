const {test}=require('node:test')
const assert=require('node:assert/strict')
const {Browsers}=require('../out/desktop/chrome.js')

test('um processo sem janela aparece em segundo plano, não como aberto',()=>{
  const browsers=new Browsers()
  const profile={id:'teste',directory:'C:\\teste\\isolado'}
  const root={pid:10,parent:9,bytes:400,args:'chrome.exe --user-data-dir=C:\\teste\\isolado'}
  const child={pid:11,parent:10,bytes:200,args:'chrome.exe --type=renderer --user-data-dir=C:\\teste\\isolado',visible:false}
  browsers.rows=[{...root,visible:false},child]
  assert.deepEqual(browsers.state(profile),{status:'background',memory:600})
  browsers.rows=[{...root,visible:true},child]
  assert.deepEqual(browsers.state(profile),{status:'running',memory:600})
  browsers.rows=[{...root,visible:null},child]
  assert.equal(browsers.state(profile).status,'unknown')
  browsers.rows=[child]
  assert.deepEqual(browsers.state(profile),{status:'closed',memory:null})
  assert.equal(browsers.isStopped(profile),false)
  browsers.rows=[]
  assert.equal(browsers.isStopped(profile),true)
  browsers.rows=null
  assert.equal(browsers.isStopped(profile),false)
})
