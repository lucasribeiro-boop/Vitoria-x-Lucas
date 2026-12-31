/* Testes unitários com adaptador controlado. Não ligam ao projeto Firebase,
   não são carregados pelo jogo e não comprovam uma ligação real à Internet. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const root = path.join(__dirname, '..');

function environment(protocol = 'http:') {
  const handlers = {};
  const context = vm.createContext({
    console, URL, crypto: webcrypto, setTimeout, clearTimeout,
    location: { protocol }, navigator: { onLine: true },
    addEventListener(name, fn) { handlers[name] = fn; },
    removeEventListener(name) { delete handlers[name]; }
  });
  context.window = context;
  context.VL = {};
  for (const filename of ['firebase-config.js', 'firebase.js', 'connection.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', filename), 'utf8'), context, { filename });
  }
  return { VL: context.VL, context, handlers };
}

function fakeSDK(options = {}) {
  const callbacks = new Map();
  const user = { uid: 'UNIT_TEST_ONLY' };
  const auth = { currentUser: user };
  const f = {
    uid: user.uid, auth, db: {}, getCount: 0,
    ref: (_, key) => key,
    onValue(key, success) {
      callbacks.set(key, success);
      return () => callbacks.delete(key);
    },
    onAuthStateChanged(_, fn) { fn(user); return () => {}; },
    get: async () => { f.getCount++; if (options.error) throw options.error; return { val: () => null }; },
    goOffline() { f.emit(false); }, goOnline() {},
    emit(value) { callbacks.get('.info/connected')?.({ val: () => value }); },
    clock(value) { callbacks.get('.info/serverTimeOffset')?.({ val: () => value }); },
    callbacks
  };
  return f;
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('file:// é bloqueado com mensagem específica, sem carregar o SDK', () => {
  const { VL } = environment('file:');
  assert.throws(() => VL.firebase.validateConfiguration(), error => error.code === 'app/http-required');
});

test('configuração vazia não é tratada como online', () => {
  const { VL } = environment();
  VL.firebase_config.firebaseConfig.databaseURL = '';
  assert.throws(() => VL.firebase.validateConfiguration(), error => error.code === 'app/config-missing');
});

test('URL completa existente é validada; URL de console/.json é rejeitada', () => {
  const { VL } = environment();
  assert.doesNotThrow(() => VL.firebase.validateConfiguration());
  VL.firebase_config.firebaseConfig.databaseURL += '/rooms.json';
  assert.throws(() => VL.firebase.validateConfiguration(), error => error.code === 'app/database-url-invalid');
});

test('código e mensagem originais do Firebase são preservados', () => {
  const { VL } = environment();
  const error = Object.assign(new Error('Firebase: Error (auth/operation-not-allowed).'), { code: 'auth/operation-not-allowed' });
  const detail = VL.firebase.describeError(error, 'auth');
  assert.equal(detail.code, error.code);
  assert.equal(detail.technical, error.message);
  assert.match(detail.action, /Anonymous/);
});

test('PERMISSION_DENIED explica regras sem sugerir base pública', () => {
  const { VL } = environment();
  const detail = VL.firebase.describeError(Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }));
  assert.match(detail.action, /database.rules.json/);
  assert.match(detail.action, /Não torne a base pública/);
});

test('apenas autenticação não desbloqueia: exige transporte e leitura autorizada', async () => {
  const { VL } = environment();
  const f = fakeSDK();
  const connection = new VL.connection.Connection(() => {}, async () => f);
  await connection.start();
  assert.equal(connection.state.online, false);
  f.clock(17);
  assert.equal(connection.state.clockReady, true);
  assert.equal(connection.state.offset, 17);
  f.emit(true);
  assert.equal(connection.state.online, false);
  await flush();
  assert.equal(connection.state.online, true);
  assert.equal(f.getCount, 1);
  f.emit(false);
  assert.equal(connection.state.online, false);
  f.emit(true);
  await flush();
  assert.equal(connection.state.online, true);
  assert.equal(f.getCount, 2);
  connection.dispose();
  assert.equal(f.callbacks.size, 0);
});

test('permissão recusada mantém o botão bloqueado e permite nova tentativa', async () => {
  const { VL } = environment();
  const options = { error: Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }) };
  const f = fakeSDK(options);
  const connection = new VL.connection.Connection(() => {}, async () => f);
  await connection.start();
  f.emit(true);
  await flush();
  assert.equal(connection.state.online, false);
  assert.equal(connection.state.error.code, 'PERMISSION_DENIED');
  options.error = null;
  await connection.start();
  f.emit(true);
  await flush();
  assert.equal(connection.state.online, true);
  assert.equal(connection.state.error, null);
  connection.dispose();
});

test('resposta atrasada não marca online depois de perder a ligação', async () => {
  const { VL } = environment();
  const f = fakeSDK();
  let release;
  f.get = () => new Promise(resolve => { release = resolve; });
  const connection = new VL.connection.Connection(() => {}, async () => f);
  await connection.start();
  f.emit(true);
  f.emit(false);
  release();
  await flush();
  assert.equal(connection.state.online, false);
  connection.dispose();
});

test('falha de autenticação é visível e Retry não duplica inicialização', async () => {
  const { VL } = environment();
  let attempts = 0;
  const error = Object.assign(new Error('Firebase: Error (auth/operation-not-allowed).'), { code: 'auth/operation-not-allowed', stage: 'auth' });
  const connection = new VL.connection.Connection(() => {}, async () => { attempts++; throw error; });
  await Promise.all([connection.start(), connection.start()]);
  assert.equal(attempts, 1);
  assert.equal(connection.state.online, false);
  assert.equal(connection.state.error.technical, error.message);
  await connection.start();
  assert.equal(attempts, 2);
  connection.dispose();
});

test('timeout identifica-se como diagnóstico da aplicação, não erro inventado do servidor', async () => {
  const { VL } = environment();
  await assert.rejects(VL.firebase.withTimeout(new Promise(() => {}), 2,
    'app/connection-timeout', 'Sem confirmação do servidor.', 'database'), error =>
    error.code === 'app/connection-timeout' && error.source === 'application');
});

test('dez mil códigos têm seis caracteres válidos', () => {
  const { VL } = environment();
  for (let n = 0; n < 10000; n++) assert.match(VL.firebase.makeRoomCode(), /^[A-HJ-NP-Z2-9]{6}$/);
});

test('os dez minijogos continuam registados no mesmo contrato', () => {
  const { context, VL } = environment();
  for (const filename of ['game-utils','reflexo','memoria','quiz','cores','alvo','matematica','palavra','labirinto','ritmo','duelo','rounds']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', filename + '.js'), 'utf8'), context);
  }
  assert.equal(VL.rounds.ROUNDS.length, 10);
  for (const round of VL.rounds.ROUNDS) assert.equal(typeof round.mount, 'function');
  assert.equal(VL.rounds.winner({vitoria:{value:2},lucas:{value:1}}), 'vitoria');
  assert.equal(VL.rounds.winner({vitoria:{value:2},lucas:{value:2}}), 'draw');
});
