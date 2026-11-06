import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

const facts = [
  'A day on Venus is longer than a year on Venus.',
  'Octopuses have three hearts.',
  'Honey never spoils when stored properly.',
  'Sharks existed before trees.',
  'Bananas are berries, but strawberries are not.',
  'A group of flamingos is called a flamboyance.',
];

export const command = {
  name: 'nabeel',
  description: 'Share a random fun fact',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

export function handleCommand() {
  const randomFact = facts[Math.floor(Math.random() * facts.length)];

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: InteractionResponseFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: MessageComponentTypes.TEXT_DISPLAY,
          content: randomFact,
        },
      ],
    },
  };
}
