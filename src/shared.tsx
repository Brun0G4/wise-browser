import { createContext, useContext, useEffect, useRef, type ReactNode, type FormEvent, type ButtonHTMLAttributes } from 'react'
import { X } from 'lucide-react'
import type { Api } from '../desktop/types'

declare global { interface Window {wise:Api} }
export const NoticeContext = createContext<string|null>(null)
export const api = window.wise
export const date = (value:string|null) => value ? new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)) : '—'
export const bytes = (value:number) => new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(value/1048576)+' MiB'

export function IconButton({label,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{label:string}) {
  return <button type="button" className="icon-button" aria-label={label} title={label} {...props}>{children}</button>
}
export function Modal({title,children,close,className}:{title:string;children:ReactNode;close:()=>void;className?:string}) {
  const error = useContext(NoticeContext)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current
    dialog?.showModal()
    return ()=>dialog?.close()
  },[])
  return <dialog ref={ref} className={className} aria-label={title} onCancel={event=>{event.preventDefault();close()}}>
    <div className="modal-head"><h2>{title}</h2><IconButton label="Fechar janela" onClick={close}><X size={19}/></IconButton></div>
    {error && <p className="modal-error" role="alert">{error}</p>}
    {children}
  </dialog>
}
export function Form({children,close,save,busy}:{children:ReactNode;close:()=>void;save:()=>void;busy:boolean}) {
  function submit(event:FormEvent) {event.preventDefault();save()}
  return <form onSubmit={submit}><div className="fields">{children}</div>
    <footer className="form-footer"><button type="button" onClick={close}>Cancelar</button><button className="primary" disabled={busy}>Salvar</button></footer>
  </form>
}
