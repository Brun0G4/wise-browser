const {test} = require('node:test')
const assert = require('node:assert/strict')
const {selectProxies} = require('../out/desktop/proxy-pool.js')

const candidates = ['invalido','primeiro','segundo'].map(value=>({value}))

test('o lote testa endereços em sequência e cria só a quantidade aprovada',async ()=>{
  const visited = []
  const result = await selectProxies(candidates,4,false,async({value})=>{
    visited.push(value)
    return value!=='invalido'
  })
  assert.deepEqual(visited,['invalido','primeiro','segundo'])
  assert.deepEqual(result,{values:['primeiro','segundo'],failed:1,reused:0})
})

test('repetição opcional ocorre após falha e só reutiliza aprovados',async ()=>{
  assert.deepEqual(await selectProxies(candidates,5,true,async({value})=>value!=='invalido'),{
    values:['primeiro','segundo','primeiro','segundo','primeiro'],failed:1,reused:3
  })
  assert.deepEqual(await selectProxies(candidates.slice(1),3,true,async()=>true),{
    values:['primeiro','segundo'],failed:0,reused:0
  })
  assert.deepEqual(await selectProxies(candidates,2,true,async()=>false),{values:[],failed:3,reused:0})
})

test('encerra os testes ao completar a quantidade solicitada',async ()=>{
  const visited = []
  await selectProxies(candidates,1,false,async entry=>{visited.push(entry.value);return true})
  assert.deepEqual(visited,['invalido'])
})
