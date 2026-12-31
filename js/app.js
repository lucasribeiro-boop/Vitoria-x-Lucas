/* Gestor central de ecrãs. Mensagens de ligação persistem ao navegar entre ecrãs. */
(function (VL) {
  'use strict';
  const { RoundManager } = VL.round_manager;
  const { ROUNDS } = VL.rounds;
  const { Multiplayer } = VL.multiplayer;
  const { describeError } = VL.firebase;
  const app = document.querySelector('#app');
  const status = document.querySelector('.status');
  const panel = document.querySelector('#connection-panel');
  const params = new URLSearchParams(location.search);
  let code = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  let role = 'vitoria';
  let message = '';
  let busy = false;
  const mp = new Multiplayer(error => {
    if (error) message = typeof error === 'string' ? error : error.message;
    render();
  });
  const manager = new RoundManager(mp);
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const button = (label, id, disabled = false) => `<button id="${id}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const go = page => { location.hash = page; render(); };

  function renderConnection() {
    const state = mp.connection.state;
    const connecting = ['idle', 'configuration', 'sdk', 'auth', 'database', 'permissions'].includes(state.phase) && !state.error;
    const labels = { ready: '● FIREBASE LIGADO', local: '● SERVIDOR NECESSÁRIO', offline: '● SEM REDE', error: '● LIGAÇÃO BLOQUEADA' };
    status.textContent = labels[state.phase] || '● A LIGAR AO FIREBASE';
    panel.dataset.state = state.phase;
    document.querySelector('#connection-title').textContent = state.title;
    document.querySelector('#connection-summary').textContent = state.error ? state.error.action : state.online
      ? 'Autenticação, ligação e leitura de salas confirmadas. As permissões de escrita serão verificadas ao criar/entrar na sala.'
      : 'Os botões online só são ativados depois da confirmação real do Firebase.';
    const errorBox = document.querySelector('#connection-error');
    errorBox.hidden = !state.error;
    errorBox.textContent = state.error ? `${state.error.code}\n${state.error.technical}` : '';
    document.querySelector('#diagnostic-stage').textContent = state.error?.stage || state.phase;
    document.querySelector('#diagnostic-source').textContent = state.error?.source || 'Estado observado pela aplicação';
    document.querySelector('#diagnostic-protocol').textContent = location.protocol;
    document.querySelector('#diagnostic-origin').textContent = location.origin;
    document.querySelector('#diagnostic-database').textContent = VL.firebase_config.firebaseConfig.databaseURL || '(não configurado)';
    const retry = document.querySelector('#retry-connection');
    retry.hidden = state.online || state.phase === 'local';
    retry.disabled = connecting;
    retry.textContent = connecting ? 'A verificar ligação…' : 'Tentar novamente';
    document.querySelector('#local-help').hidden = state.phase !== 'local';
  }

  function duel() {
    return `<div class="duel">${['vitoria', 'lucas'].map((player, index) => `
      ${index ? '<strong>VS</strong>' : ''}<article class="player">
      <div class="avatar ${index ? 'blue' : 'pink'}">${index ? 'L' : 'V'}</div>
      <strong>${index ? 'LUCAS' : 'VITÓRIA'}</strong>
      <div class="score">${Number(mp.room?.game?.scores?.[player] || 0)}</div>
      <small class="muted">${mp.present(player) ? '● Ligado' : mp.online ? 'Desligado / à espera' : 'Ligação não confirmada'}${mp.role === player && mp.code ? ' · Tu' : ''}</small></article>`).join('')}</div>`;
  }

  function render() {
    renderConnection();
    const oldArena = app.querySelector('#arena');
    const focused = document.activeElement;
    const selection = focused?.id === 'room' ? focused.selectionStart : null;
    const page = location.hash.slice(1) || (code ? 'entrar' : 'inicio');
    const disabled = busy || !mp.online;
    let html;
    if (mp.code) {
      const game = mp.room?.game;
      const startState = mp.startAvailability();
      const startReason = busy && !mp.starting ? 'A concluir a operação anterior…' : startState.message;
      const result = game?.scores?.vitoria === game?.scores?.lucas ? 'Empate' : game?.scores?.vitoria > game?.scores?.lucas ? 'Vitória é campeã!' : 'Lucas é campeão!';
      html = `<div class="eyebrow">SALA · ${mp.isHost() ? 'HOST' : 'CONVIDADO'}</div>
        <h2>${game?.status === 'finished' ? '🏆 Resultado final' : game?.status === 'playing' ? 'Partida iniciada' : 'Arena de duelo'}</h2>${duel()}
        <div class="panel"><div class="code">${escape(mp.code)}</div>
        <div class="actions">${button('Copiar link', 'share')}${button('Sair da sala', 'leave', disabled)}</div>
        <p>${!mp.online ? 'Sem ligação confirmada. Os dados podem estar desatualizados.' : game?.status === 'waiting' ? 'À espera dos dois jogadores.' : game?.status === 'playing' ? 'Rodada ' + Number(game.round) + ' de 10' : game?.status === 'finished' ? result : 'A carregar sala…'}</p>
        ${game?.status === 'waiting' ? `
          <button id="start" aria-describedby="start-reason" title="${escape(startReason)}" ${(busy || !startState.ready) ? 'disabled' : ''}>${mp.starting ? 'A confirmar o início…' : mp.isHost() ? 'Iniciar partida' : 'Aguardar o host'}</button>
          <p id="start-reason" class="disabled-reason" role="status" data-code="${escape(startState.code)}">${escape(startReason)}</p>
          <details class="diagnostic"><summary>Por que posso ou não iniciar?</summary><dl>
            <dt>Tu és o host</dt><dd>${mp.isHost() ? 'Sim — criaste esta sala' : 'Não — apenas o criador pode iniciar'}</dd>
            <dt>Estado da sala</dt><dd>${escape(game.status)}</dd>
            <dt>Relógio do servidor</dt><dd>${mp.clockReady && Number.isFinite(mp.offset) ? 'Sincronizado' : 'A aguardar sincronização'}</dd>
            <dt>Vitória</dt><dd>${mp.present('vitoria') ? 'Ligado' : 'Sem presença confirmada'}</dd>
            <dt>Lucas</dt><dd>${mp.present('lucas') ? 'Ligado' : 'Sem presença confirmada'}</dd>
          </dl></details>` : ''}</div>
        ${game?.last ? `<p>Rodada ${Number(game.last.round)}: ${game.last.winner === 'draw' ? 'Empate' : game.last.winner === 'vitoria' ? 'Vitória venceu' : 'Lucas venceu'}</p>` : ''}
        ${game?.status === 'playing' ? '<section class="panel reflex" id="arena"></section>' : ''}
        ${game?.status === 'finished' ? `<section class="panel"><h2>🏆 Fim da partida</h2>${button('Revanche', 'rematch', disabled || !mp.isHost())}<h3>Histórico da sala</h3>${Object.values(game.history || {}).map(item => `<p>Vitória ${Number(item.vitoria)} × ${Number(item.lucas)} Lucas</p>`).join('')}</section>` : ''}
        <div class="rounds">${ROUNDS.map((round, index) => `<article class="round"><small>RODADA ${index + 1}</small><strong>${escape(round.title)}</strong><small>${game?.round === index + 1 ? 'Rodada atual' : 'Disponível'}</small></article>`).join('')}</div>`;
    } else if (page === 'criar') {
      html = `<h2>Criar sala</h2><div class="panel"><label for="role">Escolhe o teu jogador</label>
        <select id="role"><option value="vitoria" ${role === 'vitoria' ? 'selected' : ''}>Vitória</option><option value="lucas" ${role === 'lucas' ? 'selected' : ''}>Lucas</option></select>
        <div class="actions">${button(busy ? 'A confirmar sala…' : 'Criar sala online', 'create', disabled)}${button('Voltar', 'home')}</div>
        ${!mp.online ? '<p class="disabled-reason">Ainda bloqueado: consulte o diagnóstico de ligação acima.</p>' : ''}</div>`;
    } else if (page === 'entrar') {
      html = `<h2>Entrar em uma sala</h2><div class="panel"><label for="room">Código da sala</label>
        <p><input id="room" maxlength="6" value="${escape(code)}" autocomplete="off" autocapitalize="characters" spellcheck="false"></p>
        <div class="actions">${button('Entrar online', 'join', disabled)}${button('Voltar', 'home')}</div></div>`;
    } else {
      html = `<div class="eyebrow">TEMPORADA 01 · DESAFIO PARA DOIS</div><h1><span class="pink">VITÓRIA</span> × <span class="blue">LUCAS</span></h1>
        <p>Dez desafios. Dois competidores. Um campeão.</p>${duel()}
        <div class="actions">${button('Criar sala', 'new')}${button('Entrar em uma sala', 'enter')}</div>`;
    }
    app.innerHTML = html + button(VL.storage.getItem('mute') ? 'Ativar som' : 'Silenciar', 'mute') + '<p class="notice" id="feedback" role="status"></p>';
    const feedback = document.querySelector('#feedback');
    feedback.hidden = !message;
    feedback.textContent = message;
    if (selection !== null) {
      const input = app.querySelector('#room');
      input?.focus();
      input?.setSelectionRange(selection, selection);
    }
    const arena = app.querySelector('#arena');
    if (arena && oldArena && mp.room?.game && manager.key === mp.code + ':' + mp.key()) arena.replaceWith(oldArena);
    manager.mount(app.querySelector('#arena'));
  }

  app.addEventListener('input', event => {
    if (event.target.id === 'room') {
      code = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      event.target.value = code;
    }
    if (event.target.id === 'role') role = event.target.value;
  });

  app.addEventListener('click', async event => {
    const target = event.target.closest('button');
    const id = target?.id;
    if (!id || target.disabled || event.target.closest('#arena')) return;
    if (id === 'new' || id === 'enter' || id === 'home') {
      // Só limpar mensagens da ação; nunca apagar o diagnóstico Firebase.
      message = '';
      go({ new: 'criar', enter: 'entrar', home: 'inicio' }[id]);
      return;
    }
    if (busy) return;
    message = '';
    busy = true;
    render();
    try {
      if (id === 'create') await mp.create(role);
      if (id === 'join') await mp.join(code);
      if (id === 'start') await mp.start();
      if (id === 'rematch') await mp.rematch();
      if (id === 'mute') {
        if (VL.storage.getItem('mute')) VL.storage.removeItem('mute');
        else VL.storage.setItem('mute', '1');
      }
      if (id === 'leave') {
        await mp.leave();
        code = '';
        const url = new URL(location.href);
        url.searchParams.delete('sala');
        url.hash = 'inicio';
        history.replaceState(null, '', url);
      }
      if (id === 'share') {
        const url = new URL(location.href);
        url.searchParams.set('sala', mp.code);
        url.hash = 'entrar';
        try { await navigator.clipboard.writeText(url.href); message = 'Link copiado.'; }
        catch (_) { message = 'Copie este link: ' + url.href; }
        if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
          message += ' Atenção: localhost só funciona neste computador. Para outro aparelho, use o IP da rede local com --lan ou uma hospedagem HTTPS.';
        }
      }
    } catch (error) {
      const detail = describeError(error, id === 'start' ? 'start' : 'room');
      message = detail.code + ': ' + detail.technical;
      // Precondição local/cancelamento não significa perda de ligação.
      // Erros reais (por exemplo PERMISSION_DENIED) continuam no diagnóstico.
      if (error.code && !(error.source === 'application' && error.stage === 'start')) {
        mp.connection.fail(error, id === 'start' ? 'start' : 'room');
      }
    } finally { busy = false; render(); }
  });

  document.querySelector('#retry-connection').addEventListener('click', () => {
    message = '';
    mp.init(); // Os erros são preservados/mostrados pela Connection, não ignorados.
  });
  window.addEventListener('hashchange', render);
  window.addEventListener('keydown', event => manager.keydown(event));
  render();
  mp.init();
  setInterval(() => { manager.tick(); mp.settle(); }, 40);
  VL.app = {}; // Não expor credenciais/tokens ou modos de teste no código da aplicação.
})(window.VL);
