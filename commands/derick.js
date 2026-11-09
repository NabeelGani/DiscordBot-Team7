import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';


export const command = {
  name: 'derick',
  description: 'Tells a random joke for a laugh',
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
          content: getRandomJoke(),
        },
      ],
    },
  };
}

function getRandomJoke(){
    // roll a 1-6 from random number generator
    // depending on which random number pulls from a different joke and returns that
}

