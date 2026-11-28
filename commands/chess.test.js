import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { command, handleCommand } from './chess.js';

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
