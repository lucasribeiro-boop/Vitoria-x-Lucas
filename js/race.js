/* Corrida — motor puro e determinístico. Apenas a aba condutora do host chama
 * step() para propor snapshots; este módulo não acede à rede nem a relógios.
 * Os tempos dos efeitos e da chegada são relativos ao sinal de partida.
 */
(function (VL) {
  'use strict';
  const ROLES = Object.freeze(['vitoria', 'lucas']);
  const CONFIG = Object.freeze({
    lanes: 3, distance: 100, baseSpeed: 2.8, turboSpeed: 5.6,
    turboDurationMs: 1800, turboCooldownMs: 6500, slowFactor: 0.3,
    collisionSlowMs: 1200, attackSlowMs: 1800, shieldDurationMs: 3500,
    tickMs: 200, substepMs: 25, countdownMs: 4000,
    heartbeatMs: 1000, maxHeartbeatAgeMs: 3500, maxUpdateGapMs: 2500,
    maxElapsedMs: 90000, maxMatch: 1000000, maxSeq: 10000,
    maxTurboSeq: 100, maxTick: 20000, timestampToleranceMs: 1500
  });
  const STATE_KEYS = ['match', 'status', 'seed', 'startAt', 'updatedAt', 'elapsedMs', 'tick',
    'driver', 'reason', 'winner', 'gapMs', 'scores', 'racers'];
  const RACER_KEYS = ['lane', 'progress', 'finishMs', 'turboUntil', 'turboReadyAt',
    'slowUntil', 'shieldUntil', 'itemUsed', 'lastSeq', 'lastTurbo', 'hits', 'nextObstacle'];
  const INPUT_KEYS = ['match', 'seq', 'lane', 'turboSeq', 'item', 'at'];
  const ACTIVE = ['countdown', 'racing'];
  const other = role => role === 'vitoria' ? 'lucas' : 'vitoria';
  const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const timestamp = value => integer(value, 1, Number.MAX_SAFE_INTEGER - 100000);
  const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
  const copyState = state => ({ ...state, scores: { ...state.scores },
    racers: { vitoria: { ...state.racers.vitoria }, lucas: { ...state.racers.lucas } } });

  function obstacles(seed) {
    if (!integer(seed, 1, 2147483646)) return [];
    let value = seed;
    return Array.from({ length: 10 }, (_, id) => {
      value = (value * 48271) % 2147483647;
      return { id, distance: 10 + 9 * id, lane: value % 3 };
    });
  }

  function emptyRacer() {
    return { lane: 1, progress: 0, finishMs: 0, turboUntil: 0, turboReadyAt: 0,
      slowUntil: 0, shieldUntil: 0, itemUsed: false, lastSeq: 0, lastTurbo: 0,
      hits: 0, nextObstacle: 0 };
  }

  function validInput(input, match) {
    return exact(input, INPUT_KEYS) && input.match === match && integer(match, 1, CONFIG.maxMatch) &&
      integer(input.seq, 0, CONFIG.maxSeq) && integer(input.lane, 0, 2) &&
      integer(input.turboSeq, 0, CONFIG.maxTurboSeq) && input.turboSeq <= input.seq &&
      ['none', 'attack', 'shield'].includes(input.item) && timestamp(input.at);
  }

  function validRacer(racer, elapsedMs, track) {
    if (!exact(racer, RACER_KEYS) || !integer(racer.lane, 0, 2) ||
        typeof racer.progress !== 'number' || !Number.isFinite(racer.progress) ||
        racer.progress < 0 || racer.progress > CONFIG.distance ||
        !integer(racer.finishMs, 0, CONFIG.maxElapsedMs) || racer.finishMs > elapsedMs ||
        (racer.progress === CONFIG.distance) !== (racer.finishMs > 0) ||
        typeof racer.itemUsed !== 'boolean' || !integer(racer.lastSeq, 0, CONFIG.maxSeq) ||
        !integer(racer.lastTurbo, 0, CONFIG.maxTurboSeq) || racer.lastTurbo > racer.lastSeq ||
        !integer(racer.hits, 0, 10) || !integer(racer.nextObstacle, 0, 10) ||
        racer.hits > racer.nextObstacle) return false;
    if (!['turboUntil', 'turboReadyAt', 'slowUntil', 'shieldUntil'].every(key => integer(racer[key], 0, 100000))) return false;
    if (!racer.itemUsed && racer.shieldUntil !== 0) return false;
    if (racer.turboUntil === 0 ? racer.turboReadyAt !== 0 :
        racer.turboReadyAt !== racer.turboUntil + CONFIG.turboCooldownMs - CONFIG.turboDurationMs) return false;
    // Uma colisão é contabilizada uma única vez, ao atravessar a posição do obstáculo.
    return racer.nextObstacle === track.filter(obstacle => obstacle.distance <= racer.progress).length;
  }

  function validState(state) {
    if (!exact(state, STATE_KEYS) || !integer(state.match, 1, CONFIG.maxMatch) ||
        !['countdown', 'racing', 'finished', 'aborted'].includes(state.status) ||
        !integer(state.seed, 1, 2147483646) || !timestamp(state.startAt) || !timestamp(state.updatedAt) ||
        state.updatedAt < state.startAt - CONFIG.countdownMs ||
        !integer(state.elapsedMs, 0, CONFIG.maxElapsedMs) || !integer(state.tick, 0, CONFIG.maxTick) ||
        typeof state.driver !== 'string' || !/^[0-9a-f]{32}$/.test(state.driver) ||
        !['none', 'disconnected', 'host-inactive', 'timeout'].includes(state.reason) ||
        !['none', 'vitoria', 'lucas', 'draw'].includes(state.winner) ||
        !integer(state.gapMs, 0, CONFIG.maxElapsedMs) ||
        !exact(state.scores, ['vitoria', 'lucas', 'draws']) ||
        !Object.values(state.scores).every(value => integer(value, 0, CONFIG.maxMatch)) ||
        !exact(state.racers, ROLES)) return false;
    const track = obstacles(state.seed);
    if (!ROLES.every(role => validRacer(state.racers[role], state.elapsedMs, track))) return false;
    const finished = ROLES.every(role => state.racers[role].finishMs > 0);
    const scoreTotal = state.scores.vitoria + state.scores.lucas + state.scores.draws;
    // Partidas interrompidas não acrescentam um resultado ao placar.
    if (scoreTotal > state.match - (state.status === 'finished' ? 0 : 1)) return false;
    if (state.status === 'aborted') {
      return state.reason !== 'none' && state.winner === 'none' && state.gapMs === 0 &&
        state.tick > 0 && !finished && state.elapsedMs <= Math.max(0, state.updatedAt - state.startAt);
    }
    if (state.reason !== 'none' || state.elapsedMs !== Math.max(0, state.updatedAt - state.startAt)) return false;
    if (state.status === 'countdown') {
      const empty = emptyRacer();
      return state.updatedAt < state.startAt && state.elapsedMs === 0 && state.winner === 'none' && state.gapMs === 0 &&
        ROLES.every(role => RACER_KEYS.every(key => state.racers[role][key] === empty[key]));
    }
    if (state.tick === 0 || state.updatedAt < state.startAt) return false;
    if (state.status === 'racing') return !finished && state.winner === 'none' && state.gapMs === 0;
    const a = state.racers.vitoria.finishMs, b = state.racers.lucas.finishMs;
    const winner = a === b ? 'draw' : a < b ? 'vitoria' : 'lucas';
    return finished && state.winner === winner && state.gapMs === Math.abs(a - b) &&
      state.scores[winner === 'draw' ? 'draws' : winner] > 0;
  }

  function initialRace({ match = 1, seed, startAt, now, driver, scores = { vitoria: 0, lucas: 0, draws: 0 } } = {}) {
    if (!timestamp(now) || startAt !== now + CONFIG.countdownMs) return null;
    const state = { match, status: 'countdown', seed, startAt, updatedAt: now, elapsedMs: 0,
      tick: 0, driver, reason: 'none', winner: 'none', gapMs: 0, scores: { ...scores },
      racers: { vitoria: emptyRacer(), lucas: emptyRacer() } };
    if (!validState(state)) return null;
    const input = () => ({ match, seq: 0, lane: 1, turboSeq: 0, item: 'none', at: now });
    return { schema: 1, state, inputs: { vitoria: input(), lucas: input() } };
  }

  function abort(state, now, reason) {
    if (!validState(state) || !ACTIVE.includes(state.status) || !timestamp(now) ||
        !['disconnected', 'host-inactive', 'timeout'].includes(reason) || state.tick >= CONFIG.maxTick) return null;
    const updatedAt = Math.max(now, state.updatedAt);
    if (reason === 'host-inactive' && updatedAt - state.updatedAt <= CONFIG.maxUpdateGapMs) return null;
    if (reason === 'timeout' && updatedAt < state.startAt + CONFIG.maxElapsedMs) return null;
    return { ...copyState(state), status: 'aborted', reason, winner: 'none', gapMs: 0,
      updatedAt, tick: state.tick + 1 };
  }

  // Integra uma faixa de tempo. Cada segmento tem no máximo 25 ms; expiração de
  // efeitos, obstáculos e chegada partem o segmento no instante de cruzamento.
  function advance(racer, from, to, track) {
    let time = from;
    while (time < to && racer.finishMs === 0) {
      let end = Math.min(to, time + CONFIG.substepMs);
      for (const expiry of [racer.turboUntil, racer.slowUntil]) if (expiry > time && expiry < end) end = expiry;
      let speed = racer.turboUntil > time ? CONFIG.turboSpeed : CONFIG.baseSpeed;
      if (racer.slowUntil > time) speed *= CONFIG.slowFactor;
      const possible = racer.progress + speed * (end - time) / 1000;
      const obstacle = track[racer.nextObstacle];
      if (obstacle && obstacle.distance <= possible) {
        const crossing = time + Math.max(0, obstacle.distance - racer.progress) / speed * 1000;
        racer.progress = obstacle.distance;
        racer.nextObstacle++;
        if (racer.lane === obstacle.lane && racer.shieldUntil <= crossing) {
          racer.hits++;
          racer.slowUntil = Math.max(racer.slowUntil, Math.ceil(crossing) + CONFIG.collisionSlowMs);
        }
        time = crossing;
      } else if (possible >= CONFIG.distance) {
        const crossing = time + (CONFIG.distance - racer.progress) / speed * 1000;
        racer.progress = CONFIG.distance;
        // O servidor armazena milissegundos inteiros; a interpolação evita que a
        // latência de um tick completo seja somada ao tempo final do corredor.
        racer.finishMs = Math.max(1, Math.ceil(crossing - 1e-7));
      } else {
        racer.progress = possible;
        time = end;
      }
    }
  }

  function step(state, inputs, now) {
    if (!validState(state) || !ACTIVE.includes(state.status) || !timestamp(now) ||
        now <= state.updatedAt || state.tick >= CONFIG.maxTick) return null;
    if (now - state.updatedAt > CONFIG.maxUpdateGapMs) return abort(state, now, 'host-inactive');
    if (!exact(inputs, ROLES) || !ROLES.every(role => validInput(inputs[role], state.match) &&
        inputs[role].at <= now + CONFIG.timestampToleranceMs &&
        now - inputs[role].at <= CONFIG.maxHeartbeatAgeMs)) return abort(state, now, 'disconnected');
    if (now >= state.startAt + CONFIG.maxElapsedMs) return abort(state, now, 'timeout');
    const next = copyState(state);
    next.updatedAt = now;
    next.elapsedMs = Math.max(0, now - state.startAt);
    next.tick++;
    if (now < state.startAt) return next;
    next.status = 'racing';
    const from = state.elapsedMs, to = next.elapsedMs, track = obstacles(state.seed);

    // Inputs podem acumular mais de um comando entre ticks. lane é a intenção
    // mais recente; os contadores e item persistente impedem perder turbo/item.
    // O timestamp confirmado situa a ação dentro deste intervalo de simulação.
    const events = state.status !== 'racing' ? [] : ROLES.flatMap(role => {
      const input = inputs[role], racer = state.racers[role];
      if (input.seq <= racer.lastSeq || input.at < state.startAt || racer.finishMs > 0) return [];
      return [{ role, input, at: Math.max(from, Math.min(to, input.at - state.startAt)) }];
    }).sort((a, b) => a.at - b.at);
    const shieldsThisTick = new Set(events.filter(event => event.input.item === 'shield' &&
      !state.racers[event.role].itemUsed).map(event => event.role));

    let cursor = from;
    while (events.length) {
      const eventAt = events[0].at;
      for (const role of ROLES) advance(next.racers[role], cursor, eventAt, track);
      const group = events.splice(0, events.findIndex(event => event.at !== eventAt) < 0
        ? events.length : events.findIndex(event => event.at !== eventAt));
      // Escudos têm prioridade sobre ataques recebidos no mesmo tick do host.
      for (const { role, input } of group) {
        const racer = next.racers[role];
        if (!racer.finishMs && !racer.itemUsed && input.item === 'shield') {
          racer.itemUsed = true;
          racer.shieldUntil = Math.max(racer.shieldUntil, eventAt + CONFIG.shieldDurationMs);
        }
      }
      for (const { role, input } of group) {
        const racer = next.racers[role];
        if (racer.finishMs) continue;
        racer.lane = input.lane;
        racer.lastSeq = input.seq;
        if (input.turboSeq > racer.lastTurbo) {
          if (eventAt >= racer.turboReadyAt) {
            racer.turboUntil = eventAt + CONFIG.turboDurationMs;
            racer.turboReadyAt = eventAt + CONFIG.turboCooldownMs;
          }
          racer.lastTurbo = input.turboSeq;
        }
        if (!racer.itemUsed && input.item === 'attack') {
          racer.itemUsed = true;
          const rivalRole = other(role), rival = next.racers[rivalRole];
          if (!rival.finishMs && !shieldsThisTick.has(rivalRole) && rival.shieldUntil <= eventAt) {
            rival.slowUntil = Math.max(rival.slowUntil, eventAt + CONFIG.attackSlowMs);
          }
        }
      }
      cursor = eventAt;
    }
    for (const role of ROLES) advance(next.racers[role], cursor, to, track);
    if (ROLES.every(role => next.racers[role].finishMs > 0)) {
      const a = next.racers.vitoria.finishMs, b = next.racers.lucas.finishMs;
      next.status = 'finished';
      next.winner = a === b ? 'draw' : a < b ? 'vitoria' : 'lucas';
      next.gapMs = Math.abs(a - b);
      next.scores[next.winner === 'draw' ? 'draws' : next.winner]++;
    }
    return validState(next) ? next : null;
  }

  VL.race = { CONFIG, ROLES, obstacles, initialRace, validState, validInput, step, abort };
})(window.VL);
