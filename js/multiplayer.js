/* Estado remoto como fonte de verdade. Host controla game; jogadores só enviam a sua tentativa. */
(function (VL) {
  'use strict';
  const { schedule, winner } = VL.rounds;
  const { Connection } = VL.connection;
  const { applicationError, makeRoomCode } = VL.firebase;

  class Multiplayer {
    constructor(notify) {
      this.notify = notify;
      this.online = false;
      this.room = null;
      this.code = null;
      this.role = null;
      this.offset = 0;
      this.clockReady = false;
      this.session = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
      this.roomStop = null;
      this.connection = new Connection((state, context) => {
        const wasOnline = this.online;
        this.f = context;
        this.online = state.online;
        this.offset = state.offset;
        this.clockReady = state.clockReady;
        this.notify();
        if (this.online && !wasOnline && this.code) {
          // Um listener cancelado por PERMISSION_DENIED precisa de ser criado de novo.
          this.watchRoom();
          this.presence().catch(error => this.connection.fail(error, 'presence'));
        }
      });
    }

    init() { return this.connection.start(); }
    requireOnline() {
      if (!this.online) throw applicationError('app/not-connected',
        'Operação bloqueada: autenticação, ligação Realtime Database e leitura das salas ainda não foram confirmadas.', 'database');
    }
    ref(path) { return this.f.ref(this.f.db, path); }

    async create(role) {
      this.requireOnline();
      if (!['vitoria', 'lucas'].includes(role)) throw new Error('Escolha Vitória ou Lucas.');
      const f = this.f;
      for (let i = 0; i < 8; i++) {
        const code = makeRoomCode();
        const path = this.ref('rooms/' + code);
        // Primeiro carregar o valor real; depois reservar atomicamente se não existir.
        if ((await f.get(path)).exists()) continue;
        const result = await f.runTransaction(path, room => room === null ? {
          host: f.uid, players: { [role]: f.uid },
          game: { status: 'waiting', match: 1, round: 1, scores: { vitoria: 0, lucas: 0 } },
          createdAt: this.now()
        } : undefined, { applyLocally: false });
        if (result.committed) { await this.attach(code, role); return; }
      }
      throw new Error('Não foi possível reservar um código de sala. Tente novamente.');
    }

    async join(code) {
      this.requireOnline();
      if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('Introduza um código válido de seis caracteres.');
      const f = this.f;
      const room = (await f.get(this.ref('rooms/' + code))).val();
      if (!room) throw new Error('Sala inexistente. Confira o código ou crie uma nova sala.');
      let role = Object.keys(room.players || {}).find(key => room.players[key] === f.uid);
      if (!role) {
        if (room.game?.status !== 'waiting') throw new Error('A partida desta sala já foi iniciada.');
        role = ['vitoria', 'lucas'].find(key => !room.players?.[key]);
        if (!role) throw new Error('Sala cheia. Só existem dois lugares.');
        const result = await f.runTransaction(this.ref(`rooms/${code}/players/${role}`),
          value => value === null ? f.uid : undefined, { applyLocally: false });
        if (!result.committed) throw new Error('Este lugar acaba de ser ocupado.');
      }
      await this.attach(code, role);
    }

    async attach(code, role) {
      this.code = code;
      this.role = role;
      this.watchRoom();
      // onDisconnect é confirmado ANTES de anunciar a presença.
      await this.presence();
    }

    watchRoom() {
      this.roomStop?.();
      this.roomStop = this.f.onValue(this.ref('rooms/' + this.code), snapshot => {
        this.room = snapshot.val();
        this.notify();
      }, error => this.connection.fail(error, 'room'));
    }

    async presence() {
      if (!this.online || !this.code) return;
      const f = this.f;
      const code = this.code;
      const role = this.role;
      const path = this.ref(`rooms/${code}/presence/${role}/${this.session}`);
      const disconnect = f.onDisconnect(path);
      await disconnect.remove();
      if (!this.online || this.code !== code || this.role !== role) return;
      this.disconnect = disconnect;
      await f.set(path, true);
    }

    isHost() { return Boolean(this.room && this.f && this.room.host === this.f.uid); }
    present(role) { return this.online && Object.values(this.room?.presence?.[role] || {}).some(value => value === true); }
    now() { return Date.now() + this.offset; }

    async start() {
      this.requireOnline();
      if (!this.isHost() || !this.clockReady || !this.present('vitoria') || !this.present('lucas')) {
        throw new Error('Para começar, o host, os dois jogadores e o relógio do servidor têm de estar ligados.');
      }
      const next = schedule(1, this.now());
      await this.f.runTransaction(this.ref(`rooms/${this.code}/game`), game =>
        game?.status === 'waiting' ? { ...game, status: 'playing', schedule: next } : undefined, { applyLocally: false });
    }

    key(game = this.room?.game) { return game ? `m${game.match}r${game.round}` : ''; }

    async submit(value, key) {
      this.requireOnline();
      const game = this.room?.game;
      if (game?.status !== 'playing' || this.key(game) !== key) throw new Error('Rodada encerrada.');
      const result = await this.f.runTransaction(this.ref(`rooms/${this.code}/results/${key}/${this.role}`),
        old => old === null ? { value } : undefined, { applyLocally: false });
      if (!result.committed) throw new Error('Tentativa já registada.');
    }

    async settle() {
      const game = this.room?.game;
      if (this.settling || !this.online || !this.isHost() || game?.status !== 'playing') return;
      const key = this.key(game);
      const results = this.room.results?.[key] || {};
      if (!(results.vitoria && results.lucas) && this.now() < game.schedule.deadline + 1800) return;
      this.settling = true;
      try {
        const result = winner(results);
        const next = schedule(game.round + 1, this.now() + 3000);
        await this.f.runTransaction(this.ref(`rooms/${this.code}/game`), old => {
          if (old?.status !== 'playing' || this.key(old) !== key) return;
          const scores = { ...old.scores };
          if (result !== 'draw') scores[result]++;
          const last = { round: game.round, winner: result };
          return game.round === 10
            ? { ...old, scores, last, status: 'finished', history: { ...old.history, [`m${game.match}`]: scores } }
            : { ...old, scores, last, round: game.round + 1, schedule: next };
        }, { applyLocally: false });
      } catch (error) {
        // Interrompe o ciclo em vez de repetir um erro de permissões a cada 40 ms.
        this.connection.fail(error, 'score');
      } finally { this.settling = false; }
    }

    async rematch() {
      this.requireOnline();
      if (!this.isHost()) throw new Error('Só o host pode iniciar a revanche.');
      await this.f.runTransaction(this.ref(`rooms/${this.code}/game`), game => game?.status === 'finished' ? {
        status: 'waiting', match: game.match + 1, round: 1,
        scores: { vitoria: 0, lucas: 0 }, history: game.history
      } : undefined, { applyLocally: false });
    }

    async leave() {
      if (this.code) {
        this.requireOnline();
        await this.f.remove(this.ref(`rooms/${this.code}/presence/${this.role}/${this.session}`));
        await this.disconnect?.cancel();
      }
      this.roomStop?.();
      this.roomStop = null;
      this.code = null;
      this.role = null;
      this.room = null;
      this.notify();
    }
  }
  VL.multiplayer = { Multiplayer };
})(window.VL);
