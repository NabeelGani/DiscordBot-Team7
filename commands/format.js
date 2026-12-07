import { InteractionResponseType } from 'discord-interactions';
import { formatNotes, sendResult } from '../modular-architecture/format-notes.js';

export const FORMAT_MODAL_ID = 'format_modal';

export const command = {
  name: 'format',
  description: 'Paste messy notes and get them formatted',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

// Runs when someone types /format: opens the paste box
export function handleCommand(req) {
  return {
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: FORMAT_MODAL_ID,
      title: 'Format notes',
      components: [
        {
          type: 1,
          components: [
            {
              type: 4,
              custom_id: 'notes',
              style: 2,
              label: 'Paste your notes',
              required: true,
              max_length: 4000,
            },
          ],
        },
      ],
    },
  };
}

// Runs in the background after the reply is sent
// sprint 4 change: If Discord is down, don't crash the bot: log the problem and move on. Added try, catch
export async function formatAndSend(
  notes,
  applicationId,
  token,
  { format = formatNotes, send = sendResult } = {},
) {
  try {
    await send(applicationId, token, await format(notes));
  } catch (err) {
    console.error(err);
    try {
      await send(applicationId, token, 'Sorry, something went wrong formatting those notes.');
    } catch (sendErr) {
      console.error('Could not tell Discord about the failure:', sendErr);
    }
  }
}

// Runs when the paste box is submitted (deps is only used by tests)
export function handleModalSubmit(req, deps) {
  const notes = req.body.data.components[0].components[0].value;

  formatAndSend(notes, req.body.application_id, req.body.token, deps); // no await on purpose

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content: '📝 Formatting your notes...' },
  };
}