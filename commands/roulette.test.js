import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import {
  ROULETTE_BUTTON_PREFIX,
  ROULETTE_JOIN_PREFIX,
  ROULETTE_PLAYERS_PREFIX,
  ROULETTE_START_PREFIX,
  handleCommand,
  handleComponent,
} from './roulette.js';

function interaction(gameId, userId, values) {
  return {
    body: {
      id: gameId,
      member: { user: { id: userId } },
      data: { values },
    },
  };
}

function setupLobby(gameId, maxJoiners, bulletCount = 2) {
  const commandResponse = handleCommand(interaction(gameId, 'host'));
  const bulletSelectId = commandResponse.data.components[1].components[0].custom_id;
  const bulletResponse = handleComponent(
    bulletSelectId,
    interaction(gameId, 'host', [String(bulletCount)]),
  );
  const playerSelectId = bulletResponse.response.data.components[1].components[0].custom_id;

  assert.equal(playerSelectId, `${ROULETTE_PLAYERS_PREFIX}${gameId}`);
  assert.deepEqual(
    bulletResponse.response.data.components[1].components[0].options.map(({ value }) => value),
    ['0', '1', '2', '3', '4', '5', '6'],
  );

  return handleComponent(
    playerSelectId,
    interaction(gameId, 'host', [String(maxJoiners)]),
  );
}

test('roulette host can start before all allowed players join and joined players can shoot', () => {
  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    const gameId = 'roulette-early-start';
    const lobbyResponse = setupLobby(gameId, 2, 1);
    const lobbyComponents = lobbyResponse.response.data.components;
    const joinId = lobbyComponents[1].components[0].custom_id;
    const startId = lobbyComponents[1].components[1].custom_id;
    assert.equal(joinId, `${ROULETTE_JOIN_PREFIX}${gameId}`);
    assert.equal(startId, `${ROULETTE_START_PREFIX}${gameId}`);

    const joined = handleComponent(joinId, interaction(gameId, 'guest'));
    assert.match(joined.response.data.components[0].content, /2\/3/);
    const joinedSecond = handleComponent(joinId, interaction(gameId, 'guest-two'));
    assert.match(joinedSecond.response.data.components[0].content, /3\/3/);

    const unauthorizedStart = handleComponent(startId, interaction(gameId, 'guest'));
    assert.equal(
      unauthorizedStart.response.type,
      InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    );
    assert.ok(unauthorizedStart.response.data.flags & InteractionResponseFlags.EPHEMERAL);
    assert.match(
      unauthorizedStart.response.data.components[0].content,
      /Only the player who started this roulette can start the game/,
    );

    const started = handleComponent(startId, interaction(gameId, 'host'));
    assert.equal(started.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.match(started.response.data.components[0].content, /Players: <@host>, <@guest>, <@guest-two>/);
    assert.match(started.response.data.components[0].content, /It's <@host>'s turn/);
    const shootId = started.response.data.components[1].components[0].custom_id;
    assert.equal(shootId, `${ROULETTE_BUTTON_PREFIX}${gameId}`);

    const outOfTurn = handleComponent(shootId, interaction(gameId, 'guest'));
    assert.equal(outOfTurn.response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.match(outOfTurn.response.data.components[0].content, /It's <@host>'s turn/);

    const hostShot = handleComponent(shootId, interaction(gameId, 'host'));
    assert.equal(hostShot.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.match(hostShot.response.data.components[0].content, /It's <@guest>'s turn/);

    const guestShot = handleComponent(shootId, interaction(gameId, 'guest'));
    assert.equal(guestShot.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.match(guestShot.response.data.components[0].content, /It's <@guest-two>'s turn/);

    const secondGuestShot = handleComponent(shootId, interaction(gameId, 'guest-two'));
    assert.equal(secondGuestShot.response.type, InteractionResponseType.UPDATE_MESSAGE);
    assert.match(secondGuestShot.response.data.components[0].content, /It's <@host>'s turn/);

    const outsiderShot = handleComponent(shootId, interaction(gameId, 'outsider'));
    assert.equal(outsiderShot.response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
    assert.ok(outsiderShot.response.data.flags & InteractionResponseFlags.EPHEMERAL);
  } finally {
    Math.random = originalRandom;
  }
});

test('roulette enforces the join limit and supports zero additional players', () => {
  const gameId = 'roulette-player-limit';
  const lobbyResponse = setupLobby(gameId, 1);
  const joinId = lobbyResponse.response.data.components[1].components[0].custom_id;
  const full = handleComponent(joinId, interaction(gameId, 'guest'));
  assert.match(full.response.data.components[0].content, /2\/2/);

  const rejected = handleComponent(joinId, interaction(gameId, 'another-guest'));
  assert.match(rejected.response.data.components[0].content, /lobby is full/);

  const soloLobby = setupLobby('roulette-solo', 0);
  assert.equal(soloLobby.response.data.components[1].components.length, 1);
  assert.equal(
    soloLobby.response.data.components[1].components[0].custom_id,
    `${ROULETTE_START_PREFIX}roulette-solo`,
  );
});

test('roulette death reports the player blank count and total survived shots', () => {
  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    const gameId = 'roulette-death-counts';
    const lobbyResponse = setupLobby(gameId, 0, 1);
    const startId = lobbyResponse.response.data.components[1].components[0].custom_id;
    const started = handleComponent(startId, interaction(gameId, 'host'));
    const shootId = started.response.data.components[1].components[0].custom_id;

    for (let shot = 0; shot < 6; shot += 1) {
      const survived = handleComponent(shootId, interaction(gameId, 'host'));
      assert.match(survived.response.data.components[0].content, /got a blank/);
    }

    const death = handleComponent(shootId, interaction(gameId, 'host'));
    const message = death.response.data.components[0].content;
    assert.match(message, /You survived \*\*6\*\* blanks before dying/);
    assert.match(message, /\*\*6\*\* shots were survived in total/);
  } finally {
    Math.random = originalRandom;
  }
});

