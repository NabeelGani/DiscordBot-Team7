import { randomInt } from 'node:crypto';
import {
  InteractionResponseFlags,
  InteractionResponseType,
} from 'discord-interactions';

export const command = {
  name: 'mafia',
  description: 'Get a random Mafia game role',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

const ROLES = ['Mafia', 'Doctor', 'Detective', 'Villager'];
const ROLE_DESCRIPTIONS = {
  Mafia: 'Work with the Mafia to secretly eliminate a player each night.',
  Doctor: 'Choose a player to protect each night from being eliminated.',
  Detective: 'Investigate one player each night to learn whether they are Mafia.',
  Villager: 'Use discussion and voting to identify and eliminate the Mafia.',
};

export function handleCommand() {
  const role = ROLES[randomInt(ROLES.length)];

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: InteractionResponseFlags.EPHEMERAL,
      content: `Your Mafia role is **${role}**.\n${ROLE_DESCRIPTIONS[role]}`,
    },
  };
}
