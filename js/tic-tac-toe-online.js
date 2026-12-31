/* Serviço do Jogo da Velha: reutiliza a sessão e a sala reais da v4.1.1.
 * Não altera autenticação, presença, transporte, game ou results antigos.
 * O listener de rooms/{code} já existente recebe ticTacToe automaticamente.
 */
(function (VL) {
  'use strict';
  const Model = VL.tic_tac_toe;
  const { applicationError, withTimeout } = VL.firebase;
  const error = (code, message) => applicationError('app/ttt-' + code, message, 'tic-tac-toe');
  const blocked = (code, message) => ({ ready: false, code, message });

  class TicTacToeOnline {
    constructor(mp, notify = () => {}) {
      this.mp = mp;
      this.notify = notify;
      this.pending = false;
      this.action = '';
    }

    state() { return this.mp.room?.ticTacToe || null; }

    availability(action, index) {
      const m = this.mp;
      if (!['start', 'move', 'rematch'].includes(action)) return blocked('unknown-action', 'Ação de jogo desconhecida.');
      if (!m.online || !m.f?.uid) return blocked('offline', 'Sem ligação confirmada. Aguarda a reconexão para continuar.');
      if (!m.code || !m.room) return blocked('room-loading', 'A aguardar os dados da sala.');
      if (!Model.ROLES.includes(m.role) || m.room.players?.[m.role] !== m.f.uid ||
          (m.f.auth && m.f.auth.currentUser?.uid !== m.f.uid)) {
        return blocked('not-player', 'A sessão atual não corresponde a um jogador desta sala.');
      }
      if (this.pending) return blocked('pending', 'A confirmar a ação no Realtime Database…');
      const players = m.room.players || {};
      if (!players.vitoria || !players.lucas) return blocked('missing-player', 'Aguarda a entrada de Vitória e Lucas na mesma sala.');
      if (players.vitoria === players.lucas) return blocked('same-player', 'Os dois lugares precisam de sessões diferentes.');
      if (!m.present('vitoria') || !m.present('lucas')) return blocked('player-offline', 'A partida aguarda os dois jogadores ligados. O tabuleiro e o placar ficam guardados.');

      const current = this.state();
      if (current && !Model.validateState(current)) return blocked('invalid-state', 'O estado do Jogo da Velha é incompatível. Não será sobrescrito.');
      if (action === 'start') {
        if (current) return blocked('already-started', 'Esta sala já tem uma partida de Jogo da Velha. Abre o tabuleiro para continuar.');
        if (!m.isHost()) return blocked('host-only', 'Aguarda o criador da sala iniciar o Jogo da Velha.');
      } else if (action === 'rematch') {
        if (!current) return blocked('not-started', 'Ainda não existe uma partida nesta sala.');
        if (current.status !== 'finished') return blocked('not-finished', 'Conclui a partida atual antes de pedir revanche.');
        if (!m.isHost()) return blocked('host-only', 'Aguarda o criador da sala iniciar a revanche.');
        if (current.match >= 1000000) return blocked('match-limit', 'Esta sala atingiu o limite de partidas. Cria uma sala nova.');
      } else {
        if (!current) return blocked('not-started', 'Aguarda o início da partida.');
        if (current.status !== 'playing') return blocked('finished', 'A partida terminou. O host pode iniciar uma revanche.');
        if (current.turn !== m.role) return blocked('other-turn', 'É a vez de ' + (current.turn === 'vitoria' ? 'Vitória' : 'Lucas') + '.');
        if (index !== undefined && (!Number.isInteger(index) || index < 0 || index > 8)) return blocked('invalid-cell', 'Escolhe uma casa válida do tabuleiro.');
        if (index !== undefined && current.board['c' + index] !== Model.EMPTY) return blocked('occupied', 'Esta casa já está ocupada.');
      }
      return { ready: true, code: 'ready', message: action === 'move' ? 'É a tua vez. Escolhe uma casa vazia.' : action === 'rematch' ? 'Revanche disponível. O placar da sala será preservado.' : 'Os dois jogadores estão ligados. Podes iniciar o duelo.' };
    }

    start() { return this.commit('start'); }
    move(index) { return this.commit('move', index); }
    rematch() { return this.commit('rematch'); }

    sameSession(captured) {
      const m = this.mp;
      return m.online && m.code === captured.code && m.role === captured.role &&
        m.f?.uid === captured.uid && m.room?.players?.[captured.role] === captured.uid &&
        (!m.f?.auth || m.f.auth.currentUser?.uid === captured.uid) &&
        m.present('vitoria') && m.present('lucas');
    }

    async commit(action, index) {
      const availability = this.availability(action, index);
      if (!availability.ready) throw error(availability.code, availability.message);
      // availability('move') sem índice consulta apenas o turno para a interface;
      // uma ação efetiva exige sempre a casa escolhida.
      if (action === 'move' && index === undefined) throw error('invalid-cell', 'Escolhe uma casa válida do tabuleiro.');
      const m = this.mp, f = m.f;
      const captured = { code: m.code, uid: f.uid, role: m.role };
      const state = this.state();
      const expected = state ? { match: state.match, moves: state.moves } : null;
      const path = f.ref(f.db, `rooms/${captured.code}/ticTacToe`);
      this.pending = true;
      this.action = action;
      this.notify();
      try {
        // Leitura prepara a cache da transação. O limite só se aplica à leitura;
        // nunca declaramos uma escrita cancelada só porque a rede demorou.
        const snapshot = await withTimeout(f.get(path), 15000, 'app/ttt-read-timeout',
          'O Realtime Database não confirmou o tabuleiro em 15 segundos.', 'tic-tac-toe');
        if (!this.sameSession(captured)) throw error('session-changed', 'A ligação, a sala ou um dos jogadores mudou antes da ação. Nenhuma nova ação foi enviada.');
        if (action !== 'move' && !m.isHost()) throw error('host-only', 'Só o criador desta sala pode iniciar partidas ou revanches.');

        // Mesma transformação para a leitura e para cada repetição da transação.
        // A versão esperada impede que um clique antigo seja aplicado à nova vez.
        const transform = current => {
          if (!this.sameSession(captured)) return null;
          if (action !== 'move' && !m.isHost()) return null;
          if (action === 'start') return current === null ? Model.initialState() : null;
          if (action === 'move') return Model.makeMove(current, captured.role, index, expected);
          if (!expected || current?.moves !== expected.moves) return null;
          return Model.nextMatch(current, expected.match);
        };
        if (!transform(snapshot.val())) throw error('state-changed', 'O tabuleiro foi atualizado noutro aparelho. Aguarda a atualização antes de agir novamente.');
        const result = await f.runTransaction(path, current => transform(current) || undefined, { applyLocally: false });
        if (!result.committed) throw error('not-committed', 'A ação não foi confirmada porque o tabuleiro mudou. Nenhum ponto foi acrescentado por esta tentativa.');
        // Não escreve em m.room. A interface recebe a atualização pelo listener real.
        return result;
      } finally {
        this.pending = false;
        this.action = '';
        this.notify();
      }
    }
  }

  VL.tic_tac_toe_online = { TicTacToeOnline };
})(window.VL);
