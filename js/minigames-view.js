/* Apresentação do menu e do Jogo da Velha. Não escreve no Firebase.
 * O gestor central fornece a sala recebida pelo listener real e as permissões.
 */
(function (VL) {
  'use strict';
  const Model = VL.tic_tac_toe;
  const names = { vitoria: 'Vitória', lucas: 'Lucas' };
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const disabled = value => value ? ' disabled' : '';

  // Ícones vetoriais locais: nenhum recurso externo é necessário para o menu.
  const icons = {
    velha: '<svg viewBox="0 0 160 120" fill="none" aria-hidden="true"><path class="art-grid" d="M58 20v80M102 20v80M20 42h120M20 78h120"/><path class="art-x" d="m28 23 18 18m0-18L28 41m42 9 20 20m0-20L70 70"/><circle class="art-o" cx="122" cy="60" r="12"/><circle class="art-o" cx="80" cy="96" r="10"/></svg>',
    corrida: '<svg viewBox="0 0 160 120" fill="none" aria-hidden="true"><path class="art-grid" d="m42 105 20-90m56 90-20-90M80 20v14m0 16v15m0 17v16"/><path class="art-o" d="M22 55V14h31v26H22m0-18h10m10 0h10M32 14v26m10-26v26"/><rect class="art-x" x="64" y="68" width="32" height="40" rx="9"/><path class="art-x" d="M65 80h30m-30 17h30"/></svg>',
    terror: '<svg viewBox="0 0 160 120" fill="none" aria-hidden="true"><path class="art-o" d="M48 101V53a32 32 0 0 1 64 0v48l-16-12-16 12-16-12-16 12Z"/><ellipse class="art-x" cx="69" cy="58" rx="3" ry="7"/><ellipse class="art-x" cx="91" cy="58" rx="3" ry="7"/><path class="art-grid" d="m24 30 4 8 8 4-8 4-4 8-4-8-8-4 8-4 4-8Zm110 35v16m-8-8h16"/></svg>',
    maquiagem: '<svg viewBox="0 0 160 120" fill="none" aria-hidden="true"><circle class="art-o" cx="95" cy="44" r="30"/><path class="art-o" d="M95 75v25m-19 5h38"/><path class="art-grid" d="m82 36 14-14m-4 33 16-16"/><path class="art-x" d="M35 62V36l15-9v35M30 62h25v44H30V62Zm0 12h25"/></svg>'
  };

  function roomHeader(mp, busy) {
    return `<div class="room-toolbar"><div><span class="eyebrow">SALA MULTIPLAYER</span>
      <div class="room-identity"><strong class="room-code">${escape(mp.code)}</strong><span class="role-badge">${mp.isHost() ? 'HOST' : 'CONVIDADO'}</span></div></div>
      <div class="room-actions"><button class="secondary compact" id="share"${disabled(busy)}>Copiar link</button>
      <button class="secondary compact" id="leave"${disabled(busy || !mp.online)}>Sair da sala</button></div></div>`;
  }

  function scoreboard(mp, game) {
    const valid = game && Model.validateState(game);
    const score = player => !game ? 0 : valid ? game.scores[player] : '—';
    return `<section class="room-scoreboard" aria-label="Placar da sala — Jogo da Velha">
      ${['vitoria', 'lucas'].map((player, index) => `${index ? `<div class="score-middle"><strong>VS</strong><span>${!game ? 0 : valid ? game.scores.draws : '—'} empates</span></div>` : ''}
      <article class="score-player ${player}"><span class="player-symbol" aria-hidden="true">${Model.SYMBOLS[player]}</span>
      <div class="player-info"><strong>${names[player]}${mp.role === player ? ' <span class="you-label">TU</span>' : ''}</strong>
      <span class="presence ${mp.present(player) ? 'is-online' : ''}"><i aria-hidden="true"></i>${mp.present(player) ? 'Ligado' : mp.online ? 'À espera de ligação' : 'Ligação não confirmada'}</span></div>
      <span class="player-score" aria-label="${names[player]}: ${score(player)} vitórias">${score(player)}</span></article>`).join('')}
      <p class="score-caption">Placar do Jogo da Velha nesta sala · 1 ponto por vitória</p></section>`;
  }

  function cards(game, raceState) {
    const items = [
      ['velha', '01', 'Jogo da Velha', 'Cada jogada conta. Fecha uma linha antes do teu rival.', false],
      ['corrida', '02', 'Corrida', 'Três faixas, turbo e um item. Acelera até à meta dos 100.', false],
      ['terror', '03', 'Terror', 'Um novo desafio aguarda nas sombras.', true],
      ['maquiagem', '04', 'Maquiagem', 'Prepara-te para uma disputa cheia de estilo.', true]
    ];
    return `<div class="minigame-grid">${items.map(([key, number, title, text, soon]) => `
      <article class="minigame-card card-${key}${soon ? ' is-soon' : ''}" aria-labelledby="title-${key}">
        <div class="card-top"><span class="game-number">MINIJOGO ${number}</span><span class="availability-badge ${soon ? 'soon' : 'live'}">${soon ? 'Em breve' : 'Disponível'}</span></div>
        <div class="card-art">${icons[key]}</div><h3 id="title-${key}">${title}</h3><p>${text}</p>
        ${key === 'corrida' && raceState ? `<p class="card-race-score">${VL.race?.validState(raceState) ? `Vitórias na pista · Vitória ${raceState.scores.vitoria} × ${raceState.scores.lucas} Lucas` : 'Estado da corrida a verificar. Abre a pista para ver o diagnóstico.'}</p>` : ''}
        ${soon ? `<button class="secondary soon-button" disabled aria-label="${title} — Em breve">Em breve <span aria-hidden="true">⌁</span></button>` : `<button class="primary" id="open-${key}">${key === 'corrida' ? (raceState ? 'Voltar à pista' : 'Entrar na pista') : (game ? 'Voltar ao tabuleiro' : 'Abrir tabuleiro')} <span aria-hidden="true">↗</span></button>`}
      </article>`).join('')}</div>`;
  }

  function menu(mp, service, busy, raceState = null) {
    const game = service.state();
    return `${roomHeader(mp, busy)}<section class="menu-heading"><div><div class="eyebrow">ESCOLHE O TEU PRÓXIMO DESAFIO</div>
      <h1 id="screen-title" tabindex="-1">Menu de <span class="pink">Minijogos</span></h1><p>A mesma sala. Novas formas de competir.</p></div>
      <span class="menu-count">2 disponíveis <span>·</span> 2 em breve</span></section>
      ${scoreboard(mp, game)}${!mp.online ? '<p class="room-warning" role="status">Sem ligação confirmada. O tabuleiro e o placar exibidos podem estar desatualizados; as jogadas estão bloqueadas.</p>' : ''}
      ${cards(game, raceState)}<p class="menu-footnote">Partilha o link da sala para reunir os dois jogadores. O criador da sala inicia as partidas e as revanches.</p>`;
  }

  function board(mp, service, busy) {
    const game = service.state();
    const valid = !game || Model.validateState(game);
    const finished = valid && game?.status === 'finished';
    const action = !game ? 'start' : finished ? 'rematch' : 'move';
    const availability = service.availability(action);
    const canMove = !busy && availability.ready && action === 'move';
    const win = game && valid ? Model.analyzeBoard(game.board) : { line: [] };
    const ownTurn = valid && game?.status === 'playing' && game.turn === mp.role;
    let title = 'Prontos para o duelo?';
    let detail = 'Vitória joga com X. Lucas joga com O. Vitória começa a primeira partida.';
    if (!valid) {
      title = 'Tabuleiro incompatível';
      detail = 'Os dados recebidos não passam na validação do jogo. Não serão alterados automaticamente.';
    } else if (finished) {
      title = game.winner === 'draw' ? 'Deu empate!' : names[game.winner] + ' venceu!';
      detail = game.winner === 'draw' ? 'Ninguém pontua. O empate fica registado no placar da sala.' : 'Mais 1 ponto no placar de ' + names[game.winner] + '.';
    } else if (game) {
      title = ownTurn ? 'É a tua vez!' : 'Vez de ' + names[game.turn];
      detail = ownTurn ? `Joga com ${Model.SYMBOLS[mp.role]}. Escolhe uma casa vazia.` : `${names[game.turn]} está a jogar com ${Model.SYMBOLS[game.turn]}. Aguarda a próxima jogada.`;
    }
    if (!mp.online) {
      title = 'À espera de ligação';
      detail = 'O estado abaixo é o último recebido. As jogadas retomam quando a ligação e as duas presenças forem confirmadas.';
    } else if (service.pending) {
      title = 'A confirmar no Firebase…';
      detail = 'Aguarda a confirmação da ação. O tabuleiro será atualizado pelo servidor.';
    } else if (valid && game && !finished && (!mp.present('vitoria') || !mp.present('lucas'))) {
      title = 'À espera do outro jogador';
      detail = 'O tabuleiro e o turno estão guardados. A partida continua quando ambos estiverem ligados.';
    }
    const stateClass = !mp.online ? 'paused' : finished ? 'finished' : ownTurn ? 'your-turn' : '';
    const cells = Array.from({ length: 9 }, (_, index) => {
      const symbol = valid && game ? game.board['c' + index] : Model.EMPTY;
      const marked = symbol !== Model.EMPTY;
      const available = canMove && !marked;
      const label = `Linha ${Math.floor(index / 3) + 1}, coluna ${index % 3 + 1}: ${marked ? symbol : 'vazia'}`;
      return `<button id="ttt-cell-${index}" class="ttt-cell ${symbol === 'X' ? 'symbol-x' : symbol === 'O' ? 'symbol-o' : 'empty'}${win.line.includes(index) ? ' winning' : ''}" data-cell="${index}" aria-label="${label}"${disabled(!available)}>${marked ? symbol : '<span aria-hidden="true">·</span>'}</button>`;
    }).join('');
    return `${roomHeader(mp, busy)}<div class="game-heading"><button class="secondary compact" id="back-menu">← Menu de minijogos</button>
      <span class="eyebrow">${valid && game ? 'PARTIDA ' + game.match : 'DUELO EM TEMPO REAL'}</span></div>
      <h1 class="game-title" id="screen-title" tabindex="-1">Jogo da <span class="blue">Velha</span></h1>${scoreboard(mp, game)}
      <section class="ttt-panel"><div class="turn-banner ${stateClass}" role="status" aria-live="polite" aria-atomic="true" id="turn-status" tabindex="-1"><h2>${escape(title)}</h2><p>${escape(detail)}</p></div>
      <div class="ttt-board" role="group" aria-label="Tabuleiro do Jogo da Velha, três linhas e três colunas">${cells}</div>
      <p class="board-help">Toca ou clica numa casa. No teclado, usa Tab e Enter ou Espaço.</p>
      ${!game ? `<button class="primary ttt-main-action" id="ttt-start" aria-describedby="ttt-action-reason"${disabled(busy || !availability.ready)}>${service.pending ? 'A iniciar…' : mp.isHost() ? 'Iniciar Jogo da Velha' : 'Aguardar o host'}</button>` : ''}
      ${finished ? `<button class="primary ttt-main-action" id="ttt-rematch" aria-describedby="ttt-action-reason"${disabled(busy || !availability.ready)}>${service.pending ? 'A confirmar…' : mp.isHost() ? 'Revanche' : 'Aguardar revanche do host'}</button>
        <p class="rematch-hint">Na próxima partida começa ${game.starter === 'vitoria' ? 'Lucas (O)' : 'Vitória (X)'}. O placar continua.</p>` : ''}
      <p id="ttt-action-reason" class="disabled-reason" data-code="${escape(availability.code)}">${escape(busy && !service.pending ? 'A concluir a operação anterior…' : availability.message)}</p>
      </section><p class="menu-footnote">Três símbolos numa linha, coluna ou diagonal vencem. Voltar ao menu mantém a partida nesta sala.</p>`;
  }

  function home() {
    return `<section class="home-hero"><span class="eyebrow">DOIS JOGADORES · UMA RIVALIDADE</span>
      <h1 id="screen-title" tabindex="-1"><span class="pink">VITÓRIA</span><span class="hero-x">×</span><span class="blue">LUCAS</span></h1>
      <p>A tua próxima vitória começa aqui.<br>Cria uma sala, chama o teu rival e escolhe o desafio.</p>
      <div class="actions home-actions"><button class="primary" id="new">Criar sala <span aria-hidden="true">↗</span></button><button class="secondary" id="enter">Entrar em uma sala</button></div>
      <div class="home-game"><div class="home-game-art">${icons.velha}</div><div><span class="availability-badge live">Já disponível</span><h2>Jogo da Velha</h2><p>Turnos alternados. Placar da sala. Revanche.</p></div></div>
      <p class="home-race-announcement">🏁 Corrida também disponível · três faixas, turbo e itens</p>
      <p class="home-soon">A seguir <span>Terror</span><span>Maquiagem</span></p></section>`;
  }

  VL.minigames_view = { escape, menu, board, home, roomHeader };
})(window.VL);
