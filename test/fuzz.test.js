// Fuzz (property-based) tests for the /format command.
// Setup once:  npm install --save-dev fast-check
// Run:         node --test test/fuzz.test.js
//
// Each test generates many random inputs and checks a rule that must ALWAYS hold.
// Discord and Claude are faked, so nothing here touches the network.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { InteractionResponseType } from 'discord-interactions';

import { formatAndSend, handleModalSubmit, FORMAT_MODAL_ID } from '../commands/format.js';
import { formatNotes, sendResult } from '../modular-architecture/format-notes.js';

const RUNS = { numRuns: 100 };
const BASE = 'https://discord.com/api/v10/webhooks/APP/TOK';

// ---------- input generators ----------

// Text made of messy-notes building blocks: markdown, newlines, quotes, emoji, non-English
const piece = fc.constantFrom(
  'a', 'b', ' ', '\n', '\n\n', '\t', '# ', '- ', '**', '`', '"', '\\', 'é', '日本語', '🐸', '📝',
);
const randomText = fc.array(piece, { maxLength: 3000 }).map((parts) => parts.join(''));

// Plain long text, 0 to 9000 characters (forces 1 to 5 Discord messages)
const longText = fc.integer({ min: 0, max: 9000 }).map((n) => 'x'.repeat(n));

// An emoji placed right around the 1900-character cut point
const boundaryText = fc
  .tuple(
    fc.integer({ min: 1895, max: 1905 }),
    fc.constantFrom('🐸', '📝', '😀'),
    fc.integer({ min: 0, max: 2000 }),
  )
  .map(([before, emoji, after]) => 'a'.repeat(before) + emoji + 'b'.repeat(after));

const anyText = fc.oneof(randomText, longText, boundaryText);

// ---------- helpers ----------

// Runs sendResult against a pretend Discord and records what it sent.
// okFlags[i] === false means Discord rejects the i-th request.
async function runSendResult(text, okFlags = []) {
  const calls = [];
  const errors = [];
  mock.method(console, 'log', () => {});
  mock.method(console, 'error', (...args) => errors.push(args));
  mock.method(globalThis, 'fetch', async (url, options) => {
    const index = calls.length;
    calls.push({ url, method: options.method, content: JSON.parse(options.body).content });
    const ok = okFlags[index] ?? true;
    return { ok, status: ok ? 200 : 429, text: async () => 'Rate limited' };
  });
  try {
    await sendResult('APP', 'TOK', text);
  } finally {
    mock.restoreAll();
  }
  return { calls, errors };
}

// ---------- sendResult ----------

test('fuzz: sendResult edits first, posts the rest, and loses no text', async () => {
  await fc.assert(
    fc.asyncProperty(anyText, async (text) => {
      const { calls } = await runSendResult(text);

      assert.equal(calls[0].method, 'PATCH');
      assert.equal(calls[0].url, `${BASE}/messages/@original`);
      for (const call of calls.slice(1)) {
        assert.equal(call.method, 'POST');
        assert.equal(call.url, BASE);
      }

      const pieces = calls.map((call) => call.content);
      assert.ok(pieces.every((p) => p.length <= 2000), 'every message fits in 2000 characters');
      assert.equal(pieces.join(''), text === '' ? '(empty)' : text);
    }),
    RUNS,
  );
});

test('fuzz: sendResult never cuts an emoji in half when splitting', async () => {
  await fc.assert(
    fc.asyncProperty(anyText, async (text) => {
      const { calls } = await runSendResult(text);
      for (const call of calls) {
        assert.ok(call.content.isWellFormed(), 'a message ends with half of an emoji');
      }
    }),
    RUNS,
  );
});

test('fuzz: sendResult survives Discord rejections and logs each one', async () => {
  await fc.assert(
    fc.asyncProperty(longText, fc.array(fc.boolean(), { maxLength: 6 }), async (text, okFlags) => {
      const { calls, errors } = await runSendResult(text, okFlags);

      assert.equal(calls.length, Math.max(1, Math.ceil(text.length / 1900)));
      const rejected = calls.filter((_, i) => okFlags[i] === false).length;
      assert.equal(errors.length, rejected);
    }),
    RUNS,
  );
});

// ---------- formatAndSend ----------

test('fuzz: formatAndSend sends exactly what formatting returned', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string(), fc.string(), async (notes, result) => {
      const sent = [];
      let received;
      await formatAndSend(notes, 'APP', 'TOK', {
        format: async (n) => {
          received = n;
          return result;
        },
        send: async (...args) => sent.push(args),
      });

      assert.equal(received, notes);
      assert.deepEqual(sent, [['APP', 'TOK', result]]);
    }),
    RUNS,
  );
});

test('fuzz: formatAndSend tells the user once when formatting fails', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string(), fc.string(), async (notes, message) => {
      mock.method(console, 'error', () => {});
      const sent = [];
      try {
        await formatAndSend(notes, 'APP', 'TOK', {
          format: async () => {
            throw new Error(message);
          },
          send: async (...args) => sent.push(args),
        });
      } finally {
        mock.restoreAll();
      }

      assert.equal(sent.length, 1);
      assert.match(sent[0][2], /something went wrong/);
    }),
    RUNS,
  );
});

test('fuzz: formatAndSend never rejects, even when Discord is unreachable', async () => {
  // handleModalSubmit does not await formatAndSend, so a rejection here would be
  // an unhandled promise rejection, which crashes the bot.
  await fc.assert(
    fc.asyncProperty(fc.string(), fc.string(), async (notes, message) => {
      mock.method(console, 'error', () => {});
      try {
        await formatAndSend(notes, 'APP', 'TOK', {
          format: async () => 'formatted',
          send: async () => {
            throw new Error(message);
          },
        });
      } finally {
        mock.restoreAll();
      }
    }),
    RUNS,
  );
});

// ---------- formatNotes ----------

test('fuzz: formatNotes keeps only the text blocks, in order', async () => {
  const block = fc.oneof(
    fc.record({ type: fc.constant('text'), text: fc.string() }),
    fc.record({ type: fc.constantFrom('thinking', 'tool_use'), text: fc.string() }),
  );

  await fc.assert(
    fc.asyncProperty(fc.string(), fc.array(block, { maxLength: 8 }), async (notes, content) => {
      let request;
      const client = {
        messages: {
          create: async (r) => {
            request = r;
            return { content };
          },
        },
      };

      const result = await formatNotes(notes, client);

      const expected = content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      assert.equal(result, expected);
      assert.equal(request.messages[0].content, notes);
    }),
    RUNS,
  );
});

// ---------- handleModalSubmit ----------

test('fuzz: handleModalSubmit always replies at once and formats the pasted notes', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string(), async (notes) => {
      const formatted = [];
      const sent = [];
      const req = {
        body: {
          application_id: 'APP',
          token: 'TOK',
          data: {
            custom_id: FORMAT_MODAL_ID,
            components: [{ components: [{ custom_id: 'notes', value: notes }] }],
          },
        },
      };

      const res = handleModalSubmit(req, {
        format: async (n) => {
          formatted.push(n);
          return 'done';
        },
        send: async (...args) => sent.push(args),
      });

      assert.equal(res.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
      assert.match(res.data.content, /Formatting/);

      await new Promise((resolve) => setImmediate(resolve)); // let the background work finish
      assert.deepEqual(formatted, [notes]);
      assert.deepEqual(sent, [['APP', 'TOK', 'done']]);
    }),
    RUNS,
  );
});