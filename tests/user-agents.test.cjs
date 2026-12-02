const {test}=require('node:test')
const assert=require('node:assert/strict')
const {parseUserAgents}=require('../out/desktop/user-agents.js')

test('importa valores locais, ignora duplicatas e rejeita listas vazias ou inválidas',()=>{
  assert.deepEqual(parseUserAgents('\uFEFFMozilla/5.0\r\n\nMozilla/5.0\rTeste/1.0\ninválido\n'+ 'x'.repeat(513)),{
    entries:['Mozilla/5.0','Teste/1.0'],ignored:3
  })
  assert.throws(()=>parseUserAgents(' \ninválido'),/ao menos um/)
})
