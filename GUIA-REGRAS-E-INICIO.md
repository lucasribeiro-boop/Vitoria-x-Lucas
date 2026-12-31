# VITÓRIA X LUCAS — regras autenticadas e diagnóstico de início

Base revista: `vitoria-x-lucas-v4.1.1-chave-corrigida.zip`.
`js/firebase-config.js` e `js/firebase.js` foram preservados byte a byte.
A revisão usa o ZIP fornecido; não confirma que todos os ficheiros atualmente
publicados no GitHub Pages sejam iguais a este ZIP.

## 1. Publicar as regras

Na pasta onde estão `firebase.json`, `.firebaserc` e `database.rules.json`:

```sh
npm install -g firebase-tools
firebase login
firebase deploy --only database --project vitoria-x-lucas
```

O Node.js deve satisfazer os requisitos da versão instalada do Firebase CLI
(a documentação consultada indica Node.js 22 ou superior).
Se o CLI já estiver instalado e autenticado, só é necessário o último comando.
Como `.firebaserc` define o projeto correto, também funciona:

```sh
firebase deploy --only database
```

Não é preciso executar `firebase init` novamente. As configurações necessárias
estão incluídas. Este deploy substitui as regras atuais no Realtime Database;
faz primeiro uma cópia das regras atuais. Não apaga os dados da base e não
publica o HTML/JavaScript no GitHub Pages.

Alternativa: copiar o conteúdo integral de `database.rules.json` para
Firebase Console → Realtime Database → Rules/Regras → Publicar.
São regras de Realtime Database, não de Cloud Firestore.

## 2. Caminhos que o código realmente usa

```
rooms/{CODIGO}
  host                              UID de quem criou a sala
  createdAt                         data de criação
  players/vitoria                   UID de Vitória
  players/lucas                     UID de Lucas
  presence/{vitoria|lucas}/{sessao}  true, removido em onDisconnect
  game/status                       waiting | playing | finished
  game/round                        1 a 10
  game/match                        número da partida
  game/scores/vitoria                placar de Vitória
  game/scores/lucas                  placar de Lucas
  game/schedule                     início, sinal, limite e seed
  game/last                         vencedor da última ronda
  game/history/{partida}             histórico
  results/{mNrN}/{vitoria|lucas}      tentativa individual
```

Não existem caminhos independentes `/salas`, `/presence` ou `/gameState` nesta
versão. Dar permissões apenas nesses caminhos não autoriza o código existente.
A raiz e a listagem completa de `/rooms` são negadas. A leitura de uma sala por
código é permitida a `auth != null`, inclusive ao verificar se um código existe.
Todas as concessões de escrita também exigem `auth != null`.

O ficheiro mantém a autoridade do host: o criador reserva a sala; cada jogador
ocupa só o seu lugar e escreve só a sua presença/tentativa; apenas o host escreve
`game`, incluindo o placar. A transição waiting → playing exige as duas presenças.
A remoção da própria sessão em onDisconnect continua permitida.

Não há uma regra global `rooms/.write: auth != null`. Ela permitiria a qualquer
conta anónima alterar partidas alheias, pois permissões concedidas no pai não
podem ser retiradas nos filhos. Auth anónimo não é uma lista de pessoas confiáveis.
Estas regras são uma base para testes controlados, não um sistema antitrapaça:
o host ainda é confiável, resultados são medidos no cliente, e um autenticado
que conheça o código consegue ler a sala. Não guarde dados pessoais nas salas.
Não existe migração automática de host nesta versão.

## 3. O botão Iniciar partida

Na versão anterior, ambos aparecerem como Ligado não bastava. O botão também
exigia `!busy`, `mp.online`, `mp.isHost()`, `mp.clockReady` e estado `waiting`.
O convidado ficar bloqueado é intencional. As regras do Firebase não desativam
um botão HTML: podem recusar a escrita quando a ação é enviada.

Agora `startAvailability()` é a condição única da interface e da ação. O ecrã
explica se falta ligação, host, um lugar, presença ou sincronização do relógio.
O convidado vê **Aguardar o host**. Um painel expansível mostra host, estado,
relógio e presenças. Não há bypass que permita começar offline.

`start()` carrega o estado antes da transação, evita pedidos concorrentes,
confere match/round e verifica `result.committed`. Uma transação cancelada
agora mostra erro específico; já não termina silenciosamente. Erros reais,
como `PERMISSION_DENIED`, continuam a aparecer no diagnóstico Firebase.

O relógio usa `.info/serverTimeOffset`; não foi substituído por um valor
inventado para desbloquear o jogo. Uma estimativa de relógio não garante
sincronização perfeita entre dispositivos e não é antitrapaça.

## 4. Atualizar o GitHub Pages

Depois de publicar as regras, substitui no repositório os ficheiros alterados
`js/app.js` e `js/multiplayer.js` pelos deste ZIP e publica a atualização do site.
Mantém o `js/firebase-config.js` original com a chave correta. O ZIP não a altera.
Não criámos dependências de caminhos absolutos: `?sala=CODIGO` continua a manter
o subdiretório `/Vitoria-x-Lucas/` no link partilhado.

O site HTTPS indicado já dispensa um servidor local. Não abras o HTML por file://
para multiplayer. Recarrega ambos os aparelhos após a atualização; se necessário,
faz uma recarga forçada para não usar os JavaScript antigos em cache.

## 5. Teste rápido com dois aparelhos

1. Abre o site nos dois aparelhos e cria uma sala nova no primeiro.
2. No segundo, entra com o código/link da mesma sala. Usa identidades distintas;
   para testar no mesmo computador, prefere outro navegador ou janela privada.
3. Quando ambos estiverem Ligado, no primeiro deve aparecer Iniciar partida
   e no segundo Aguardar o host. No primeiro, o relógio deve estar Sincronizado.
4. Inicia no host. Confirma Reflexo relâmpago nos dois e a atualização do placar.
5. Desliga a rede de um aparelho. Após o Firebase detetar a queda, a sua presença
   deve desaparecer; a deteção não tem obrigação de ser instantânea.
6. Se o botão do host estiver bloqueado, lê a mensagem abaixo dele. Se um clique
   devolver PERMISSION_DENIED, confirma que publicaste estas regras na base
   `vitoria-x-lucas-default-rtdb`, e não no Firestore nem noutro projeto.

## 6. Testes automatizados

Testes locais sem dependências externas:

```sh
npm test
```

Incluem as verificações de ligação existentes, precondições do início,
transações canceladas e contrato estrutural dos caminhos/regras. Os adaptadores
são exclusivos dos testes e não são carregados por `index.html`.

Teste opcional com o emulador oficial (preparado, não executado nesta entrega):

```sh
npm install --save-dev @firebase/rules-unit-testing firebase
firebase emulators:exec --only database --project demo-vitoria-x-lucas --config firebase.emulator.json "npm run test:rules"
```

Também requer Java compatível com a versão do Firebase Emulator. O teste usa
apenas loopback e o projeto demo, não as credenciais de produção. Abrange leitura,
criação, entrada, presença/onDisconnect, exclusividade de host, resultados e revanche.

## Referências técnicas oficiais

- Regras: https://firebase.google.com/docs/database/security
- Sintaxe e herança: https://firebase.google.com/docs/database/security/core-syntax
- Presença/relógio: https://firebase.google.com/docs/database/web/offline-capabilities
- Transações: https://firebase.google.com/docs/database/web/read-and-write
- CLI: https://firebase.google.com/docs/cli
- Testes com emulador: https://firebase.google.com/docs/rules/unit-tests
