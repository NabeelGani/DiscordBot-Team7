import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';
import { randomUUID } from 'node:crypto';
import { DiscordRequest } from '../utils.js';

export const WATER_MODAL_ID = 'water_interval_modal';
export const WATER_CANCEL_PREFIX = 'water_cancel_';
export const WATER_INTERVAL_INPUT_ID = 'water_interval_minutes';

const MIN_INTERVAL_MINUTES = 1;
const MAX_INTERVAL_MINUTES = 1440;
const activeReminders = new Map();

export const command = {
  name: 'water',
  description: 'Get a reminder to drink water',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

function getUserId(req) {
  return req.body.member?.user?.id || req.body.user?.id;
}

function cancelButton(reminderId) {
  return {
    type: MessageComponentTypes.ACTION_ROW,
    components: [
      {
        type: MessageComponentTypes.BUTTON,
        custom_id: `${WATER_CANCEL_PREFIX}${reminderId}`,
        label: 'Cancel water reminders',
        style: ButtonStyleTypes.DANGER,
      },
    ],
  };
}

export function handleCommand() {
  return {
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: WATER_MODAL_ID,
      title: 'Water reminder frequency',
      components: [
        {
          type: MessageComponentTypes.ACTION_ROW,
          components: [
            {
              type: MessageComponentTypes.INPUT_TEXT,
              custom_id: WATER_INTERVAL_INPUT_ID,
              style: 1,
              label: 'Remind me every how many minutes?',
              placeholder: 'For example, 60',
              min_length: 1,
              max_length: 4,
              required: true,
            },
          ],
        },
      ],
    },
  };
}

export function handleModalSubmit(req) {
  const userId = getUserId(req);
  const channelId = req.body.channel_id;
  const input = req.body.data.components
    .flatMap((actionRow) => actionRow.components)
    .find((component) => component.custom_id === WATER_INTERVAL_INPUT_ID);
  const intervalMinutes = Number(input?.value);

  if (
    !Number.isInteger(intervalMinutes)
    || intervalMinutes < MIN_INTERVAL_MINUTES
    || intervalMinutes > MAX_INTERVAL_MINUTES
  ) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: `Enter a whole number between ${MIN_INTERVAL_MINUTES} and ${MAX_INTERVAL_MINUTES} minutes.`,
      },
    };
  }

  if (!channelId) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: 'I could not find a channel to send your water reminders in.',
      },
    };
  }

  const reminderId = randomUUID();
  const intervalMs = intervalMinutes * 60 * 1000;
  const timer = setInterval(() => {
    if (!activeReminders.has(reminderId)) return;

    DiscordRequest(`channels/${channelId}/messages`, {
      method: 'POST',
      body: {
        content: `💧 <@${userId}>, take a moment to drink some water!`,
        components: [cancelButton(reminderId)],
        allowed_mentions: { users: [userId] },
      },
    }).catch((error) => {
      console.error(`Failed to send water reminder for ${userId}:`, error);
      clearInterval(timer);
      activeReminders.delete(reminderId);
    });
  }, intervalMs);

  activeReminders.set(reminderId, { userId, timer });

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: InteractionResponseFlags.EPHEMERAL,
      content: `I’ll remind you to drink water every **${intervalMinutes} minute${intervalMinutes === 1 ? '' : 's'}**. You can cancel the reminders from this message or any reminder.`,
      components: [cancelButton(reminderId)],
    },
  };
}

export function handleComponent(componentId, req) {
  const reminderId = componentId.slice(WATER_CANCEL_PREFIX.length);
  const reminder = activeReminders.get(reminderId);
  const userId = getUserId(req);

  if (!reminder || reminder.userId !== userId) {
    return {
      response: {
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: InteractionResponseFlags.EPHEMERAL,
          content: reminder
            ? 'Only the person who started these water reminders can cancel them.'
            : 'These water reminders are no longer active.',
        },
      },
    };
  }

  clearInterval(reminder.timer);
  activeReminders.delete(reminderId);

  return {
    response: {
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: {
        content: 'Your water reminders have been canceled.',
        components: [],
      },
    },
  };
}
