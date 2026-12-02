import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Flame, Network, Activity, ChevronLeft, ChevronRight, CircleHelp, Cpu, Ellipsis, Folder, Folders, LayoutDashboard, Monitor, PanelLeftClose, PanelLeftOpen, Pencil, Play, Plus, Puzzle, RefreshCw, Search, Settings2, Square, Tag, Trash2, X } from 'lucide-react'
import { api, bytes, date, IconButton, Modal, NoticeContext } from './shared'
import { ReleaseNotes } from './release-notes'
import { ProxyList } from './proxy-list'
import { AppUpdates } from './app-updates'
import { ProfileDetails } from './profile-details'
import { NameForm, Preferences, ProfileForm } from './forms'
import {browserNames} from '../desktop/types'
import type { Group, Label, Profile, Snapshot } from '../desktop/types'


type Page = 'profiles'|'overview'|'groups'|'labels'|'settings'|'proxies'
type Editor = {kind:'profile';item?:Snapshot['profiles'][number]}|{kind:'group';item?:Group}|{kind:'label';item?:Label}|
  {kind:'delete';target:'profile'|'group'|'label';id:string;name:string;directory?:string}|{kind:'details';item:Snapshot['profiles'][number]}
type BrowserApproval = {item:Profile;path:string;source?:'store'|'local'}
const pages = [
  {id:'overview',title:'Visão geral',icon:LayoutDashboard},{id:'profiles',title:'Browsers',icon:Monitor},
  {id:'groups',title:'Grupos',icon:Folders},{id:'labels',title:'Etiquetas',icon:Tag},
  {id:'proxies',title:'Proxies',icon:Network},
  {id:'settings',title:'Configurações',icon:Settings2}
] as const
const descriptions:Record<Page,string> = {
  profiles:'Organize e inicie seus ambientes independentes de navegação.',
  overview:'Acompanhe seus Browsers e os recursos dos navegadores.',
  groups:'Organize seus Browsers por equipe, cliente ou projeto.',
  labels:'Identifique e filtre Browsers com etiquetas personalizadas.',
  proxies:'Cadastre endereços para distribuir durante a criação de Browsers.',
  settings:'Gerencie a aparência, o Chrome e os backups locais.'
}
const statusNames = {running:'Aberto',background:'Em segundo plano',closed:'Fechado',unknown:'A verificar'}
const pageSize = 10
const isLabel = (item:Group|Label):item is Label => 'color' in item

function Metrics({data}:{data:Snapshot}) {
  const running = data.profiles.filter(p=>p.status==='running')
  const undetermined = data.profiles.some(p=>p.status==='unknown')
  const stats = [
    {name:'Total de Browsers',value:data.profiles.length,icon:Monitor,tone:'purple'},
    {name:'Com janela aberta',value:data.monitoring?running.length:'—',icon:Activity,tone:'green'},
    {name:'Fechados',value:data.monitoring?data.profiles.filter(p=>p.status==='closed').length:'—',icon:Square,tone:'blue'},
    {name:'Grupos',value:data.groups.length,icon:Folder,tone:'amber'},
    {name:'Memória dos navegadores',value:data.monitoring&&!undetermined?bytes(data.profiles.reduce((sum,p)=>sum+(p.memory??0),0)):'—',icon:Cpu,tone:'purple'}
  ]
  return <div className="metrics">{stats.map(({name,value,icon:Icon,tone})=><div className="metric panel" key={name}><span className={'metric-icon '+tone}><Icon size={18}/></span><div><small>{name}</small><strong>{value}</strong></div></div>)}</div>
}

function Overview({data,showProfiles,showProxies}:{data:Snapshot;showProfiles:()=>void;showProxies:()=>void}) {
  return <div className="overview-grid" aria-label="Visão geral dos Browsers" role="region" tabIndex={0}>
    <section className="overview-hero">
      <div className="overview-copy">
        <h2>Seus ambientes de navegação</h2>
        <p>Gerencie Browsers independentes, organize grupos e acompanhe suas sessões ativas.</p>
        <button onClick={showProfiles}><Monitor size={16}/>Ver Browsers</button>
      </div>
      <img className="overview-mark" src="./ninja.png" alt="" draggable={false}/>
    </section>
    <section className="overview-browsers">
      <h2><Monitor size={17}/>Navegadores</h2>
      <div className="overview-browser-list" tabIndex={0} role="region" aria-label="Navegadores disponíveis">
        {(['chrome','edge','chromium'] as const).map(browser=><div className="overview-browser" key={browser}>
          <strong>{browser==='chromium'?'Chromium':browserNames[browser]}</strong><span className={'status '+(data[browser]?'running':'closed')}><i/>{data[browser]?'Detectado':'Não detectado'}</span>
        </div>)}
      </div>
    </section>
    <div className="overview-metrics"><Metrics data={data}/></div>
    <ReleaseNotes/>
    <section className="panel preference-card overview-proxies">
      <h2><Network size={17}/>Lista de proxies</h2>
      <div className="overview-total"><strong>{data.proxies.length}</strong><span>{data.proxies.length===1?'proxy cadastrado':'proxies cadastrados'}</span></div>
      <button onClick={showProxies}>Gerenciar proxies<ChevronRight size={16}/></button>
    </section>
  </div>
}

export function App() {
  const [data,setData] = useState<Snapshot>()
  const [page,setPage] = useState<Page>('overview')
  const [sidebarOpen,setSidebarOpen] = useState(()=>(localStorage.getItem('wise-sidebar')??(window.innerWidth<=900?'hidden':'visible'))!=='hidden')
  useEffect(()=>{localStorage.setItem('wise-sidebar',sidebarOpen?'visible':'hidden')},[sidebarOpen])
  const [editor,setEditor] = useState<Editor|null>(null)
  const [menu,setMenu] = useState<{id:string;x:number;y:number}|null>(null)
  const [busy,setBusy] = useState(false)
  const opening = useRef(new Set<string>())
  const [launching,setLaunching] = useState<ReadonlySet<string>>(new Set())
  const [approvals,setApprovals] = useState<BrowserApproval[]>([])
  const approval = editor ? undefined : approvals[0]
  const [initialError,setInitialError] = useState(false)
  const [notice,setNotice] = useState<{message:string;error:boolean}|null>(null)
  const [search,setSearch] = useState('')
  const [group,setGroup] = useState('')
  const [label,setLabel] = useState('')
  const [status,setStatus] = useState('')
  const [index,setIndex] = useState(0)
  const [sort,setSort] = useState('new')
  const [settingsKey,setSettingsKey] = useState(0)
  async function reload(force=false) {setData(await api.snapshot(force))}
  useEffect(()=>{
    let active = true
    let running = false
    async function tick() {
      if (running) return
      running = true
      try {const next=await api.snapshot();if(active) {setData(next);setInitialError(false)}}
      catch {if(active)setInitialError(true)}
      finally {running=false}
    }
    void tick()
    const timer=window.setInterval(tick,4000)
    return ()=>{active=false;window.clearInterval(timer)}
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme = data?.settings.theme ?? 'system'
  },[data?.settings.theme])
  useEffect(()=>{
    if (!notice) return
    const timer=window.setTimeout(()=>setNotice(null),notice.error?9000:4200)
    return ()=>window.clearTimeout(timer)
  },[notice])
  useEffect(()=>{
    if (!menu) return
    const dismiss=()=>setMenu(null)
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')dismiss()}
    document.addEventListener('click',dismiss)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('click',dismiss);document.removeEventListener('keydown',escape)}
  },[menu])
  async function run(action:()=>Promise<unknown>,success?:string) {
    setBusy(true)
    try {
      const result = await action()
      if (result !== false) {
        await reload()
        if (success) setNotice({message:success,error:false})
        if (success === 'Backup importado.') setSettingsKey(x=>x+1)
      }
    } catch(error) {setNotice({message:error instanceof Error?error.message:'Falha na operação.',error:true})}
    finally {setBusy(false)}
  }
  async function openBrowser(item:Profile,source?:'store'|'local',approvedPath?:string) {
    if (opening.current.has(item.id)) return
    opening.current.add(item.id)
    setLaunching(new Set(opening.current))
    if (approvedPath) removeApproval(item.id)
    setMenu(null)
    try {
      const result = source ? await api.openExtension(item.id,source,approvedPath) : await api.launch(item.id,approvedPath)
      if (result) {
        setNotice(null)
        setApprovals(queue=>queue.some(entry=>entry.item.id===item.id) ? queue : [...queue,{item,path:result.approvalPath,source}])
        return
      }
      await reload()
      const message = source==='store'?'Página da extensão aberta.':source==='local'?'Gerenciador aberto. Caminho da extensão copiado.':item.name+' aberto.'
      setNotice({message,error:false})
    } catch(error) {
      setNotice({message:error instanceof Error?error.message:'Falha ao abrir Browser.',error:true})
    } finally {
      opening.current.delete(item.id)
      setLaunching(new Set(opening.current))
    }
  }
  function removeApproval(id:string) {
    setApprovals(queue=>queue.filter(entry=>entry.item.id!==id))
    setNotice(null)
  }
  const active = pages.find(item=>item.id===page)!
  const go = (next:Page)=>{setPage(next);setMenu(null)}
  const create = () => setEditor(page==='groups'?{kind:'group'}:page==='labels'?{kind:'label'}:{kind:'profile'})
  const query = search.trim().toLocaleLowerCase('pt-BR')
  const groupNames = new Map(data?.groups.map(item=>[item.id,item.name]))
  const labels = new Map(data?.labels.map(item=>[item.id,item]))
  const filtered = (data?.profiles ?? []).filter(p=>{
    const text = [p.name,p.id,p.notes,groupNames.get(p.group??''),...p.tags.map(id=>labels.get(id)?.name)].join(' ').toLocaleLowerCase('pt-BR')
    return text.includes(query) && (!group || p.group===group) && (!label || p.tags.includes(label)) && (!status || p.status===status)
  })
  if (sort==='name') filtered.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
  if (sort==='last') filtered.sort((a,b)=>(b.last??'').localeCompare(a.last??''))
  const pagesCount = Math.max(1,Math.ceil(filtered.length/pageSize))
  const current = Math.min(index,pagesCount-1)
  const shown = filtered.slice(current*pageSize,(current+1)*pageSize)
  const closeEditor = ()=>{if(!busy)setEditor(null)}
  const save = (action:()=>Promise<unknown>,message:string)=>void run(async()=>{await action();setEditor(null)},message)
  return <NoticeContext.Provider value={notice?.error?notice.message:null}><div className={sidebarOpen?'shell':'shell sidebar-collapsed'}>
    <div className="season-banner">
      <strong><Flame size={17} aria-hidden="true"/>Black Dezember</strong>
      <span title="Link de compra em breve"><button type="button" disabled>Comprar perfil<ArrowRight size={15} aria-hidden="true"/></button></span>
    </div>
    <aside className="sidebar" id="wise-sidebar">
      <div className="brand"><div>Wise Browser<small>Gerenciador de Browsers</small></div></div>
      <nav aria-label="Navegação principal">
        {pages.map(({id,title,icon:Icon})=><button key={id} className={id===page?'selected':''} aria-label={title} title={title} aria-current={id===page?'page':undefined} onClick={()=>go(id)}><Icon size={18}/><span>{title}</span></button>)}
      </nav>
      <div className="sidebar-footer contribution" title="Link de compra em breve">
        <button type="button" disabled aria-label="Comprar perfil, em breve"><Flame size={17}/><span>Comprar perfil</span></button>
      </div>
    </aside>
    <main>
      <header className="topbar"><div className="topbar-navigation">
        <IconButton label={sidebarOpen?'Recolher barra lateral':'Expandir barra lateral'} className="icon-button sidebar-toggle" aria-controls="wise-sidebar"
          aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(open=>!open)}>
          {sidebarOpen?<PanelLeftClose size={18}/>:<PanelLeftOpen size={18}/>}
        </IconButton>
        <span><active.icon size={17}/>{active.title}</span>
      </div><div className="actions">
        <AppUpdates blocked={Boolean(editor||approval||busy)}/>
        <IconButton label="Atualizar painel" disabled={busy} onClick={()=>void run(()=>reload(true))}><RefreshCw size={17}/></IconButton>
        <IconButton label="Abrir configurações" onClick={()=>go('settings')}><Settings2 size={18}/></IconButton>
      </div></header>
      <div className="content">
        <div className="heading"><div><h1>{active.title}</h1><p>{descriptions[page]}</p></div>
          <div className="actions">
          {page!=='settings' && page!=='proxies' && <button className="primary" onClick={create} disabled={!data||busy}><Plus size={18}/>{page==='groups'?'Novo grupo':page==='labels'?'Nova etiqueta':'Novo Browser'}</button>}
          </div>
        </div>
        {!data ? <section className="dashboard-loading" role="status">
          <h2>{initialError?'Não foi possível carregar os dados':'Carregando painel'}</h2>
          <p>{initialError?'Tentando novamente…':'Consultando Browsers, proxies e navegadores instalados…'}</p>
          <div className="dashboard-progress" aria-hidden="true"><span/></div>
        </section> : <>
          {!data.monitoring && <div className="banner"><CircleHelp size={17}/>O Windows não retornou os processos dos navegadores. O estado será atualizado na próxima verificação.</div>}
          {page==='profiles' && !data.folderAvailable && <div className="banner"><CircleHelp size={17}/>A pasta com os Browsers está indisponível. Confira o caminho em Configurações ou conecte a unidade.</div>}
          {page==='profiles' && <Metrics data={data}/>}
          {page==='profiles' && <section className="panel profile-panel" aria-label="Browsers cadastrados">
            <div className="panel-heading"><h2>Browsers cadastrados</h2><span className="profile-count" aria-label={data.profiles.length+" Browsers cadastrados"}>{data.profiles.length}</span></div>
            <div className="toolbar">
              <label className="search"><Search size={17}/><input aria-label="Pesquisar Browsers" placeholder="Pesquisar Browsers…" value={search} onChange={e=>{setSearch(e.target.value);setIndex(0)}}/></label>
              <select aria-label="Filtrar por grupo" value={group} onChange={e=>{setGroup(e.target.value);setIndex(0)}}><option value="">Todos os grupos</option>{data.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
              <select aria-label="Filtrar por etiqueta" value={label} onChange={e=>{setLabel(e.target.value);setIndex(0)}}><option value="">Todas as etiquetas</option>{data.labels.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
              <select aria-label="Filtrar por estado" value={status} onChange={e=>{setStatus(e.target.value);setIndex(0)}}><option value="">Todos os estados</option>{Object.entries(statusNames).map(([s,name])=><option key={s} value={s}>{name}</option>)}</select>
              <select aria-label="Ordenar Browsers" value={sort} onChange={e=>{setSort(e.target.value);setIndex(0)}}><option value="new">Mais recentes</option><option value="name">Nome</option><option value="last">Última utilização</option></select>
            </div>
            <div className="table-scroll" onScroll={()=>{if(menu)setMenu(null)}} tabIndex={0} aria-label="Tabela de Browsers" role="region"><table><thead><tr><th>Nome do Browser</th><th>Grupo</th><th>Etiquetas</th><th>Estado</th><th>Última utilização</th><th>Ações</th></tr></thead>
              <tbody>{shown.map(p=><tr key={p.id} onContextMenu={event=>{event.preventDefault();setMenu({id:p.id,x:event.clientX,y:event.clientY})}}>
                <td><button className="profile-name" title={p.name} onClick={()=>setEditor({kind:'details',item:p})}><span className="profile-icon">{data.browserIcons?.[p.portableExtension?'chromium':p.browser] ? <img className="browser-icon" src={data.browserIcons[p.portableExtension?'chromium':p.browser]} alt="" draggable={false}/> : <Monitor size={17} aria-hidden="true"/>}</span><span>{p.name}<small className="profile-browser">{p.portableExtension?'Chromium':browserNames[p.browser]} · {p.screen==='mobile'?'Celular':'PC'}</small></span></button></td>
                <td>{groupNames.get(p.group??'') || '—'}</td>
                <td><div className="tags">{p.tags.map(id=>{const tag=labels.get(id);return tag&&<span className="tag" key={id}><i style={{background:tag.color}}/>{tag.name}</span>})}{!p.tags.length&&'—'}</div></td>
                <td><span className={'status '+p.status}><i/>{statusNames[p.status]}</span></td>
                <td>{date(p.last)}</td>
                <td><div className="actions row-actions">
                  <button className={p.status==='closed'?'launch':''} disabled={busy||launching.has(p.id)||approvals.some(entry=>entry.item.id===p.id)||p.status==='unknown'||(p.status==='closed'&&!data[p.portableExtension?'chromium':p.browser])} onClick={()=>void (p.status==='closed'?openBrowser(p):run(()=>api.close(p.id),p.status==='background'?'Processo encerrado.':undefined))}>
                    {p.status==='closed'?<Play size={14}/>:<Square size={14}/>} {launching.has(p.id)?'Abrindo…':p.status==='background'?'Encerrar':p.status==='closed'?'Abrir':'Fechar'}
                  </button>
                  <div className="menu-anchor"><IconButton label="Mais ações" aria-expanded={menu?.id===p.id} disabled={launching.has(p.id)||approvals.some(entry=>entry.item.id===p.id)} onClick={event=>{event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();setMenu(menu?.id===p.id?null:{id:p.id,x:rect.right,y:rect.bottom})}}><Ellipsis size={19}/></IconButton>
                    {menu?.id===p.id&&createPortal(<div className="context" style={{left:Math.max(5,Math.min(menu.x-140,window.innerWidth-148)),top:Math.min(menu.y,window.innerHeight-(126+36*(Number(Boolean(data.settings.extensionUrl))+Number(Boolean(p.portableExtension||data.settings.extensionFolder)))))}}><button onClick={()=>setEditor({kind:'details',item:p})}><CircleHelp size={15}/>Detalhes</button><button onClick={()=>setEditor({kind:'profile',item:p})}><Pencil size={15}/>Editar</button>{data.settings.extensionUrl && <button disabled={busy||p.status!=='closed'} onClick={()=>void openBrowser(p,'store')}><Puzzle size={15}/>Abrir extensão da loja</button>}
                    {(p.portableExtension||data.settings.extensionFolder) && <button disabled={busy||p.status!=='closed'} onClick={()=>void openBrowser(p,'local')}><Puzzle size={15}/>Abrir extensão local</button>}<button className="danger-text" disabled={p.status!=='closed'} onClick={()=>setEditor({kind:'delete',target:'profile',id:p.id,name:p.name,directory:p.importedProfile?p.directory+'\\'+p.importedProfile:p.directory})}><Trash2 size={15}/>Excluir</button></div>,document.body)}
                  </div>
                </div></td>
              </tr>)}</tbody></table>
            {!shown.length && <div className="empty"><Monitor size={27}/><strong>{data.profiles.length?'Nenhum Browser encontrado':'Nenhum Browser cadastrado'}</strong><span>{data.profiles.length?'Ajuste a pesquisa ou os filtros.':'Crie um Browser para iniciar uma sessão independente do navegador.'}</span></div>}
            </div>
            <footer className="pagination"><span>{filtered.length ? current*pageSize+1 : 0}–{Math.min((current+1)*pageSize,filtered.length)} de {filtered.length} Browsers</span><div className="actions">
              <IconButton label="Página anterior" disabled={current===0} onClick={()=>setIndex(current-1)}><ChevronLeft size={17}/></IconButton>
              <span>{current+1} / {pagesCount}</span>
              <IconButton label="Próxima página" disabled={current+1>=pagesCount} onClick={()=>setIndex(current+1)}><ChevronRight size={17}/></IconButton>
            </div></footer>
          </section>}
          {page==='overview' && <Overview data={data} showProfiles={()=>go('profiles')} showProxies={()=>go('proxies')}/>}
          {(page==='groups'||page==='labels')&&<section className="panel directory" tabIndex={0} aria-label={active.title}>
            {(page==='groups'?data.groups:data.labels).map(item=><div className="directory-row" key={item.id}>
              <div className="actions">{isLabel(item)?<i className="color-dot" style={{background:item.color}}/>:<Folder size={18}/>}<strong>{item.name}</strong></div>
              <div className="actions"><IconButton label={'Editar '+item.name} onClick={()=>setEditor(isLabel(item)?{kind:'label',item}:{kind:'group',item})}><Pencil size={16}/></IconButton>
              <IconButton label={'Excluir '+item.name} onClick={()=>setEditor({kind:'delete',target:isLabel(item)?'label':'group',id:item.id,name:item.name})}><Trash2 size={16}/></IconButton></div>
            </div>)}
            {(page==='groups'?data.groups:data.labels).length===0&&<div className="empty"><active.icon size={25}/><strong>{page==='groups'?'Nenhum grupo cadastrado':'Nenhuma etiqueta cadastrada'}</strong></div>}
          </section>}
          {page==='proxies'&&<ProxyList data={data} run={run} busy={busy}/>}
          {page==='settings'&&<Preferences key={settingsKey} data={data} run={run} busy={busy}/>}
          {editor?.kind==='profile'&&<Modal title={editor.item?'Editar Browser':'Novo Browser'} className="profile-dialog create-drawer" close={closeEditor}><ProfileForm data={data} initial={editor.item} close={closeEditor} busy={busy} save={(p,count,automaticName,pool,savedProxyId)=>{
            if(editor.item) {save(()=>api.saveProfile(editor.item!.id,p,savedProxyId),'Browser salvo.');return}
            void run(async()=>{
              const result = await api.createProfiles(p,count,automaticName,pool)
              if(result.created) setEditor(null)
              const details = pool ? ' '+result.failed+' falhas de teste. '+result.reused+' reutilizações.' : ''
              setNotice({message:result.created+' de '+count+' Browsers criados.'+details,error:result.created===0})
              if(!result.created) return false
            })
          }}/></Modal>}
          {(editor?.kind==='group'||editor?.kind==='label')&&<Modal title={(editor.item?'Editar ':'Criar ')+(editor.kind==='group'?'grupo':'etiqueta')} close={closeEditor}>
            <NameForm initial={editor.item} tag={editor.kind==='label'} close={closeEditor} busy={busy} save={(name,color)=>save(()=>editor.kind==='label'?api.saveLabel(editor.item?.id??null,name,color):api.saveGroup(editor.item?.id??null,name),'Registro salvo.')}/>
          </Modal>}
          {editor?.kind==='delete'&&<Modal title="Confirmar exclusão" close={closeEditor}><div className="fields"><p>Excluir <strong>{editor.name}</strong>?</p><small>{editor.target==='profile'?'A pasta de dados e seus arquivos serão excluídos permanentemente, incluindo cookies, histórico e a extensão portátil.':'A associação será removida dos Browsers vinculados.'}</small>{editor.directory&&<p className="wrap-path">{editor.directory}</p>}</div><footer className="form-footer"><button onClick={closeEditor}>Cancelar</button><button className="danger" disabled={busy} onClick={()=>save(async()=>{
            if(editor.target==='profile')await api.deleteProfile(editor.id)
            else if(editor.target==='group'){await api.deleteGroup(editor.id);if(group===editor.id)setGroup('')}
            else {await api.deleteLabel(editor.id);if(label===editor.id)setLabel('')}
          },'Registro excluído.')}>Excluir</button></footer></Modal>}
          {editor?.kind==='details'&&<ProfileDetails item={data.profiles.find(p=>p.id===editor.item.id)??editor.item} data={data} close={closeEditor}/>}
          {approval&&<Modal key={approval.item.id} title="Autorizar extensão portátil" close={()=>removeApproval(approval.item.id)}>
            <div className="fields">
              <p><strong>{approval.item.name}</strong> contém uma extensão local.</p>
              <p>Carregue apenas extensões de fontes em que você confia.</p>
              <small className="wrap-path">{approval.path}</small>
            </div>
            <footer className="form-footer">
              <button type="button" onClick={()=>removeApproval(approval.item.id)}>Cancelar</button>
              <button type="button" className="primary" disabled={busy} onClick={()=>void openBrowser(approval.item,approval.source,approval.path)}>Autorizar extensão</button>
            </footer>
          </Modal>}
        </>}
      </div>
    </main>
    {notice&&!editor&&!approval&&<div className={'toast '+(notice.error?'error':'')} role={notice.error?'alert':'status'}><span>{notice.message}</span><IconButton label="Dispensar aviso" onClick={()=>setNotice(null)}><X size={16}/></IconButton></div>}
  </div></NoticeContext.Provider>
}
