import { useEffect, useState } from 'react'
import { Download, Upload, FolderOpen, LockKeyhole, Network, Plus, Trash2 } from 'lucide-react'
import { api, Form } from './shared'
import {browserBatchLimit,browserNames,nextBrowserNumber} from '../desktop/types'
import type { Browser, PoolOptions, ProfileInput, ProxyTestResult, Settings, Snapshot } from '../desktop/types'

const profileTabs = [
  {id:'general',label:'Geral'},
  {id:'network',label:'Rede'},
  {id:'organization',label:'Organização'},
  {id:'user-agent',label:'User-Agent'}
] as const

export function ProfileForm({data,initial,close,save,busy}:{data:Snapshot;initial?:Snapshot['profiles'][number];close:()=>void;save:(p:ProfileInput,count:number,automaticName:boolean,pool?:PoolOptions,savedProxyId?:string)=>void;busy:boolean}) {
  const [tab,setTab] = useState(0)
  const [usePool,setUsePool] = useState(false)
  const [useSavedProxy,setUseSavedProxy] = useState(false)
  const [savedProxyId,setSavedProxyId] = useState<string>()
  const savedProxy = useSavedProxy ? data.proxies.find(proxy=>proxy.id===savedProxyId) : undefined
  const [repeatOnFailure,setRepeatOnFailure] = useState(false)
  const [quantity,setQuantity] = useState('1')
  const [testing,setTesting] = useState(false)
  const [test,setTest] = useState<ProxyTestResult|null>(null)
  const [customName,setCustomName] = useState<string|null>(null)
  const [p,set] = useState<ProfileInput>(initial ?? {browser:data.chrome||!data.edge?'chrome':'edge',screen:'desktop',name:'',group:null,tags:[],notes:'',home:'',proxy:''})
  const [agentMode,setAgentMode] = useState<'native'|'custom'|'random'>(initial?.userAgent?'custom':'native')
  const [catalog,setCatalog] = useState<string[]>([])
  const [agentLines,setAgentLines] = useState('')
  const [importing,setImporting] = useState(false)
  const [importStatus,setImportStatus] = useState<{ok:boolean;text:string}|null>(null)
  const agentOptions = initial?.userAgent && !catalog.includes(initial.userAgent)
    ? [initial.userAgent,...catalog] : catalog
  const validAgent = agentMode==='native' || (agentMode==='random'?catalog.length>0:agentOptions.includes(p.userAgent??''))
  useEffect(()=>{
    let active = true
    void api.listUserAgents().then(entries=>{if(active)setCatalog(entries)},error=>{
      if (active) setImportStatus({ok:false,text:error instanceof Error?error.message:'Não foi possível ler a lista.'})
    })
    return ()=>{active=false}
  },[])
  async function manageAgents(action:()=>Promise<void>) {
    setImporting(true)
    setImportStatus(null)
    try { await action() }
    catch (error) { setImportStatus({ok:false,text:error instanceof Error?error.message:'Não foi possível atualizar a lista.'}) }
    finally { setImporting(false) }
  }
  async function addAgents() {
    await manageAgents(async ()=>{
      const result = await api.addUserAgents(agentLines)
      setCatalog(result.entries)
      setAgentLines('')
      setImportStatus({ok:true,text:result.added+' cadastrados · '+result.ignored+' ignorados'})
    })
  }
  async function removeAgent(value:string) {
    await manageAgents(async ()=>{
      const remaining = await api.deleteUserAgent(value)
      setCatalog(remaining)
      if ((agentMode==='random'&&!remaining.length)||(agentMode==='custom'&&p.userAgent===value&&value!==initial?.userAgent)) {
        setAgentMode('native')
        set(old=>({...old,userAgent:''}))
      }
    })
  }
  const count = initial ? 1 : Number(quantity)
  const validCount = Number.isInteger(count) && count>=1 && count<=browserBatchLimit
  const first = nextBrowserNumber(data.profiles)
  const automaticName = !initial && (count>1 || customName===null)
  const name = initial ? p.name : automaticName ? 'Browser '+first : customName ?? ''
  const label = initial ? 'Salvar' : count>1&&validCount ? 'Criar '+count+' Browsers' : 'Criar Browser'

  async function checkProxy() {
    setTesting(true)
    setTest(null)
    try {
      setTest(await api.testProxy(initial?.id ?? null,p.proxy,savedProxy?.id))
    } catch (error) {
      setTest({ok:false,latencyMs:null,message:error instanceof Error?error.message:'Falha ao testar o proxy.'})
    } finally {
      setTesting(false)
    }
  }
  const hasSavedCredentials = initial?.proxyCredentialsSaved && p.proxy.trim() === initial.proxy
  return <form className="profile-form" noValidate onSubmit={event=>{
    event.preventDefault()
    if (!busy && !testing && !importing && validCount && validAgent && (!useSavedProxy||savedProxy) && name.trim()) save({...p,name,userAgent:agentMode==='custom'?p.userAgent:'',randomUserAgent:agentMode==='random'},count,automaticName,usePool?{repeatOnFailure}:undefined,savedProxy?.id)
  }}>
    <div className="profile-tabs" role="tablist" aria-label="Configuração do Browser" onKeyDown={event=>{
      const last = profileTabs.length-1
      const next = event.key==='ArrowRight' ? (tab+1)%profileTabs.length :
        event.key==='ArrowLeft' ? (tab+last)%profileTabs.length :
        event.key==='Home' ? 0 : event.key==='End' ? last : null
      if (next===null) return
      event.preventDefault()
      setTab(next)
      event.currentTarget.querySelectorAll('button')[next]?.focus()
    }}>
      {profileTabs.map(({id,label},index)=><button key={id} type="button" role="tab" id={'profile-tab-'+id} aria-controls={'profile-panel-'+id}
        aria-selected={tab===index} tabIndex={tab===index?0:-1} onClick={()=>setTab(index)}>{label}</button>)}
    </div>
    <div className="fields profile-tab-panel" id="profile-panel-general" role="tabpanel" aria-labelledby="profile-tab-general" hidden={tab!==0}>
      <div className="profile-options">
        <label>{count>1?'Primeiro nome':'Nome'}<input maxLength={120} value={name} readOnly={count>1}
          onChange={e=>initial?set({...p,name:e.target.value}):setCustomName(e.target.value)}/></label>
        {!initial && <label>Quantidade<input type="number" min={1} max={browserBatchLimit} step={1} value={quantity}
          aria-invalid={!validCount} onChange={e=>setQuantity(e.target.value)}/></label>}
      </div>
      {!initial && !validCount && <small role="alert">Informe uma quantidade de 1 a {browserBatchLimit}.</small>}
      {!initial && count>1 && validCount && <small>Serão criados Browser {first} a Browser {first+count-1} com as mesmas configurações.</small>}
      <div className="profile-options">
        {((!initial && data.settings.chromium && data.settings.extensionFolder) || initial && 'portableExtension' in initial && initial.portableExtension)
          ? <label>Navegador<input value="Chromium · extensão portátil" readOnly/></label>
          : <label>Navegador<select value={p.browser} disabled={Boolean(initial && initial.importedProfile==null)} onChange={e=>set({...p,browser:e.target.value as ProfileInput['browser']})}>
          {(['chrome','edge'] as const).map(browser=><option key={browser} value={browser} disabled={!data[browser]&&p.browser!==browser}>{browserNames[browser]}{!data[browser]?' (não detectado)':''}</option>)}
        </select></label>}
        <label>Modo de tela<select value={p.screen} onChange={e=>set({...p,screen:e.target.value as ProfileInput['screen']})}>
          <option value="desktop">PC</option><option value="mobile">Celular</option>
        </select></label>
      </div>
      {initial && initial.importedProfile==null && <small>Crie outro Browser para usar um navegador diferente com um diretório independente.</small>}
      {p.screen==='mobile' && <small>Abre o DevTools. Com foco nele, use Ctrl+Shift+M para ativar a visualização responsiva e simular toque.</small>}
      <label>Página inicial<input type="url" placeholder="https://exemplo.com" maxLength={2048} value={p.home} onChange={e=>set({...p,home:e.target.value})}/></label>
    </div>
    <div className="fields profile-tab-panel" id="profile-panel-network" role="tabpanel" aria-labelledby="profile-tab-network" hidden={tab!==1}>
      {!initial && <label>Origem do proxy<select value={usePool?'pool':'manual'} onChange={e=>setUsePool(e.target.value==='pool')}>
        <option value="manual">Manual ou sem proxy</option><option value="pool">Usar lista de proxies</option>
      </select></label>}
      {initial && <label>Origem do proxy<select value={useSavedProxy?'saved':'manual'} disabled={testing}
        onChange={e=>{setUseSavedProxy(e.target.value==='saved');setTest(null)}}>
        <option value="manual">Manual ou sem proxy</option><option value="saved">Selecionar proxy salva</option>
      </select></label>}
      {usePool ? <>
        <small>{data.proxies.length} proxies cadastrados. O Wise Browser testa cada candidato e prioriza endereços ainda livres.</small>
        <label className="check"><input type="checkbox" checked={repeatOnFailure} onChange={e=>setRepeatOnFailure(e.target.checked)}/>Permitir repetir proxy aprovado se algum teste falhar</label>
      </> : <>
      {useSavedProxy ? <div className="table-scroll editor-proxy-table" tabIndex={0} role="region" aria-label="Proxies salvas">
        <table><thead><tr><th scope="col">Endereço</th><th scope="col">Estado</th><th scope="col">Latência</th></tr></thead>
          <tbody>{data.proxies.length ? data.proxies.map(proxy=><tr key={proxy.id}>
            <td><label className="check"><input type="radio" name="saved-proxy" checked={savedProxyId===proxy.id}
              disabled={busy||testing} onChange={()=>{setSavedProxyId(proxy.id);setTest(null)}}/>{proxy.endpoint}</label></td>
            <td>{proxy.testOk===null?'Sem teste':proxy.testOk?'Aprovada':'Falhou'}</td>
            <td>{proxy.latencyMs===null?'—':proxy.latencyMs+' ms'}</td>
          </tr>) : <tr><td colSpan={3}>Nenhuma proxy cadastrada.</td></tr>}</tbody>
        </table>
      </div> : <label>Proxy<input placeholder="IP:porta:usuário:senha" autoComplete="off" spellCheck={false} maxLength={512} disabled={testing} value={p.proxy} onChange={e=>{set({...p,proxy:e.target.value});setTest(null)}}/>
        <small>Cole IP:porta:usuário:senha. Para um proxy HTTPS, acrescente https://.</small>
        {hasSavedCredentials && <small>Credenciais salvas e ocultas. Cole a linha completa novamente para substituí-las.</small>}</label>}
      <div className="proxy-test">
        <button type="button" disabled={busy||testing||(useSavedProxy?!savedProxy:!p.proxy.trim())} onClick={()=>void checkProxy()}><Network size={16}/>{testing?'Testando…':'Testar proxy'}</button>
        <small>Verifica uma conexão HTTPS com example.com usando o proxy informado.</small>
        {test && <p className={test.ok?'proxy-ok':'danger-text'} role="status">{test.message}</p>}
      </div>
      </>}
    </div>
    <div className="fields profile-tab-panel" id="profile-panel-organization" role="tabpanel" aria-labelledby="profile-tab-organization" hidden={tab!==2}>
      <label>Grupo<select value={p.group ?? ''} onChange={e=>set({...p,group:e.target.value||null})}>
        <option value="">Sem grupo</option>{data.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>
      {data.labels.length>0 && <fieldset><legend>Etiquetas</legend><div className="tags profile-tags">{data.labels.map(t=><label className="check" key={t.id}><input type="checkbox" checked={p.tags.includes(t.id)} onChange={e=>set({...p,tags:e.target.checked?[...p.tags,t.id]:p.tags.filter(id=>id!==t.id)})}/><i style={{background:t.color}}/>{t.name}</label>)}</div></fieldset>}
      <label>Observações<textarea maxLength={8000} rows={3} value={p.notes} onChange={e=>set({...p,notes:e.target.value})}/></label>
      <label className="check"><input type="checkbox" checked={p.clearCacheOnClose===true||data.settings.clearCacheOnCloseByDefault===true} disabled={data.settings.clearCacheOnCloseByDefault===true} onChange={e=>set({...p,clearCacheOnClose:e.target.checked})}/>Limpar cache ao fechar</label>
      <small>{data.settings.clearCacheOnCloseByDefault?'Ativado para todos os Browsers nas Configurações gerais.':'Remove arquivos temporários após o navegador encerrar. Preserva cookies, sessões, histórico e dados da extensão.'}</small>
    </div>
    <div className="fields profile-tab-panel" id="profile-panel-user-agent" role="tabpanel" aria-labelledby="profile-tab-user-agent" hidden={tab!==3}>
      <label>Lista de User-Agents<textarea rows={3} maxLength={1048576} value={agentLines}
        onChange={e=>setAgentLines(e.target.value)} placeholder="Cole um User-Agent por linha" spellCheck={false}/></label>
      <div className="agent-catalog-toolbar">
        <button type="button" disabled={busy||importing||!agentLines.trim()} onClick={()=>void addAgents()}><Plus size={16}/>Cadastrar lista</button>
        <small>{catalog.length} {catalog.length===1?'cadastrado':'cadastrados'}</small>
      </div>
      {importStatus && <small role={importStatus.ok?'status':'alert'}>{importStatus.text}</small>}
      <div className="agent-catalog-table table-scroll" tabIndex={0} role="region" aria-label="User-Agents cadastrados">
        <table><thead><tr><th scope="col">User-Agent</th><th scope="col">Ação</th></tr></thead>
          <tbody>{catalog.length ? catalog.map(value=><tr key={value}>
            <td>{value}</td><td><button type="button" className="icon-button danger-text" disabled={busy||importing}
              aria-label={'Remover '+value} title="Remover" onClick={()=>void removeAgent(value)}><Trash2 size={15}/></button></td>
          </tr>) : <tr><td colSpan={2}>Nenhum User-Agent cadastrado.</td></tr>}</tbody>
        </table>
      </div>
      <label>User-Agent<select value={agentMode} onChange={e=>setAgentMode(e.target.value as 'native'|'custom'|'random')}>
        <option value="native">Padrão do navegador</option>
        <option value="custom" disabled={!agentOptions.length}>Escolher da lista</option>
        {!initial && <option value="random" disabled={!catalog.length}>Sortear da lista</option>}
      </select></label>
      {agentMode==='custom' && <label>Valor do User-Agent<select value={p.userAgent??''} onChange={e=>set({...p,userAgent:e.target.value})}>
        <option value="" disabled>Selecione um User-Agent</option>
        {agentOptions.map(value=><option key={value} value={value}>{value}</option>)}
      </select></label>}
      {agentMode==='random' && <small>O sorteio é feito para cada Browser criado. O valor escolhido fica salvo.</small>}
      <small>Para testes de compatibilidade. Alterar o User-Agent não troca o navegador nem o dispositivo.</small>
    </div>
    <footer className="form-footer">
      <button type="button" onClick={close}>Cancelar</button>
      <button className="primary" disabled={busy||testing||importing||!validCount||!validAgent||(useSavedProxy&&!savedProxy)||!name.trim()||(usePool&&!data.proxies.length)}>{busy&&usePool?'Testando proxies…':label}</button>
    </footer>
  </form>
}
export function NameForm({initial,tag,close,save,busy}:{initial?:{name:string;color?:string};tag:boolean;close:()=>void;save:(name:string,color:string)=>void;busy:boolean}) {
  const [name,setName] = useState(initial?.name ?? '')
  const [color,setColor] = useState(initial?.color ?? '#6955e7')
  return <Form close={close} save={()=>save(name,color)} busy={busy}>
    <label>Nome<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
    {tag && <label>Cor<span className="color-field"><input type="color" value={color} onChange={e=>setColor(e.target.value)}/>{color.toUpperCase()}</span></label>}
  </Form>
}
const settingsTabs = [
  {id:'general',label:'Geral'},
  {id:'browsers',label:'Browsers'},
  {id:'extension',label:'Extensão'},
  {id:'backups',label:'Backups'}
] as const

export function Preferences({data,run,busy}:{data:Snapshot;run:(action:()=>Promise<unknown>,success?:string)=>Promise<void>;busy:boolean}) {
  const [value,set] = useState(data.settings)
  const [tab,setTab] = useState(0)
  function field<K extends keyof Settings>(key:K,next:Settings[K]) {set(old=>({...old,[key]:next}))}
  async function choose(kind:'chrome'|'chromium'|'root'|'extensionFolder') {await run(async()=>{const path=await api.choose(kind==='extensionFolder'?'root':kind);if(path) field(kind,path)})}
  return <div className="preferences settings-tabs">
    <form className="panel preference-card" noValidate onSubmit={e=>{e.preventDefault();void run(()=>api.saveSettings(value),'Configurações salvas.')}}>
      <div className="profile-tabs settings-tablist" role="tablist" aria-label="Configurações" onKeyDown={event=>{
        const last = settingsTabs.length-1
        const next = event.key==='ArrowRight' ? (tab+1)%settingsTabs.length :
          event.key==='ArrowLeft' ? (tab+last)%settingsTabs.length :
          event.key==='Home' ? 0 : event.key==='End' ? last : null
        if (next===null) return
        event.preventDefault()
        setTab(next)
        event.currentTarget.querySelectorAll('button')[next]?.focus()
      }}>
        {settingsTabs.map(({id,label},index)=><button key={id} type="button" role="tab" id={'settings-tab-'+id}
          aria-controls={'settings-panel-'+id} aria-selected={tab===index} tabIndex={tab===index?0:-1}
          onClick={()=>setTab(index)}>{label}</button>)}
      </div>
      <div className="fields settings-panel" role="tabpanel" id="settings-panel-general" aria-labelledby="settings-tab-general" hidden={tab!==0}>
        <label>Tema<select value={value.theme} onChange={e=>field('theme',e.target.value as Settings['theme'])}><option value="system">Automático</option><option value="light">Claro</option><option value="dark">Escuro</option><option value="black-dezember">Black Dezember</option></select></label>
        <label>Página inicial padrão<input type="url" value={value.home} placeholder="https://exemplo.com" onChange={e=>field('home',e.target.value)}/></label>
        <label className="check"><input type="checkbox" checked={value.clearCacheOnCloseByDefault===true} onChange={e=>field('clearCacheOnCloseByDefault',e.target.checked)}/>Limpar cache ao fechar</label>
        <small>Aplica a limpeza de cache a todos os Browsers atuais e novos. Ao desmarcar, volta a valer a configuração individual de cada Browser.</small>
        <label className="check"><input type="checkbox" checked={value.login} onChange={e=>field('login',e.target.checked)}/>Iniciar o Wise Browser com o Windows</label>
        <label className="check"><input type="checkbox" checked={value.reopen} onChange={e=>field('reopen',e.target.checked)}/>Reabrir Browsers que estavam em execução ao sair</label>
      </div>
      <div className="fields settings-panel" role="tabpanel" id="settings-panel-browsers" aria-labelledby="settings-tab-browsers" hidden={tab!==1}>
        <label>Executável do Google Chrome<span className="input-action"><input value={value.chrome} onChange={e=>field('chrome',e.target.value)} placeholder="Detecção automática"/><button type="button" disabled={busy} onClick={()=>void choose('chrome')}><FolderOpen size={16}/>Selecionar</button></span>
          <small>{data.chrome?'Chrome encontrado em '+data.chrome:'Google Chrome não encontrado.'}</small></label>
        <label>Pasta com os Browsers<span className="input-action"><input required value={value.root} onChange={e=>field('root',e.target.value)}/><button type="button" disabled={busy} onClick={()=>void choose('root')}><FolderOpen size={16}/>Selecionar</button></span><small>Selecione a pasta que reúne as subpastas dos Browsers salvos. Os novos Browsers usarão esse mesmo local.</small></label>
        <label>Navegador das pastas encontradas<select value={value.discoveryBrowser??'chrome'} onChange={e=>field('discoveryBrowser',e.target.value as Browser)}>
          <option value="chrome">Google Chrome</option><option value="edge">Microsoft Edge</option>
        </select><small>Aplica-se a pastas recém-encontradas. A origem pode ser corrigida ao editar um Browser encontrado.</small></label>
      </div>
      <div className="fields settings-panel" role="tabpanel" id="settings-panel-extension" aria-labelledby="settings-tab-extension" hidden={tab!==2}>
        <label>URL da extensão na Chrome Web Store<input type="url" value={value.extensionUrl??''} placeholder="Cole a URL da página da extensão" onChange={e=>field('extensionUrl',e.target.value)}/></label>
        <label>Executável do Chromium<span className="input-action"><input value={value.chromium??''} onChange={e=>field('chromium',e.target.value)} placeholder="chrome.exe da distribuição Chromium"/><button type="button" disabled={busy} onClick={()=>void choose('chromium')}><FolderOpen size={16}/>Selecionar</button></span>
          <small>Configure o Chromium em cada PC onde for abrir um Browser portátil.</small></label>
        <label>Pasta da extensão local<span className="input-action"><input value={value.extensionFolder??''} onChange={e=>field('extensionFolder',e.target.value)} placeholder="Pasta com manifest.json"/>
          <button type="button" disabled={busy} onClick={()=>void choose('extensionFolder')}><FolderOpen size={16}/>Selecionar</button></span></label>
        <small>Com o Chromium configurado, os novos Browsers recebem uma cópia da extensão e a carregam ao abrir. Ao mover o Browser, leve a pasta inteira. No Chrome e no Edge, a instalação continua pelo gerenciador de extensões.</small>
      </div>
      <section className="settings-panel" role="tabpanel" id="settings-panel-backups" aria-labelledby="settings-tab-backups" hidden={tab!==3}>
        <h2>Backups locais</h2><p>Exporte a organização dos Browsers em JSON. O backup protegido inclui também observações, páginas iniciais e endereços de proxy, criptografados para sua conta do Windows.</p>
        <p>Os dados do Chrome permanecem nas pastas de cada Browser.</p>
        <div className="actions">
          <button type="button" disabled={busy} onClick={()=>void run(()=>api.exportBackup(false),'Configurações exportadas.')}><Download size={16}/>Exportar JSON</button>
          <button type="button" disabled={busy} onClick={()=>void run(()=>api.exportBackup(true),'Backup protegido exportado.')}><LockKeyhole size={16}/>Exportar protegido</button>
          <button type="button" disabled={busy} onClick={()=>void run(()=>api.importBackup(),'Backup importado.')}><Upload size={16}/>Importar</button>
        </div>
      </section>
      {tab!==3&&<button className="primary" disabled={busy}>Salvar configurações</button>}
    </form>
  </div>
}
