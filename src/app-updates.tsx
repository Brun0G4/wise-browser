import {useEffect,useState} from 'react'
import {Download} from 'lucide-react'
import {api,IconButton,Modal} from './shared'
import type {UpdateState} from '../desktop/types'

export function AppUpdates({blocked}:{blocked:boolean}) {
  const [state,setState] = useState<UpdateState>({phase:'disabled'})
  const [opened,setOpened] = useState(false)
  const [dismissed,setDismissed] = useState<string>()
  const [actionError,setActionError] = useState<string>()

  useEffect(()=>{
    let active = true
    async function read() {
      const next = await api.updateState().catch(()=>null)
      if (active && next) setState(next)
    }
    void read()
    const timer = window.setInterval(()=>void read(),1500)
    return ()=>{active=false;window.clearInterval(timer)}
  },[])

  async function check() {
    setActionError(undefined)
    setOpened(true)
    setState(result=>({...result,phase:'checking'}))
    try {setState(await api.checkUpdates())}
    catch {setActionError('Não foi possível verificar as atualizações.')}
  }
  async function download() {
    setActionError(undefined)
    setOpened(true)
    setState(result=>({...result,phase:'downloading',percent:0,error:undefined}))
    try {setState(await api.downloadUpdate())}
    catch {setActionError('Não foi possível baixar a atualização.')}
  }
  async function install() {
    setActionError(undefined)
    try {await api.installUpdate()}
    catch(error) {setActionError(error instanceof Error?error.message:'Falha ao instalar.')}
  }
  function close() {
    setDismissed(state.version)
    setOpened(false)
    setActionError(undefined)
  }

  if (state.phase==='disabled') return null
  const available = state.phase==='available'
  const ready = state.phase==='ready'
  const downloading = state.phase==='downloading'
  const installing = state.phase==='installing'
  const pending = available||ready||downloading||installing
  const show = !blocked&&(opened||((available||ready)&&state.version!==dismissed))
  return <>
    <IconButton label="Atualizações do Wise Browser" onClick={()=>{if(pending)setOpened(true);else void check()}}><Download size={17}/></IconButton>
    {show&&<Modal title="Atualizações do Wise Browser" close={close}>
      <div className="fields">
        {state.version&&<p>Versão <strong>{state.version}</strong></p>}
        {available&&<p>Uma nova versão está disponível no GitHub.</p>}
        {state.phase==='checking'&&<p role="status">Consultando o GitHub…</p>}
        {state.phase==='current'&&<p>Você está usando a versão mais recente.</p>}
        {downloading&&<label>Baixando atualização · {state.percent??0}%<progress max={100} value={state.percent??0}/></label>}
        {ready&&<p>Download concluído. Feche os Browsers em execução antes de reiniciar e instalar.</p>}
        {installing&&<p role="status">Iniciando o instalador…</p>}
        {(actionError||state.error)&&<p className="danger-text" role="alert">{actionError||state.error}</p>}
      </div>
      <footer className="form-footer">
        <button type="button" onClick={close}>{available||ready?'Mais tarde':'Fechar'}</button>
        {available&&<button type="button" className="primary" onClick={()=>void download()}>Atualizar agora</button>}
        {ready&&<button type="button" className="primary" onClick={()=>void install()}>Reiniciar e instalar</button>}
        {state.phase==='error'&&<button type="button" onClick={()=>void check()}>Tentar novamente</button>}
      </footer>
    </Modal>}
  </>
}
