import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import {
  WATER_CANCEL_PREFIX,
  WATER_INTERVAL_INPUT_ID,
  WATER_MODAL_ID,
  command,
  handleCommand,
  handleComponent,
  handleModalSubmit,
} from './water.js';

function modalSubmission(value, userId = 'water-user') {
  return {
    body: {
      application_id: 'water-app',
      channel_id: 'water-channel',
      guild_id: 'water-guild',
      member: { user: { id: userId } },
      token: 'interaction-token',
      data: {
        components: [{
          components: [{
            custom_id: WATER_INTERVAL_INPUT_ID,
            value,
          }],
        }],
      },
    },
  };
}

test('water command is registered and asks for a reminder interval', () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'water'));

  const response = handleCommand({
    body: {
      guild_id: 'water-guild',
      authorizing_integration_owners: { '0': 'water-guild' },
    },
  });
  assert.equal(command.name, 'water');
  assert.deepEqual(command.integration_types, [0, 1]);
  assert.deepEqual(command.contexts, [0]);
  assert.equal(response.type, InteractionResponseType.MODAL);
  assert.equal(response.data.custom_id, WATER_MODAL_ID);
  assert.equal(response.data.components[0].components[0].custom_id, WATER_INTERVAL_INPUT_ID);
});

test('water command prompts users to add the bot when it is not installed in the server', () => {
  const response = handleCommand({
    body: {
      application_id: 'water-app',
      guild_id: 'water-guild',
      authorizing_integration_owners: { '1': 'water-user' },
    },
  });

  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.equal(response.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(response.data.content, /add the bot to this server/);
  const button = response.data.components[0].components[0];
  assert.equal(button.style, 5);
  const installUrl = new URL(button.url);
  assert.equal(installUrl.origin, 'https://discord.com');
  assert.equal(installUrl.pathname, '/oauth2/authorize');
  assert.equal(installUrl.searchParams.get('client_id'), 'water-app');
  assert.equal(installUrl.searchParams.get('scope'), 'bot applications.commands');
  assert.equal(installUrl.searchParams.get('permissions'), '19456');
  assert.equal(installUrl.searchParams.get('guild_id'), 'water-guild');
  assert.equal(installUrl.searchParams.get('disable_guild_select'), 'true');
});

test('water reminder interval must be a whole number between 1 and 1440 minutes', () => {
  for (const value of ['0', '-1', '1.5', '1441', 'not a number']) {
    const response = handleModalSubmit(modalSubmission(value));

    assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.equal(response.data.flags, InteractionResponseFlags.EPHEMERAL);
    assert.match(response.data.content, /whole number between 1 and 1440 minutes/);
  }
});

test('water reminders are sent in the invoking channel and the owner can cancel them', async () => {
  const originalFetch = globalThis.fetch;
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  const requests = [];
  let intervalCallback;
  let clearedTimer;

  globalThis.fetch = async (url, options) => {
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({ url, options, body });

    return new Response('{}', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  globalThis.setInterval = (callback, intervalMs) => {
    assert.equal(intervalMs, 60_000);
    intervalCallback = callback;
    return 'water-timer';
  };
  globalThis.clearInterval = (timer) => {
    clearedTimer = timer;
  };

  try {
    const setup = handleModalSubmit(modalSubmission('1'));
    assert.equal(setup.response.type, InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE);
    await setup.afterResponse();

    assert.equal(requests[0].url, 'https://discord.com/api/v10/webhooks/water-app/interaction-token/messages/@original');
    assert.match(requests[0].body.embeds[0].description, /post a reminder in this channel/);

    await intervalCallback();
    assert.equal(requests[1].url, 'https://discord.com/api/v10/channels/water-channel/messages');
    assert.match(requests[1].body.embeds[0].title, /hydrate/);
    const customId = requests[0].body.components[0].components[0].custom_id;
    assert.match(customId, new RegExp(`^${WATER_CANCEL_PREFIX}`));
    assert.equal(
      requests[1].body.components[0].components[0].label,
      'Stop reminders',
    );
    assert.deepEqual(requests[1].body.allowed_mentions, { users: ['water-user'] });

    const unauthorized = handleComponent(customId, modalSubmission('1', 'another-user'));
    assert.match(unauthorized.response.data.content, /Only the person who started/);

    const canceled = handleComponent(customId, modalSubmission('1'));
    assert.equal(canceled.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.equal(canceled.response.data.embeds[0].title, 'Water reminders stopped');
    assert.deepEqual(canceled.response.data.components, []);
    assert.equal(clearedTimer, 'water-timer');

    const canceledAgain = handleComponent(customId, modalSubmission('1'));
    assert.match(canceledAgain.response.data.content, /no longer active/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  }
});

test('water reminders notify the owner and stop when Discord rejects a channel message', async () => {
  const originalFetch = globalThis.fetch;
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  const requests = [];
  let intervalCallback;
  let clearedTimer;

  globalThis.fetch = async (url, options) => {
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({ url, body });

    if (url === 'https://discord.com/api/v10/channels/water-channel/messages') {
      return new Response(JSON.stringify({ message: 'Missing Permissions', code: 50013 }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('{}', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  globalThis.setInterval = (callback) => {
    intervalCallback = callback;
    return 'water-timer';
  };
  globalThis.clearInterval = (timer) => {
    clearedTimer = timer;
  };

  try {
    const setup = handleModalSubmit(modalSubmission('1'));
    await setup.afterResponse();
    await intervalCallback();

    assert.equal(clearedTimer, 'water-timer');
    assert.equal(requests.length, 3);
    assert.equal(
      requests[2].url,
      'https://discord.com/api/v10/webhooks/water-app/interaction-token/messages/@original',
    );
    assert.equal(requests[2].body.embeds[0].title, 'Water reminders stopped');
    assert.match(requests[2].body.embeds[0].description, /view the channel and send messages/);
    assert.deepEqual(requests[2].body.components, []);

    await intervalCallback();
    assert.equal(requests.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  }
});

test('water reminders require a channel', () => {
  const req = modalSubmission('1');
  delete req.body.channel_id;

  const response = handleModalSubmit(req);

  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.equal(response.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.match(response.data.content, /Use `\/water` in a server channel/);
});
