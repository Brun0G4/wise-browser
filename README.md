# Wise Browser

O Wise Browser é um aplicativo local para gerenciar perfis independentes do Google Chrome e do Microsoft Edge no Windows 10 e 11. O aplicativo funciona sem conta, assinatura ou servidor próprio. A quantidade de perfis depende dos recursos disponíveis no computador.

## Instalação

1. Tenha o Google Chrome ou o Microsoft Edge instalado no Windows.
2. Execute o instalador `Wise-Browser-Setup-1.0.49.exe` e escolha o diretório do aplicativo.
3. Abra o Wise Browser, clique em **Novo Browser** e configure o novo ambiente no painel lateral. Use **Abrir** para iniciar o navegador selecionado.
4. Se a detecção automática falhar, selecione `chrome.exe` em **Configurações → Browsers**. Para voltar à detecção automática, limpe o campo e salve.

O instalador gerado por este projeto é distribuído sem assinatura de código. Para distribuição pública, configure o certificado de assinatura no processo de empacotamento.

## Uso

- A extensão local pode acompanhar o Browser. [Baixe o Chromium para Windows](https://www.chromium.org/getting-involved/download-chromium/), extraia a distribuição completa e selecione seu executável e a pasta da extensão em **Configurações → Extensão**. Novos Browsers recebem a pasta `wise-extension` e abrem com Chromium. Leve a pasta inteira do Browser, selecione a pasta pai em **Pasta com os Browsers** e configure o executável do Chromium no PC de destino. Na primeira abertura de um Browser encontrado, o Wise pede autorização para executar a extensão. O caminho é recalculado para a unidade atual. Alterações na pasta fonte valem para novos Browsers.
- Para a instalação guiada no Chrome e no Edge, em **Configurações → Extensão**, cadastre a URL da página da extensão na Chrome Web Store e/ou a pasta descompactada com `manifest.json` Manifest V3. Na primeira abertura de cada Browser com essa configuração, o app abre as páginas de instalação. Para reabrir depois, no menu **Mais ações** de um Browser fechado, escolha **Abrir extensão da loja** ou **Abrir extensão local**. A instalação é confirmada no próprio navegador, por perfil. Para a pasta local, o Wise Browser copia o caminho e abre o gerenciador de extensões. No gerenciador, ative o modo de desenvolvedor e selecione **Carregar sem compactação**.

- Em **Configurações → Browsers → Pasta com os Browsers**, selecione uma pasta existente. Cada subpasta direta que contenha os dados completos de um Browser (`Local State` e uma pasta de perfil com `Preferences`) aparece em **Browsers**. A lista corresponde à pasta selecionada, que também recebe os Browsers novos. A exclusão na lista remove permanentemente a pasta de dados de um Browser fechado, após confirmação. Feche os Browsers abertos em um pendrive antes de ejetá-lo. Com um Browser fechado, abra **Detalhes → Preparar cópia leve** e selecione o destino. A cópia omite caches de navegação, gráficos e downloads de componentes e preserva o original, incluindo os pacotes de voz instalados. Alguns logins podem exigir nova autenticação no outro computador.

- Na página **Browsers**, **Aberto** indica uma janela visível. **Em segundo plano** indica que o processo ainda está ativo após o fechamento das janelas. Use **Encerrar** e confirme para finalizar esse processo.

- Na aba **User-Agent**, mantenha o padrão do navegador ou cole um valor por linha e clique em **Cadastrar lista**. Selecione uma entrada ou sorteie um valor para cada Browser novo. A tabela fica salva localmente e permite remover entradas individuais. Linhas inválidas e duplicadas são ignoradas. O valor aplicado fica salvo no Browser.

- Cadastre uma lista em **Proxies**, um endereço HTTP ou HTTPS por linha. Ao adicionar, os novos endereços são testados um por um e apenas os aprovados são salvos. A tabela exibe a latência da conexão HTTPS e permite retestar cada proxy ou toda a lista. A opção **Usar lista de proxies** na aba **Rede** testa os endereços em sequência, ignora os que já estão associados a perfis e cria apenas os perfis com proxy aprovado. Com repetição ativada, uma falha permite completar o lote reutilizando proxies aprovados naquele lote.

- Em **Novo Browser**, informe a quantidade para criar até 100 perfis por operação. Cada perfil tem seu próprio diretório. O lote aplica as mesmas opções a todos e atribui nomes sequenciais, como Browser 1, Browser 2 e Browser 3.
- Em **Novo Browser**, escolha Google Chrome ou Microsoft Edge. O Edge é detectado automaticamente. Cada perfil usa um diretório independente. Os perfis existentes ficam no Chrome com modo PC.
- **PC** abre o navegador normalmente. **Celular** abre o DevTools junto ao navegador. Com foco no DevTools, use **Ctrl+Shift+M** para ativar a barra de dispositivos e simular dimensões e toque no modo responsivo.

- Use **Grupos** e **Etiquetas** para organizar perfis. Na lista, a pesquisa abrange nome, identificador, observações, grupo e etiquetas. Combine-a com filtros e ordenação.
- Clique no nome ou use o menu de ações para consultar o diretório e as datas. A página inicial do perfil tem prioridade sobre a página inicial padrão.
- O navegador mantém cookies, sessões, histórico, favoritos, cache e outros dados no diretório específico de cada perfil. O aplicativo usa a opção nativa `--user-data-dir` e o controle de concorrência do navegador. A pasta de armazenamento configurada vale para novos perfis. A opção **Limpar cache ao fechar**, na aba **Organização** de cada Browser, vem desativada. Em **Configurações → Geral**, a opção de mesmo nome ativa a limpeza para todos os Browsers atuais e novos. Ao desativar o padrão global, voltam a valer as preferências individuais. Ao encerrar o navegador por completo, o Wise remove apenas `Cache`, `Code Cache` e `GPUCache` de perfis locais. Cookies, sessões, histórico, favoritos, logs e dados das extensões são preservados. Se a janela do Wise for fechada antes de um Browser com limpeza ativa, o Wise continua em segundo plano até a limpeza.
- O painel identifica instâncias do Chrome e do Edge usando a linha de comando de processos do Windows. A memória exibida é a soma dos *working sets* dos processos identificados, incluindo filhos. Páginas compartilhadas podem aparecer mais de uma vez nessa soma. Se o Windows não retornar os processos, o painel indica estado a verificar.
- O fechamento solicita que o navegador feche suas janelas. Diálogos do navegador, aplicações em segundo plano ou restrições de acesso podem exigir intervenção na própria janela. Sair do Wise Browser mantém as sessões dos navegadores em execução. A opção de reabertura usa a última lista capturada ao sair normalmente do gerenciador.
- O campo proxy aceita `http://host:porta`, `https://host:porta`, `socks4://host:porta` e `socks5://host:porta`. O próprio navegador trata os desafios de autenticação HTTP e HTTPS conforme as políticas em vigor. Para autenticação automática Basic, cole `IP:porta:usuário:senha` (HTTP) ou `https://host:porta:usuário:senha` (HTTPS). As credenciais são criptografadas pelo Windows. O Wise Browser mantém uma ponte em 127.0.0.1 enquanto o perfil está aberto, inclusive após fechar o painel. Em **Editar Browser**, use **Testar proxy** antes de salvar para verificar a autenticação e o túnel TLS até `example.com` (HTTP e HTTPS). As credenciais já salvas ficam ocultas no campo e podem ser reutilizadas no teste. Reinicie o perfil após alterar o proxy. Em SOCKS, use um servidor sem autenticação. O comportamento de DNS, exceções e tráfego depende da configuração nativa do navegador. Consulte a [documentação do Chromium sobre proxies](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md).

## Backups

Em **Configurações → Backups**, o JSON exporta nomes de perfis, grupos, etiquetas e preferências de aparência e reabertura. Use o backup protegido se precisar incluir observações, páginas iniciais e endereços de proxy. A exportação protegida exige confirmação e usa a criptografia de dados do Windows (DPAPI) via Electron. A restauração depende da conta original do Windows. Evite escrever segredos no nome de um perfil ou grupo que será exportado em JSON.

A importação acrescenta perfis com novos diretórios e reutiliza grupos e etiquetas com o mesmo nome. O Wise Browser mantém os caminhos da instalação e as opções de início com o Windows no computador de destino. Os arquivos privados dos navegadores ficam nas respectivas pastas de perfil. Caso precise guardá-los, feche a instância correspondente e use a ferramenta de backup do Windows. Cookies e sessões restaurados podem depender das chaves do navegador vinculadas ao Windows.

## Desenvolvimento

Requisitos: Windows 10 ou 11, Node.js 22.12 ou mais recente com npm e pelo menos um navegador compatível. As dependências e os binários de empacotamento são obtidos durante a preparação do projeto. Depois de instalados, o aplicativo funciona localmente, e o navegador acessa a rede conforme os endereços abertos pelo usuário.

```powershell
npm install
npm run dev
npm test
npm run build
npm run dist
```

- `npm run dev` compila o projeto e inicia o Electron com os arquivos locais para usar a mesma política de conteúdo da versão distribuída. Execute novamente após alterações.
- `npm run build` verifica TypeScript e gera `out/desktop` e `dist`.
- `npm run dist` gera o instalador NSIS e os arquivos de atualização em `release/`, para envio manual.
- `npm test` cobre validação de entradas, isolamento de diretórios, integridade de referências e transações no SQLite.
- Após compilar, execute `npm exec -- electron ./tests/desktop-smoke.cjs` para testar a interface e o IPC. O teste abre e fecha perfis temporários em pastas isoladas para os navegadores detectados. Use uma sessão gráfica do Windows.

## Arquitetura e armazenamento

- `src/` contém a interface React, os formulários e os estilos.
- `desktop/main.ts` registra as operações IPC e valida sua origem. O Electron roda o renderer em sandbox com isolamento de contexto, sem integração Node. A janela recusa navegação e permissões de conteúdo e aplica uma CSP local.
- `desktop/preload.ts` disponibiliza somente as operações de gerenciamento usadas pela interface.
- `desktop/database.ts` usa SQLite via `node:sqlite`, com migrations por `user_version`, consultas parametrizadas, transações e integridade referencial. O banco `wise.sqlite` fica em `userData` do Electron, normalmente em `%APPDATA%\Wise Browser`.
- `desktop/chrome.ts` detecta Chrome e Edge, isola diretórios, consulta os processos reais pelo PowerShell e solicita fechamento sem encerramento forçado. A pasta inicial dos perfis fica em `%LOCALAPPDATA%\WiseBrowser\Perfis`.
- `desktop/backup.ts` implementa exportação e importação local. As credenciais de proxy salvas usam DPAPI, ficam fora dos backups e não são repassadas ao renderer nem à linha de comando do navegador. Para remover as credenciais salvas, limpe o campo Proxy e salve.

## Publicar uma versão pelo GitHub

O Wise instalado consulta as versões estáveis do repositório [Brun0G4/wise-browser](https://github.com/Brun0G4/wise-browser/releases). O download e a instalação exigem confirmação na interface. Os dados dos Browsers ficam no computador.

1. Atualize a versão em `package.json` e `package-lock.json` e envie o código. Rode `npm run dist` em Windows.
2. Em **Releases → Draft a new release**, crie a tag correspondente à versão com prefixo `v`. Anexe o instalador `.exe`, o arquivo `.exe.blockmap` e o `latest.yml` gerados juntos. Mantenha os nomes gerados e publique como versão estável.
3. Instale manualmente a primeira versão que inclui o atualizador. Uma versão seguinte, com número maior, será detectada pelo app. Use o botão **Atualizações do Wise Browser** para consultar manualmente.

O comando local gera os arquivos. O envio é feito pelo site. Cada release deve usar os arquivos do mesmo build.