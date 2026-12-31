/* Jogo da Velha — modelo puro. Não acede à rede, não altera o objeto recebido.
 * A mesma jogada produz tabuleiro, turno, resultado e placar numa só transição.
 */
(function (VL) {
  'use strict';

  const EMPTY = '-';
  const ROLES = Object.freeze(['vitoria', 'lucas']);
  const SYMBOLS = Object.freeze({ vitoria: 'X', lucas: 'O' });
  const LINES = Object.freeze([
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ].map(line => Object.freeze(line)));
  const MAX_MATCH = 1000000;
  const CELLS = Object.freeze(Array.from({ length: 9 }, (_, index) => 'c' + index));
  const FIELDS = Object.freeze(['schema', 'match', 'starter', 'turn', 'status', 'winner', 'moves', 'lastMove', 'board', 'scores']);
  const other = role => role === 'vitoria' ? 'lucas' : 'vitoria';
  const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

  function hasExactKeys(value, keys) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
  }

  function validBoard(board) {
    return hasExactKeys(board, CELLS) && CELLS.every(cell => [EMPTY, 'X', 'O'].includes(board[cell]));
  }

  function winningLines(board) {
    return LINES.filter(line => board['c' + line[0]] !== EMPTY &&
      line.every(index => board['c' + index] === board['c' + line[0]]));
  }

  function analyzeBoard(board) {
    if (!validBoard(board)) return { winner: 'none', line: [] };
    const winning = winningLines(board);
    if (winning.length) {
      const symbol = board['c' + winning[0][0]];
      // Tabuleiros impossíveis nunca recebem um vencedor inventado.
      if (winning.some(line => board['c' + line[0]] !== symbol)) return { winner: 'none', line: [] };
      return { winner: symbol === 'X' ? 'vitoria' : 'lucas', line: [...winning[0]] };
    }
    return { winner: CELLS.every(cell => board[cell] !== EMPTY) ? 'draw' : 'none', line: [] };
  }

  function emptyBoard() {
    return Object.fromEntries(CELLS.map(cell => [cell, EMPTY]));
  }

  function initialState() {
    return {
      schema: 1, match: 1, starter: 'vitoria', turn: 'vitoria',
      status: 'playing', winner: 'none', moves: 0, lastMove: -1,
      board: emptyBoard(), scores: { vitoria: 0, lucas: 0, draws: 0 }
    };
  }

  // Valida snapshots antes de os usar. Não tenta "corrigir" dados remotos ilegais.
  function validateState(state) {
    if (!hasExactKeys(state, FIELDS) || state.schema !== 1 || !validBoard(state.board) ||
        !hasExactKeys(state.scores, ['vitoria', 'lucas', 'draws'])) return false;
    if (!isInteger(state.match, 1, MAX_MATCH) || !isInteger(state.moves, 0, 9) ||
        !isInteger(state.lastMove, -1, 8)) return false;
    if (state.starter !== (state.match % 2 ? 'vitoria' : 'lucas')) return false;
    if (!['playing', 'finished'].includes(state.status) ||
        !['none', 'vitoria', 'lucas', 'draw'].includes(state.winner) ||
        !['none', ...ROLES].includes(state.turn)) return false;
    if (!Object.values(state.scores).every(score => isInteger(score, 0, MAX_MATCH))) return false;

    const marked = CELLS.filter(cell => state.board[cell] !== EMPTY).length;
    const starterMarks = CELLS.filter(cell => state.board[cell] === SYMBOLS[state.starter]).length;
    const otherMarks = CELLS.filter(cell => state.board[cell] === SYMBOLS[other(state.starter)]).length;
    if (marked !== state.moves || starterMarks !== Math.ceil(state.moves / 2) || otherMarks !== Math.floor(state.moves / 2)) return false;
    const winning = winningLines(state.board);
    if (winning.some(line => state.board['c' + line[0]] !== state.board['c' + winning[0][0]])) return false;
    const result = analyzeBoard(state.board);
    if (result.winner !== state.winner) return false;

    const terminal = result.winner !== 'none';
    if (state.status !== (terminal ? 'finished' : 'playing')) return false;
    const expectedTurn = state.moves % 2 === 0 ? state.starter : other(state.starter);
    if (state.turn !== (terminal ? 'none' : expectedTurn)) return false;
    const playedMatches = state.scores.vitoria + state.scores.lucas + state.scores.draws;
    if (playedMatches !== state.match - (terminal ? 0 : 1)) return false;
    if (terminal && state.scores[result.winner === 'draw' ? 'draws' : result.winner] < 1) return false;

    if (state.moves === 0) return state.lastMove === -1;
    if (state.lastMove < 0) return false;
    const lastRole = other(expectedTurn);
    if (state.board['c' + state.lastMove] !== SYMBOLS[lastRole]) return false;
    if (ROLES.includes(result.winner) && result.winner !== lastRole) return false;
    // Nenhuma jogada depois de uma linha vencedora é aceite.
    const before = { ...state.board, ['c' + state.lastMove]: EMPTY };
    return winningLines(before).length === 0;
  }

  function makeMove(state, role, index, expected) {
    if (!validateState(state) || !ROLES.includes(role) || !isInteger(index, 0, 8) ||
        !expected || expected.match !== state.match || expected.moves !== state.moves ||
        state.status !== 'playing' || state.turn !== role || state.board['c' + index] !== EMPTY) return null;
    const board = { ...state.board, ['c' + index]: SYMBOLS[role] };
    const { winner } = analyzeBoard(board);
    const finished = winner !== 'none';
    const scores = { ...state.scores };
    if (finished) scores[winner === 'draw' ? 'draws' : winner]++;
    const next = {
      ...state, board, scores, moves: state.moves + 1, lastMove: index,
      turn: finished ? 'none' : other(role), status: finished ? 'finished' : 'playing', winner
    };
    return validateState(next) ? next : null;
  }

  function nextMatch(state, expectedMatch) {
    if (!validateState(state) || state.status !== 'finished' ||
        expectedMatch !== state.match || state.match >= MAX_MATCH) return null;
    const starter = other(state.starter);
    return {
      schema: 1, match: state.match + 1, starter, turn: starter,
      status: 'playing', winner: 'none', moves: 0, lastMove: -1,
      board: emptyBoard(), scores: { ...state.scores }
    };
  }

  VL.tic_tac_toe = { EMPTY, ROLES, SYMBOLS, LINES, initialState, analyzeBoard, validateState, makeMove, nextMatch };
})(window.VL);
