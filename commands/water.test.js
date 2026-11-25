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
      channel_id: 'water-channel',
      member: { user: { id: userId } },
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

  const response = handleCommand();
  assert.equal(command.name, 'water');
  assert.equal(response.type, InteractionResponseType.MODAL);
  assert.equal(response.data.custom_id, WATER_MODAL_ID);
  assert.equal(response.data.components[0].components[0].custom_id, WATER_INTERVAL_INPUT_ID);
});

test('water reminder interval must be a whole number between 1 and 1440 minutes', () => {
  for (const value of ['0', '-1', '1.5', '1441', 'not a number']) {
    const response = handleModalSubmit(modalSubmission(value));

    assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.equal(response.data.flags, InteractionResponseFlags.EPHEMERAL);
    assert.match(response.data.content, /whole number between 1 and 1440 minutes/);
  }
});

test('the reminder owner can cancel from the confirmation or a reminder', () => {
  const response = handleModalSubmit(modalSubmission('60'));
  const customId = response.data.components[0].components[0].custom_id;

  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(customId, new RegExp(`^${WATER_CANCEL_PREFIX}`));

  const unauthorized = handleComponent(customId, modalSubmission('60', 'another-user'));
  assert.match(unauthorized.response.data.content, /Only the person who started/);

  const canceled = handleComponent(customId, modalSubmission('60'));
  assert.equal(canceled.response.type, InteractionResponseType.UPDATE_MESSAGE);
  assert.equal(canceled.response.data.content, 'Your water reminders have been canceled.');
  assert.deepEqual(canceled.response.data.components, []);

  const canceledAgain = handleComponent(customId, modalSubmission('60'));
  assert.match(canceledAgain.response.data.content, /no longer active/);
});
