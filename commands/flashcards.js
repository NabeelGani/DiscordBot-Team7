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
  description: 'Generate a multiple-choice quiz from a study topic',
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

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function createQuizQuestion(sessionId, index, selectedOption = null) {
  const deck = decks.get(sessionId);
  const card = deck?.cards[index];

  if (!card) {
    return {
      flags: InteractionResponseFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: MessageComponentTypes.TEXT_DISPLAY,
          content:
            'This quiz is no longer available. Run `/flashcards` again.',
        },
      ],
    };
  }

  const answered = selectedOption !== null;
  const isCorrect =
    answered && card.options[selectedOption] === card.answer;

  const components = [
    {
      type: MessageComponentTypes.TEXT_DISPLAY,
      content:
        `## 🧠 ${deck.topic} Quiz\n` +
        `**Question ${index + 1} of ${deck.cards.length}**\n\n` +
        `**Complete the sentence:**\n${card.question}\n\n` +
        (answered
          ? isCorrect
            ? '### ✅ Correct! Great job!'
            : `### ❌ Wrong answer!\n**Correct answer:** ${card.answer}`
          : '**Choose the correct answer below:**'),
    },
  ];

  for (let rowStart = 0; rowStart < card.options.length; rowStart += 2) {
    const buttons = card.options
      .slice(rowStart, rowStart + 2)
      .map((option, offset) => {
        const optionIndex = rowStart + offset;
        const isSelected = selectedOption === optionIndex;
        const isAnswer = option === card.answer;

        let style = ButtonStyleTypes.PRIMARY;

        if (answered && isAnswer) {
          style = ButtonStyleTypes.SUCCESS;
        } else if (answered && isSelected && !isAnswer) {
          style = ButtonStyleTypes.DANGER;
        } else if (answered) {
          style = ButtonStyleTypes.SECONDARY;
        }

        return {
          type: MessageComponentTypes.BUTTON,
          custom_id:
            `${FLASHCARDS_COMPONENT_PREFIX}answer:` +
            `${sessionId}:${index}:${optionIndex}`,
          label: option,
          style,
          disabled: answered,
        };
      });

    components.push({
      type: MessageComponentTypes.ACTION_ROW,
      components: buttons,
    });
  }

  if (answered) {
    components.push({
      type: MessageComponentTypes.ACTION_ROW,
      components: [
        {
          type: MessageComponentTypes.BUTTON,
          custom_id:
            `${FLASHCARDS_COMPONENT_PREFIX}next:${sessionId}:${index}`,
          label:
            index === deck.cards.length - 1
              ? 'Start Again'
              : 'Next Question',
          style: ButtonStyleTypes.SUCCESS,
        },
      ],
    });
  }

  return {
    flags: InteractionResponseFlags.IS_COMPONENTS_V2,
    components,
  };
}

// Retrieve a relevant article from Wikipedia.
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
    throw new Error(
      'Could not retrieve topic information. Please try again later.'
    );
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

  const sentences =
    extract.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];

  return sentences
    .map((sentence) => sentence.trim())
    .filter(
      (sentence) => sentence.length >= 45 && sentence.length <= 400
    );
}


function collectWordPool(sentences, isCandidate) {
  const wordPool = [];
  const seenWords = new Set();

  for (const sentence of sentences) {
    const words =
      sentence.match(/\b[A-Za-z][A-Za-z'-]{4,}\b/g) ?? [];

    for (const word of words) {
      const lower = word.toLowerCase();

      if (isCandidate(word) && !seenWords.has(lower)) {
        seenWords.add(lower);
        wordPool.push(word);
      }
    }
  }

  return wordPool;
}

function findBestCandidate(sentence, isCandidate, usedAnswers) {
  const matches = [...sentence.matchAll(/\b[A-Za-z][A-Za-z'-]{4,}\b/g)];

  const candidates = matches
    .filter((match) => {
      const lower = match[0].toLowerCase();

      return isCandidate(match[0]) && !usedAnswers.has(lower);
    })
    .sort((a, b) => {
      const score = (match) =>
        match[0].length + (/^[A-Z]/.test(match[0]) ? 3 : 0);

      return score(b) - score(a);
    });

  return candidates[0];
}

function buildCard(sentence, chosen, wordPool) {
  if (!chosen) return null;

  const answer = chosen[0];
  const question =
    sentence.slice(0, chosen.index) +
    '________' +
    sentence.slice(chosen.index + answer.length);

  const distractors = shuffle(
    wordPool.filter(
      (word) => word.toLowerCase() !== answer.toLowerCase()
    )
  ).slice(0, 3);

  if (distractors.length < 3) return null;

  return {
    question,
    answer,
    options: shuffle([answer, ...distractors]),
  };
}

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

  const isCandidate = (word) => {
    const lower = word.toLowerCase();

    return (
      !stopWords.has(lower) &&
      !topicWords.has(lower) &&
      !/^[A-Z]+$/.test(word)
    );
  };

  const wordPool = collectWordPool(sentences, isCandidate);
  const cards = [];
  const usedAnswers = new Set();

  for (const sentence of sentences) {
    if (cards.length === 5) break;

    const chosen = findBestCandidate(
      sentence,
      isCandidate,
      usedAnswers
    );

    if (!chosen) continue;

    const card = buildCard(sentence, chosen, wordPool);

    if (!card) continue;

    cards.push(card);
    usedAnswers.add(card.answer.toLowerCase());
  }

  if (cards.length < 3) {
    throw new Error(
      'Not enough suitable facts were found to create a quiz. Try a more specific topic.'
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

      await editOriginalResponse(req, createQuizQuestion(sessionId, 0));
    } catch (error) {
      console.error('Flashcard generation failed:', error);

      try {
        await editOriginalResponse(req, {
          content:
            error.message ||
            'Could not generate a quiz. Please try again.',
          components: [],
          flags: 0,
        });
      } catch (editError) {
        console.error('Could not send quiz error:', editError);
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

  if (action === 'answer') {
    const optionIndex = Number(parts[4]);
    const card = deck.cards[index];

    if (
      !Number.isInteger(optionIndex) ||
      optionIndex < 0 ||
      optionIndex >= card.options.length
    ) {
      return null;
    }

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: createQuizQuestion(sessionId, index, optionIndex),
      },
    };
  }

  if (action === 'next') {
    const nextIndex = (index + 1) % deck.cards.length;

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: createQuizQuestion(sessionId, nextIndex),
      },
    };
  }

  return null;
}