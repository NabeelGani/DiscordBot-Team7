import {
  InteractionResponseFlags,
  InteractionResponseType,
} from 'discord-interactions';

export const command = {
  name: 'chess',
  description: 'Play chess against the computer',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
  options: [
    {
      type: 3,
      name: 'move',
      description: 'Your move, such as e2e4, or resign',
      required: false,
      max_length: 10,
    },
  ],
};

const activeGames = new Map();
const files = 'abcdefgh';
const pieces = {
  K: '♚',
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
  P: '♟',
  k: '♔',
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};
const knightOffsets = [-17, -15, -10, -6, 6, 10, 15, 17];
const kingOffsets = [-9, -8, -7, -1, 1, 7, 8, 9];
const bishopDirections = [-9, -7, 7, 9];
const rookDirections = [-8, -1, 1, 8];
const promotions = ['q', 'r', 'b', 'n'];

function initialState() {
  return {
    board: [
      ...'rnbqkbnr',
      ...'pppppppp',
      ...'        ',
      ...'        ',
      ...'        ',
      ...'        ',
      ...'PPPPPPPP',
      ...'RNBQKBNR',
    ],
    turn: 'w',
    castling: 'KQkq',
    enPassant: null,
  };
}

function colorOf(piece) {
  if (!piece || piece === ' ') return null;
  return piece === piece.toUpperCase() ? 'w' : 'b';
}

function squareIndex(square) {
  const file = files.indexOf(square[0]);
  const rank = Number(square[1]);
  return (8 - rank) * 8 + file;
}

function squareName(index) {
  return `${files[index % 8]}${8 - Math.floor(index / 8)}`;
}

function inside(row, column) {
  return row >= 0 && row < 8 && column >= 0 && column < 8;
}

function cloneState(state) {
  return { ...state, board: [...state.board] };
}

function addMove(moves, from, to, piece, extras = {}) {
  const destinationRow = Math.floor(to / 8);
  const promotes = piece.toLowerCase() === 'p'
    && (destinationRow === 0 || destinationRow === 7);

  if (promotes) {
    for (const promotion of promotions) {
      moves.push({ from, to, promotion, ...extras });
    }
  } else {
    moves.push({ from, to, ...extras });
  }
}

function isSquareAttacked(state, target, byColor) {
  const targetRow = Math.floor(target / 8);
  const targetColumn = target % 8;

  for (let from = 0; from < 64; from++) {
    const piece = state.board[from];
    if (colorOf(piece) !== byColor) continue;

    const row = Math.floor(from / 8);
    const column = from % 8;
    const rowDifference = targetRow - row;
    const columnDifference = targetColumn - column;
    const kind = piece.toLowerCase();

    if (kind === 'p') {
      const direction = byColor === 'w' ? -1 : 1;
      if (rowDifference === direction && Math.abs(columnDifference) === 1) {
        return true;
      }
      continue;
    }

    if (kind === 'n') {
      if (
        knightOffsets.includes(target - from)
        && Math.abs(rowDifference) + Math.abs(columnDifference) === 3
      ) {
        return true;
      }
      continue;
    }

    if (kind === 'k') {
      if (Math.max(Math.abs(rowDifference), Math.abs(columnDifference)) === 1) {
        return true;
      }
      continue;
    }

    const directions = kind === 'b'
      ? bishopDirections
      : kind === 'r'
        ? rookDirections
        : [...bishopDirections, ...rookDirections];

    for (const direction of directions) {
      let square = from + direction;
      while (square >= 0 && square < 64) {
        const nextRow = Math.floor(square / 8);
        const nextColumn = square % 8;
        if (
          Math.abs(nextRow - Math.floor((square - direction) / 8)) > 1
          || Math.abs(nextColumn - ((square - direction) % 8)) > 1
        ) {
          break;
        }
        if (square === target) return true;
        if (state.board[square] !== ' ') break;
        square += direction;
      }
    }
  }

  return false;
}

function kingInCheck(state, color) {
  const king = color === 'w' ? 'K' : 'k';
  const kingSquare = state.board.indexOf(king);
  return kingSquare === -1
    || isSquareAttacked(state, kingSquare, color === 'w' ? 'b' : 'w');
}

function addPawnMoves(state, moves, from, piece, color, row, column) {
  const direction = color === 'w' ? -1 : 1;
  const startRow = color === 'w' ? 6 : 1;
  const nextRow = row + direction;

  if (!inside(nextRow, column)) return;

  const forward = nextRow * 8 + column;
  if (state.board[forward] === ' ') {
    addMove(moves, from, forward, piece);

    const doubleRow = row + 2 * direction;
    const doubleForward = doubleRow * 8 + column;
    if (row === startRow && state.board[doubleForward] === ' ') {
      moves.push({ from, to: doubleForward });
    }
  }

  for (const captureColumn of [column - 1, column + 1]) {
    if (!inside(nextRow, captureColumn)) continue;
    const target = nextRow * 8 + captureColumn;
    if (
      colorOf(state.board[target]) === (color === 'w' ? 'b' : 'w')
      || target === state.enPassant
    ) {
      addMove(moves, from, target, piece, {
        enPassant: target === state.enPassant,
      });
    }
  }
}

function addCastlingMoves(state, moves, from, color) {
  if (kingInCheck(state, color)) return;

  const rights = color === 'w' ? ['K', 'Q'] : ['k', 'q'];
  const home = color === 'w' ? 60 : 4;
  const enemy = color === 'w' ? 'b' : 'w';

  if (
    state.castling.includes(rights[0])
    && state.board[home + 1] === ' '
    && state.board[home + 2] === ' '
    && !isSquareAttacked(state, home + 1, enemy)
    && !isSquareAttacked(state, home + 2, enemy)
  ) {
    moves.push({ from, to: home + 2, castle: 'king' });
  }

  if (
    state.castling.includes(rights[1])
    && state.board[home - 1] === ' '
    && state.board[home - 2] === ' '
    && state.board[home - 3] === ' '
    && !isSquareAttacked(state, home - 1, enemy)
    && !isSquareAttacked(state, home - 2, enemy)
  ) {
    moves.push({ from, to: home - 2, castle: 'queen' });
  }
}

function addJumpMoves(state, moves, from, piece, color, row, column) {
  const kind = piece.toLowerCase();
  const offsets = kind === 'n' ? knightOffsets : kingOffsets;

  for (const offset of offsets) {
    const to = from + offset;
    if (to < 0 || to >= 64) continue;
    const toRow = Math.floor(to / 8);
    const toColumn = to % 8;
    if (Math.abs(toRow - row) > 2 || Math.abs(toColumn - column) > 2) continue;
    const targetColor = colorOf(state.board[to]);
    if (targetColor && targetColor === color) continue;
    if (state.board[to]?.toLowerCase() === 'k') continue;
    moves.push({ from, to });
  }

  if (kind === 'k') addCastlingMoves(state, moves, from, color);
}

function addSlidingMoves(state, moves, from, color, kind) {
  const directions = kind === 'b'
    ? bishopDirections
    : kind === 'r'
      ? rookDirections
      : [...bishopDirections, ...rookDirections];

  for (const direction of directions) {
    let to = from + direction;
    while (to >= 0 && to < 64) {
      const previous = to - direction;
      if (
        Math.abs(Math.floor(to / 8) - Math.floor(previous / 8)) > 1
        || Math.abs((to % 8) - (previous % 8)) > 1
      ) {
        break;
      }
      const targetColor = colorOf(state.board[to]);
      if (targetColor === color) break;
      if (state.board[to]?.toLowerCase() === 'k') break;
      moves.push({ from, to });
      if (targetColor) break;
      to += direction;
    }
  }
}

function pseudoLegalMoves(state, color) {
  const moves = [];

  for (let from = 0; from < 64; from++) {
    const piece = state.board[from];
    if (colorOf(piece) !== color) continue;

    const row = Math.floor(from / 8);
    const column = from % 8;
    const kind = piece.toLowerCase();

    if (kind === 'p') {
      addPawnMoves(state, moves, from, piece, color, row, column);
      continue;
    }

    if (kind === 'n' || kind === 'k') {
      addJumpMoves(state, moves, from, piece, color, row, column);
      continue;
    }

    addSlidingMoves(state, moves, from, color, kind);
  }

  return moves;
}

function applyMove(state, move) {
  const piece = state.board[move.from];
  const color = colorOf(piece);
  const capturedSquare = move.enPassant ? move.to + (color === 'w' ? 8 : -8) : move.to;
  const captured = state.board[capturedSquare];
  state.board[move.from] = ' ';
  if (move.enPassant) state.board[capturedSquare] = ' ';
  state.board[move.to] = move.promotion
    ? color === 'w' ? move.promotion.toUpperCase() : move.promotion
    : piece;

  if (move.castle === 'king') {
    const rookFrom = color === 'w' ? 63 : 7;
    state.board[rookFrom] = ' ';
    state.board[move.to - 1] = color === 'w' ? 'R' : 'r';
  } else if (move.castle === 'queen') {
    const rookFrom = color === 'w' ? 56 : 0;
    state.board[rookFrom] = ' ';
    state.board[move.to + 1] = color === 'w' ? 'R' : 'r';
  }

  if (piece.toLowerCase() === 'k') {
    state.castling = state.castling.replace(color === 'w' ? /[KQ]/g : /[kq]/g, '');
  }
  if (move.from === 63 || capturedSquare === 63) state.castling = state.castling.replace('K', '');
  if (move.from === 56 || capturedSquare === 56) state.castling = state.castling.replace('Q', '');
  if (move.from === 7 || capturedSquare === 7) state.castling = state.castling.replace('k', '');
  if (move.from === 0 || capturedSquare === 0) state.castling = state.castling.replace('q', '');

  state.enPassant = piece.toLowerCase() === 'p' && Math.abs(move.to - move.from) === 16
    ? (move.from + move.to) / 2
    : null;
  state.turn = color === 'w' ? 'b' : 'w';
  return captured !== ' ';
}

function legalMoves(state, color = state.turn) {
  return pseudoLegalMoves(state, color).filter((move) => {
    const next = cloneState(state);
    applyMove(next, move);
    return !kingInCheck(next, color);
  });
}

function invalidMoveReason(state, from, to) {
  const piece = state.board[from];
  if (piece === ' ') return `There is no piece on ${squareName(from)}.`;
  if (colorOf(piece) !== 'w') return 'You can only move your own pieces.';

  const possibleMoves = pseudoLegalMoves(state, 'w').filter((move) =>
    move.from === from && move.to === to
  );
  if (possibleMoves.length) {
    const allMovesLeaveKingInCheck = possibleMoves.every((move) => {
      const next = cloneState(state);
      applyMove(next, move);
      return kingInCheck(next, 'w');
    });
    if (allMovesLeaveKingInCheck) return 'That move would leave your king in check.';
  }

  return 'That piece cannot move there, or its path is blocked.';
}

function chooseCpuMove(moves, state) {
  const captures = moves.filter((move) =>
    state.board[move.to] !== ' ' || move.enPassant
  );
  const pool = captures.length && Math.random() < 0.65 ? captures : moves;
  return pool[Math.floor(Math.random() * pool.length)];
}

function boardText(state) {
  const rows = [];
  const horizontalBorder = () =>
    `  +${Array(8).fill('----').join('+')}+`;

  rows.push(horizontalBorder());
  for (let row = 0; row < 8; row++) {
    const rank = 8 - row;
    const cells = state.board
      .slice(row * 8, row * 8 + 8)
      .map((piece) => pieces[piece] ? ` ${pieces[piece]} \u2009` : ' ·  ');
    rows.push(`${rank} |${cells.join('|')}|`);
    rows.push(horizontalBorder());
  }
  rows.push('     a    b    c    d    e    f    g    h');
  return `\`\`\`\n${rows.join('\n')}\n\`\`\``;
}

function moveText(move) {
  return `${squareName(move.from)}${squareName(move.to)}${move.promotion || ''}`;
}

export function gameMessage(game, heading = '') {
  const state = game.state;
  const moves = legalMoves(state);
  let turnText = state.turn === 'w' ? 'Your turn (White).' : 'Computer is thinking...';

  if (moves.length === 0) {
    if (kingInCheck(state, state.turn)) {
      turnText = state.turn === 'w'
        ? 'Checkmate - the computer wins.'
        : 'Checkmate - you win!';
    } else {
      turnText = 'Draw by stalemate.';
    }
  } else if (kingInCheck(state, state.turn)) {
    turnText = state.turn === 'w' ? 'Your king is in check.' : 'Computer is in check.';
  }

  const lastMove = game.lastMove ? `Last move: **${game.lastMove}**\n` : '';
  return [
    heading,
    boardText(state),
    lastMove + turnText,
    moves.length > 0
      ? 'Move with `/chess move:e2e4` (from-square + to-square). Add `q`, `r`, `b`, or `n` to promote; use `resign` to forfeit.'
      : '',
  ].filter(Boolean).join('\n');
}

function reply(content, ephemeral = false) {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      ...(ephemeral ? { flags: InteractionResponseFlags.EPHEMERAL } : {}),
      content,
    },
  };
}

function userIdFrom(req) {
  return req.body.member?.user?.id || req.body.user?.id;
}

export function handleCommand(req) {
  const userId = userIdFrom(req);
  if (!userId) return reply('I could not identify your Discord account.', true);

  const moveInput = req.body.data.options?.find((option) => option.name === 'move')?.value;
  if (!moveInput) {
    const game = { state: initialState(), lastMove: null };
    activeGames.set(userId, game);
    return reply(gameMessage(game, `<@${userId}> vs. Computer - new game started.`));
  }

  const game = activeGames.get(userId);
  if (!game) {
    return reply('Start a game first with `/chess` (leave the move field blank).', true);
  }

  if (moveInput.trim().toLowerCase() === 'resign') {
    activeGames.delete(userId);
    return reply(`<@${userId}> resigned. Run \`/chess\` to start another game.`);
  }

  const parsed = moveInput.trim().toLowerCase().match(/^([a-h][1-8])[- ]?([a-h][1-8])([qrbn])?$/);
  if (!parsed) {
    return reply('Invalid move format. Use `e2e4` or `e7e8q` for a promotion.', true);
  }

  if (game.state.turn !== 'w') {
    return reply('It is not your turn yet.', true);
  }

  const from = squareIndex(parsed[1]);
  const to = squareIndex(parsed[2]);
  const candidateMoves = legalMoves(game.state).filter((move) =>
    move.from === from && move.to === to
  );
  const playerMove = candidateMoves.find((move) =>
    move.promotion === (parsed[3] || 'q')
  ) || candidateMoves.find((move) => !move.promotion);

  if (!playerMove) {
    return reply(invalidMoveReason(game.state, from, to), true);
  }

  applyMove(game.state, playerMove);
  game.lastMove = `You: ${moveText(playerMove)}`;
  let nextMoves = legalMoves(game.state);
  if (nextMoves.length === 0) {
    activeGames.delete(userId);
    return reply(gameMessage(game));
  }

  const cpuMove = chooseCpuMove(nextMoves, game.state);
  applyMove(game.state, cpuMove);
  game.lastMove += ` | Computer: ${moveText(cpuMove)}`;

  nextMoves = legalMoves(game.state);
  if (nextMoves.length === 0) activeGames.delete(userId);

  return reply(gameMessage(game));
}
