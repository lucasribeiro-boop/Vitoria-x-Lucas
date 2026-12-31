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
