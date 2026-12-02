import {useState} from 'react'
import {Plus,RefreshCw,Trash2} from 'lucide-react'
import {api,IconButton} from './shared'
import type {Snapshot} from '../desktop/types'

export function ProxyList({data,run,busy}:{data:Snapshot;run:(action:()=>Promise<unknown>,message?:string)=>Promise<void>;busy:boolean}) {
  const [lines,setLines] = useState('')
  const [checking,setChecking] = useState(false)
  const [feedback,setFeedback] = useState('')
  const [retesting,setRetesting] = useState<string|null|undefined>(undefined)
  function retest(id:string|null) {
    setRetesting(id)
    setFeedback('')
    void run(async()=>{
      const {passed,failed} = await api.retestProxies(id)
      setFeedback('Aprovados '+passed+' · Falharam '+failed)
    }).finally(()=>setRetesting(undefined))
  }
  return <section className="panel profile-panel proxy-list" aria-label="Lista de proxies">
    <form className="fields" onSubmit={event=>{
      event.preventDefault()
      if (busy || !lines.trim()) return
      setChecking(true)
      setFeedback('')
      void run(async()=>{
        const result = await api.addProxies(lines)
        setLines('')
        setFeedback('Adicionados '+result.added+' · Falharam '+result.failed+' · Duplicados '+result.duplicates+' · Inválidos '+result.invalid)
      }).finally(()=>setChecking(false))
    }}>
      <label>Endereços<textarea rows={3} placeholder="192.0.2.10:8080:usuario:senha" autoComplete="off" spellCheck={false}
        disabled={checking} value={lines} onChange={event=>{setLines(event.target.value);setFeedback('')}}/></label>
      <small>Um endereço HTTP ou HTTPS por linha. O teste é feito um por vez e apenas os aprovados entram na lista.</small>
      <div className="actions"><button className="primary" disabled={busy||!lines.trim()}><Plus size={16}/>{checking?'Testando proxies…':'Testar e adicionar'}</button>
<button type="button" disabled={busy||!data.proxies.length} onClick={()=>retest(null)}><RefreshCw size={16}/>{retesting===null?"Retestando lista…":"Retestar todas"}</button>
        {feedback&&<small role="status">{feedback}</small>}</div>
    </form>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Proxies cadastrados">
      <table><thead><tr><th>Endereço</th><th>Credenciais</th><th>Status</th><th>Latência</th><th>Ações</th></tr></thead>
        <tbody>{data.proxies.map(entry=><tr key={entry.id}><td>{entry.endpoint}</td><td>{entry.hasCredentials?'Salvas':'—'}</td>
          <td><span className={'status '+(entry.testOk===true?'running':entry.testOk===false?'failed':'closed')}><i/>
            {entry.testOk===true?'Aprovado':entry.testOk===false?'Falha':'Sem medição'}</span></td>
          <td className="proxy-latency">{entry.latencyMs===null?'—':entry.latencyMs+' ms'}</td>
          <td><div className="actions row-actions">
            <button type="button" title={'Retestar '+entry.endpoint} disabled={busy} onClick={()=>retest(entry.id)}><RefreshCw size={15}/>{retesting===entry.id?'Testando…':'Retestar'}</button>
            <IconButton label={'Remover '+entry.endpoint} disabled={busy} onClick={()=>void run(()=>api.deleteProxy(entry.id),'Proxy removido da lista.')}><Trash2 size={16}/></IconButton>
          </div></td>
        </tr>)}</tbody></table>
      {!data.proxies.length&&<div className="empty">Nenhum proxy cadastrado.</div>}
    </div>
  </section>
}
