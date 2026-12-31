/* Gestor central de ecrãs da v4.1.1 — Menu de Minijogos.
 * Auth, sala e presença continuam a cargo do Multiplayer original.
 * O Jogo da Velha usa o mesmo listener da sala e o seu próprio serviço.
 */
(function (VL) {
  'use strict';
  const { Multiplayer } = VL.multiplayer;
  const { TicTacToeOnline } = VL.tic_tac_toe_online;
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
  let mp;
  let game;
  const notify = error => {
    if (error) {
      message = typeof error === 'string' ? error : error.message;
      isError = true;
    }
    if (mp && game) render();
  };
  mp = new Multiplayer(notify);
  game = new TicTacToeOnline(mp, notify);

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
      roomView = page === 'velha' ? 'velha' : 'menu';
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
      roomView = 'menu';
    }
    const current = game.state();
    if (mp.code && current && VL.tic_tac_toe.validateState(current) && current.match > observedMatch) {
      observedMatch = current.match;
      roomView = 'velha';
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
    const page = location.hash.slice(1) || (code ? 'entrar' : 'inicio');
    const occupied = busy || game.pending;
    app.classList.toggle('in-room', !!mp.code);
    const html = mp.code
      ? (roomView === 'velha' ? View.board(mp, game, occupied) : View.menu(mp, game, occupied))
      : entryScreen(page);
    app.innerHTML = html + '<p class="notice action-feedback" id="feedback" role="status" tabindex="-1" hidden></p>';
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
    const pages = { new: 'criar', enter: 'entrar', home: 'inicio', 'open-velha': 'velha', 'back-menu': 'menu' };
    if (pages[id]) { navigate(pages[id]); return; }
    if (busy || game.pending) return;
    const isGameAction = id === 'ttt-start' || id === 'ttt-rematch' || target.hasAttribute('data-cell');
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
      const detail = describeError(error, isGameAction ? 'tic-tac-toe' : 'room');
      isError = true;
      message = detail.code + ': ' + detail.technical;
      if (isGameAction && /permission.?denied/i.test(detail.code + ' ' + detail.technical)) {
        message += ' Confirma que publicaste o database.rules.json desta versão, incluindo rooms/$code/ticTacToe. Se já publicaste, verifica o turno e a presença dos dois jogadores.';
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
  document.querySelector('#retry-connection').addEventListener('click', () => {
    message = '';
    isError = false;
    mp.init();
  });
  window.addEventListener('hashchange', () => {
    if (mp.code) roomView = location.hash === '#velha' ? 'velha' : 'menu';
    render();
  });
  render();
  mp.init();
  // Os dez módulos antigos ficam preservados, mas não são iniciados por este menu.
  // Não existe loop de rondas/settle concorrente com o novo jogo por turnos.
  VL.app = {};
})(window.VL);
