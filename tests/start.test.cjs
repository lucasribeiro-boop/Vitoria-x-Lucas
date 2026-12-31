/* Testes unitários isolados: este adaptador nunca é carregado pelo jogo e não
   estabelece nem simula para o utilizador uma ligação ao Firebase de produção. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const root = path.join(__dirname, '..');

function environment() {
  const context = vm.createContext({ console, crypto: webcrypto, Date, setTimeout, clearTimeout,
    location: { protocol: 'https:' }, navigator: { onLine: true } });
  context.window = context;
  context.VL = {};
  for (const name of ['firebase-config', 'firebase']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), context);
  }
  // Contratos limitados aos aspetos sob teste; os 10 módulos são testados na suite existente.
  context.VL.rounds = { schedule: (_, now) => ({startAt: now + 4000, fireAt: now + 8000,
    deadline: now + 15000, seed: 123}), winner: () => 'draw' };
  context.VL.connection = { Connection: class { constructor() { this.state = {}; } } };
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'multiplayer.js'), 'utf8'), context);
  const mp = new context.VL.multiplayer.Multiplayer(() => {});
  mp.online = true;
  mp.clockReady = true;
  mp.code = 'ABC234';
  mp.role = 'vitoria';
  mp.room = {host: 'HOST', players: {vitoria: 'HOST', lucas: 'GUEST'},
    presence: {vitoria: {one: true}, lucas: {two: true}},
    game: {status: 'waiting', match: 1, round: 1, scores: {vitoria: 0, lucas: 0}}};
  const f = mp.f = {
    uid: 'HOST', db: {}, writes: 0,
    ref: (_, refPath) => refPath,
    get: async () => ({val: () => structuredClone(mp.room.game)}),
    async runTransaction(refPath, update, options) {
      f.writes++;
      f.lastPath = refPath;
      f.lastOptions = options;
      const next = update(structuredClone(mp.room.game));
      if (next === undefined) return {committed: false};
      mp.room.game = next;
      return {committed: true};
    }
  };
  return mp;
}

test('host com dois jogadores e relógio sincronizado pode iniciar', () => {
  const mp = environment();
  assert.equal(mp.startAvailability().ready, true);
  assert.equal(mp.startAvailability().code, 'ready');
});
test('convidado não inicia mesmo com ambos Ligado; motivo explícito', async () => {
  const mp = environment(); mp.f.uid = 'GUEST';
  assert.equal(mp.present('vitoria') && mp.present('lucas'), true);
  assert.equal(mp.startAvailability().code, 'host-only');
  await assert.rejects(mp.start(), e => e.code === 'app/start-host-only' && e.stage === 'start');
  assert.equal(mp.f.writes, 0);
});
test('host pode ser Lucas, não apenas Vitória', () => {
  const mp = environment(); mp.role = 'lucas';
  mp.room.players = {vitoria: 'GUEST', lucas: 'HOST'};
  assert.equal(mp.startAvailability().ready, true);
});
test('relógio pendente é distinguido da presença de ambos', () => {
  const mp = environment(); mp.clockReady = false;
  assert.equal(mp.startAvailability().code, 'clock-pending');
});
test('offset inválido não gera calendário inválido', () => {
  const mp = environment(); mp.offset = NaN;
  assert.equal(mp.startAvailability().code, 'clock-pending');
});
test('offline não desbloqueia por dados de presença em cache', () => {
  const mp = environment(); mp.online = false;
  assert.equal(mp.startAvailability().code, 'offline');
});
test('dois lugares exigem dois utilizadores distintos', () => {
  const mp = environment(); mp.room.players.lucas = 'HOST';
  assert.equal(mp.startAvailability().code, 'same-user');
});
test('lugar por ocupar é identificado antes de iniciar', () => {
  const mp = environment(); delete mp.room.players.lucas;
  assert.equal(mp.startAvailability().code, 'missing-player');
});
test('presença vazia/false não conta como ligado', () => {
  const mp = environment(); mp.room.presence.lucas = {tab: false};
  assert.equal(mp.startAvailability().code, 'lucas-offline');
  mp.room.presence.lucas = {};
  assert.equal(mp.startAvailability().ready, false);
});
test('dados da sala pendentes mantêm diagnóstico específico', () => {
  const mp = environment(); mp.room = null;
  assert.equal(mp.startAvailability().code, 'room-loading');
});
test('partida já iniciada não pode reiniciar pelo botão Iniciar', () => {
  const mp = environment(); mp.room.game.status = 'playing';
  assert.equal(mp.startAvailability().code, 'not-waiting');
});
test('início confirmado grava apenas game por transação e preserva o placar', async () => {
  const mp = environment(); await mp.start();
  assert.equal(mp.f.writes, 1);
  assert.equal(mp.f.lastPath, 'rooms/ABC234/game');
  assert.equal(mp.f.lastOptions.applyLocally, false);
  assert.equal(mp.room.game.status, 'playing');
  assert.equal(mp.room.game.round, 1);
  assert.equal(mp.room.game.scores.vitoria, 0);
  assert.equal(mp.room.game.scores.lucas, 0);
  assert.equal(mp.starting, false);
});
test('transação sem commit produz erro explícito e liberta o bloqueio', async () => {
  const mp = environment(); mp.f.runTransaction = async () => ({committed: false});
  await assert.rejects(mp.start(), e => e.code === 'app/start-not-committed');
  assert.equal(mp.starting, false);
  assert.equal(mp.room.game.status, 'waiting');
});
test('PERMISSION_DENIED original chega ao gestor de ecrãs sem ser ocultado', async () => {
  const mp = environment(); const error = Object.assign(new Error('Permission denied'), {code:'PERMISSION_DENIED'});
  mp.f.runTransaction = async () => {throw error;};
  await assert.rejects(mp.start(), e => e === error);
  assert.equal(mp.starting, false);
});
test('dois pedidos simultâneos não criam duas transações', async () => {
  const mp = environment(); let release;
  mp.f.get = () => new Promise(resolve => {release = () => resolve({val: () => structuredClone(mp.room.game)});});
  const first = mp.start();
  assert.equal(mp.startAvailability().code, 'pending');
  await assert.rejects(mp.start(), e => e.code === 'app/start-pending');
  release(); await first;
  assert.equal(mp.f.writes, 1);
});
test('estado remoto alterado antes de iniciar não é sobrescrito', async () => {
  const mp = environment(); mp.f.get = async () => ({val: () => ({status:'finished',round:10})});
  await assert.rejects(mp.start(), e => e.code === 'app/start-state-changed');
  assert.equal(mp.f.writes, 0);
});
test('mudança de match durante a transação cancela o início antigo', async () => {
  const mp = environment();
  mp.f.runTransaction = async (_, update) => {
    assert.equal(update({...mp.room.game, match: 2}), undefined);
    return {committed: false};
  };
  await assert.rejects(mp.start(), e => e.code === 'app/start-not-committed');
});
