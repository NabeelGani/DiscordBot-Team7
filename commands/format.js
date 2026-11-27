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

async function formatAndSend(notes, applicationId, token) {
  try {
    const formatted = await formatNotes(notes);
    console.log('Claude replied, length:', formatted.length);
    await sendResult(applicationId, token, formatted);
    console.log('Sent to Discord');
  } catch (err) {
    console.error(err);
    await sendResult(applicationId, token, 'Sorry, something went wrong formatting those notes.');
  }
}

export function handleModalSubmit(req) {
  const notes = req.body.data.components[0].components[0].value;

  formatAndSend(notes, req.body.application_id, req.body.token); // no await on purpose

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content: '📝 Formatting your notes...' },
  };
}