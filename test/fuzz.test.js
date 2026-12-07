import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { gameMessage, handleCommand as handleChessCommand } from '../commands/chess.js';
import {
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

import {
  MAFIA_ACTION_PREFIX,
  MAFIA_JOIN_PREFIX,
  MAFIA_RESOLVE_PREFIX,
  MAFIA_RESOLVE_VOTE_PREFIX,
  MAFIA_ROLE_PREFIX,
  MAFIA_START_PREFIX,
  MAFIA_TARGET_PREFIX,
  MAFIA_VOTE_PREFIX,
  MAFIA_VOTE_TARGET_PREFIX,
  handleCommand,
  handleComponent,
} from '../commands/mafia.js';
import { handleCommand as handleBaby } from '../commands/baby.js';
import { handleComponent as handleFlashcardsComponent,
} from '../commands/flashcards.js';
import { handleCommand as handleElsa } from '../commands/elsa.js';
import {
  ROULETTE_BUTTON_PREFIX,
  ROULETTE_JOIN_PREFIX,
  ROULETTE_PLAYERS_PREFIX,
  ROULETTE_START_PREFIX,
  handleCommand as handleRoulette,
  handleComponent as handleRouletteComponent,
} from '../commands/roulette.js';
import { WATER_INTERVAL_INPUT_ID, handleModalSubmit } from '../commands/water.js';

let counter = 0;
let rouletteCounter = 0;
const NIGHT_ROLES = ['Mafia', 'Doctor', 'Detective'];

// Simulates a click; no channel_id means nothing is sent to Discord
function click(prefix, gameId, userId, values) {
  return handleComponent(`${prefix}${gameId}`, {
    body: { id: 'interaction', user: { id: userId, username: userId }, data: { values } },
  });
}

const content = (result) => result.response.data.content;

function startGame(playerCount) {
  counter += 1;
  const gameId = `fuzz-game-${counter}`;
  handleCommand({ body: { id: gameId, user: { id: 'p0', username: 'p0' } } });
  for (let i = 1; i < playerCount; i += 1) click(MAFIA_JOIN_PREFIX, gameId, `p${i}`);
  const start = click(MAFIA_START_PREFIX, gameId, 'p0');
  const roles = new Map();
  const ids = [];
  for (let i = 0; i < playerCount; i += 1) {
    ids.push(`p${i}`);
    const reply = content(click(MAFIA_ROLE_PREFIX, gameId, `p${i}`));
    roles.set(`p${i}`, /\*\*(\w+)\*\*/.exec(reply)[1]);
  }
  return { gameId, roles, ids, start };
}

// Independent model of who each role may target (not copied from the bot)
function validTargets(roles, alive, actor) {
  const role = roles.get(actor);
  return alive.filter((id) => {
    if (role === 'Mafia') return roles.get(id) !== 'Mafia';
    if (role === 'Detective') return id !== actor;
    return true;
  });
}

const pickFrom = (list, n) => list[n % list.length];
const playerCount = fc.integer({ min: 5, max: 12 });
const picks = fc.array(fc.nat(), { minLength: 12, maxLength: 12 });
const notAPlayerId = fc.string().filter((s) => !/^p\d+$/.test(s));
const badValues = fc.oneof(fc.constant(undefined), fc.array(notAPlayerId, { maxLength: 3 }));

// Night 1 with random valid choices; returns the living players afterward
function playNight(game, pickList) {
  const alive = [...game.ids];
  for (const actor of alive) {
    if (!NIGHT_ROLES.includes(game.roles.get(actor))) continue;
    const target = pickFrom(validTargets(game.roles, alive, actor), pickList[Number(actor.slice(1))]);
    click(MAFIA_TARGET_PREFIX, game.gameId, actor, [target]);
  }
  const result = content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0'));
  const killed = /<@(p\d+)> was eliminated overnight/.exec(result)?.[1];
  return alive.filter((id) => id !== killed);
}

function rouletteInteraction(gameId, userId, values) {
  return { body: { id: gameId, member: { user: { id: userId } }, data: { values } } };
}

function setupRouletteLobby(bulletCount, maxJoiners, mode = 'first_death') {
  rouletteCounter += 1;
  const gameId = `fuzz-roulette-${rouletteCounter}`;
  const setup = handleRoulette(rouletteInteraction(gameId, 'host'));
  const bulletSelectId = setup.data.components[1].components[0].custom_id;
  const bulletResult = handleRouletteComponent(
    bulletSelectId,
    rouletteInteraction(gameId, 'host', [String(bulletCount)]),
  );
  const playerSelectId = bulletResult.response.data.components[1].components[0].custom_id;
  const playerResult = handleRouletteComponent(
    playerSelectId,
    rouletteInteraction(gameId, 'host', [String(maxJoiners)]),
  );

  if (maxJoiners === 0) return { gameId, lobbyResponse: playerResult };

  const modeSelectId = playerResult.response.data.components[1].components[0].custom_id;
  const lobbyResponse = handleRouletteComponent(
    modeSelectId,
    rouletteInteraction(gameId, 'host', [mode]),
  );
  return { gameId, lobbyResponse };
}

test('fuzz: role counts match the rules for every lobby size', () => {
  fc.assert(fc.property(fc.integer({ min: 4, max: 25 }), (size) => {
    const { roles } = startGame(size);
    const mafia = Math.max(1, Math.floor(size / 4));
    const counts = { Mafia: 0, Doctor: 0, Detective: 0, Villager: 0 };
    for (const role of roles.values()) counts[role] += 1;
    assert.deepEqual(counts, { Mafia: mafia, Doctor: 1, Detective: 1, Villager: size - mafia - 2 });
  }));
});

test('fuzz: lobbies below the minimum never start', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 3 }), (size) => {
    counter += 1;
    const gameId = `fuzz-lobby-${counter}`;
    handleCommand({ body: { id: gameId, user: { id: 'p0', username: 'p0' } } });
    for (let i = 1; i < size; i += 1) click(MAFIA_JOIN_PREFIX, gameId, `p${i}`);
    assert.match(content(click(MAFIA_START_PREFIX, gameId, 'p0')), /At least 4 players are required/);
    assert.match(content(click(MAFIA_ROLE_PREFIX, gameId, 'p0')), /not a player/);
  }));
});

test('fuzz: invalid night targets never lock a choice', () => {
  fc.assert(fc.property(playerCount, fc.array(badValues, { minLength: 1, maxLength: 5 }), (size, attempts) => {
    const game = startGame(size);
    for (const actor of game.ids.filter((id) => NIGHT_ROLES.includes(game.roles.get(id)))) {
      for (const values of attempts) {
        assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, actor, values)), /valid living player/);
      }
      assert.doesNotMatch(content(click(MAFIA_ACTION_PREFIX, game.gameId, actor)), /already locked/);
    }
  }));
});

test('fuzz: a locked night choice cannot be changed', () => {
  fc.assert(fc.property(playerCount, fc.array(fc.nat(), { minLength: 2, maxLength: 6 }), (size, choices) => {
    const game = startGame(size);
    for (const actor of game.ids.filter((id) => NIGHT_ROLES.includes(game.roles.get(id)))) {
      const options = validTargets(game.roles, game.ids, actor);
      const [first, ...rest] = choices.map((n) => pickFrom(options, n));
      assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, actor, [first])), /Choice locked/);
      for (const target of rest) {
        assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, actor, [target])), /already locked/);
      }
    }
  }));
});

test('fuzz: night results match the Mafia and Doctor choices', () => {
  fc.assert(fc.property(playerCount, picks, (size, pickList) => {
    const game = startGame(size);
    const mafiaVotes = new Map();
    let doctorTarget;
    for (const actor of game.ids.filter((id) => NIGHT_ROLES.includes(game.roles.get(id)))) {
      const target = pickFrom(validTargets(game.roles, game.ids, actor), pickList[Number(actor.slice(1))]);
      click(MAFIA_TARGET_PREFIX, game.gameId, actor, [target]);
      if (game.roles.get(actor) === 'Mafia') mafiaVotes.set(actor, target);
      if (game.roles.get(actor) === 'Doctor') doctorTarget = target;
    }
    const tally = new Map();
    for (const target of mafiaVotes.values()) tally.set(target, (tally.get(target) ?? 0) + 1);
    const top = Math.max(...tally.values());
    const candidates = [...tally].filter(([, n]) => n === top).map(([id]) => id);
    const result = content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0'));
    const killed = /<@(p\d+)> was eliminated overnight/.exec(result)?.[1];
    if (killed) {
      assert.ok(candidates.includes(killed) && killed !== doctorTarget);
    } else {
      assert.match(result, /Doctor protected the Mafia target/);
      assert.ok(candidates.includes(doctorTarget));
    }
  }));
});

test('fuzz: day vote results match an independent tally', () => {
  fc.assert(fc.property(playerCount, picks, picks, (size, nightPicks, dayPicks) => {
    const game = startGame(size);
    const alive = playNight(game, nightPicks);
    const votes = new Map();
    for (const voter of alive) {
      const target = pickFrom(alive.filter((id) => id !== voter), dayPicks[Number(voter.slice(1))]);
      votes.set(voter, target);
      click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, voter, [target]);
    }
    const tally = new Map();
    for (const target of votes.values()) tally.set(target, (tally.get(target) ?? 0) + 1);
    const top = Math.max(...tally.values());
    const leaders = [...tally].filter(([, n]) => n === top).map(([id]) => id);
    const result = content(click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0'));
    if (leaders.length === 1) {
      assert.match(result, new RegExp(`<@${leaders[0]}> was voted out. Their role was \\*\\*${game.roles.get(leaders[0])}\\*\\*`));
    } else {
      assert.match(result, /vote was tied/);
    }
  }));
});

test('fuzz: invalid or early votes never lock a vote or end the day', () => {
  fc.assert(fc.property(playerCount, picks, fc.array(badValues, { minLength: 1, maxLength: 4 }), (size, nightPicks, attempts) => {
    const game = startGame(size);
    const alive = playNight(game, nightPicks);
    for (const voter of alive) {
      for (const values of [...attempts, [voter]]) {
        assert.match(content(click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, voter, values)), /different living player/);
      }
      assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, voter)), /Choose a player to vote out/);
    }
    assert.match(content(click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0')), /Wait for every living player/);
  }));
});

// ---------- baby.js ----------
const GENDERS = ['boy', 'girl', 'neutral'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function babyReq(letter, gender) {
  return {
    body: { data: { options: [{ name: 'letter', value: letter }, { name: 'gender', value: gender }] } },
  };
}

test('fuzz: baby names are five unique names starting with the chosen letter', () => {
  fc.assert(fc.property(
    fc.constantFrom(...LETTERS),
    fc.constantFrom(...GENDERS),
    fc.boolean(),
    fc.nat({ max: 3 }),
    (letter, gender, lowerCase, padding) => {
      const spaces = ' '.repeat(padding);
      const typed = `${spaces}${lowerCase ? letter.toLowerCase() : letter}${spaces}`;
      const reply = handleBaby(babyReq(typed, gender));
      const names = reply.data.content.split('\n').slice(1).map((line) => line.replace('• ', ''));
      assert.equal(names.length, 5);
      assert.equal(new Set(names).size, 5);
      assert.ok(names.every((name) => name.startsWith(letter)));
      assert.equal(reply.data.flags, undefined);
    },
  ));
});

test('fuzz: baby rejects anything that is not a single letter', () => {
  const badLetter = fc.oneof(
    fc.string().filter((s) => !/^[A-Za-z]$/.test(s.trim())),
    fc.constant(undefined),
    fc.integer(),
    fc.boolean(),
  );
  fc.assert(fc.property(badLetter, fc.constantFrom(...GENDERS), (letter, gender) => {
    const reply = handleBaby(babyReq(letter, gender));
    assert.equal(reply.data.content, 'Choose one letter from A to Z.');
    assert.equal(reply.data.flags, InteractionResponseFlags.EPHEMERAL);
  }));
});

test('fuzz: baby rejects unknown genders, including object property names', () => {
  const badGender = fc.oneof(
    fc.string().filter((s) => !GENDERS.includes(s)),
    fc.constantFrom('constructor', '__proto__', 'toString', 'hasOwnProperty'),
    fc.constant(undefined),
    fc.integer(),
  );
  fc.assert(fc.property(fc.constantFrom(...LETTERS), badGender, (letter, gender) => {
    const reply = handleBaby(babyReq(letter, gender));
    assert.equal(reply.data.content, 'Choose boy, girl, or gender-neutral names.');
    assert.equal(reply.data.flags, InteractionResponseFlags.EPHEMERAL);
  }));
});

// ---------- elsa.js ----------
test('fuzz: Elsa always returns the same valid component response', () => {
  fc.assert(fc.property(fc.array(fc.jsonValue(), { maxLength: 10 }), (args) => {
    const reply = handleElsa(...args);
    assert.equal(reply.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.equal(reply.data.flags, InteractionResponseFlags.IS_COMPONENTS_V2);
    assert.deepEqual(reply.data.components, [{
      type: MessageComponentTypes.TEXT_DISPLAY,
      content: 'Ribbit Ribbit 🐸',
    }]);
  }));
});

// ---------- roulette.js ----------
test('fuzz: roulette setup respects generated bullet, player, and mode selections', () => {
  fc.assert(fc.property(
    fc.integer({ min: 1, max: 6 }),
    fc.integer({ min: 0, max: 6 }),
    fc.constantFrom('first_death', 'last_standing'),
    (bulletCount, maxJoiners, mode) => {
      const { gameId, lobbyResponse } = setupRouletteLobby(bulletCount, maxJoiners, mode);
      const components = lobbyResponse.response.data.components;
      assert.match(components[0].content, new RegExp(`\\*\\*${bulletCount}\\*\\* bullet`));
      assert.match(components[0].content, new RegExp(`1/${maxJoiners + 1}`));
      if (maxJoiners === 0) {
        assert.equal(components[1].components.length, 1);
        assert.equal(components[1].components[0].custom_id, `${ROULETTE_START_PREFIX}${gameId}`);
      } else {
        assert.match(components[0].content, new RegExp(mode === 'last_standing' ? 'last person standing' : 'first death'));
        assert.deepEqual(
          components[1].components.map(({ custom_id }) => custom_id),
          [`${ROULETTE_JOIN_PREFIX}${gameId}`, `${ROULETTE_START_PREFIX}${gameId}`],
        );
      }
    },
  ));
});

test('fuzz: invalid roulette bullet selections are rejected without advancing setup', () => {
  const invalidValue = fc.oneof(
    fc.constant(undefined),
    fc.constant(false),
    fc.integer({ min: -100, max: 0 }),
    fc.integer({ min: 7, max: 100 }),
    fc.double({ min: -100, max: 100, noNaN: true }).filter(
      (value) => !Number.isInteger(value) || value < 1 || value > 6,
    ),
    fc.string({ maxLength: 12 }).filter(
      (value) => !Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 6,
    ),
  );

  fc.assert(fc.property(invalidValue, (value) => {
    rouletteCounter += 1;
    const gameId = `fuzz-roulette-invalid-${rouletteCounter}`;
    const setup = handleRoulette(rouletteInteraction(gameId, 'host'));
    const bulletSelectId = setup.data.components[1].components[0].custom_id;
    const rejected = handleRouletteComponent(
      bulletSelectId,
      rouletteInteraction(gameId, 'host', [value]),
    );
    assert.ok(rejected.response.data.flags & InteractionResponseFlags.EPHEMERAL);
    assert.match(rejected.response.data.components[0].content, /Choose between 1 and 6 bullets/);

    const accepted = handleRouletteComponent(
      bulletSelectId,
      rouletteInteraction(gameId, 'host', ['1']),
    );
    assert.equal(accepted.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.equal(accepted.response.data.components[1].components[0].custom_id, `${ROULETTE_PLAYERS_PREFIX}${gameId}`);
  }));
});

test('fuzz: roulette chambers contain the selected bullet count', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 6 }), (bulletCount) => {
    const blankCount = 7 - bulletCount;
    const { gameId, lobbyResponse } = setupRouletteLobby(bulletCount, 0);
    const startId = lobbyResponse.response.data.components[1].components[0].custom_id;
    const originalRandom = Math.random;
    const shuffleDraws = Array.from({ length: 6 }, (_, index) => {
      const chamberIndex = 6 - index;
      const swapIndex = chamberIndex >= blankCount ? index : chamberIndex;
      return (swapIndex + 0.5) / (chamberIndex + 1);
    });
    let randomCalls = 0;
    Math.random = () => (randomCalls < shuffleDraws.length ? shuffleDraws[randomCalls++] : 0);
    try {
      const started = handleRouletteComponent(startId, rouletteInteraction(gameId, 'host'));
      const shootId = `${ROULETTE_BUTTON_PREFIX}${gameId}`;
      assert.equal(started.response.data.components[1].components[0].custom_id, shootId);

      for (let shot = 0; shot < blankCount; shot += 1) {
        const result = handleRouletteComponent(shootId, rouletteInteraction(gameId, 'host'));
        const content = result.response.data.components[0].content;
        const blanksRemaining = blankCount - shot - 1;
        const chambersRemaining = 6 - shot;
        assert.match(content, /got a blank/);
        assert.match(
          content,
          new RegExp(`\\*\\*${blanksRemaining}\\*\\* blanks? and \\\*\\*${chambersRemaining}\\*\\* chambers? remain`),
        );
      }

      const death = handleRouletteComponent(shootId, rouletteInteraction(gameId, 'host'));
      const deathContent = death.response.data.components[0].content;
      assert.match(deathContent, /found a real bullet/);
      assert.match(deathContent, new RegExp(`survived \\\*\\*${blankCount}\\*\\* blanks? before dying`));
      assert.match(deathContent, new RegExp(`\\*\\*${blankCount}\\*\\* shots? were survived in total`));
      const ended = handleRouletteComponent(shootId, rouletteInteraction(gameId, 'host'));
      assert.match(ended.response.data.components[0].content, /no longer active/);
    } finally {
      Math.random = originalRandom;
    }
  }));
});

// ---------- water.js ----------
function modalReq(value, body = {}) {
  return {
    body: {
      channel_id: 'channel-1',
      member: { user: { id: 'user-1' } },
      data: { components: [{ components: [{ custom_id: WATER_INTERVAL_INPUT_ID, value }] }] },
      ...body,
    },
  };
}

const intervalError = 'Enter a whole number between 1 and 1440 minutes.';
const isStarted = (result) => result.response?.type === InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE;

test('fuzz: water accepts exactly the whole numbers from 1 to 1440', () => {
  // boundary values are mixed in so the edges of the range are always tried
  const minutesArb = fc.oneof(fc.integer({ min: -200, max: 3000 }), fc.constantFrom(-1, 0, 1, 2, 1439, 1440, 1441));
  fc.assert(fc.property(minutesArb, (minutes) => {
    const result = handleModalSubmit(modalReq(String(minutes)));
    if (minutes >= 1 && minutes <= 1440) {
      assert.ok(isStarted(result));
    } else {
      assert.equal(result.data.content, intervalError);
    }
  }));
});

test('fuzz: water handles any text or decimal input without crashing', () => {
  fc.assert(fc.property(fc.double(), (number) => {
    const result = handleModalSubmit(modalReq(String(number)));
    const valid = Number.isInteger(number) && number >= 1 && number <= 1440;
    assert.equal(isStarted(result), valid);
    if (!valid) assert.equal(result.data.content, intervalError);
  }));
  fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 8 }), fc.constant(undefined)), (text) => {
    const result = handleModalSubmit(modalReq(text));
    assert.ok(isStarted(result) || result.type === InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  }));
});

test('fuzz: Flashcards handles malformed and unknown component IDs without crashing',
  () => {
    const inputs = [
      '',
      ':',
      'flashcards:',
      'flashcards:answer:missing-session:0:0',
      'flashcards:answer:missing-session:-1:0',
      'flashcards:answer:missing-session:NaN:0',
      'flashcards:next:missing-session:999999',
      'not-a-component',
    ];

    let seed = 123456789;

    const random = () => {
      seed = (1664525 * seed + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const alphabet = 'abcXYZ0123:!-_';

    for (let i = 0; i < 500; i++) {
      const length = Math.floor(random() * 40);
      let value = '';

      for (let j = 0; j < length; j++) {
        value += alphabet[Math.floor(random() * alphabet.length)];
      }

      inputs.push(value);
    }

    for (const input of inputs) {
      assert.doesNotThrow(() => handleFlashcardsComponent(input));
    }
  }
);

test('fuzz: water never starts reminders without a channel or a user', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 1440 }), (minutes) => {
    const noChannel = handleModalSubmit(modalReq(String(minutes), { channel_id: undefined }));
    assert.match(noChannel.data.content, /server channel/);
    const noUser = handleModalSubmit(modalReq(String(minutes), { member: undefined, user: undefined }));
    assert.match(noUser.data.content, /could not identify/);
    const neither = handleModalSubmit(modalReq(String(minutes), { channel_id: undefined, member: undefined }));
    assert.match(neither.data.content, /server channel/);
  }));
  fc.assert(fc.property(fc.oneof(fc.integer({ min: 1441, max: 5000 }), fc.constant(1441)), (minutes) => {
    const result = handleModalSubmit(modalReq(String(minutes), { channel_id: undefined }));
    assert.equal(result.data.content, intervalError);
  }));
});

// ---------- chess.js ----------
const chessPiece = fc.constantFrom('Q', 'R', 'B', 'N', 'P', 'q', 'r', 'b', 'n', 'p');
const chessPosition = fc.record({
  whiteKing: fc.integer({ min: 0, max: 63 }),
  blackKing: fc.integer({ min: 0, max: 62 }),
  turn: fc.constantFrom('w', 'b'),
  castling: fc.constantFrom('', 'K', 'Q', 'KQ', 'k', 'q', 'kq', 'KQkq'),
  enPassant: fc.oneof(
    fc.constant(null),
    fc.integer({ min: 16, max: 23 }),
    fc.integer({ min: 40, max: 47 }),
  ),
  otherPieces: fc.array(
    fc.tuple(fc.integer({ min: 0, max: 63 }), chessPiece),
    { maxLength: 12 },
  ),
});

test('fuzz: chess message generation handles sparse positions and special-rule state', () => {
  fc.assert(fc.property(chessPosition, ({ whiteKing, blackKing, turn, castling, enPassant, otherPieces }) => {
    const board = Array(64).fill(' ');
    for (const [square, piece] of otherPieces) board[square] = piece;
    board[whiteKing] = 'K';
    const blackKingSquare = blackKing >= whiteKing ? blackKing + 1 : blackKing;
    board[blackKingSquare] = 'k';

    const message = gameMessage({
      state: { board, turn, castling, enPassant },
      lastMove: null,
    });

    const hasMovePrompt = message.includes('Move with');
    const hasTerminalResult = /Checkmate|Draw by stalemate/.test(message);
    const boardRows = message.split('\n').filter((line) => /^[1-8] \|/.test(line));

    assert.equal(typeof message, 'string');
    assert.equal(hasMovePrompt, !hasTerminalResult);
    assert.equal(boardRows.length, 8);
  }), { numRuns: 100 });
});

let chessInputCounter = 0;
const chessMoveInput = fc.oneof(
  fc.string({ maxLength: 16 }),
  fc.constantFrom('e2e4', 'e2-e4', 'e2 e4', 'e7e8q', 'e7e8n', 'resign', 'E2E4'),
);

test('fuzz: chess move input always returns a valid interaction response', () => {
  fc.assert(fc.property(chessMoveInput, (move) => {
    chessInputCounter += 1;
    const userId = `fuzz-chess-user-${chessInputCounter}`;
    handleChessCommand({
      body: { member: { user: { id: userId } }, data: { options: [] } },
    });

    const response = handleChessCommand({
      body: {
        member: { user: { id: userId } },
        data: { options: [{ name: 'move', value: move }] },
      },
    });

    assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.equal(typeof response.data.content, 'string');
    assert.ok(response.data.content.length > 0);
    if (response.data.flags !== undefined) {
      assert.ok(response.data.flags & InteractionResponseFlags.EPHEMERAL);
    }
  }), { numRuns: 100 });
});