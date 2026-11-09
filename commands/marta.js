import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';
import { getRandomEmoji } from '../utils.js';

export const SHOPPING_EMOJIS = ['🛍️', '🛒', '💳', '👗', '👠', '👜', '🧾', '💸', '🏷️', '👛', '🕶️', '💄'];
// Picks `count` random emojis (repeats are allowed) and joins them together
export function getShoppingCombo(count = 3) {
  let combo = '';
  for (let i = 0; i < count; i++) {
    combo += SHOPPING_EMOJIS[Math.floor(Math.random() * SHOPPING_EMOJIS.length)];
  }
  return combo;
}

export const command = {
  name: 'marta',
  description: 'A message from Marta',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

export function handleCommand() {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: InteractionResponseFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: MessageComponentTypes.TEXT_DISPLAY,
          content: `Don't let Marta near a shopping mall. This is not a drill. ${getShoppingCombo()}`,
        },
      ],
    },
  };
}