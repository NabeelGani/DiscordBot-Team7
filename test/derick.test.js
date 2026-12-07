import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';
import { command, handleCommand } from '../commands/derick.js';

const jokes = [
  'Why did the scarecrow win an award? Because he was outstanding in his field.',
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'What do you call fake spaghetti? An impasta.',
  'Why did the bicycle fall over? It was two-tired.',
  'What do you call a bear with no teeth? A gummy bear.',
  'Why did the math book look sad? It had too many problems.',
  'Why did the chicken cross the road? To get to the other side!',
];

test('derick command has the expected registration metadata', () => {
  assert.deepEqual(command, {
    name: 'derick',
    description: 'Tells a random joke for a laugh',
    type: 1,
    integration_types: [0, 1],
    contexts: [0, 1, 2],
  });
});

test('derick returns each joke in a components-v2 text display', () => {
  const originalRandom = Math.random;

  try {
    for (let index = 0; index < jokes.length; index += 1) {
      Math.random = () => (index + 0.5) / jokes.length;
      const response = handleCommand();

      assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
      assert.equal(response.data.flags, InteractionResponseFlags.IS_COMPONENTS_V2);
      assert.equal(response.data.components.length, 1);
      assert.equal(response.data.components[0].type, MessageComponentTypes.TEXT_DISPLAY);
      assert.equal(response.data.components[0].content, jokes[index]);
    }
  } finally {
    Math.random = originalRandom;
  }
});
