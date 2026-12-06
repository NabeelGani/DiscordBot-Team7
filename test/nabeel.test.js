import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

import { command, handleCommand } from '../commands/nabeel.js';

test('nabeel command is registered', () => {
  assert.equal(command.name, 'nabeel');
});

test('nabeel replies with one text fact in a components v2 message', () => {
  for (let i = 0; i < 50; i += 1) {
    const reply = handleCommand();
    assert.equal(reply.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.equal(reply.data.flags, InteractionResponseFlags.IS_COMPONENTS_V2);
    const [display] = reply.data.components;
    assert.equal(display.type, MessageComponentTypes.TEXT_DISPLAY);
    assert.ok(display.content.length > 0);
  }
});

test('nabeel does not always share the same fact', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) seen.add(handleCommand().data.components[0].content);
  assert.ok(seen.size > 1);
});