/* Gestor central de ecrãs da v4.1.1 — Menu de Minijogos.
 * Auth, sala e presença continuam a cargo do Multiplayer original.
 * O Jogo da Velha usa o mesmo listener da sala e o seu próprio serviço.
 */
(function (VL) {
  'use strict';
  const { Multiplayer } = VL.multiplayer;
  const { TicTacToeOnline } = VL.tic_tac_toe_online;
  const { RaceOnline } = VL.race_online;
  const { RaceView } = VL.race_view;
  const { describeError } = VL.firebase;
  const View = VL.minigames_view;
  const escape = View.escape;
  const app = document.querySelector('#app');
  const status = document.querySelector('.status');
  const panel = document.querySelector('#connection-panel');
  const params = new URLSearchParams(location.search);
  let code = (params.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  let role = 'vitoria';
  let message = '';
  let isError = false;
  let busy = false;
  let focusTitle = false;
  let roomView = 'menu';
  let observedCode = null;
  let observedMatch = 0;
  let observedRaceMatch = 0;
  let raceScrollPending = false;
  let mp;
  let game;
  let race;
  let raceScreen;
  const notify = error => {
    if (error) {
      message = typeof error === 'string' ? error : error.message;
      isError = true;
    }
    if (mp && game && race && raceScreen) render();
  };
  mp = new Multiplayer(notify);
  game = new TicTacToeOnline(mp, notify);
  race = new RaceOnline(mp, notify);
  raceScreen = new RaceView(mp, race);

  function roomAddress(page) {
    const url = new URL(location.href);
    if (mp.code) url.searchParams.set('sala', mp.code);
    else url.searchParams.delete('sala');
    url.hash = page;
    history.replaceState(null, '', url);
  }

  function navigate(page) {
    message = '';
    isError = false;
    focusTitle = true;
    if (mp.code) {
      roomView = ['velha', 'corrida'].includes(page) ? page : 'menu';
      if (page === 'corrida') raceScrollPending = true;
      roomAddress(roomView);
    } else {
      location.hash = page;
    }
    render();
  }

  // Uma nova partida confirmada abre o tabuleiro nos dois aparelhos.
  // Voltar ao menu é uma escolha local: não limpa nem altera o jogo remoto.
  function synchronizeScreen() {
    if (observedCode !== mp.code) {
      observedCode = mp.code;
      observedMatch = 0;
      observedRaceMatch = 0;
      roomView = 'menu';
    }
    const current = game.state();
    if (mp.code && current && VL.tic_tac_toe.validateState(current) && current.match > observedMatch) {
      observedMatch = current.match;
      roomView = 'velha';
      roomAddress(roomView);
    }
    const currentRace = race.state();
    if (mp.code && currentRace && VL.race.validState(currentRace) && currentRace.match > observedRaceMatch) {
      observedRaceMatch = currentRace.match;
      roomView = 'corrida';
      raceScrollPending = true;
      roomAddress(roomView);
    }
  }

  // Mantido o diagnóstico de ligação real da v4.1.1 em todos os ecrãs.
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

  function entryScreen(page) {
    const disabled = busy || !mp.online;
    if (page === 'criar') {
      return `<section class="entry-screen"><span class="eyebrow">O DUELO COMEÇA CONTIGO</span><h1 id="screen-title" tabindex="-1">Criar sala</h1>
        <div class="panel"><label for="role">Escolhe o teu jogador</label>
        <select id="role"${busy ? ' disabled' : ''}><option value="vitoria"${role === 'vitoria' ? ' selected' : ''}>Vitória · X</option><option value="lucas"${role === 'lucas' ? ' selected' : ''}>Lucas · O</option></select>
        <p>Quem criar a sala será o host. O outro jogador entra pelo código ou link.</p>
        <div class="actions"><button class="primary" id="create" aria-describedby="entry-reason"${disabled ? ' disabled' : ''}>${busy ? 'A confirmar sala…' : 'Criar sala online'}</button><button class="secondary" id="home"${busy ? ' disabled' : ''}>Voltar</button></div>
        <p id="entry-reason" class="disabled-reason">${!mp.online ? 'Aguarda a ligação real. Consulta o diagnóstico acima.' : 'O código da sala será gerado e confirmado no Firebase.'}</p></div></section>`;
    }
    if (page === 'entrar') {
      return `<section class="entry-screen"><span class="eyebrow">O TEU RIVAL ESTÁ À ESPERA</span><h1 id="screen-title" tabindex="-1">Entrar em uma sala</h1>
        <div class="panel"><label for="room">Código da sala</label><p>Introduz o código de seis caracteres partilhado pelo host.</p>
        <input id="room" maxlength="6" value="${escape(code)}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="entry-reason"${busy ? ' disabled' : ''}>
        <div class="actions"><button class="primary" id="join"${disabled ? ' disabled' : ''}>${busy ? 'A entrar…' : 'Entrar online'}</button><button class="secondary" id="home"${busy ? ' disabled' : ''}>Voltar</button></div>
        <p id="entry-reason" class="disabled-reason">${!mp.online ? 'Aguarda a ligação real. Consulta o diagnóstico acima.' : 'Vais ocupar o lugar livre nesta sala.'}</p></div></section>`;
    }
    return View.home();
  }

  function render() {
    renderConnection();
    synchronizeScreen();
    const active = document.activeElement;
    const focusId = active && app.contains(active) ? active.id : '';
    const selection = active?.id === 'room' ? active.selectionStart : null;
    const oldRaceArena = app.querySelector('#race-arena');
    const page = location.hash.slice(1) || (code ? 'entrar' : 'inicio');
    const occupied = busy || game.pending || race.pending;
    app.classList.toggle('in-room', !!mp.code);
    const html = mp.code
      ? (roomView === 'corrida' ? VL.race_view.markup(mp, occupied) : roomView === 'velha' ? View.board(mp, game, occupied) : View.menu(mp, game, occupied, race.state()))
      : entryScreen(page);
    app.innerHTML = html + '<p class="notice action-feedback" id="feedback" role="status" tabindex="-1" hidden></p>';
    // Mantém o canvas/controlos montados entre snapshots; não reinicia a pista
    // a cada atualização de input, presença ou tick recebido do Firebase.
    const nextRaceArena = app.querySelector('#race-arena');
    if (nextRaceArena && oldRaceArena && oldRaceArena.dataset.code === mp.code) nextRaceArena.replaceWith(oldRaceArena);
    raceScreen.mount(app.querySelector('#race-arena'), occupied);
    if (raceScrollPending && roomView === 'corrida' && mp.code) {
      raceScrollPending = false;
      const target = ['finished', 'aborted'].includes(race.state()?.status) ? '#race-results' : '.race-hud';
      app.querySelector(target)?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    }
    const feedback = document.querySelector('#feedback');
    feedback.hidden = !message;
    feedback.setAttribute('role', isError ? 'alert' : 'status');
    feedback.classList.toggle('is-error', isError);
    feedback.textContent = message;
    if (focusTitle) {
      focusTitle = false;
      document.querySelector('#screen-title')?.focus({ preventScroll: true });
    } else if (focusId) {
      const replacement = document.getElementById(focusId);
      if (replacement && !replacement.disabled) {
        replacement.focus({ preventScroll: true });
        if (selection !== null) replacement.setSelectionRange(selection, selection);
      } else if (focusId.startsWith('ttt-cell-')) {
        (app.querySelector('.ttt-cell:not(:disabled)') || app.querySelector('#turn-status'))?.focus({ preventScroll: true });
      }
    }
  }

  app.addEventListener('input', event => {
    if (event.target.id === 'room') {
      code = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      event.target.value = code;
    }
    if (event.target.id === 'role') role = event.target.value;
  });
  app.addEventListener('change', event => {
    if (event.target.id === 'role') role = event.target.value;
  });

  app.addEventListener('click', async event => {
    const target = event.target.closest('button');
    const id = target?.id;
    if (!id || target.disabled) return;
    const pages = { new: 'criar', enter: 'entrar', home: 'inicio', 'open-velha': 'velha', 'open-corrida': 'corrida', 'back-menu': 'menu' };
    if (pages[id]) { navigate(pages[id]); return; }
    if (busy || game.pending || race.pending) return;
    const isRaceAction = /^race-(start|rematch|left|right|turbo|attack|shield|retry)$/.test(id);
    const isGameAction = isRaceAction || id === 'ttt-start' || id === 'ttt-rematch' || target.hasAttribute('data-cell');
    if (!isGameAction && !['create', 'join', 'share', 'leave'].includes(id)) return;
    message = '';
    isError = false;
    busy = true;
    render();
    try {
      if (id === 'create') {
        await mp.create(role);
        code = mp.code;
        roomAddress(roomView);
        focusTitle = true;
      }
      if (id === 'join') {
        await mp.join(code);
        code = mp.code;
        roomAddress(roomView);
        focusTitle = true;
      }
      if (id === 'ttt-start') await game.start();
      if (id === 'ttt-rematch') await game.rematch();
      if (target.hasAttribute('data-cell')) await game.move(Number(target.dataset.cell));
      if (id === 'race-start') await race.start();
      if (id === 'race-rematch') await race.rematch();
      if (['race-left', 'race-right', 'race-turbo', 'race-attack', 'race-shield'].includes(id)) await race.command(id.slice(5));
      if (id === 'race-retry') {
        race.clearError();
        await race.poll({ visible: !document.hidden });
      }
      if (id === 'leave') {
        await mp.leave();
        code = '';
        roomAddress('inicio');
        focusTitle = true;
      }
      if (id === 'share') {
        const url = new URL(location.href);
        url.searchParams.set('sala', mp.code);
        url.hash = 'entrar';
        try { await navigator.clipboard.writeText(url.href); message = 'Link copiado. Envia-o ao outro jogador.'; }
        catch (_) { message = 'Copia este link: ' + url.href; }
        if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
          message += ' localhost só funciona neste computador. Para outro aparelho, abre o jogo pelo IP da rede local com --lan ou por HTTPS.';
        }
      }
    } catch (error) {
      const detail = describeError(error, isRaceAction ? 'race' : isGameAction ? 'tic-tac-toe' : 'room');
      isError = true;
      message = detail.code + ': ' + detail.technical;
      if (isGameAction && /permission.?denied/i.test(detail.code + ' ' + detail.technical)) {
        message += isRaceAction
          ? ' Confirma que publicaste as regras desta versão, incluindo rooms/$code/race. Se já publicaste, verifica a presença dos dois jogadores e o estado da corrida.'
          : ' Confirma que publicaste o database.rules.json desta versão, incluindo rooms/$code/ticTacToe. Se já publicaste, verifica o turno e a presença dos dois jogadores.';
      }
      // Uma recusa de jogada não invalida a sessão Firebase já confirmada.
      // Os erros do transporte/presença continuam a ser tratados pela Connection.
      if (!isGameAction && error.code && error.source !== 'application') mp.connection.fail(error, 'room');
    } finally {
      busy = false;
      render();
      if (isError) document.querySelector('#feedback')?.focus({ preventScroll: false });
    }
  });

  // Botões nativos suportam toque, clique, Enter e Espaço. Enter também envia o código.
  app.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.id === 'room') {
      event.preventDefault();
      app.querySelector('#join')?.click();
    }
  });
  window.addEventListener('keydown', event => {
    if (!mp.code || roomView !== 'corrida' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, select, textarea, [contenteditable="true"]')) return;
    const keys = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'turbo', KeyQ: 'attack', KeyE: 'shield' };
    const action = keys[event.code];
    if (!action) return;
    // Espaço num botão mantém a ativação nativa desse botão.
    if (event.code === 'Space' && event.target.closest?.('button')) return;
    event.preventDefault();
    app.querySelector('#race-' + action)?.click();
  });
  document.querySelector('#retry-connection').addEventListener('click', () => {
    message = '';
    isError = false;
    mp.init();
  });
  window.addEventListener('hashchange', () => {
    if (mp.code) roomView = ['#velha', '#corrida'].includes(location.hash) ? location.hash.slice(1) : 'menu';
    render();
  });
  render();
  mp.init();
  // O serviço continua a ouvir comandos mesmo quando o host volta ao menu.
  // Apenas a aba condutora escreve física; o renderer nunca substitui o servidor.
  const pollRace = () => { Promise.resolve(race.poll({ visible: !document.hidden })).catch(notify); };
  let racePoll = setInterval(pollRace, 200);
  document.addEventListener('visibilitychange', () => { Promise.resolve(race.poll({ visible: !document.hidden })).catch(notify); });
  window.addEventListener('pagehide', () => { clearInterval(racePoll); raceScreen.destroy(); });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    clearInterval(racePoll);
    racePoll = setInterval(pollRace, 200);
    render();
    pollRace(); // O serviço trata uma lacuna longa como interrupção, sem avançar artificialmente.
  });
  // Os dez módulos antigos ficam preservados, mas não são iniciados por este menu.
  // Não existe loop de rondas/settle concorrente com o novo jogo por turnos.
  VL.app = {};
})(window.VL);
