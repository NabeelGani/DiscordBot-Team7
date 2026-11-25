
import OpenAI from 'openai';
import { randomUUID } from 'node:crypto';
import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const FLASHCARDS_COMPONENT_PREFIX = 'flashcards:';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Stores each generated deck while the bot is running.
const decks = new Map();

export const command = {
  name: 'flashcards',
  description: 'Generate flashcards on any topic using AI',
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

async function generateCards(topic) {
  const result = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content:
          'Create exactly five accurate study flashcards for the requested topic. ' +
          'Use clear, beginner-friendly language. Return a JSON object with a "cards" ' +
          'array. Every item must have a "question" string and an "answer" string. ' +
          'Keep each question and answer concise.',
      },
      {
        role: 'user',
        content: `Create five study flashcards about: ${topic}`,
      },
    ],
  });

  const text = result.choices[0]?.message?.content;

  if (!text) {
    throw new Error('The AI returned an empty response.');
  }

  const parsed = JSON.parse(text);

  if (
    !Array.isArray(parsed.cards) ||
    parsed.cards.length !== 5 ||
    !parsed.cards.every(
      (card) =>
        typeof card.question === 'string' &&
        typeof card.answer === 'string' &&
        card.question.trim() &&
        card.answer.trim()
    )
  ) {
    throw new Error('The AI returned flashcards in an unexpected format.');
  }

  return parsed.cards;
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
  const topic = req.body.data.options?.find(
    (option) => option.name === 'topic'
  )?.value?.trim();

  if (!topic) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content: 'Please provide a topic for your flashcards.' },
    };
  }

  // Acknowledge Discord immediately, before calling the AI.
  setTimeout(async () => {
    try {
      const cards = await generateCards(topic);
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
            'Sorry, I could not generate flashcards for that topic. ' +
            'Please try again. Check the bot logs if the problem continues.',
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
