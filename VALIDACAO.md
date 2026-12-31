## Validação deste patch — regras e início

- Base inspecionada: vitoria-x-lucas-v4.1.1-chave-corrigida.zip.
- 34 testes locais passaram: 12 de ligação/catálogo, 17 de início e 5 estáticos de contrato.
- Interface renderizada no Chromium em 1280×900 e 390×844 com adaptador exclusivo de testes:
  host habilitado, convidado bloqueado com explicação, relógio pendente explicado,
  transição para a Rodada 01, sem erros JavaScript nem transbordamento horizontal.
- Os testes de interface bloquearam todos os pedidos de rede. NÃO comprovam uma
  ligação real ao Firebase. O adaptador não está incluído no código de produção.
- Sintaxe dos 19 ficheiros JavaScript do jogo e dos quatro ficheiros CJS de testes validada.
- JSON das regras/configuração validado; não equivale à compilação pelo Firebase.
- O emulador oficial não foi executado. A suite opcional está em tests/rules.emulator.cjs.
- Nenhuma regra foi publicada no projeto real, e nenhuma partida real foi criada nesta revisão.
- A página HTML do GitHub Pages foi consultada, mas os JS publicados não puderam ser
  recuperados para comparação. A revisão de código é do ZIP indicado acima.
- Credenciais e inicialização Firebase byte a byte iguais à base:
  - js/firebase-config.js SHA-256: 0c86d8f46529a7f8dd45722599dc6fb23769ed390e0315c52397e80123c8de83
  - js/firebase.js SHA-256: b131d69ed2e8ca0c058c027b712b2d8600e5cf7a177912b484250db5e5622963

---

## Registo anterior (versão de origem)

# Validação desta entrega — 31/12/2026

## Executado

- 12 testes Node.js do fluxo de ligação/configuração: **12 passaram**.
- Verificação sintática de todos os ficheiros JavaScript e JSON das regras.
- Verificação de existência e ordem dos caminhos relativos no HTML.
- Servidor Python executado: HTTP 200 para index.html e todos os 20 assets
  locais referenciados (CSS e 19 scripts), MIME JavaScript e Cache-Control no-store
  confirmados via cliente HTTP Python. Não confundir com navegação no browser.
- Contraste calculado para as cores-base dos botões: normal 11,71:1; hover
  8,49:1; ativo 14,46:1; desativado 9,29:1.
- Regras, gestores/utilitários e dez minijogos comparados com o ZIP original:
  14 ficheiros preservados byte a byte.
- Testes de renderização DOM em Chromium, desktop 1280 px e mobile 390 px:
  menu visível, diagnóstico persistente, botões bloqueados sem ligação, navegação,
  Retry e ausência de overflow horizontal no cenário móvel.
- Testes de UI com erros/transportes injetados exclusivamente pelo harness:
  erro Auth original preservado, falha de import sem quebrar o menu, habilitação
  apenas após as etapas controladas e bloqueio ao perder o transporte.

## Limites do ambiente — não confundir com o Firebase do utilizador

A navegação direta do Chromium para `file://` e `http://127.0.0.1` foi bloqueada
pelo próprio ambiente com `ERR_BLOCKED_BY_ADMINISTRATOR`. Por isso, os testes DOM
carregaram HTML/CSS/JS em memória via Playwright `set_content`/`add_script_tag`.
Isto verifica renderização/interações, mas **não é um teste end-to-end real por HTTP**.

Os pedidos externos de teste ao CDN e ao Realtime Database falharam na resolução
DNS deste ambiente (`Temporary failure in name resolution`). Nenhuma conexão ao
projeto, criação de sala ou partida real foi confirmada. Não foram alteradas regras,
fornecedores ou dados no Firebase.

Os erros Auth injetados são casos de teste, não um diagnóstico do estado atual do
projeto `vitoria-x-lucas`. O novo painel deverá mostrar o erro real no navegador
do utilizador, caso o Firebase recuse a ligação/operação.

## O que ainda precisa de teste real

Authentication e regras publicadas; duas sessões/aparelhos ligados; criação/entrada;
onDisconnect e reconexão na rede real; execução das dez rondas com placares iguais.
As regras não foram executadas no Firebase Emulator nesta entrega.
