
import { randomUUID } from 'node:crypto';
import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const FLASHCARDS_COMPONENT_PREFIX = 'flashcards:';

const decks = new Map();

export const command = {
  name: 'flashcards',
  description: 'Generate flashcards from a study topic',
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
          content:
            'This flashcard deck is no longer available. Run `/flashcards` again.',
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
      custom_id:
        `${FLASHCARDS_COMPONENT_PREFIX}reveal:${sessionId}:${index}`,
      label: 'Reveal Answer',
      style: ButtonStyleTypes.PRIMARY,
    });
  }

  buttons.push({
    type: MessageComponentTypes.BUTTON,
    custom_id:
      `${FLASHCARDS_COMPONENT_PREFIX}next:${sessionId}:${index}`,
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

// Get a relevant article from Wikipedia. No API key or package is required.
async function getTopicFacts(topic) {
  const searchUrl = new URL('https://en.wikipedia.org/w/api.php');

  searchUrl.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    list: 'search',
    srsearch: topic,
    srlimit: '1',
  });

  const searchResponse = await fetch(searchUrl, {
    headers: { 'User-Agent': 'Team7Flashcards/1.0' },
    signal: AbortSignal.timeout(10000),
  });

  if (!searchResponse.ok) {
    throw new Error('Could not retrieve topic information. Try again later.');
  }

  const searchData = await searchResponse.json();
  const article = searchData.query?.search?.[0];

  if (!article) {
    throw new Error(
      'No suitable Wikipedia article was found. Try another topic.'
    );
  }

  const factsUrl = new URL('https://en.wikipedia.org/w/api.php');

  factsUrl.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    prop: 'extracts',
    explaintext: '1',
    exsentences: '15',
    pageids: String(article.pageid),
  });

  const factsResponse = await fetch(factsUrl, {
    headers: { 'User-Agent': 'Team7Flashcards/1.0' },
    signal: AbortSignal.timeout(10000),
  });

  if (!factsResponse.ok) {
    throw new Error('Could not retrieve article facts. Try again later.');
  }

  const factsData = await factsResponse.json();
  const page = factsData.query?.pages?.[article.pageid];
  const extract = page?.extract ?? '';

  const sentences = extract
    .replace(/\s+/g, ' ')
    .match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];

  return sentences
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 45 && sentence.length <= 400);
}

// Turn factual sentences into fill-in-the-blank flashcards.
function generateCards(topic, sentences) {
  const stopWords = new Set([
    'about', 'after', 'again', 'also', 'among', 'another', 'because',
    'been', 'being', 'between', 'both', 'could', 'does', 'during',
    'each', 'from', 'have', 'into', 'its', 'more', 'most', 'other',
    'over', 'same', 'some', 'such', 'than', 'that', 'their', 'them',
    'then', 'there', 'these', 'they', 'this', 'those', 'through',
    'under', 'very', 'were', 'which', 'while', 'with', 'would',
    'where', 'when', 'what', 'whose', 'will', 'often', 'known',
    'used', 'made', 'many', 'much', 'only', 'area', 'based',
    'first', 'second', 'three', 'however', 'including',
  ]);

  const topicWords = new Set(
    topic.toLowerCase().match(/[a-z]+/g) ?? []
  );

  const cards = [];
  const usedAnswers = new Set();

  for (const sentence of sentences) {
    if (cards.length === 5) break;

    const matches = [...sentence.matchAll(/\b[A-Za-z][A-Za-z'-]{4,}\b/g)];

    const candidates = matches
      .filter((match) => {
        const word = match[0];
        const lower = word.toLowerCase();

        return (
          !stopWords.has(lower) &&
          !topicWords.has(lower) &&
          !usedAnswers.has(lower) &&
          !/^[A-Z]+$/.test(word)
        );
      })
      .sort((a, b) => {
        const score = (match) =>
          match[0].length +
          (/^[A-Z]/.test(match[0]) ? 3 : 0);

        return score(b) - score(a);
      });

    const chosen = candidates[0];

    if (!chosen) continue;

    const answer = chosen[0];
    const question =
      sentence.slice(0, chosen.index) +
      '________' +
      sentence.slice(chosen.index + answer.length);

    cards.push({ question, answer });
    usedAnswers.add(answer.toLowerCase());
  }

  if (cards.length < 3) {
    throw new Error(
      'Not enough suitable facts were found to create flashcards. Try a more specific topic.'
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
    headers: { 'Content-Type': 'application/json' },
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

  if (!topic) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content: 'Please enter a topic to study.' },
    };
  }

  setTimeout(async () => {
    try {
      const sentences = await getTopicFacts(topic);
      const cards = generateCards(topic, sentences);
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
            error.message ||
            'Could not generate flashcards. Please try again.',
          components: [],
          flags: 0,
        });
      } catch (editError) {
        console.error('Could not send flashcard error:', editError);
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

