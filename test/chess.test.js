import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { command, gameMessage, handleCommand } from '../commands/chess.js';

function commandRequest(move, userId = 'chess-test-user') {
  return {
    body: {
      member: { user: { id: userId } },
      data: {
        options: move ? [{ name: 'move', value: move }] : [],
      },
    },
  };
}

function gameMessageFor(pieces, turn) {
  const board = Array(64).fill(' ');
  for (const [square, piece] of Object.entries(pieces)) {
    const file = square.charCodeAt(0) - 'a'.charCodeAt(0);
    const rank = Number(square[1]);
    board[(8 - rank) * 8 + file] = piece;
  }

  return gameMessage({
    state: { board, turn, castling: '', enPassant: null },
    lastMove: null,
  });
}

test('chess is registered and starts a board against the computer', () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'chess'));
  assert.equal(command.name, 'chess');

  const response = handleCommand(commandRequest());

  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(response.data.content, /new game started/);
  assert.match(response.data.content, /♖ \u2009\| ♘ \u2009\| ♗ \u2009\| ♕ \u2009\| ♔ \u2009\| ♗ \u2009\| ♘ \u2009\| ♖/);
  assert.match(response.data.content, /6 \| ·  \| ·  \| ·  \| ·  \| ·  \| ·  \| ·  \| ·  \|/);
  assert.match(response.data.content, /1 \| ♜ \u2009\| ♞ \u2009\| ♝ \u2009\| ♛ \u2009\| ♚ \u2009\| ♝ \u2009\| ♞ \u2009\| ♜ \u2009\|/);
  assert.match(response.data.content, /     a    b    c    d    e    f    g    h/);
  assert.match(response.data.content, /\/chess move:e2e4/);
});

test('chess rejects illegal moves without advancing the game', () => {
  const userId = 'chess-illegal-move-user';
  handleCommand(commandRequest(undefined, userId));

  const illegalMove = handleCommand(commandRequest('e2e5', userId));
  assert.equal(illegalMove.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(illegalMove.data.content, /cannot move there, or its path is blocked/);
  assert.doesNotMatch(illegalMove.data.content, /```|Your turn/);

  const emptySquareMove = handleCommand(commandRequest('e3e4', userId));
  assert.match(emptySquareMove.data.content, /There is no piece on e3/);
  assert.doesNotMatch(emptySquareMove.data.content, /```/);

  const malformedMove = handleCommand(commandRequest('bad', userId));
  assert.match(malformedMove.data.content, /Invalid move format/);
  assert.doesNotMatch(malformedMove.data.content, /```/);

  const legalMove = handleCommand(commandRequest('e2e4', userId));
  assert.equal(legalMove.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(legalMove.data.content, /Last move: \*\*You: e2e4 \| Computer: [a-h][1-8][a-h][1-8]/);
});

test('chess requires an identifiable user and an active game for moves', () => {
  const unidentified = handleCommand({ body: { data: { options: [] } } });
  assert.equal(unidentified.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(unidentified.data.content, /could not identify your Discord account/);

  const userId = 'chess-no-active-game-user';
  const moveWithoutGame = handleCommand(commandRequest('e2e4', userId));
  assert.equal(moveWithoutGame.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(moveWithoutGame.data.content, /Start a game first/);
});

test('chess rejects moves made with the opponent pieces and clears resigned games', () => {
  const userId = 'chess-resign-user';
  handleCommand(commandRequest(undefined, userId));

  const opponentMove = handleCommand(commandRequest('e7e5', userId));
  assert.equal(opponentMove.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(opponentMove.data.content, /only move your own pieces/);

  const resignation = handleCommand(commandRequest(' RESIGN ', userId));
  assert.equal(resignation.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(resignation.data.content, /resigned/);

  const moveAfterResigning = handleCommand(commandRequest('e2e4', userId));
  assert.equal(moveAfterResigning.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(moveAfterResigning.data.content, /Start a game first/);
});

test('chess accepts normalized moves and generates sliding-piece moves', () => {
  const userId = 'chess-sliding-piece-user';
  handleCommand(commandRequest(undefined, userId));

  const pawnMove = handleCommand(commandRequest('E2-E4', userId));
  assert.match(pawnMove.data.content, /You: e2e4/);

  const bishopMove = handleCommand(commandRequest('F1-C4', userId));
  assert.match(bishopMove.data.content, /You: f1c4/);
  assert.match(bishopMove.data.content, /Computer: [a-h][1-8][a-h][1-8]/);
});

test('chess messages distinguish check, checkmate, and stalemate', () => {
  const whiteInCheck = gameMessageFor({ e1: 'K', a8: 'k', e8: 'r' }, 'w');
  assert.match(whiteInCheck, /Your king is in check/);
  assert.match(whiteInCheck, /Move with/);

  const blackInCheck = gameMessageFor({ a1: 'K', e7: 'R', e8: 'k' }, 'b');
  assert.match(blackInCheck, /Computer is in check/);
  assert.match(blackInCheck, /Move with/);

  const checkmate = gameMessageFor({ f6: 'K', g7: 'Q', h8: 'k' }, 'b');
  assert.match(checkmate, /Checkmate - you win!/);
  assert.doesNotMatch(checkmate, /Move with|stalemate/);

  const stalemate = gameMessageFor({ f7: 'K', g6: 'Q', h8: 'k' }, 'b');
  assert.match(stalemate, /Draw by stalemate/);
  assert.doesNotMatch(stalemate, /Checkmate|Move with/);
});
