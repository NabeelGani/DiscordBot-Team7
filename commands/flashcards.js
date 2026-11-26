
import { randomUUID } from 'node:crypto';
import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const FLASHCARDS_COMPONENT_PREFIX = 'flashcards:';

// Stores each generated deck while the bot is running.
const decks = new Map();

export const command = {
  name: 'flashcards',
  description: 'Create flashcards from your study notes without AI',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
  options: [
    {
      type: 3,
      name: 'topic',
      description: 'The topic you want to study',
      required: true,
      max_length: 200,
    },
    {
      type: 3,
      name: 'notes',
      description: 'Five question | answer pairs, one per line',
      required: true,
      max_length: 2000,
    },
  ],
};

function createFlashcard(sessionId, index, revealed = false) {
  const deck = decks.get(sessionId);
  const card = deck?.cards[index];

  if (!card) {
    return {
      flags: InteractionResponseFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: MessageComponentTypes.TEXT_DISPLAY,
          content: 'Sorry, this flashcard deck is no longer available. Run `/flashcards` again.',
        },
      ],
    };
  }

  const components = [
    {
      type: MessageComponentTypes.TEXT_DISPLAY,
      content:
        `## 🧠 ${deck.topic}\n` +
        `**Flashcard ${index + 1} of ${deck.cards.length}**\n\n` +
        `**Question:** ${card.question}`,
    },
  ];

  if (revealed) {
    components.push({
      type: MessageComponentTypes.TEXT_DISPLAY,
      content: `**Answer:** ${card.answer}`,
    });
  }

  const buttons = [];

  if (!revealed) {
    buttons.push({
      type: MessageComponentTypes.BUTTON,
      custom_id: `${FLASHCARDS_COMPONENT_PREFIX}reveal:${sessionId}:${index}`,
      label: 'Reveal Answer',
      style: ButtonStyleTypes.PRIMARY,
    });
  }

  buttons.push({
    type: MessageComponentTypes.BUTTON,
    custom_id: `${FLASHCARDS_COMPONENT_PREFIX}next:${sessionId}:${index}`,
    label: index === deck.cards.length - 1 ? 'Start Again' : 'Next Card',
    style: ButtonStyleTypes.SUCCESS,
  });

  components.push({
    type: MessageComponentTypes.ACTION_ROW,
    components: buttons,
  });

  return {
    flags: InteractionResponseFlags.IS_COMPONENTS_V2,
    components,
  };
}

function generateCards(topic, notes) {
  const cards = notes
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf('|');

      if (separator === -1) return null;

      return {
        question: line.slice(0, separator).trim(),
        answer: line.slice(separator + 1).trim(),
      };
    });

  if (
    cards.length !== 5 ||
    cards.some(
      (card) =>
        !card ||
        !card.question ||
        !card.answer
    )
  ) {
    throw new Error(
      'Please provide exactly five question | answer pairs, one per line.'
    );
  }

  return cards;
}

async function editOriginalResponse(req, data) {
  const url =
    `https://discord.com/api/v10/webhooks/` +
    `${req.body.application_id}/${req.body.token}/messages/@original`;

  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(
      `Discord message update failed with status ${response.status}`
    );
  }
}

export function handleCommand(req) {
  const options = req.body.data.options ?? [];

  const topic = options
    .find((option) => option.name === 'topic')
    ?.value?.trim();

  const notes = options
    .find((option) => option.name === 'notes')
    ?.value?.trim();

  if (!topic || !notes) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        content: 'Please provide both a topic and your study notes.',
      },
    };
  }

  setTimeout(async () => {
    try {
      const cards = generateCards(topic, notes);
      const sessionId = randomUUID();

      decks.set(sessionId, { topic, cards });

      await editOriginalResponse(
        req,
        createFlashcard(sessionId, 0)
      );
    } catch (error) {
      console.error('Flashcard generation failed:', error);

      try {
        await editOriginalResponse(req, {
          content:
            'Please provide exactly five question | answer pairs, one per line.',
          components: [],
        });
      } catch (editError) {
        console.error('Could not send flashcard error message:', editError);
      }
    }
  }, 0);

  return {
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  };
}

export function handleComponent(componentId) {
  const parts = componentId.split(':');
  const action = parts[1];
  const sessionId = parts[2];
  const index = Number(parts[3]);

  const deck = decks.get(sessionId);

  if (
    !deck ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= deck.cards.length
  ) {
    return null;
  }

  if (action === 'reveal') {
    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: createFlashcard(sessionId, index, true),
      },
    };
  }

  if (action === 'next') {
    const nextIndex = (index + 1) % deck.cards.length;

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: createFlashcard(sessionId, nextIndex),
      },
    };
  }

  return null;
}
