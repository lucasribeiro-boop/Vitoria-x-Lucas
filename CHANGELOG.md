## Patch — regras e diagnóstico de início (base v4.1.1)

- Regras autenticadas nos caminhos efetivamente usados, preservando host e presenças.
- `firebase.json` e `.firebaserc` preparados para `firebase deploy --only database`.
- Motivo de bloqueio de início visível; convidado aguarda o host.
- Leitura antes da transação e verificação de `committed`; nenhum sucesso fictício.
- Credenciais, SDK, ligações e dez módulos de minijogos preservados.
- Novos testes de início/contrato e suite opcional para o emulador oficial.

# v4.1.1 — Correção do arranque e diagnóstico de ligação

## Problemas confirmados no ZIP v4.1-online

1. `app.js` recusava explicitamente iniciar `mp.init()` em `file://`. Credenciais
   válidas não alteravam essa decisão. Abrir o HTML diretamente nunca ativaria salas.
2. O erro de arranque era guardado na variável genérica `error`. O handler de clique
   executava `error = ''` antes de abrir Criar/Entrar/Voltar. Assim, o motivo original
   desaparecia e voltava o texto genérico "Multiplayer indisponível...".
3. A aplicação não distinguia as etapas SDK, Auth, transporte e regras de acesso.
   Não havia botão de nova tentativa nem limite de espera com diagnóstico explícito.
4. A persistência `browserSessionPersistence` era obrigatória, sem tratar navegadores
   que bloqueiam esse armazenamento. Agora o SDK pode usar memória, mantendo Auth real.
5. Faltavam callbacks de erro em parte dos observadores de ligação/relógio. Os erros
   de operações podiam permanecer apenas na mensagem transitória do ecrã.

Não foi determinada uma falha específica na configuração remota do utilizador.
Sem um erro devolvido por esse projeto no ambiente de teste, não seria correto
atribuir o problema a Authentication desativado ou regras incorretas.

## Correção

A interface permanece acessível localmente; operações online exigem HTTP/HTTPS.
O painel persistente mostra etapa, erro original, instrução corretiva e Retry.
O botão é habilitado somente após Auth, `.info/connected=true` e leitura autorizada
num caminho de sala. Reconexões e respostas atrasadas são controladas por gerações,
para uma resposta antiga não marcar o jogo online depois de uma queda.

O código não altera automaticamente regras ou fornecedores do projeto Firebase.
