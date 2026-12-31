/* Corrida — ligação ao Realtime Database já autenticado pela v4.1.1.
 * Não abre outra sessão, não cria presença paralela e não escreve em mp.room.
 * poll() é chamado pelo gestor central mesmo quando o jogador abre o menu.
 */
(function (VL) {
  'use strict';
  const Model = VL.race;
  const C = Model.CONFIG;
  const { applicationError, withTimeout } = VL.firebase;
  const COMMANDS = ['left', 'right', 'turbo', 'attack', 'shield'];
  const ACTIVE = ['countdown', 'racing'];
  const MAX_COMMAND_AGE_MS = 1500;
  const localError = (code, message) => applicationError('app/race-' + code, message, 'race');
  const blocked = (code, message) => ({ ready: false, code, message });
  const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));

  class RaceOnline {
    constructor(mp, notify = () => {}) {
      this.mp = mp;
      this.notify = notify;
      this.pending = false;
      this.action = '';
      this.error = null;
      this.destroyed = false;
      this.scope = null;
      this.generation = 0;
      this.heartbeatTask = null;
      this.tickTask = null;
      this.lastHeartbeatAt = 0;
    }

    state() { return this.mp.room?.race?.state || null; }
    data() { return this.mp.room?.race || null; }

    observeContext() {
      const m = this.mp;
      const scope = [m.code || '', m.f?.uid || '', m.role || '', m.session || '', this.state()?.match || 0].join(':');
      if (scope !== this.scope) {
        this.scope = scope;
        this.generation++;
        this.lastHeartbeatAt = 0;
        this.error = null;
      }
    }

    validData(data) {
      return exact(data, ['schema', 'state', 'inputs']) && data.schema === 1 && Model.validState(data.state) &&
        exact(data.inputs, Model.ROLES) && Model.ROLES.every(role => Model.validInput(data.inputs[role], data.state.match));
    }

    clockReady() {
      return this.mp.clockReady && Number.isFinite(this.mp.offset) &&
        typeof this.mp.now === 'function' && Number.isSafeInteger(Math.floor(this.mp.now()));
    }

    now() { return Math.floor(this.mp.now()); }

    sessionReady() {
      const m = this.mp;
      return !this.destroyed && m.online && m.code && m.room && m.f?.uid &&
        Model.ROLES.includes(m.role) && m.room.players?.[m.role] === m.f.uid &&
        (!m.f.auth || m.f.auth.currentUser?.uid === m.f.uid);
    }

    bothPresent() {
      const m = this.mp, players = m.room?.players;
      return players?.vitoria && players?.lucas && players.vitoria !== players.lucas &&
        m.present('vitoria') && m.present('lucas');
    }

    driverPresent(driver = this.state()?.driver) {
      const m = this.mp;
      const hostRole = Model.ROLES.find(role => m.room?.players?.[role] === m.room?.host);
      return Boolean(hostRole && m.room?.presence?.[hostRole]?.[driver] === true);
    }

    availability(action) {
      this.observeContext();
      const m = this.mp, data = this.data(), state = this.state();
      if (!['start', 'rematch', ...COMMANDS].includes(action)) return blocked('unknown-action', 'Comando de corrida desconhecido.');
      if (this.destroyed) return blocked('destroyed', 'Este controlador de corrida já foi encerrado.');
      if (!m.online || !m.f?.uid) return blocked('offline', 'Sem ligação confirmada. A corrida não avança offline.');
      if (!m.code || !m.room) return blocked('room-loading', 'A aguardar os dados reais da sala.');
      if (!this.sessionReady()) return blocked('not-player', 'A sessão atual não corresponde a um jogador desta sala.');
      if (this.error) return blocked('error', 'Há um erro de corrida por resolver. Consulta o erro real e usa Tentar novamente.');
      if (this.pending) return blocked('pending', 'A confirmar a ação no Realtime Database…');
      if (!this.clockReady()) return blocked('clock-pending', 'A aguardar o relógio confirmado do Firebase.');
      if (!m.room.players?.vitoria || !m.room.players?.lucas) return blocked('missing-player', 'Aguarda a entrada de Vitória e Lucas.');
      if (m.room.players.vitoria === m.room.players.lucas) return blocked('same-player', 'Os dois lugares precisam de sessões diferentes.');
      if (!this.bothPresent()) return blocked('player-offline', 'A corrida precisa dos dois jogadores ligados.');
      if (data && !this.validData(data)) return blocked('invalid-state', 'O estado remoto da corrida é incompatível. Não será sobrescrito.');

      if (action === 'start' || action === 'rematch') {
        if (!m.isHost()) return blocked('host-only', 'Só o criador da sala pode iniciar a corrida ou a revanche.');
        if (!/^[0-9a-f]{32}$/.test(m.session || '') || !this.driverPresent(m.session)) {
          return blocked('presence-pending', 'A aguardar a confirmação da presença desta aba do host.');
        }
        if (action === 'start' && data) return blocked('already-started', 'Esta sala já tem uma corrida. Abre a pista para acompanhar.');
        if (action === 'rematch') {
          if (!state) return blocked('not-started', 'Ainda não existe uma corrida nesta sala.');
          if (!['finished', 'aborted'].includes(state.status)) return blocked('not-finished', 'Aguarda o resultado ou a interrupção da corrida atual.');
          if (state.match >= C.maxMatch) return blocked('match-limit', 'Esta sala atingiu o limite de corridas. Cria uma sala nova.');
        }
      } else {
        if (!state) return blocked('not-started', 'Aguarda o início da corrida.');
        if (state.status === 'countdown') return blocked('countdown', 'Aguarda o sinal de partida. Os comandos não contam antes do sinal.');
        if (state.status !== 'racing') return blocked('not-racing', 'Esta corrida terminou. Aguarda a revanche do host.');
        if (m.isHost() && state.driver !== m.session) return blocked('other-driver', 'A corrida é conduzida pela outra aba do host. Esta aba apenas acompanha.');
        if (this.now() - state.updatedAt > MAX_COMMAND_AGE_MS) return blocked('host-waiting', 'A aguardar uma atualização do host. Os comandos estão suspensos.');
        if (state.racers[m.role].finishMs > 0) return blocked('already-finished', 'Já cruzaste a chegada. Aguarda o outro jogador.');
        const input = data.inputs[m.role], racer = state.racers[m.role];
        if (Model.ROLES.some(role => this.now() - data.inputs[role].at > C.maxHeartbeatAgeMs)) {
          return blocked('heartbeat-stale', 'A aguardar a atividade confirmada dos dois jogadores.');
        }
        if (input.seq >= C.maxSeq) return blocked('input-limit', 'Foi atingido o limite de comandos desta corrida.');
        if ((action === 'left' && input.lane === 0) || (action === 'right' && input.lane === 2)) {
          return blocked('track-edge', 'Já estás na faixa do limite da pista.');
        }
        if (action === 'turbo') {
          if (input.turboSeq !== racer.lastTurbo) return blocked('turbo-pending', 'O turbo anterior ainda está a ser confirmado pelo host.');
          if (input.turboSeq >= C.maxTurboSeq) return blocked('turbo-limit', 'Não há mais turbos disponíveis nesta corrida.');
          if (this.now() - state.startAt < racer.turboReadyAt) return blocked('turbo-cooldown', 'O turbo está a recarregar.');
        }
        if ((action === 'attack' || action === 'shield') && (input.item !== 'none' || racer.itemUsed)) {
          return blocked('item-used', 'O recurso desta corrida já foi escolhido: ataque ou escudo, uma única vez.');
        }
      }
      return { ready: true, code: 'ready', message: action === 'start' ? 'Os dois jogadores estão ligados. O sinal será sincronizado.' :
        action === 'rematch' ? 'Nova pista e nova contagem. O placar da sala será preservado.' : 'Comando disponível.' };
    }

    capture() {
      return { generation: this.generation, scope: this.scope, code: this.mp.code, uid: this.mp.f.uid,
        role: this.mp.role, session: this.mp.session, f: this.mp.f,
        match: this.state()?.match || 0, tick: this.state()?.tick ?? -1,
        driver: this.state()?.driver || null };
    }

    sameSession(captured) {
      this.observeContext();
      return this.sessionReady() && this.clockReady() && this.generation === captured.generation &&
        this.mp.f === captured.f && this.mp.code === captured.code && this.mp.f.uid === captured.uid &&
        this.mp.role === captured.role && this.mp.session === captured.session &&
        (this.state()?.match || 0) === captured.match;
    }

    recordError(error, captured) {
      if (this.destroyed) return;
      this.observeContext();
      if (captured && (this.scope !== captured.scope || this.generation !== captured.generation)) return;
      this.error = error; // Preserva code, message e identidade do erro do SDK.
      this.notify();
    }

    obsoleteInputFailure(error, captured) {
      // Um input em voo pode perder autorização porque a corrida acabou ou um
      // participante saiu. Isso não invalida o resultado nem deve impedir o
      // host de confirmar o aborto. Outras recusas continuam visíveis.
      return /permission.?denied/i.test(String(error?.code || '') + ' ' + String(error?.message || '')) &&
        ((this.state()?.match || 0) !== captured.match || !ACTIVE.includes(this.state()?.status) || !this.bothPresent());
    }

    async inputFailure(error, captured) {
      if (this.obsoleteInputFailure(error, captured)) return;
      if (/permission.?denied/i.test(String(error?.code || '') + ' ' + String(error?.message || '')) && this.sameSession(captured)) {
        // A resposta da escrita pode chegar antes do listener do fim/presença.
        // Confirma essa corrida específica; uma recusa real de regras enquanto
        // ela continua ativa nunca é substituída por um diagnóstico inventado.
        try {
          const f = captured.f;
          const snapshot = await withTimeout(f.get(f.ref(f.db, `rooms/${captured.code}`)), 3000,
            'app/race-diagnostic-timeout', 'Não foi possível confirmar o estado após a recusa do input.', 'race');
          const room = snapshot.val(), state = room?.race?.state;
          if (Model.validState(state) && (state.match !== captured.match || !ACTIVE.includes(state.status))) return;
          if (room?.players?.vitoria && room?.players?.lucas &&
              Model.ROLES.some(role => !Object.values(room.presence?.[role] || {}).some(value => value === true))) return;
        } catch (_) { /* O erro original da escrita continua a ser a informação relevante. */ }
      }
      this.recordError(error, captured);
    }

    clearError() {
      this.observeContext();
      this.error = null;
      this.lastHeartbeatAt = 0;
      if (!this.destroyed) this.notify();
    }

    start() { return this.manual('start'); }
    rematch() { return this.manual('rematch'); }
    command(action) {
      if (!COMMANDS.includes(action)) return Promise.reject(localError('unknown-action', 'Comando de corrida desconhecido.'));
      return this.manual(action);
    }

    commandProposal(current, action, captured, expectedSeq) {
      if (!this.sameSession(captured) || !this.bothPresent() || !Model.validInput(current, captured.match) ||
          current.seq !== expectedSeq || current.seq >= C.maxSeq) return null;
      const data = this.data(), state = this.state();
      if (!this.validData(data) || state.status !== 'racing' || state.racers[captured.role].finishMs > 0 ||
          this.now() - state.updatedAt > MAX_COMMAND_AGE_MS ||
          (this.mp.isHost() && state.driver !== captured.session) ||
          Model.ROLES.some(role => this.now() - data.inputs[role].at > C.maxHeartbeatAgeMs)) return null;
      const racer = state.racers[captured.role];
      const next = { ...current, seq: current.seq + 1, at: captured.f.serverTimestamp() };
      if (action === 'left' || action === 'right') {
        next.lane += action === 'left' ? -1 : 1;
        if (next.lane < 0 || next.lane > 2) return null;
      } else if (action === 'turbo') {
        if (current.turboSeq >= C.maxTurboSeq || current.turboSeq !== racer.lastTurbo ||
            this.now() - state.startAt < racer.turboReadyAt) return null;
        next.turboSeq++;
      } else {
        if (current.item !== 'none' || racer.itemUsed) return null;
        next.item = action;
      }
      return next;
    }

    async manual(action) {
      const permission = this.availability(action);
      if (!permission.ready) throw localError(permission.code, permission.message);
      const captured = this.capture(), f = captured.f;
      const creating = action === 'start' || action === 'rematch';
      const expectedSeq = creating ? null : this.data().inputs[captured.role].seq;
      const path = f.ref(f.db, `rooms/${captured.code}/race${creating ? '' : '/inputs/' + captured.role}`);
      let seed;
      if (creating) seed = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646 + 1;
      this.pending = true;
      this.action = action;
      this.notify();
      try {
        const snapshot = await withTimeout(f.get(path), 15000, 'app/race-read-timeout',
          'O Firebase não confirmou os dados da corrida em 15 segundos.', 'race');
        if (!this.sameSession(captured)) throw localError('session-changed', 'A ligação, a sala ou a partida mudou antes da ação.');
        const transform = current => {
          if (!creating) return this.commandProposal(current, action, captured, expectedSeq);
          if (!this.sameSession(captured) || !this.bothPresent() || !this.mp.isHost() ||
              !this.driverPresent(captured.session)) return null;
          if (action === 'start' ? current !== null : !this.validData(current) ||
              current.state.match !== captured.match || current.state.tick !== captured.tick ||
              !['finished', 'aborted'].includes(current.state.status) || current.state.match >= C.maxMatch) return null;
          const now = this.now();
          return Model.initialRace({ match: action === 'start' ? 1 : current.state.match + 1,
            seed, now, startAt: now + C.countdownMs, driver: captured.session,
            scores: action === 'start' ? { vitoria: 0, lucas: 0, draws: 0 } : current.state.scores });
        };
        if (!transform(snapshot.val())) throw localError('state-changed', 'Os dados da corrida mudaram. Aguarda a atualização antes de repetir a ação.');
        const result = await f.runTransaction(path, current => transform(current) || undefined, { applyLocally: false });
        if (!result.committed) throw localError('not-committed', 'A ação não foi confirmada porque a sala, a partida ou o comando mudou.');
        return result;
      } catch (error) {
        if (error.source !== 'application' || error.code === 'app/race-read-timeout') {
          if (creating) this.recordError(error, captured);
          else await this.inputFailure(error, captured);
        }
        throw error;
      } finally {
        this.pending = false;
        this.action = '';
        if (!this.destroyed) this.notify();
      }
    }

    async heartbeat(captured) {
      const token = { scope: captured.scope };
      this.heartbeatTask = token;
      this.lastHeartbeatAt = this.now();
      const f = captured.f, path = f.ref(f.db, `rooms/${captured.code}/race/inputs/${captured.role}`);
      try {
        await f.runTransaction(path, current => {
          if (this.error || !this.sameSession(captured) || !this.bothPresent() || !ACTIVE.includes(this.state()?.status) ||
              !Model.validInput(current, captured.match)) return;
          // A callback usa o input atual: um heartbeat atrasado nunca apaga um
          // comando que tenha sido confirmado entretanto por outra transação.
          return { ...current, at: f.serverTimestamp() };
        }, { applyLocally: false });
      } catch (error) {
        await this.inputFailure(error, captured);
      } finally {
        if (this.heartbeatTask === token) this.heartbeatTask = null;
      }
    }

    async hostTick(captured) {
      const token = { scope: captured.scope };
      this.tickTask = token;
      const f = captured.f, path = f.ref(f.db, `rooms/${captured.code}/race/state`);
      try {
        await f.runTransaction(path, current => {
          if (this.error || !this.sameSession(captured) || !this.mp.isHost() || !Model.validState(current) ||
              current.match !== captured.match || current.tick !== captured.tick || current.driver !== captured.driver ||
              !ACTIVE.includes(current.status)) return;
          const now = this.now();
          if (now <= current.updatedAt) return;
          // Outra aba do mesmo host apenas observa enquanto o condutor estiver
          // ativo. Se este parar, pode confirmar a interrupção, nunca conduzir.
          if (now - current.updatedAt > C.maxUpdateGapMs) return Model.abort(current, now, 'host-inactive') || undefined;
          if (captured.session !== current.driver) return;
          if (!this.bothPresent()) return Model.abort(current, now, 'disconnected') || undefined;
          if (!this.driverPresent(current.driver)) return;
          return Model.step(current, this.data()?.inputs, now) || undefined;
        }, { applyLocally: false });
      } catch (error) {
        this.recordError(error, captured);
      } finally {
        if (this.tickTask === token) this.tickTask = null;
      }
    }

    async poll({ visible = true } = {}) {
      // Sem corrida/sem ligação não há erro artificial nem pedidos à rede.
      this.observeContext();
      if (!visible || !this.sessionReady() || !this.clockReady() || this.error) return;
      const data = this.data(), state = this.state();
      if (!data) return;
      if (!this.validData(data)) {
        this.recordError(localError('invalid-state', 'O estado remoto da corrida é incompatível. Nenhum dado foi sobrescrito.'));
        return;
      }
      if (!ACTIVE.includes(state.status)) return;
      const captured = this.capture(), now = this.now(), tasks = [];
      if (this.bothPresent() && (!this.heartbeatTask || this.heartbeatTask.scope !== captured.scope) &&
          now - this.lastHeartbeatAt >= C.heartbeatMs) tasks.push(this.heartbeat(captured));
      const staleDriver = now - state.updatedAt > C.maxUpdateGapMs;
      if (this.mp.isHost() && (!this.tickTask || this.tickTask.scope !== captured.scope) &&
          now - state.updatedAt >= C.tickMs && (state.driver === captured.session || staleDriver)) {
        tasks.push(this.hostTick(captured));
      }
      // As operações tratam os erros SDK e preservam-nos em error. Não lançam
      // rejeições a partir de um setInterval nem criam timers próprios.
      await Promise.all(tasks);
    }

    destroy() {
      this.destroyed = true;
      this.generation++;
      // Escritas já enviadas só terminam na resposta do SDK. Não declaramos que
      // uma escrita foi cancelada porque a página deixou de apresentar a pista.
    }
  }

  VL.race_online = { RaceOnline };
})(window.VL);
