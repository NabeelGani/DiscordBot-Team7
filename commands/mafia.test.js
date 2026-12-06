import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { handleComponent as dispatchComponent } from '../modular-architecture/component-handler.js';
import {
  MAFIA_ACTION_PREFIX,
  MAFIA_JOIN_PREFIX,
  MAFIA_TARGET_PREFIX,
  MAFIA_RESOLVE_PREFIX,
  MAFIA_RESOLVE_VOTE_PREFIX,
  MAFIA_ROLE_PREFIX,
  MAFIA_START_PREFIX,
  MAFIA_VOTE_PREFIX,
  MAFIA_VOTE_TARGET_PREFIX,
  command,
  handleCommand,
} from './mafia.js';

function interaction(gameId, userId, values = []) {
  return {
    body: {
      id: gameId,
      member: { user: { id: userId, username: userId } },
      data: { values },
    },
  };
}

async function click(customId, req) {
  let response;
  await dispatchComponent({
    ...req,
    body: { ...req.body, data: { ...req.body.data, custom_id: customId } },
  }, {
    send(value) {
      response = value;
      return value;
    },
  });
  return response;
}

async function roleOf(gameId, userId) {
  const response = await click(`${MAFIA_ROLE_PREFIX}${gameId}`, interaction(gameId, userId));
  return response.data.content.match(/\*\*(.+?)\*\*/)?.[1];
}

async function chooseNightTarget(gameId, userId, targetId) {
  const menu = await click(`${MAFIA_ACTION_PREFIX}${gameId}`, interaction(gameId, userId));
  assert.equal(menu.data.flags, InteractionResponseFlags.EPHEMERAL);
  return click(
    `${MAFIA_TARGET_PREFIX}${gameId}`,
    interaction(gameId, userId, [targetId]),
  );
}

async function chooseVote(gameId, userId, targetId) {
  const menu = await click(`${MAFIA_VOTE_PREFIX}${gameId}`, interaction(gameId, userId));
  assert.equal(menu.data.flags, InteractionResponseFlags.EPHEMERAL);
  return click(
    `${MAFIA_VOTE_TARGET_PREFIX}${gameId}`,
    interaction(gameId, userId, [targetId]),
  );
}

test('mafia command requires four players and completes a full multiplayer game', async () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'mafia'));
  assert.equal(command.name, 'mafia');

  const gameId = 'mafia-full-game-test';
  const players = ['host', 'player-two', 'player-three', 'player-four'];
  const lobby = handleCommand(interaction(gameId, players[0]));
  assert.equal(lobby.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(lobby.data.content, /At least 4 players/);

  const earlyStart = await click(
    `${MAFIA_START_PREFIX}${gameId}`,
    interaction(gameId, players[0]),
  );
  assert.match(earlyStart.data.content, /At least 4 players are required/);

  for (const playerId of players.slice(1)) {
    const joined = await click(
      `${MAFIA_JOIN_PREFIX}${gameId}`,
      interaction(gameId, playerId),
    );
    assert.equal(joined.type, InteractionResponseType.UPDATE_MESSAGE);
  }

  const started = await click(
    `${MAFIA_START_PREFIX}${gameId}`,
    interaction(gameId, players[0]),
  );
  assert.match(started.data.content, /Night 1/);

  const roleEntries = await Promise.all(players.map(async (playerId) => [
    playerId,
    await roleOf(gameId, playerId),
  ]));
  const roles = new Map(roleEntries);
  assert.deepEqual([...roles.values()].sort(), ['Detective', 'Doctor', 'Mafia', 'Villager']);

  const mafiaId = players.find((playerId) => roles.get(playerId) === 'Mafia');
  const doctorId = players.find((playerId) => roles.get(playerId) === 'Doctor');
  const detectiveId = players.find((playerId) => roles.get(playerId) === 'Detective');
  const townTarget = players.find((playerId) => roles.get(playerId) === 'Villager');

  await chooseNightTarget(gameId, mafiaId, townTarget);
  await chooseNightTarget(gameId, doctorId, townTarget);
  const investigation = await chooseNightTarget(gameId, detectiveId, mafiaId);
  assert.match(investigation.data.content, /is \*\*Mafia\*\*/);

  const changedNightChoice = await chooseNightTarget(
    gameId,
    detectiveId,
    townTarget,
  );
  assert.match(changedNightChoice.data.content, /already locked|cannot change/i);

  const day = await click(
    `${MAFIA_RESOLVE_PREFIX}${gameId}`,
    interaction(gameId, players[0]),
  );
  assert.equal(day.type, InteractionResponseType.UPDATE_MESSAGE);
  assert.match(day.data.content, /Day 1/);
  assert.match(day.data.content, /No one was eliminated/);

  for (const playerId of players) {
    const vote = await chooseVote(gameId, playerId, playerId === mafiaId ? townTarget : mafiaId);
    assert.match(vote.data.content, /Choice locked.*vote/i);
  }

  const changedVote = await chooseVote(
    gameId,
    players[0],
    players[0] === mafiaId ? townTarget : mafiaId,
  );
  assert.match(changedVote.data.content, /already locked|cannot change/i);

  const result = await click(
    `${MAFIA_RESOLVE_VOTE_PREFIX}${gameId}`,
    interaction(gameId, players[0]),
  );
  assert.equal(result.type, InteractionResponseType.UPDATE_MESSAGE, result.data.content);
  assert.match(result.data.content, /Town wins/);
  assert.match(result.data.content, /role was \*\*Mafia\*\*/);
});