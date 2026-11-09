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

function getRandomJoke() {
  const jokes = [
    'Why did the scarecrow win an award? Because he was outstanding in his field.',
    'Why do programmers prefer dark mode? Because light attracts bugs.',
    'What do you call fake spaghetti? An impasta.',
    'Why did the bicycle fall over? It was two-tired.',
    'What do you call a bear with no teeth? A gummy bear.',
    'Why did the math book look sad? It had too many problems.',
    'Why did the chicken cross the road? To get to the other side!'
  ];

  const randomIndex = Math.floor(Math.random() * jokes.length);
  return jokes[randomIndex];
}
