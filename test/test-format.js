import { describe, test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { InteractionResponseType } from 'discord-interactions';

import {
  command,
  handleCommand,
  handleModalSubmit,
  formatAndSend,
  FORMAT_MODAL_ID,
} from '../commands/format.js';
import { formatNotes, sendResult } from '../modular-architecture/format-notes.js';

const fakeSubmitRequest = (notes = 'messy notes') => ({
  body: {
    application_id: 'APP123',
    token: 'TOKEN456',
    data: {
      custom_id: FORMAT_MODAL_ID,
      components: [{ components: [{ custom_id: 'notes', value: notes }] }],
    },
  },
});

afterEach(() => mock.restoreAll());

describe('/format command', () => {
  test('is registered under the name "format"', () => {
    assert.equal(command.name, 'format');
  });

  test('opens a popup with a required notes text box', () => {
    const res = handleCommand({});
    assert.equal(res.type, InteractionResponseType.MODAL);
    assert.equal(res.data.custom_id, FORMAT_MODAL_ID);

    const input = res.data.components[0].components[0];
    assert.equal(input.custom_id, 'notes');
    assert.equal(input.required, true);
    assert.equal(input.max_length, 4000);
  });
});

describe('modal submit', () => {
  test('replies immediately with a "Formatting" message', () => {
    const res = handleModalSubmit(fakeSubmitRequest(), {
      format: async () => 'done',
      send: async () => {},
    });
    assert.equal(res.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.match(res.data.content, /Formatting/);
  });

  test('sends the formatted notes back to Discord', async () => {
    const send = mock.fn(async () => {});
    await formatAndSend('my notes', 'APP', 'TOK', {
      format: async (notes) => `# ${notes}`,
      send,
    });
    assert.deepEqual(send.mock.calls[0].arguments, ['APP', 'TOK', '# my notes']);
  });

  test('shows an error message instead of getting stuck when formatting fails', async () => {
    mock.method(console, 'error', () => {});
    const send = mock.fn(async () => {});
    await formatAndSend('my notes', 'APP', 'TOK', {
      format: async () => {
        throw new Error('Claude is down');
      },
      send,
    });
    assert.equal(send.mock.calls.length, 1);
    assert.match(send.mock.calls[0].arguments[2], /something went wrong/);
  });
});

describe('formatNotes', () => {
  test('sends the notes to Claude and returns only the text blocks', async () => {
    const create = mock.fn(async () => ({
      content: [
        { type: 'thinking', thinking: 'planning...' },
        { type: 'text', text: '# Meeting\n- launch moved to Dec 5' },
      ],
    }));
    const result = await formatNotes('team mtg launch dec 5', { messages: { create } });

    assert.equal(result, '# Meeting\n- launch moved to Dec 5');
    const request = create.mock.calls[0].arguments[0];
    assert.equal(request.messages[0].role, 'user');
    assert.equal(request.messages[0].content, 'team mtg launch dec 5');
  });
});

describe('sendResult', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));
  });

  test('edits the original "Formatting..." message', async () => {
    await sendResult('APP', 'TOK', 'hello');

    assert.equal(fetchMock.mock.calls.length, 1);
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://discord.com/api/v10/webhooks/APP/TOK/messages/@original');
    assert.equal(options.method, 'PATCH');
    assert.equal(JSON.parse(options.body).content, 'hello');
  });

  test('splits long output into messages of 2000 characters or less', async () => {
    const longText = 'a'.repeat(4000);
    await sendResult('APP', 'TOK', longText);

    const calls = fetchMock.mock.calls.map((c) => c.arguments);
    assert.deepEqual(
      calls.map(([, options]) => options.method),
      ['PATCH', 'POST', 'POST'],
    );
    assert.equal(calls[1][0], 'https://discord.com/api/v10/webhooks/APP/TOK');

    const pieces = calls.map(([, options]) => JSON.parse(options.body).content);
    assert.ok(pieces.every((piece) => piece.length <= 2000));
    assert.equal(pieces.join(''), longText);
  });

  test('sends a placeholder when the text is empty', async () => {
    await sendResult('APP', 'TOK', '');
    const body = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
    assert.equal(body.content, '(empty)');
  });

  test('logs an error instead of crashing when Discord rejects the edit', async () => {
    const errorLog = mock.method(console, 'error', () => {});
    fetchMock.mock.mockImplementation(async () => ({
      ok: false,
      status: 404,
      text: async () => 'Unknown Webhook',
    }));

    await sendResult('APP', 'TOK', 'hello');
    assert.equal(errorLog.mock.calls.length, 1);
  });
});