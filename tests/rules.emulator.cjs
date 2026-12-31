/* Integração opcional com o emulador OFICIAL. Nunca aponta para produção.
   Requer: npm install --save-dev @firebase/rules-unit-testing firebase
   Executar pelo comando documentado em GUIA-REGRAS-E-INICIO.md. */
const {test, before, beforeEach, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const emulator = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!emulator || !/^(127\.0\.0\.1|localhost):\d+$/.test(emulator)) {
  throw new Error('Teste abortado: execute com Firebase Emulator local. Não é permitido usar a base real.');
}
const {initializeTestEnvironment, assertSucceeds, assertFails} = require('@firebase/rules-unit-testing');
let env;
const HOST='host-unit', GUEST='guest-unit';
const db = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
const room = () => ({host:HOST, createdAt:1, players:{vitoria:HOST},
  game:{status:'waiting', round:1, match:1, scores:{vitoria:0,lucas:0}}});
const liveGame = () => ({status:'playing',round:1,match:1,scores:{vitoria:0,lucas:0},
  schedule:{startAt:Date.now()-1000,fireAt:Date.now()+3000,deadline:Date.now()+30000,seed:23}});
async function twoPlayers() {
  await db(HOST).ref('rooms/ABC234').set(room());
  await db(GUEST).ref('rooms/ABC234/players/lucas').set(GUEST);
  await db(HOST).ref('rooms/ABC234/presence/vitoria/one').set(true);
  await db(GUEST).ref('rooms/ABC234/presence/lucas/two').set(true);
}
before(async()=>{
  const [host,port]=emulator.split(':');
  env=await initializeTestEnvironment({projectId:'demo-vitoria-x-lucas',
    database:{host,port:Number(port),rules:fs.readFileSync(path.join(__dirname,'../database.rules.json'),'utf8')}});
});
beforeEach(async()=>{await env.clearDatabase();});
after(async()=>{if(env) await env.cleanup();});

test('utilizador não autenticado não lê nem cria sala', async()=>{
  await assertFails(db(null).ref('rooms/ABC234').get());
  await assertFails(db(null).ref('rooms/ABC234').set(room()));
});
test('autenticado verifica sala inexistente, mas não lista toda a base', async()=>{
  await assertSucceeds(db(HOST).ref('rooms/ZZZ234/host').get());
  await assertFails(db(HOST).ref('rooms').get());
  await assertFails(db(HOST).ref().get());
});
test('criador autentica, cria sala e convidado ocupa o segundo lugar', async()=>{
  await twoPlayers();
  const snapshot=await db(GUEST).ref('rooms/ABC234').get();
  assert.equal(snapshot.val().players.lucas,GUEST);
});
test('terceiro utilizador não sobrescreve jogador nem host', async()=>{
  await twoPlayers();
  await assertFails(db('outsider').ref('rooms/ABC234/players/lucas').set('outsider'));
  await assertFails(db(GUEST).ref('rooms/ABC234/host').set(GUEST));
});
test('uma identidade não pode ocupar os dois lugares', async()=>{
  await db(HOST).ref('rooms/ABC234').set(room());
  await assertFails(db(HOST).ref('rooms/ABC234/players/lucas').set(HOST));
});
test('presença é exclusiva do dono; onDisconnect aceita remover a sua sessão', async()=>{
  await twoPlayers();
  await assertFails(db(GUEST).ref('rooms/ABC234/presence/vitoria/fake').set(true));
  const p=db(GUEST).ref('rooms/ABC234/presence/lucas/two');
  await assertSucceeds(p.onDisconnect().remove());
  await assertSucceeds(p.onDisconnect().cancel());
  await assertSucceeds(p.remove());
});
test('host inicia com duas presenças; convidado não inicia nem muda placar', async()=>{
  await twoPlayers();
  await assertFails(db(GUEST).ref('rooms/ABC234/game').set(liveGame()));
  await assertSucceeds(db(HOST).ref('rooms/ABC234/game').set(liveGame()));
  await assertFails(db(GUEST).ref('rooms/ABC234/game/scores/lucas').set(9));
});
test('host não inicia sem a presença de Lucas', async()=>{
  await twoPlayers();
  await db(GUEST).ref('rooms/ABC234/presence/lucas/two').remove();
  await assertFails(db(HOST).ref('rooms/ABC234/game').set(liveGame()));
});
test('cada jogador escreve só a sua tentativa e não a reescreve', async()=>{
  await twoPlayers(); await db(HOST).ref('rooms/ABC234/game').set(liveGame());
  const prefix='rooms/ABC234/results/m1r1/';
  await assertSucceeds(db(GUEST).ref(prefix+'lucas').set({value:500}));
  await assertFails(db(GUEST).ref(prefix+'lucas').set({value:9999}));
  await assertFails(db(GUEST).ref(prefix+'vitoria').set({value:700}));
  await assertSucceeds(db(HOST).ref(prefix+'vitoria').set({value:800}));
});
test('host pode atualizar placar e avançar, não gravar tipos ou campos inesperados', async()=>{
  await twoPlayers(); await db(HOST).ref('rooms/ABC234/game').set(liveGame());
  await assertSucceeds(db(HOST).ref('rooms/ABC234/game').update({round:2,
    scores:{vitoria:1,lucas:0},last:{round:1,winner:'vitoria'}}));
  await assertFails(db(HOST).ref('rooms/ABC234/game/round').set(1.5));
  await assertFails(db(HOST).ref('rooms/ABC234/game/scores/lucas').set(-1));
  await assertFails(db(HOST).ref('rooms/ABC234/unexpected').set(true));
});
test('campeão, histórico e revanche usam os caminhos existentes', async()=>{
  await twoPlayers(); await db(HOST).ref('rooms/ABC234/game').set(liveGame());
  await assertSucceeds(db(HOST).ref('rooms/ABC234/game').update({status:'finished',round:10,
    scores:{vitoria:6,lucas:4},last:{round:10,winner:'vitoria'},history:{m1:{vitoria:6,lucas:4}}}));
  await assertSucceeds(db(HOST).ref('rooms/ABC234/game').set({status:'waiting',round:1,match:2,
    scores:{vitoria:0,lucas:0},history:{m1:{vitoria:6,lucas:4}}}));
});
