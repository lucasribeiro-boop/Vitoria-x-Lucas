> **Atualização: regras e início da partida.** Consulte `GUIA-REGRAS-E-INICIO.md` para o deploy, os caminhos autorizados e os novos diagnósticos. As credenciais foram preservadas.

# VITÓRIA X LUCAS — v4.1.1 · Ligação e diagnóstico

HTML, CSS e JavaScript puro. A configuração Web enviada para o projeto
`vitoria-x-lucas` está preservada em `js/firebase-config.js`, incluindo:

```text
https://vitoria-x-lucas-default-rtdb.firebaseio.com
```

**Abrir `index.html` diretamente (`file://`) só apresenta a interface local.
Para multiplayer real é necessário abrir o jogo por HTTP ou HTTPS.**
Não há salas fictícias, adversários inventados ou pontuação de demonstração.

## Começar no Windows

1. Extraia TODO o ZIP para uma pasta nova; não execute ficheiros de dentro do ZIP.
2. Abra `INICIAR-JOGO.bat`. É necessário Python 3 instalado.
3. O servidor abre o navegador em `http://localhost:8000/` (ou na próxima porta livre).
4. Mantenha a janela do servidor aberta. Use Ctrl+C para encerrar.

Alternativa no terminal, dentro da pasta extraída:

```bash
python start-server.py
```

No macOS/Linux, normalmente o comando é `python3 start-server.py`.
Nenhum pacote Python externo, npm ou compilação é necessário para abrir o jogo.

Também funciona o servidor estático simples:

```bash
python -m http.server 8000
```

Nesse caso abra manualmente `http://localhost:8000` e faça uma recarga completa
caso o navegador ainda esteja a usar ficheiros de uma versão anterior.

## O que deve aparecer no ecrã

O painel de ligação aparece acima do menu, em todos os ecrãs:

1. A verificar a configuração.
2. A carregar o SDK Firebase.
3. A autenticar no Firebase.
4. A ligar ao Realtime Database.
5. A verificar acesso às salas.
6. **Firebase ligado — salas disponíveis**, apenas após todas as confirmações.

A barra de topo muda para `FIREBASE LIGADO` e `Criar sala online`/`Entrar online`
são habilitados. Esta verificação confirma autenticação, transporte e leitura.
A escrita continua sujeita às regras e é confirmada ao executar cada operação.

Ao falhar, o painel exibe o **código e a mensagem originais**, a etapa, o protocolo,
a origem da página e a URL da base. O erro não desaparece ao clicar em Criar sala,
Entrar ou Voltar. Corrija a causa e clique em **Tentar novamente**.

Os códigos `app/...` são diagnósticos da própria aplicação (por exemplo, ausência
de confirmação dentro de um prazo). Não são apresentados como erros enviados
pelo servidor. Se o Firebase não fornecer um erro específico, isso é explicitado.

## Configurações no Firebase Console (não podem ser alteradas só com a chave Web)

- Em Authentication → Sign-in method, ative **Anonymous / Anónimo** e guarde.
- Em Realtime Database → Rules, publique o `database.rules.json` incluído.
  As regras deste patch são idênticas às da v4.1 online: não é necessário republicar
  se já tiver exatamente essas regras. Não substitua por leitura/escrita pública.
- Se aparecer um erro específico de domínio/chave, confirme a origem da página
  nas definições do projeto e as restrições da chave. Não remova proteções sem
  necessidade. Esta aplicação não usa OAuth por popup/redirect.
- Se tiver imposto App Check, esta versão não contém um fornecedor App Check
  configurado: integre-o com um fornecedor adequado antes de usar essa imposição.

As chaves Web identificam o projeto; não dão permissão administrativa para ativar
fornecedores, publicar regras ou contornar uma recusa do Firebase.

## Interpretar erros frequentes

| Código/mensagem | O que verificar |
| --- | --- |
| `app/http-required` | Não abrir o HTML diretamente. Use o servidor ou um link HTTPS. |
| `auth/operation-not-allowed` ou `auth/admin-restricted-operation` | Ativar o fornecedor Anonymous em Authentication. |
| `auth/configuration-not-found` | Inicializar Authentication no projeto correto. |
| `auth/invalid-api-key` ou `auth/app-not-authorized` | Configuração Web e restrições da chave. |
| `auth/unauthorized-domain` | Domínio/ambiente de autenticação autorizado no projeto. |
| `PERMISSION_DENIED` / `Permission denied` | Regras Realtime Database, projeto correto e eventual imposição de App Check. |
| `auth/network-request-failed` / `Failed to fetch dynamically imported module` | Internet, extensões, DNS, proxy ou firewall bloqueando os serviços. |
| `app/connection-timeout` | `.info/connected` não confirmou ligação em 15 s; não determina sozinho a causa. |
| `app/read-timeout` | A verificação de leitura não respondeu em 12 s. |

Domínios utilizados pelo SDK: `www.gstatic.com`, `identitytoolkit.googleapis.com`,
`securetoken.googleapis.com` e os domínios do Realtime Database. Redes escolares
podem exigir autorização de saída pela equipa de TI. WebSocket ou long-polling
são geridos pelo SDK; o jogo não força um modo de transporte nem inventa conexão.

## Dois aparelhos

Para uma rede Wi-Fi privada, execute no computador:

```bash
python start-server.py --lan
```

O terminal mostra o endereço com o IP local, por exemplo `http://192.168.1.10:8000`.
Abra esse endereço **nos dois aparelhos**, crie uma sala e partilhe o link gerado
com `?sala=CODIGO`. O IP real varia. `localhost` num telemóvel refere-se ao próprio
telemóvel, não ao computador que está a servir o jogo.

O firewall deve permitir o servidor apenas na rede privada. Não exponha este
servidor de desenvolvimento diretamente à Internet. Para aparelhos em redes
diferentes, publique os ficheiros estáticos numa hospedagem HTTPS.

No mesmo computador, teste com duas sessões independentes (por exemplo, janela
normal e janela privada). Duas abas podem partilhar/copiar a mesma sessão e não
representam necessariamente dois jogadores diferentes.

## Teste rápido de aceitação

1. Menu e placares Vitória/Lucas aparecem; não há tela vazia.
2. Em HTTP/HTTPS, aguarde o painel confirmar Firebase ligado ou mostrar o erro.
3. No aparelho A, crie uma sala. No B, entre com o código/link. Confira a presença
   dos dois jogadores. Só o host pode iniciar.
4. Inicie a partida, envie uma tentativa em cada aparelho e compare placares.
5. Desligue a rede de um aparelho. O próprio cliente bloqueia ações; a presença
   remota é removida pelo servidor após a deteção da queda, não instantaneamente.
6. Restabeleça a rede: o cliente confirma ligação/acesso e regista novamente
   `onDisconnect` antes de voltar a anunciar presença.
7. Teste um erro de configuração num ambiente de teste e confirme que o código
   original permanece visível ao navegar para Criar sala e Voltar.

## Como foi corrigido

- Separação entre SDK carregado, autenticação, transporte conectado e acesso às salas.
- `getDatabase(app, firebaseConfig.databaseURL)` utiliza a instância explicitamente.
- Autenticação anónima com sessão por aba, e persistência em memória se o navegador
  não permitir armazenamento. Isto **não** é um modo offline: a autenticação continua real.
- Inicialização idempotente: não duplica a aplicação Firebase nem os listeners.
- `.info/connected` contínuo, timeout informativo e botão de nova tentativa.
- Leitura de diagnóstico de um caminho de sala aleatório, sem escrever dados de teste.
- Presença registada só depois da confirmação de `onDisconnect.remove()`.
- Erros de leitura/escrita/presença/placar chegam ao diagnóstico, não só ao Console.
- Mantidos os dez módulos, contrato de rondas, host, código/link, placar e histórico.

## Ficheiros principais alterados/criados

Alterados: `index.html`, `css/style.css`, `js/bootstrap.js`, `js/firebase-config.js`
(apenas comentários; valores preservados), `js/firebase.js`, `js/multiplayer.js`,
`js/app.js`, `README.md`, `package.json`.

Criados: `js/connection.js`, `start-server.py`, `INICIAR-JOGO.bat`,
`CHANGELOG.md`, `VALIDACAO.md`, `tests/connection.test.cjs`.

Preservados: `database.rules.json`, `round-manager.js`, `rounds.js`, `game-utils.js`
e os dez módulos de minijogos.

## Testes automatizados e limites

Com Node.js instalado, execute `npm test` (não instala dependências).
Os testes usam um adaptador controlado **apenas no teste**, não são carregados pelo
HTML e não comprovam uma ligação real ao projeto. Veja `VALIDACAO.md`.

As regras são de desenvolvimento; host e clientes continuam considerados confiáveis,
sem validação antitrapaça independente. Não há migração automática do host. O relógio
continua durante quedas de rede. O histórico fica na sala. Esta alteração trata da
inicialização/diagnóstico, não é uma auditoria completa dos minijogos ou das regras.

## Referências oficiais

- Ambiente Web/servidor: https://firebase.google.com/docs/web/learn-more
- Autenticação anónima: https://firebase.google.com/docs/auth/web/anonymous-auth
- Presença e conexão: https://firebase.google.com/docs/database/web/offline-capabilities
- Leitura/escrita: https://firebase.google.com/docs/database/web/read-and-write
