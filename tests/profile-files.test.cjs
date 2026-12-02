const {test}=require('node:test')
const assert=require('node:assert/strict')
const {access,mkdir,mkdtemp,realpath,rm,symlink,writeFile}=require('node:fs/promises')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {clearProfileCaches,deleteProfileFiles,profileDiskUsage,copyLightProfile}=require('../out/desktop/profile-files.js')

test('cópia leve preserva o original e omite somente os caches previstos',async t=>{
  const scratch=await realpath(await mkdtemp(join(tmpdir(),'wise-light-copy-')))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const source=join(scratch,'Browser')
  const destination=join(scratch,'Destino')
  const skipped=[['Default','Cache','data'],['component_crx_cache','component']]
  const kept=[['Default','Network','Cookies'],['Default','Sessions','tabs'],['wise-extension','manifest.json'],['SODA','voice'],['Crashpad','logs']]
  for(const [...parts] of [...skipped,...kept]){
    const file=parts.pop()
    const parent=join(source,...parts)
    await mkdir(parent,{recursive:true})
    await writeFile(join(parent,file),'teste')
  }
  await mkdir(destination)
  await assert.rejects(copyLightProfile(source,join(source,'Default')),/destino fora/)
  const copy=await copyLightProfile(source,destination)
  assert.equal(copy.omittedBytes,10)
  for(const parts of skipped){
    await access(join(source,...parts))
    await assert.rejects(access(join(copy.directory,...parts)),{code:'ENOENT'})
  }
  for(const parts of kept) await access(join(copy.directory,...parts))
})

test('limpa somente caches e exclui a pasta confirmada dentro do armazenamento',async t=>{
  const scratch=await realpath(await mkdtemp(join(tmpdir(),'wise-cleanup-')))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const root=join(scratch,'Browsers')
  const dir=join(root,'UUID')
  const defaultProfile=join(dir,'Default')
  const cachePaths=['Cache','Code Cache','GPUCache'].map(name=>join(defaultProfile,name))
  const keptPaths=['Network','Sessions','Local Extension Settings','Service Worker'].map(name=>join(defaultProfile,name))
  keptPaths.push(join(dir,'wise-extension'),join(dir,'Crashpad'))
  for (const path of [...cachePaths,...keptPaths]) {
    await mkdir(path,{recursive:true})
    await writeFile(join(path,'data'),'teste')
  }
  const sibling=join(root,'Outro Browser')
  await mkdir(sibling)
  assert.deepEqual(await profileDiskUsage(dir,'Default'),{bytes:35,files:7,partial:false})
  assert.deepEqual(await profileDiskUsage(dir,null),{bytes:45,files:9,partial:false})
  await clearProfileCaches(dir,null)
  for (const path of cachePaths) await assert.rejects(access(path),{code:'ENOENT'})
  for (const path of keptPaths) await access(join(path,'data'))
  await assert.rejects(deleteProfileFiles(root,dir,null,[join(dir,'wise-extension')]),/contém arquivos/)
  await assert.rejects(deleteProfileFiles(root,scratch,null,[]),/fora dela/)
  await deleteProfileFiles(root,dir,null,[])
  await assert.rejects(access(dir),{code:'ENOENT'})
  await access(sibling)
})

test('a exclusão rejeita redirecionamento para fora da pasta de Browsers',async t=>{
  if(process.platform!=='win32') return t.skip('Junction do Windows')
  const scratch=await realpath(await mkdtemp(join(tmpdir(),'wise-junction-')))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const root=join(scratch,'Browsers')
  const external=join(scratch,'Externo')
  await mkdir(root)
  await mkdir(external)
  const link=join(root,'OutroLocal')
  await symlink(external,link,'junction')
  await assert.rejects(deleteProfileFiles(root,link,null,[]),/aponta para outro local/)
  await access(external)
})
