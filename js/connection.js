/*
 * Máquina de estados da ligação. Só phase=ready habilita operações online.
 * Autenticação concluída NÃO equivale a ligação Realtime Database confirmada.
 * .info/connected é observado continuamente; nunca substituído por navigator.onLine.
 */
(function (VL) {
  'use strict';
  const { connect, describeError, applicationError, makeRoomCode, withTimeout } = VL.firebase;
  const TITLES = {
    idle: 'Ligação ainda não iniciada', configuration: 'A verificar a configuração…',
    sdk: 'A carregar o SDK Firebase…', auth: 'A autenticar no Firebase…',
    database: 'A ligar ao Realtime Database…', permissions: 'A verificar acesso às salas…',
    ready: 'Firebase ligado — salas disponíveis', offline: 'Sem ligação — multiplayer bloqueado',
    error: 'Não foi possível disponibilizar o multiplayer', local: 'Modo local — abra o jogo por servidor'
  };

  class Connection {
    constructor(notify, connector = connect) {
      this.notify = notify;
      this.connector = connector;
      this.context = null;
      this.state = { phase: 'idle', title: TITLES.idle, error: null, connected: false,
        online: false, offset: 0, clockReady: false };
      this.stops = [];
      this.generation = 0;
      this.linkEpoch = 0;
      this.task = null;
      this.timer = null;
      this.onOffline = () => {
        if (!/^https?:$/.test(location.protocol)) return;
        ++this.linkEpoch;
        clearTimeout(this.timer);
        this.context?.goOffline(this.context.db);
        this.update('offline', { connected: false, error: describeError(applicationError(
          'app/browser-offline', 'O navegador informou que está sem rede.', 'environment')) });
      };
      this.onOnline = () => { if (/^https?:$/.test(location.protocol)) this.start(); };
      window.addEventListener('offline', this.onOffline);
      window.addEventListener('online', this.onOnline);
    }

    update(phase, changes = {}) {
      this.state = { ...this.state, ...changes, phase, title: TITLES[phase], online: phase === 'ready' };
      this.notify(this.state, this.context);
    }

    fail(error, stage) {
      ++this.linkEpoch; // Uma verificação antiga não pode apagar um erro mais recente.
      clearTimeout(this.timer);
      const detail = describeError(error, stage);
      this.update(detail.code === 'app/http-required' ? 'local' : 'error', { error: detail });
    }

    clearListeners() {
      clearTimeout(this.timer);
      this.stops.splice(0).forEach(stop => stop());
    }

    // start() pode ser chamado várias vezes: não duplica listeners nem logins.
    async start() {
      if (this.task) return this.task;
      this.task = this.initialize();
      try { await this.task; } finally { this.task = null; }
    }

    async initialize() {
      const generation = ++this.generation;
      ++this.linkEpoch;
      this.clearListeners();
      this.update('configuration', { error: null, connected: false, clockReady: false });
      try {
        const f = await this.connector(phase => {
          if (generation === this.generation) this.update(phase, { error: null });
        });
        if (generation !== this.generation) return;
        this.context = f;
        // Reiniciar o transporte torna Retry útil após alterações de regras/rede.
        f.goOffline(f.db);
        this.update('database', { error: null });
        this.stops.push(f.onValue(f.ref(f.db, '.info/serverTimeOffset'), snapshot => {
          if (generation !== this.generation) return;
          const offset = snapshot.val();
          this.state.offset = typeof offset === 'number' ? offset : 0;
          this.state.clockReady = typeof offset === 'number';
          this.notify(this.state, f);
        }, error => this.fail(error, 'clock')));
        this.stops.push(f.onAuthStateChanged(f.auth, user => {
          if (generation !== this.generation) return;
          if (!user || user.uid !== f.uid) {
            ++this.linkEpoch;
            this.fail(applicationError('app/session-ended', 'A sessão Firebase deixou de corresponder ao jogador autenticado.', 'auth'));
          }
        }));
        this.stops.push(f.onValue(f.ref(f.db, '.info/connected'), snapshot => {
          if (generation !== this.generation) return;
          const connected = snapshot.val() === true;
          const epoch = ++this.linkEpoch;
          clearTimeout(this.timer);
          if (!connected) {
            this.update(navigator.onLine === false ? 'offline' : 'database', { connected: false });
            if (navigator.onLine !== false) this.waitForTransport(generation, epoch);
            return;
          }
          this.update('permissions', { connected: true, error: null });
          this.checkAccess(generation, epoch);
        }, error => this.fail(error, 'database')));
        this.waitForTransport(generation, this.linkEpoch);
        if (navigator.onLine === false) this.onOffline();
        else f.goOnline(f.db);
      } catch (error) {
        if (generation === this.generation) this.fail(error, error.stage);
      }
    }

    waitForTransport(generation, epoch) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (generation !== this.generation || epoch !== this.linkEpoch || this.state.connected) return;
        this.fail(applicationError('app/connection-timeout',
          'O Realtime Database não confirmou .info/connected=true em 15 segundos. Não foi devolvido um erro específico pelo servidor.', 'database'));
        // Mantemos os listeners: se a ligação chegar depois, recupera automaticamente.
      }, 15000);
    }

    async checkAccess(generation, epoch) {
      const f = this.context;
      try {
        // Leitura num caminho novo: sem escrita de diagnóstico e sem ler /rooms inteiro.
        // As regras incluídas autorizam leitura por código a utilizadores autenticados.
        await withTimeout(f.get(f.ref(f.db, 'rooms/' + makeRoomCode() + '/host')), 12000,
          'app/read-timeout', 'A verificação das regras de leitura não respondeu dentro de 12 segundos.', 'permissions');
        if (generation !== this.generation || epoch !== this.linkEpoch || !this.state.connected) return;
        if (f.auth.currentUser?.uid !== f.uid) throw applicationError('app/session-ended', 'A sessão de autenticação terminou.', 'auth');
        this.update('ready', { error: null });
      } catch (error) {
        if (generation === this.generation && epoch === this.linkEpoch) this.fail(error, 'permissions');
      }
    }

    dispose() {
      ++this.generation;
      ++this.linkEpoch;
      this.clearListeners();
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('online', this.onOnline);
    }
  }
  VL.connection = { Connection };
})(window.VL);
