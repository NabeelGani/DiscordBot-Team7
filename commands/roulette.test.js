import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import {
  ROULETTE_BUTTON_PREFIX,
  ROULETTE_JOIN_PREFIX,
  ROULETTE_MODE_PREFIX,
  ROULETTE_PLAYERS_PREFIX,
  ROULETTE_START_PREFIX,
  handleCommand,
  handleComponent,
} from './roulette.js';
import { handleComponent as dispatchComponent } from '../modular-architecture/component-handler.js';

function interaction(gameId, userId, values) {
  return {
    body: {
      id: gameId,
      member: { user: { id: userId } },
      data: { values },
    },
  };
}

function setupLobby(gameId, maxJoiners, bulletCount = 2, mode = 'first_death') {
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

  const playersResponse = handleComponent(
    playerSelectId,
    interaction(gameId, 'host', [String(maxJoiners)]),
  );
  if (maxJoiners === 0) {
    return playersResponse;
  }

  const modeSelectId = playersResponse.response.data.components[1].components[0].custom_id;
  assert.equal(modeSelectId, `${ROULETTE_MODE_PREFIX}${gameId}`);
  return handleComponent(
    modeSelectId,
    interaction(gameId, 'host', [mode]),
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

test('multiplayer roulette mode selections are routed through the component dispatcher', async () => {
  const gameId = 'roulette-mode-options';
  const commandResponse = handleCommand(interaction(gameId, 'host'));
  const bulletSelectId = commandResponse.data.components[1].components[0].custom_id;
  const bulletResponse = handleComponent(
    bulletSelectId,
    interaction(gameId, 'host', ['2']),
  );
  const playersSelectId = bulletResponse.response.data.components[1].components[0].custom_id;
  const playersResponse = handleComponent(
    playersSelectId,
    interaction(gameId, 'host', ['1']),
  );

  const modeMenu = playersResponse.response.data.components[1].components[0];
  assert.equal(modeMenu.custom_id, `${ROULETTE_MODE_PREFIX}${gameId}`);
  assert.deepEqual(modeMenu.options.map(({ value }) => value), ['first_death', 'last_standing']);

  const modeInteraction = interaction(gameId, 'host', ['last_standing']);
  modeInteraction.body.data.custom_id = modeMenu.custom_id;
  const dispatchResult = {};
  await dispatchComponent(modeInteraction, {
    send(response) {
      dispatchResult.response = response;
    },
    status(statusCode) {
      dispatchResult.status = statusCode;
      return this;
    },
    json(body) {
      dispatchResult.error = body;
    },
  });

  assert.equal(dispatchResult.status, undefined);
  const lobby = dispatchResult.response;
  assert.equal(lobby.type, InteractionResponseType.UPDATE_MESSAGE);
  assert.match(lobby.data.components[0].content, /last person standing/);
  const startId = lobby.data.components[1].components[1].custom_id;
  const rejectedStart = handleComponent(startId, interaction(gameId, 'host'));
  assert.match(rejectedStart.response.data.components[0].content, /needs at least one other player/);
});

test('last-person-standing reloads after elimination and ends with the remaining player', () => {
  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    const gameId = 'roulette-last-standing';
    const lobbyResponse = setupLobby(gameId, 2, 1, 'last_standing');
    const joinId = lobbyResponse.response.data.components[1].components[0].custom_id;
    const startId = lobbyResponse.response.data.components[1].components[1].custom_id;
    handleComponent(joinId, interaction(gameId, 'guest'));
    const joined = handleComponent(joinId, interaction(gameId, 'guest-two'));
    assert.match(joined.response.data.components[0].content, /3\/3/);
    const started = handleComponent(startId, interaction(gameId, 'host'));
    const shootId = started.response.data.components[1].components[0].custom_id;

    const cycle = ['host', 'guest', 'guest-two'];
    for (let shot = 0; shot < 6; shot += 1) {
      const result = handleComponent(shootId, interaction(gameId, cycle[shot % cycle.length]));
      assert.match(result.response.data.components[0].content, /got a blank/);
    }

    const firstDeath = handleComponent(shootId, interaction(gameId, 'host'));
    assert.match(firstDeath.response.data.components[1].content, /gun has been reloaded with \*\*1\*\* bullet and \*\*6\*\* blanks/);
    assert.equal(firstDeath.response.data.components[2].components[0].custom_id, shootId);

    for (let shot = 0; shot < 6; shot += 1) {
      const playerId = shot % 2 === 0 ? 'guest' : 'guest-two';
      const result = handleComponent(shootId, interaction(gameId, playerId));
      assert.match(result.response.data.components[0].content, /got a blank/);
    }

    const finalDeath = handleComponent(shootId, interaction(gameId, 'guest'));
    assert.match(finalDeath.response.data.components[1].content, /<@guest-two> is the last person standing/);
    assert.equal(finalDeath.response.data.components.length, 2);

    const ended = handleComponent(shootId, interaction(gameId, 'guest-two'));
    assert.match(ended.response.data.components[0].content, /no longer active/);
  } finally {
    Math.random = originalRandom;
  }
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
    assert.match(message, /<@host> survived \*\*6\*\* blanks before dying/);
    assert.match(message, /\*\*6\*\* shots were survived in total/);
  } finally {
    Math.random = originalRandom;
  }
});

