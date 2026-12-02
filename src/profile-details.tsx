import {useEffect,useState} from 'react'
import {api,bytes,date,Modal} from './shared'
import {browserNames, type ProfileDiskUsage, type Snapshot} from '../desktop/types'

type BrowserDetails = Snapshot['profiles'][number]

export function ProfileDetails({item,data,close}:{item:BrowserDetails;data:Snapshot;close:()=>void}) {
  const [usage,setUsage] = useState<ProfileDiskUsage|null>()
  const [error,setError] = useState(false)
  const [copying,setCopying] = useState(false)
  const [copyMessage,setCopyMessage] = useState<{error:boolean;text:string}>()
  async function prepareCopy() {
    setCopying(true)
    setCopyMessage(undefined)
    try {
      const result = await api.copyLightProfile(item.id)
      if (result) {
        const folders = result.omittedFolders.map(folder=>folder.name+' ('+bytes(folder.bytes)+')').join(', ')
        setCopyMessage({error:false,text:'Cópia em '+result.directory+' · '+bytes(result.omittedBytes)+' de cache omitido.'+(folders?' '+folders+'.':'')})
      }
    } catch(error) {
      setCopyMessage({error:true,text:error instanceof Error?error.message:'Falha ao criar a cópia.'})
    } finally { setCopying(false) }
  }
  useEffect(()=>{
    let active = true
    void api.profileDiskUsage(item.id).then(value=>{if(active)setUsage(value)},()=>{if(active)setError(true)})
    return ()=>{active=false}
  },[item.id])
  const group = data.groups.find(group=>group.id===item.group)
  const tags = data.labels.filter(label=>item.tags.includes(label.id)).map(label=>label.name)
  const states = {running:'Aberto',background:'Em segundo plano',closed:'Fechado',unknown:'A verificar'}
  const rows = [
    ['Identificador',item.id],
    ['Navegador',item.portableExtension?'Chromium':browserNames[item.browser]],
    ['Modo de tela',item.screen==='mobile'?'Celular':'PC'],
    ['Estado',states[item.status]],
    ['Memória em uso',item.memory==null?'—':bytes(item.memory)],
    ['Tamanho da pasta',error?'Indisponível':usage===undefined?'Calculando…':usage===null?'Pasta indisponível':bytes(usage.bytes)+(usage.partial?' (medição parcial)':'')],
    ['Arquivos',usage?new Intl.NumberFormat('pt-BR').format(usage.files):'—'],
    ['Grupo',group?.name??'Sem grupo'],
    ['Etiquetas',tags.join(', ')||'—'],
    ['Página inicial',item.home||data.settings.home||'Página em branco'],
    ['Proxy',item.proxy||'Sem proxy'],
    ['User-Agent',item.userAgent||'Padrão do navegador'],
    ['Extensão portátil',item.portableExtension?'Incluída na pasta do Browser':'—'],
    ['Limpar cache ao fechar',item.clearCacheOnClose||data.settings.clearCacheOnCloseByDefault?'Ativado':'Desativado'],
    ['Pasta de dados',item.importedProfile?item.directory+'\\'+item.importedProfile:item.directory],
    ['Data de criação',date(item.created)],
    ['Última utilização',date(item.last)]
  ]
  if (item.notes) rows.push(['Observações',item.notes])
  return <Modal title={item.name} className="browser-details-dialog create-drawer" close={close}>
    <dl className="details browser-details">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {copyMessage&&<p className={copyMessage.error?'modal-error':'details wrap-path'} role={copyMessage.error?'alert':'status'}>{copyMessage.text}</p>}
    <footer className="form-footer">
      <button type="button" onClick={close}>Fechar</button>
      <button type="button" className="primary" disabled={copying||item.status!=='closed'||Boolean(item.importedProfile)}
        onClick={()=>void prepareCopy()}>{copying?'Copiando…':'Preparar cópia leve'}</button>
    </footer>
  </Modal>
}
