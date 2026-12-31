/* Verificações ESTÁTICAS de contrato. Não substituem o Firebase Emulator. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const load = filename => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
const rules = load('database.rules.json').rules;

test('raiz negada, leitura por código autenticada e sem liberação global em rooms', () => {
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
  assert.equal(rules.rooms['.read'], undefined);
  assert.equal(rules.rooms['.write'], undefined);
  assert.equal(rules.rooms.$code['.read'], 'auth != null');
});
test('todas as concessões de escrita exigem autenticação explicitamente', () => {
  let count = 0;
  function visit(node) {
    for (const [key, value] of Object.entries(node)) {
      if (key === '.write' && value !== false) {
        count++; assert.match(value, /auth != null/);
      } else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(rules); assert.equal(count, 5);
});
test('presença, jogo e resultados estão sob rooms/{code}, não em caminhos inventados', () => {
  const room = rules.rooms.$code;
  for (const name of ['players', 'presence', 'game', 'results']) assert.ok(room[name]);
  assert.equal(rules.presence, undefined);
  assert.equal(rules.gameState, undefined);
  assert.match(room.game['.write'], /host/);
  assert.match(room.presence.$role.$session['.write'], /players/);
});
test('deploy aponta para estas regras e para vitoria-x-lucas', () => {
  assert.equal(load('firebase.json').database.rules, 'database.rules.json');
  assert.equal(load('.firebaserc').projects.default, 'vitoria-x-lucas');
});
test('interface explica bloqueio e usa a mesma condição de start()', () => {
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  assert.match(app, /const startState = mp\.startAvailability\(\)/);
  assert.match(app, /aria-describedby="start-reason"/);
  assert.match(app, /Aguardar o host/);
});
