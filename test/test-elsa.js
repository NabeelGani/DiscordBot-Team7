import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';
import { command, handleCommand } from '../commands/elsa.js';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { handleCommand as dispatch } from '../modular-architecture/command-handler.js';

test('Elsa command is registered for Discord', () => {
  assert.equal(command.name, 'elsa');
  assert.ok(ALL_COMMANDS.includes(command));
});

test('Elsa command replies with Ribbit Ribbit and a frog emoji', () => {
  const result = handleCommand();
  assert.equal(result.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.equal(result.data.components[0].type, MessageComponentTypes.TEXT_DISPLAY);
  assert.equal(result.data.components[0].content, 'Ribbit Ribbit 🐸');
});

test('dispatcher routes /elsa to its handler', () => {
  const req = { body: { data: { name: 'elsa' } } };
  const res = { send(payload) { this.sent = payload; return this; } };
  dispatch(req, res);
  assert.equal(res.sent.data.components[0].content, 'Ribbit Ribbit 🐸');
});
