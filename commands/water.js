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
const WATER_BOT_PERMISSIONS = '19456';
const activeReminders = new Map();

export const command = {
  name: 'water',
  description: 'Get a reminder to drink water',
  type: 1,
  integration_types: [0, 1],
  contexts: [0],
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
        label: 'Stop reminders',
        style: ButtonStyleTypes.DANGER,
      },
    ],
  };
}

function waterEmbed(title, description) {
  return {
    title,
    description,
    color: 0x3498db,
  };
}

async function updateOriginalResponse(req, data) {
  const { application_id: applicationId, token } = req.body;

  if (!applicationId || !token) {
    throw new Error('Missing interaction application ID or token.');
  }

  return DiscordRequest(`webhooks/${applicationId}/${token}/messages/@original`, {
    method: 'PATCH',
    body: data,
  });
}

function botInstallButton(req) {
  const applicationId = req.body.application_id;

  if (!applicationId) {
    throw new Error('Missing interaction application ID.');
  }

  const installUrl = new URL('https://discord.com/oauth2/authorize');
  installUrl.searchParams.set('client_id', applicationId);
  installUrl.searchParams.set('scope', 'bot applications.commands');
  installUrl.searchParams.set('permissions', WATER_BOT_PERMISSIONS);

  if (req.body.guild_id) {
    installUrl.searchParams.set('guild_id', req.body.guild_id);
    installUrl.searchParams.set('disable_guild_select', 'true');
  }

  return {
    type: MessageComponentTypes.ACTION_ROW,
    components: [
      {
        type: MessageComponentTypes.BUTTON,
        style: ButtonStyleTypes.LINK,
        label: 'Add bot to this server',
        url: installUrl.toString(),
      },
    ],
  };
}

export function handleCommand(req) {
  const guildInstallId = req.body.authorizing_integration_owners?.['0'];

  if (!guildInstallId) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: 'To start water reminders here, add the bot to this server, then run `/water` again.',
        components: [botInstallButton(req)],
      },
    };
  }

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
        content: 'Use `/water` in a server channel so I know where to post reminders.',
      },
    };
  }

  if (!userId) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: 'I could not identify your Discord account, so I could not start reminders.',
      },
    };
  }

  const reminderId = randomUUID();
  const intervalMs = intervalMinutes * 60 * 1000;
  return {
    response: {
      type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
      data: { flags: InteractionResponseFlags.EPHEMERAL },
    },
    afterResponse: async () => {
      const timer = setInterval(async () => {
        if (!activeReminders.has(reminderId)) return;

        try {
          await DiscordRequest(`channels/${channelId}/messages`, {
            method: 'POST',
            body: {
              content: `<@${userId}>`,
              embeds: [
                waterEmbed('Time to hydrate', 'Take a moment to drink some water.'),
              ],
              components: [cancelButton(reminderId)],
              allowed_mentions: { users: [userId] },
            },
          });
        } catch (error) {
          console.error(`Failed to send water reminder to ${userId}:`, error);
          clearInterval(timer);
          activeReminders.delete(reminderId);

          try {
            await updateOriginalResponse(req, {
              embeds: [
                waterEmbed(
                  'Water reminders stopped',
                  'I could not post a reminder in this channel. Check that I can view the channel and send messages, then run `/water` again.',
                ),
              ],
              components: [],
            });
          } catch (notificationError) {
            console.error(`Failed to notify ${userId} that water reminders stopped:`, notificationError);
          }
        }
      }, intervalMs);

      activeReminders.set(reminderId, { userId, timer });

      try {
        await updateOriginalResponse(req, {
          embeds: [
            waterEmbed(
              'Water reminders are on',
              `I’ll post a reminder in this channel every **${intervalMinutes} minute${intervalMinutes === 1 ? '' : 's'}**.`,
            ),
          ],
          components: [cancelButton(reminderId)],
        });
      } catch (error) {
        console.error(`Failed to confirm water reminders for ${userId}:`, error);
      }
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
        embeds: [waterEmbed('Water reminders stopped', 'You will not receive any more reminders.')],
        components: [],
      },
    },
  };
}
