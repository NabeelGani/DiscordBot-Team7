import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { command, handleCommand } from './baby.js';

function interaction(letter, gender) {
  return {
    body: {
      data: {
        options: [
          { name: 'letter', value: letter },
          { name: 'gender', value: gender },
        ],
      },
    },
  };
}

test('baby command is registered with letter and gender options', () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'baby'));
  assert.equal(command.options[0].name, 'letter');
  assert.equal(command.options[0].min_length, 1);
  assert.equal(command.options[0].max_length, 1);
  assert.deepEqual(
    command.options[1].choices.map(({ value }) => value),
    ['boy', 'girl', 'neutral'],
  );
});

test('baby returns five unique names matching the requested letter and gender', () => {
  const response = handleCommand(interaction('a', 'neutral'));
  const suggestions = response.data.content.split('\n').slice(1).map((line) => line.slice(2));

  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(response.data.content, /Gender-neutral baby names starting with A/);
  assert.equal(suggestions.length, 5);
  assert.equal(new Set(suggestions).size, suggestions.length);
  assert.ok(suggestions.every((name) => name.startsWith('A')));
});

test('baby supports every letter and gender and rejects invalid input', () => {
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (const gender of ['boy', 'girl', 'neutral']) {
      const response = handleCommand(interaction(letter, gender));
      const suggestions = response.data.content.split('\n').slice(1).map((line) => line.slice(2));
      assert.equal(suggestions.length, 5, `${gender} names for ${letter}`);
      assert.equal(new Set(suggestions).size, suggestions.length, `${gender} names for ${letter}`);
      assert.ok(suggestions.every((name) => name.startsWith(letter)), `${gender} names for ${letter}`);
    }
  }

  const invalidLetter = handleCommand(interaction('AB', 'boy'));
  assert.equal(invalidLetter.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(invalidLetter.data.content, /one letter from A to Z/);

  const invalidGender = handleCommand(interaction('A', 'unknown'));
  assert.equal(invalidGender.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(invalidGender.data.content, /boy, girl, or gender-neutral/);
});
