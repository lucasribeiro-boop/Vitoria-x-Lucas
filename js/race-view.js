/* Corrida — apresentação independente da física e da rede.
 * O canvas desenha o último estado confirmado. requestAnimationFrame só anima
 * efeitos visuais; nunca faz avançar jogadores nem decide resultados.
 */
(function (VL) {
  'use strict';
  const names = { vitoria: 'Vitória', lucas: 'Lucas' };
  const colors = { vitoria: '#ff79d2', lucas: '#57dbff' };
  const active = state => state && ['countdown', 'racing'].includes(state.status);
  const time = value => value > 0 ? (value / 1000).toFixed(3).replace('.', ',') + ' s' : '—';
  const escape = VL.minigames_view.escape;

  function markup(mp, busy) {
    return `${VL.minigames_view.roomHeader(mp, busy)}
      <div class="game-heading"><button class="secondary compact" id="back-menu">← Menu de minijogos</button><span class="eyebrow">3 FAIXAS · 1 META</span></div>
      <div class="race-title-row"><div><div class="eyebrow">DUAS CORES. UMA LINHA DE CHEGADA.</div><h1 class="race-title" id="screen-title" tabindex="-1">Corrida <span>Neon</span></h1></div><span class="race-edition">SPRINT / 100</span></div>
      <section id="race-arena" data-code="${escape(mp.code)}" aria-label="Corrida multiplayer"></section>`;
  }

  const shell = `<div class="race-hud">
    <article class="race-meter race-vitoria"><div><strong>Vitória <span id="race-you-vitoria"></span></strong><b id="race-progress-vitoria">—</b></div><div class="race-progress-track"><i id="race-bar-vitoria"></i></div><small id="race-presence-vitoria">A confirmar presença</small></article>
    <div class="race-clock"><span id="race-match">CORRIDA</span><strong id="race-time">00,000</strong><small id="race-lead">À espera da largada</small></div>
    <article class="race-meter race-lucas"><div><strong>Lucas <span id="race-you-lucas"></span></strong><b id="race-progress-lucas">—</b></div><div class="race-progress-track"><i id="race-bar-lucas"></i></div><small id="race-presence-lucas">A confirmar presença</small></article>
    </div>
    <div class="race-stage"><canvas id="race-canvas" aria-label="Pista de três faixas; progresso e controlos disponíveis em texto abaixo"></canvas>
      <div class="race-stage-top"><span id="race-lane-label">A tua pista</span><span id="race-effects">SPRINT / 100</span></div>
      <div class="race-countdown" id="race-countdown" role="status" aria-live="polite" aria-atomic="true"><span id="race-countdown-caption">NA GRELHA</span><strong id="race-countdown-number">3 · 2 · 1</strong></div>
      <p id="race-canvas-fallback" hidden>O navegador não disponibilizou o desenho da pista. O progresso, as faixas e os controlos continuam disponíveis em texto.</p>
      <div class="race-stage-bottom"><span id="race-distance-label">META AOS 100</span><span id="race-obstacle-label">Desvia dos obstáculos</span></div>
    </div>
    <div class="race-status-line"><p id="race-status" role="status" aria-live="polite"></p><span id="race-sync"></span></div>
    <div class="race-controls" aria-label="Controlos da corrida">
      <div class="race-steering"><button class="secondary" id="race-left" aria-label="Mudar para a faixa à esquerda"><span>←</span><small>A / ←</small></button><button class="secondary" id="race-right" aria-label="Mudar para a faixa à direita"><span>→</span><small>D / →</small></button></div>
      <button class="race-turbo primary" id="race-turbo"><span>⚡ TURBO</span><small id="race-turbo-label">Espaço · 1,8 s</small><i id="race-turbo-charge" aria-hidden="true"></i></button>
      <div class="race-item"><span id="race-item-label">1 ITEM · ESCOLHE QUANDO USAR</span><div><button class="secondary" id="race-attack"><strong>↯ Ataque</strong><small>Q · abranda o rival</small></button><button class="secondary" id="race-shield"><strong>◇ Escudo</strong><small>E · protege por 3,5 s</small></button></div></div>
    </div>
    <div class="race-start-panel" id="race-start-panel"><button class="primary" id="race-start" aria-describedby="race-action-reason">Iniciar corrida</button><p id="race-action-reason"></p></div>
    <section class="race-results" id="race-results" aria-labelledby="race-result-title" hidden><span class="eyebrow" id="race-result-eyebrow">LINHA DE CHEGADA</span><h2 id="race-result-title"></h2><p id="race-result-detail"></p>
      <div class="race-result-times"><div><span>Vitória</span><strong id="race-finish-vitoria">—</strong></div><div><span>Diferença</span><strong id="race-finish-gap">—</strong></div><div><span>Lucas</span><strong id="race-finish-lucas">—</strong></div></div>
      <p id="race-scores"></p><button class="primary" id="race-rematch" aria-describedby="race-rematch-reason">Revanche</button><p id="race-rematch-reason"></p></section>
    <div class="race-error" id="race-error" role="alert" hidden><pre id="race-error-message"></pre><button class="secondary compact" id="race-retry">Verificar novamente</button></div>
    <details class="race-guide"><summary>Como correr</summary><p>O carro avança automaticamente. Muda entre as três faixas para evitar os blocos laranja. Uma colisão abranda o carro por 1,2 segundo.</p><p>O turbo dura 1,8 segundo e recarrega em 6,5 segundos desde a ativação. Tens um único item por corrida: ataque, que abranda o rival por 1,8 segundo, <strong>ou</strong> escudo, que protege contra ataques e obstáculos por 3,5 segundos.</p><p>Chega aos 100. O resultado compara os tempos dos dois jogadores. Mantém a página visível e a ligação ativa. Voltar ao menu mantém a corrida a decorrer; sair da sala ou suspender a página pode interrompê-la.</p></details>`;

  class RaceView {
    constructor(mp, service) {
      this.mp = mp;
      this.service = service;
      this.element = null;
      this.raf = null;
      this.busy = false;
      this.ctx = null;
      this.nodes = {};
      this.visualState = null;
      this.visualKey = '';
      this.resultKey = '';
      this.frame = this.frame.bind(this);
    }

    mount(element, busy = false) {
      this.busy = busy;
      if (element === this.element) return;
      this.destroy();
      if (!element) return;
      this.element = element;
      element.innerHTML = shell;
      for (const node of element.querySelectorAll('[id]')) this.nodes[node.id] = node;
      this.canvas = this.nodes['race-canvas'];
      try { this.ctx = this.canvas.getContext('2d'); } catch (_) { this.ctx = null; }
      this.nodes['race-canvas-fallback'].hidden = !!this.ctx;
      this.frame();
    }

    destroy() {
      if (this.raf !== null) cancelAnimationFrame(this.raf);
      this.raf = null;
      this.element = null;
      this.nodes = {};
      this.ctx = null;
      this.visualState = null;
      this.visualKey = '';
      this.resultKey = '';
    }

    text(id, value) {
      const node = this.nodes[id];
      if (node && node.textContent !== String(value)) node.textContent = value;
    }

    frame() {
      if (!this.element || !this.element.isConnected) return;
      this.update();
      this.draw();
      this.raf = requestAnimationFrame(this.frame);
    }

    update() {
      const m = this.mp, service = this.service;
      const raw = service.state(), state = raw && VL.race.validState(raw) ? raw : null;
      const role = m.role === 'lucas' ? 'lucas' : 'vitoria';
      const racer = state?.racers[role];
      const clockReady = m.clockReady && Number.isFinite(m.offset);
      const now = clockReady ? m.now() : Date.now();
      const stale = clockReady && active(state) && now - state.updatedAt > 1500;
      const missing = !m.present('vitoria') || !m.present('lucas');
      const isActive = active(state);
      const terminal = state && ['finished', 'aborted'].includes(state.status);
      for (const player of ['vitoria', 'lucas']) {
        const r = state?.racers[player];
        this.text('race-you-' + player, m.role === player ? 'TU' : '');
        this.text('race-progress-' + player, r ? r.progress.toFixed(1).replace('.', ',') + '%' : '—');
        this.nodes['race-bar-' + player].style.width = (r?.progress || 0) + '%';
        this.text('race-presence-' + player, (m.present(player) ? '● Ligado' : m.online ? '○ Sem presença' : '○ Sem ligação confirmada') + (r ? ' · faixa ' + (r.lane + 1) : ''));
      }
      this.text('race-match', state ? 'CORRIDA ' + state.match : 'SPRINT');
      this.text('race-time', state ? (state.elapsedMs / 1000).toFixed(3).replace('.', ',') : '00,000');
      const gap = state ? state.racers.vitoria.progress - state.racers.lucas.progress : 0;
      this.text('race-lead', !state ? 'À espera da largada' : Math.abs(gap) < .1 ? 'Lado a lado' : names[gap > 0 ? 'vitoria' : 'lucas'] + ' +' + Math.abs(gap).toFixed(1).replace('.', ',') + '%');
      this.text('race-lane-label', names[role].toUpperCase() + (racer ? ' · FAIXA ' + (racer.lane + 1) : ' · À ESPERA'));
      this.text('race-distance-label', racer ? Math.max(0, 100 - racer.progress).toFixed(1).replace('.', ',') + ' ATÉ À META' : 'META AOS 100');
      this.text('race-obstacle-label', racer ? racer.hits + (racer.hits === 1 ? ' colisão' : ' colisões') : 'Desvia dos obstáculos');
      const effects = [];
      if (racer && state) {
        if (racer.turboUntil > state.elapsedMs) effects.push('TURBO');
        if (racer.shieldUntil > state.elapsedMs) effects.push('ESCUDO');
        if (racer.slowUntil > state.elapsedMs) effects.push('ABRANDADO');
      }
      this.text('race-effects', effects.length ? effects.join(' · ') : 'SPRINT / 100');

      let status = 'Escolhe o momento de acelerar. O host inicia a corrida nos dois aparelhos.';
      let caption = 'NA GRELHA', number = '3 · 2 · 1', showCountdown = !state;
      if (raw && !state) { status = 'Estado da corrida incompatível. Não será sobrescrito.'; caption = 'DADOS INCOMPATÍVEIS'; number = '—'; }
      if (state?.status === 'countdown') {
        const remaining = Math.max(0, state.startAt - now);
        number = remaining > 0 ? String(Math.ceil(remaining / 1000)) : '…';
        caption = remaining > 0 ? 'PREPARA-TE' : 'A CONFIRMAR LARGADA';
        status = 'Contagem comum aos dois jogadores. Os controlos ativam após a largada confirmada.';
        showCountdown = true;
      } else if (state?.status === 'racing') {
        showCountdown = state.elapsedMs < 750;
        caption = 'ACELERA'; number = 'JÁ!';
        status = racer?.finishMs > 0 ? 'Chegaste à meta. A aguardar o tempo do outro jogador.' : 'Desvia dos obstáculos e escolhe quando usar o teu único item.';
      } else if (terminal) {
        showCountdown = false;
        status = state.status === 'finished' ? 'Corrida concluída. Tempos e placar confirmados.' : 'Corrida interrompida. Nenhuma vitória foi atribuída.';
      }
      if (!m.online) {
        status = 'Sem ligação confirmada. A pista mostra o último estado recebido; os controlos estão bloqueados.';
        if (isActive) { showCountdown = true; caption = 'SEM LIGAÇÃO'; number = 'Ⅱ'; }
      } else if (isActive && !clockReady) {
        status = 'A aguardar o relógio confirmado do Firebase. Os controlos permanecem bloqueados.';
        showCountdown = true; caption = 'A SINCRONIZAR O RELÓGIO'; number = '…';
      } else if (isActive && (missing || stale)) {
        status = missing ? 'A aguardar a presença dos dois jogadores. A corrida será interrompida se a ligação não estiver ativa.' : 'À espera de atualização do host. Não estamos a avançar a corrida localmente.';
        showCountdown = true; caption = 'A AGUARDAR SINCRONIZAÇÃO'; number = 'Ⅱ';
      }
      if (service.pending) status = 'A confirmar o comando no Firebase…';
      this.text('race-status', status);
      this.text('race-sync', !m.online ? 'OFFLINE' : !clockReady ? 'RELÓGIO A SINCRONIZAR' : stale ? 'HOST SEM ATUALIZAÇÃO' : state ? 'ESTADO RECEBIDO' : 'SALA ONLINE');
      this.nodes['race-countdown'].hidden = !showCountdown;
      this.text('race-countdown-caption', caption);
      this.text('race-countdown-number', number);
      for (const action of ['left', 'right', 'turbo', 'attack', 'shield']) {
        const availability = service.availability(action);
        const node = this.nodes['race-' + action];
        node.disabled = this.busy || !availability.ready;
        node.title = availability.message;
      }
      const timerElapsed = state?.status === 'racing' && m.online && clockReady && !stale
        ? Math.max(state.elapsedMs, now - state.startAt) : (state?.elapsedMs || 0);
      const cooldown = racer ? Math.max(0, racer.turboReadyAt - timerElapsed) : 0;
      const ownInput = service.data()?.inputs?.[role];
      const turboAwaiting = racer && ownInput && ownInput.turboSeq > racer.lastTurbo;
      this.text('race-turbo-label', turboAwaiting ? 'A confirmar turbo…' : cooldown > 0 ? 'Recarga · ' + (cooldown / 1000).toFixed(1).replace('.', ',') + ' s' : 'Espaço · pronto');
      this.nodes['race-turbo-charge'].style.width = (100 * Math.max(0, Math.min(1, 1 - cooldown / 6500))) + '%';
      this.text('race-item-label', racer && (racer.itemUsed || ['attack', 'shield'].includes(ownInput?.item)) ? 'ITEM JÁ UTILIZADO NESTA CORRIDA' : '1 ITEM · ATAQUE OU ESCUDO');
      this.nodes['race-start-panel'].hidden = !!raw;
      if (!raw) {
        const permission = service.availability('start');
        this.nodes['race-start'].disabled = this.busy || !permission.ready;
        this.text('race-start', m.isHost() ? 'Iniciar corrida' : 'Aguardar o host');
        this.text('race-action-reason', permission.message);
      }
      this.nodes['race-results'].hidden = !terminal;
      if (terminal) {
        const ended = state.status === 'finished';
        this.text('race-result-eyebrow', ended ? 'LINHA DE CHEGADA' : 'SEM RESULTADO');
        this.text('race-result-title', ended ? (state.winner === 'draw' ? 'Empate na meta!' : names[state.winner] + ' venceu!') : 'Corrida interrompida');
        const reasons = {
          disconnected: 'Um jogador perdeu a ligação ou deixou de enviar sinais de presença na corrida.',
          'host-inactive': 'A aba do host foi suspensa ou deixou de atualizar a corrida.',
          timeout: 'O tempo limite da corrida foi atingido.'
        };
        this.text('race-result-detail', ended ? (state.winner === 'draw' ? 'Os tempos coincidiram. Um empate foi registado.' : 'Mais 1 vitória no placar da corrida de ' + names[state.winner] + '.') : (reasons[state.reason] || 'A corrida não pôde continuar.') + ' O placar foi mantido.');
        this.text('race-finish-vitoria', time(state.racers.vitoria.finishMs));
        this.text('race-finish-lucas', time(state.racers.lucas.finishMs));
        this.text('race-finish-gap', ended ? (state.gapMs / 1000).toFixed(3).replace('.', ',') + ' s' : '—');
        this.text('race-scores', 'Placar da Corrida · Vitória ' + state.scores.vitoria + ' × ' + state.scores.lucas + ' Lucas · ' + state.scores.draws + ' empates');
        const permission = service.availability('rematch');
        this.nodes['race-rematch'].disabled = this.busy || !permission.ready;
        this.text('race-rematch', !m.isHost() ? 'Aguardar revanche do host' : ended ? 'Revanche' : 'Recomeçar corrida');
        this.text('race-rematch-reason', permission.message);
        const resultKey = state.match + ':' + state.status;
        if (this.resultKey !== resultKey) {
          this.resultKey = resultKey;
          this.nodes['race-results'].scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
        }
      }
      this.nodes['race-error'].hidden = !service.error;
      if (service.error) {
        this.text('race-error-message', (service.error.code || 'Erro') + ': ' + service.error.message);
        this.nodes['race-retry'].disabled = !m.online || service.pending;
      }
    }

    draw() {
      if (!this.ctx || !this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 800));
      const h = Math.max(260, Math.round(rect.height || 460));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
        this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      }
      const c = this.ctx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const raw = this.service.state();
      let state = raw && VL.race.validState(raw) ? raw : null;
      if (state) {
        const key = state.match + ':' + state.tick;
        if (key !== this.visualKey) {
          this.visualFrom = this.visualState?.match === state.match ? this.visualState : state;
          this.visualAt = performance.now();
          this.visualKey = key;
        }
        // Interpola apenas entre duas posições já confirmadas, sem prever a
        // próxima posição, executar colisões ou ultrapassar o snapshot remoto.
        if (this.mp.online && state.status === 'racing' && this.visualFrom?.match === state.match) {
          const alpha = Math.max(0, Math.min(1, (performance.now() - this.visualAt) / 180));
          state = { ...state, racers: Object.fromEntries(['vitoria', 'lucas'].map(role => {
            const from = this.visualFrom.racers[role], to = state.racers[role];
            return [role, { ...to, progress: from.progress + (to.progress - from.progress) * alpha, lane: from.lane + (to.lane - from.lane) * alpha }];
          })) };
        }
        this.visualState = state;
      }
      const role = this.mp.role === 'lucas' ? 'lucas' : 'vitoria';
      const other = role === 'vitoria' ? 'lucas' : 'vitoria';
      const player = state?.racers[role];
      const opponent = state?.racers[other];
      const progress = player?.progress || 0;
      const horizon = h * .18, bottom = h * .94;
      const sky = c.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#160f35'); sky.addColorStop(.55, '#0c1930'); sky.addColorStop(1, '#060915');
      c.fillStyle = sky; c.fillRect(0, 0, w, h);
      // Horizonte geométrico e luzes da cidade; decoração, sem estado de jogo.
      c.strokeStyle = '#665297'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, horizon + 10);
      for (let i = 0; i <= 16; i++) c.lineTo(i * w / 16, horizon - (i % 3) * h * .025);
      c.stroke();
      const point = (distance, lane) => {
        const t = Math.pow(Math.max(0, Math.min(1.06, 1 - distance / 32)), 2);
        const half = w * (.025 + .415 * t);
        return { x: w / 2 + (lane - 1) * half * 2 / 3, y: horizon + (bottom - horizon) * t, half, t };
      };
      const far = point(32, 1), near = point(0, 1);
      c.beginPath(); c.moveTo(w / 2 - far.half, horizon); c.lineTo(w / 2 + far.half, horizon); c.lineTo(w / 2 + near.half, bottom); c.lineTo(w / 2 - near.half, bottom); c.closePath();
      const road = c.createLinearGradient(0, horizon, 0, bottom);
      road.addColorStop(0, '#222141'); road.addColorStop(1, '#14172b');
      c.fillStyle = road; c.fill();
      for (const sign of [-1, 1]) {
        c.strokeStyle = sign < 0 ? '#a55cff' : '#47c6ed'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(w / 2 + sign * far.half, horizon); c.lineTo(w / 2 + sign * near.half, bottom); c.stroke();
      }
      for (let distance = -(progress % 5); distance < 32; distance += 5) {
        const a = point(Math.max(0, distance), 1), b = point(Math.min(32, Math.max(0, distance + 2.3)), 1);
        for (const sign of [-1, 1]) {
          c.strokeStyle = '#a5aec06b'; c.lineWidth = Math.max(1, a.t * 3);
          c.beginPath(); c.moveTo(w / 2 + sign * a.half / 3, a.y); c.lineTo(w / 2 + sign * b.half / 3, b.y); c.stroke();
        }
      }
      if (state) {
        const finishDistance = 100 - progress;
        if (finishDistance >= 0 && finishDistance <= 32) {
          const f = point(finishDistance, 1), height = 4 + f.t * 10;
          for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#212138' : '#eee8ff'; c.fillRect(w / 2 - f.half + i * f.half / 6, f.y - height / 2, f.half / 6 + 1, height); }
        }
        const obstacles = VL.race.obstacles(state.seed).filter(o => o.distance - progress > -.4 && o.distance - progress < 32).sort((a, b) => b.distance - a.distance);
        for (const obstacle of obstacles) {
          const p = point(obstacle.distance - progress, obstacle.lane), size = 9 + p.t * w * .09;
          c.fillStyle = '#0b0a15'; c.fillRect(p.x - size * .55, p.y, size * 1.1, size * .16);
          c.fillStyle = '#fd9b45'; c.fillRect(p.x - size / 2, p.y - size * .5, size, size * .5);
          c.fillStyle = '#ffd691'; c.fillRect(p.x - size / 2, p.y - size * .55, size, size * .1);
          c.strokeStyle = '#482230'; c.lineWidth = Math.max(2, size * .12);
          for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(p.x - size * .4 + i * size * .3, p.y - size * .4); c.lineTo(p.x - size * .23 + i * size * .3, p.y - size * .07); c.stroke(); }
        }
        if (opponent) {
          const ahead = opponent.progress - progress;
          if (ahead >= -1.5 && ahead < 31) {
            const p = point(Math.max(-1, ahead), opponent.lane);
            this.car(c, p.x + (opponent.lane === player.lane && Math.abs(ahead) < 2 ? -w * .055 : 0), p.y, .25 + .75 * p.t, w, colors[other], opponent, state.elapsedMs, true);
          }
        }
      }
      const mine = point(0, player?.lane ?? 1);
      this.car(c, mine.x, mine.y, 1, w, colors[role], player, state?.elapsedMs || 0, false);
      if (!this.mp.online || (state && this.mp.now() - state.updatedAt > 1500 && active(state))) {
        c.fillStyle = '#09071a66'; c.fillRect(0, 0, w, h);
      }
    }

    car(c, x, y, scale, w, color, racer, elapsed, opponent) {
      const size = Math.max(23, Math.min(42, w * .057)) * scale;
      c.save(); c.translate(x, y - size * .28);
      if (racer?.turboUntil > elapsed) {
        c.fillStyle = opponent ? '#8aa2ff8c' : '#a9caffbd';
        c.beginPath(); c.moveTo(-size * .25, 0); c.lineTo(0, size * .85); c.lineTo(size * .25, 0); c.fill();
      }
      c.fillStyle = '#0008'; c.beginPath(); c.ellipse(0, -size * .3, size * .62, size * .78, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#090c17';
      c.fillRect(-size * .57, -size * .97, size * .22, size * .43); c.fillRect(size * .35, -size * .97, size * .22, size * .43);
      c.fillRect(-size * .57, -size * .23, size * .22, size * .4); c.fillRect(size * .35, -size * .23, size * .22, size * .4);
      c.fillStyle = color; c.beginPath(); c.moveTo(-size * .38, size * .18); c.lineTo(-size * .43, -size * .7); c.lineTo(-size * .26, -size * 1.18); c.lineTo(size * .26, -size * 1.18); c.lineTo(size * .43, -size * .7); c.lineTo(size * .38, size * .18); c.closePath(); c.fill();
      c.fillStyle = '#14243c'; c.beginPath(); c.moveTo(-size * .26, -size * .35); c.lineTo(-size * .2, -size * .83); c.lineTo(size * .2, -size * .83); c.lineTo(size * .26, -size * .35); c.closePath(); c.fill();
      c.fillStyle = '#d7f8ff'; c.fillRect(-size * .25, -size * 1.06, size * .13, size * .1); c.fillRect(size * .12, -size * 1.06, size * .13, size * .1);
      c.fillStyle = '#fff9'; c.fillRect(-size * .07, -size * 1.12, size * .14, size * .2);
      if (racer?.shieldUntil > elapsed) { c.strokeStyle = '#95fff0'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, -size * .45, size * .78, size * 1.1, 0, 0, Math.PI * 2); c.stroke(); }
      if (racer?.slowUntil > elapsed) { c.strokeStyle = '#ffb761'; c.lineWidth = 2; c.beginPath(); c.arc(0, -size * .4, size * .8, 0, Math.PI * 2); c.stroke(); }
      c.restore();
    }
  }
  VL.race_view = { markup, RaceView };
})(window.VL);
