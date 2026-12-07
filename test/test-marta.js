import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';
import { command, handleCommand, getShoppingCombo, SHOPPING_EMOJIS } from '../commands/marta.js';
import { handleCommand as dispatch } from '../modular-architecture/command-handler.js';

test('command definition is valid for Discord', () => {
  assert.equal(command.name, 'marta');
  assert.equal(command.name, command.name.toLowerCase());
  assert.ok(command.description.length > 0 && command.description.length <= 100);
});

test('handleCommand returns a text message response', () => {
  const result = handleCommand();
  assert.equal(result.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  const component = result.data.components[0];
  assert.equal(component.type, MessageComponentTypes.TEXT_DISPLAY);
  assert.equal(typeof component.content, 'string');
  assert.ok(component.content.length > 0);
});

test('getShoppingCombo returns the requested number of shopping emojis', () => {
  const combo = getShoppingCombo(3);
  const count = [...new Intl.Segmenter().segment(combo)].length;
  assert.equal(count, 3);

  let leftover = combo;
  for (const emoji of SHOPPING_EMOJIS) leftover = leftover.split(emoji).join('');
  assert.equal(leftover, '', 'combo should contain only emojis from the list');
});

test('dispatcher routes /marta to the marta handler', () => {
  const req = { body: { data: { name: 'marta' } } };
  const res = { send(payload) { this.sent = payload; return this; } };
  dispatch(req, res);
  assert.equal(res.sent.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
});

test('dispatcher rejects unknown commands', () => {
  const req = { body: { data: { name: 'nope' } } };
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  dispatch(req, res);
  assert.equal(res.code, 400);
});