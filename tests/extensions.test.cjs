
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {mkdir,mkdtemp,writeFile,unlink,rmdir,rename,rm,realpath}=require('node:fs/promises')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {bundleExtension,bundledExtension,extensionFolder,extensionStoreUrl}=require('../out/desktop/extensions.js')
const {discoverProfiles}=require('../out/desktop/existing-profile.js')

test('aceita apenas páginas específicas da Chrome Web Store',()=>{
  const url='https://chromewebstore.google.com/detail/amostra/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  assert.equal(extensionStoreUrl(url+'?hl=pt-BR#detail'),url)
  assert.equal(extensionStoreUrl(''),'')
  for(const invalid of ['https://chromewebstore.google.com/category/extensions','http://chromewebstore.google.com/detail/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','https://chromewebstore.google.com.example.com/detail/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','https://name@chromewebstore.google.com/detail/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']) {
    assert.throws(()=>extensionStoreUrl(invalid),/Chrome Web Store/)
  }
})

test('a extensão acompanha o Browser para outra pasta mesmo antes da primeira abertura',async t=>{
  const root=await mkdtemp(join(tmpdir(),'wise-portable-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const source=join(root,'fonte')
  const profile=join(root,'profile-original')
  const target=join(root,'destino')
  await Promise.all([source,profile,target].map(directory=>mkdir(directory)))
  await writeFile(join(source,'manifest.json'),JSON.stringify({manifest_version:3,name:'Teste',version:'1.0'}))
  await writeFile(join(source,'popup.html'),'<title>Teste</title>')
  await assert.equal(await bundledExtension(profile),null)
  await bundleExtension(source,profile)
  await rm(source,{recursive:true})
  const moved=join(target,'profile-copiado')
  await rename(profile,moved)
  assert.equal(await bundledExtension(moved),await realpath(join(moved,'wise-extension')))
  assert.deepEqual(await discoverProfiles(await realpath(target)),[
    {name:'profile-copiado',directory:await realpath(moved),portable:true}
  ])
})

test('valida a pasta e o manifesto local sem carregar a extensão',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'wise-extension-'))
  const manifest=join(folder,'manifest.json')
  t.after(async()=>{await unlink(manifest);await rmdir(folder)})
  await assert.rejects(extensionFolder(folder),/manifest.json/)
  await writeFile(manifest,JSON.stringify({manifest_version:2,name:'Teste',version:'1.0'}))
  await assert.rejects(extensionFolder(folder),/Manifest V3/)
  await writeFile(manifest,JSON.stringify({manifest_version:3,name:'Teste',version:'1.0'}))
  assert.ok(await extensionFolder(folder))
})
