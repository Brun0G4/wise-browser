import {History} from 'lucide-react'
import {version} from '../package.json'

const releases = [
  {version:'1.0.49', summary:'Atualizações pelo GitHub com confirmação de download e instalação dentro do app.'},
  {version:'1.0.48', summary:'Cópia leve de Browsers para outro diretório e consultas diretas por perfil.'},
  {version:'1.0.47', summary:'Abertura simultânea de Browsers e menos leituras de pastas em segundo plano.'},
  {version:'1.0.40', summary:'Detalhes de armazenamento dos Browsers e autorização de extensões na interface.'},
  {version:'1.0.35', summary:'Lista de User-Agents persistente, com cadastro por texto e remoção individual.'},
  {version:'1.0.33', summary:'Importação de listas locais de User-Agent para novos Browsers.'},
  {version:'1.0.30', summary:'Limpeza de cache global e tela de abertura compacta com o tema Black Dezember.'},
  {version:'1.0.29', summary:'Configurações em abas com uma área dedicada à extensão.'},
  {version:'1.0.28', summary:'Histórico de atualizações disponível na Visão geral.'},
  {version:'1.0.27', summary:'Limpeza de cache ao fechar por Browser e exclusão da pasta de dados mediante confirmação.'},
  {version:'1.0.26', summary:'Extensões portáteis acompanham os novos Browsers e são carregadas automaticamente pelo Chromium.'},
  {version:'1.0.25', summary:'Configuração de extensões da Chrome Web Store e de pastas locais, com instalação guiada por Browser.'},
  {version:'1.0.24', summary:'Tema Black Dezember e faixa de campanha na parte superior do app.'},
  {version:'1.0.23', summary:'Pasta unificada para encontrar Browsers salvos e criar novos Browsers.'},
  {version:'1.0.20', summary:'User-Agent padrão, personalizado ou sorteado da lista incorporada em cada Browser.'},
  {version:'1.0.16', summary:'Tela de abertura ilustrada e indicador de carregamento da Visão geral.'},
  {version:'1.0.14', summary:'Reteste individual ou em lote dos proxies cadastrados, com latência e status na tabela.'},
  {version:'1.0.9', summary:'Nova Visão geral com métricas e atalhos para Browsers e proxies.'},
  {version:'1.0.8', summary:'Lista de proxies com teste sequencial e distribuição automática na criação de Browsers.'},
  {version:'1.0.6', summary:'Criação de Browsers em lote com nomes sequenciais.'},
  {version:'1.0.4', summary:'Seleção de Chrome ou Edge e acesso ao modo móvel pelo DevTools.'},
  {version:'1.0.0', summary:'Browsers independentes, grupos, etiquetas e backups locais.'},
] as const

export function ReleaseNotes() {
  return <section className="panel preference-card release-card" aria-labelledby="release-heading">
    <h2 id="release-heading"><History size={17}/>Atualizações</h2>
    <p className="release-current">Versão atual <strong>{version}</strong></p>
    <div className="release-scroll" tabIndex={0} role="region" aria-label="Histórico de versões">
      <ol>
        {releases.map(release=><li key={release.version}>
          <strong>{release.version}</strong>
          <p>{release.summary}</p>
        </li>)}
      </ol>
    </div>
  </section>
}
