
import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import { InteractionResponseType } from 'discord-interactions';

import {
  command,
  handleCommand,
  handleComponent,
  FLASHCARDS_COMPONENT_PREFIX,
} from '../commands/flashcards.js';

// Test 1: Flashcards command has the correct name.
test('flashcards command has the correct name', () => {
  assert.equal(command.name, 'flashcards');
});

// Test 2: Flashcards command requires a topic.
test('flashcards command requires a topic', () => {
  const result = handleCommand({
    body: {
      data: {
        options: [],
      },
    },
  });

  assert.equal(
    result.data.content,
    'Please enter a topic to study.'
  );
});

// Test 3: A whitespace-only topic is rejected.
test('flashcards command rejects a whitespace-only topic', () => {
  const result = handleCommand({
    body: {
      data: {
        options: [
          {
            name: 'topic',
            value: '   ',
          },
        ],
      },
    },
  });

  assert.equal(
    result.data.content,
    'Please enter a topic to study.'
  );
});

// Test 4: Flashcards command has the correct component prefix.
test('flashcards command has the correct component prefix', () => {
  assert.equal(FLASHCARDS_COMPONENT_PREFIX, 'flashcards:');
});

// Test 5: Unknown component session returns null.
test('unknown component session returns null', () => {
  const result = handleComponent(
    'flashcards:answer:unknown-session:0:0'
  );

  assert.equal(result, null);
});

// Test 6: Malformed component ID returns null.
test('malformed component ID returns null', () => {
  const result = handleComponent('invalid');

  assert.equal(result, null);
});

// Test 7: A valid topic generates a quiz and supports answering.
test('valid topic generates a quiz and handles an answer', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const facts = [
    'Photosynthesis converts sunlight into chemical energy that plants use to grow and produce oxygen.',
    'Chlorophyll absorbs light energy and gives many plants their green appearance.',
    'Carbon dioxide enters leaves through tiny openings called stomata during this important process.',
    'Water travels from roots through stems and supports chemical reactions inside leaves.',
    'Glucose stores energy that organisms use for growth, repair, and other essential processes.',
  ].join(' ');

  let patchedMessage;
  let resolvePatch;

  const patchComplete = new Promise((resolve) => {
    resolvePatch = resolve;
  });

  // Mock Wikipedia requests and the Discord message update.
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);

    if (url.searchParams.get('list') === 'search') {
      return {
        ok: true,
        json: async () => ({
          query: {
            search: [
              {
                pageid: 123,
                title: 'Photosynthesis',
              },
            ],
          },
        }),
      };
    }

    if (url.searchParams.get('prop') === 'extracts') {
      return {
        ok: true,
        json: async () => ({
          query: {
            pages: {
              123: {
                extract: facts,
              },
            },
          },
        }),
      };
    }

    if (
      url.hostname === 'discord.com' &&
      options.method === 'PATCH'
    ) {
      patchedMessage = JSON.parse(options.body);
      resolvePatch();

      return {
        ok: true,
        status: 200,
      };
    }

    throw new Error(`Unexpected fetch request: ${url.href}`);
  };

  const result = handleCommand({
    body: {
      application_id: 'test-application',
      token: 'test-token',
      data: {
        options: [
          {
            name: 'topic',
            value: 'Photosynthesis',
          },
        ],
      },
    },
  });

  // The command should defer its initial response.
  assert.equal(
    result.type,
    InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE
  );

  // Wait for the asynchronous quiz generation to update Discord.
  await Promise.race([
    patchComplete,
    delay(2000).then(() => {
      throw new Error('Quiz generation did not finish in time.');
    }),
  ]);

  // Confirm a quiz was generated.
  assert.ok(patchedMessage);
  assert.ok(
    patchedMessage.components.some(
      (component) =>
        component.content?.includes('Photosynthesis Quiz')
    )
  );

  const buttons = patchedMessage.components.flatMap(
    (component) => component.components ?? []
  );

  const answerButton = buttons.find(
    (button) =>
      typeof button.custom_id === 'string' &&
      button.custom_id.startsWith('flashcards:answer:')
  );

  assert.ok(answerButton, 'The quiz should contain answer buttons');

  // Confirm that selecting an answer returns an updated quiz response.
  const answerResult = handleComponent(answerButton.custom_id);

  assert.equal(
    answerResult.response.type,
    InteractionResponseType.UPDATE_MESSAGE
  );

  assert.ok(answerResult.response.data.components.length > 0);
});

// Test 8: Fuzz test with malformed and unknown component IDs.
test('fuzz test: malformed and unknown component IDs do not crash', () => {
  const inputs = [
    '',
    ':',
    'flashcards:',
    'flashcards:answer:missing-session:0:0',
    'flashcards:answer:missing-session:-1:0',
    'flashcards:answer:missing-session:NaN:0',
    'flashcards:next:missing-session:999999',
    'not-a-component',
  ];

  // Fixed seed makes generated inputs reproducible.
  let seed = 123456789;

  const random = () => {
    seed = (1664525 * seed + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const alphabet = 'abcXYZ0123:!-_';

  // Generate 500 pseudo-random component IDs.
  for (let i = 0; i < 500; i++) {
    const length = Math.floor(random() * 40);
    let value = '';

    for (let j = 0; j < length; j++) {
      value += alphabet[
        Math.floor(random() * alphabet.length)
      ];
    }

    inputs.push(value);
  }

  // None of these inputs should throw an exception.
  for (const input of inputs) {
    assert.doesNotThrow(() => handleComponent(input));
  }
});
