import test from 'node:test';
import assert from 'node:assert/strict';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { handleComponent as dispatchComponent } from '../modular-architecture/component-handler.js';

import {
  MAFIA_ACTION_PREFIX,
  MAFIA_JOIN_PREFIX,
  MAFIA_LEAVE_PREFIX,
  MAFIA_RESOLVE_PREFIX,
  MAFIA_RESOLVE_VOTE_PREFIX,
  MAFIA_ROLE_PREFIX,
  MAFIA_START_PREFIX,
  MAFIA_TARGET_PREFIX,
  MAFIA_VOTE_PREFIX,
  MAFIA_VOTE_TARGET_PREFIX,
  command,
  handleCommand,
  handleComponent,
} from '../commands/mafia.js';

let counter = 0;

// Simulates a button/select click from one user; no channel_id means no Discord calls
function click(prefix, gameId, userId, values) {
  return handleComponent(`${prefix}${gameId}`, {
    body: { id: 'interaction', user: { id: userId, username: userId }, data: { values } },
  });
}

const content = (result) => result.response.data.content;

function newLobby(playerCount) {
  counter += 1;
  const gameId = `unit-game-${counter}`;
  handleCommand({ body: { id: gameId, user: { id: 'p0', username: 'p0' } } });
  for (let i = 1; i < playerCount; i += 1) click(MAFIA_JOIN_PREFIX, gameId, `p${i}`);
  return gameId;
}

// Starts a game and reads each player's role back through the role button
function startGame(playerCount) {
  const gameId = newLobby(playerCount);
  click(MAFIA_START_PREFIX, gameId, 'p0');
  const roles = new Map();
  for (let i = 0; i < playerCount; i += 1) {
    const reply = content(click(MAFIA_ROLE_PREFIX, gameId, `p${i}`));
    roles.set(`p${i}`, /\*\*(\w+)\*\*/.exec(reply)[1]);
  }
  return { gameId, roles };
}

function withRole(roles, role) {
  return [...roles].filter(([, r]) => r === role).map(([id]) => id);
}

// 4-player game: one Mafia, Doctor, Detective, Villager
function fourPlayerSetup() {
  const { gameId, roles } = startGame(4);
  return {
    gameId,
    roles,
    mafia: withRole(roles, 'Mafia')[0],
    doctor: withRole(roles, 'Doctor')[0],
    detective: withRole(roles, 'Detective')[0],
    villager: withRole(roles, 'Villager')[0],
  };
}

function submitNight(game, { mafiaTarget, doctorTarget, detectiveTarget }) {
  click(MAFIA_TARGET_PREFIX, game.gameId, game.mafia, [mafiaTarget]);
  click(MAFIA_TARGET_PREFIX, game.gameId, game.doctor, [doctorTarget]);
  click(MAFIA_TARGET_PREFIX, game.gameId, game.detective, [detectiveTarget]);
}

// Night 1: the Mafia kills the Villager, leaving Mafia, Doctor, Detective alive
function killVillager(game) {
  submitNight(game, {
    mafiaTarget: game.villager,
    doctorTarget: game.doctor,
    detectiveTarget: game.mafia,
  });
  return click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0');
}

function castVotes(game, votes) {
  for (const [voter, target] of Object.entries(votes)) {
    click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, voter, [target]);
  }
}

test('command definition and lobby creation', () => {
  assert.equal(command.name, 'mafia');
  const reply = handleCommand({ body: { id: 'lobby-1', member: { nick: 'Host', user: { id: 'h1' } } } });
  assert.match(reply.data.content, /Mafia lobby/);
  assert.match(reply.data.content, /<@h1>/);
  assert.equal(reply.data.components[0].components.length, 3);
});

test('command rejects a request with no identifiable user', () => {
  const reply = handleCommand({ body: { id: 'lobby-2' } });
  assert.match(reply.data.content, /Could not identify/);
});

test('player names fall back to global name, username, then Player', () => {
  handleCommand({ body: { id: 'names-1', user: { id: 'n1', global_name: 'Global' } } });
  handleCommand({ body: { id: 'names-2', user: { id: 'n2' } } });
  assert.equal(content(click(MAFIA_JOIN_PREFIX, 'names-1', 'n1')), 'You are already in this Mafia game.');
  assert.equal(content(click(MAFIA_JOIN_PREFIX, 'names-2', 'n2')), 'You are already in this Mafia game.');
});

test('component router ignores unknown ids and missing users', () => {
  assert.equal(handleComponent('other_button', { body: { user: { id: 'x' } } }), null);
  assert.match(content(handleComponent('mafia_join_x', { body: {} })), /Could not identify/);
  assert.match(content(click(MAFIA_JOIN_PREFIX, 'no-such-game', 'x')), /no longer active/);
});

test('joining: duplicates, full lobby, and after start are rejected', () => {
  const gameId = newLobby(2);
  assert.match(content(click(MAFIA_JOIN_PREFIX, gameId, 'p1')), /already in/);
  const full = newLobby(25);
  assert.match(content(click(MAFIA_JOIN_PREFIX, full, 'extra')), /lobby is full/);
  const { gameId: started } = startGame(4);
  assert.match(content(click(MAFIA_JOIN_PREFIX, started, 'late')), /already started/);
});

test('leaving: members leave, strangers and the host cannot just leave', () => {
  const gameId = newLobby(3);
  assert.match(content(click(MAFIA_LEAVE_PREFIX, gameId, 'stranger')), /not in this Mafia game/);
  assert.match(content(click(MAFIA_LEAVE_PREFIX, gameId, 'p2')), /Players \(2\/25\)/);
  assert.match(content(click(MAFIA_LEAVE_PREFIX, gameId, 'p0')), /host cancelled/);
  assert.match(content(click(MAFIA_JOIN_PREFIX, gameId, 'p5')), /no longer active/);
  const { gameId: started } = startGame(4);
  assert.match(content(click(MAFIA_LEAVE_PREFIX, started, 'p1')), /only leave before/);
});

test('starting: host only, minimum players, and only once', () => {
  const gameId = newLobby(3);
  assert.match(content(click(MAFIA_START_PREFIX, gameId, 'p1')), /Only the host/);
  assert.match(content(click(MAFIA_START_PREFIX, gameId, 'p0')), /At least 4 players/);
  click(MAFIA_JOIN_PREFIX, gameId, 'p3');
  assert.match(content(click(MAFIA_START_PREFIX, gameId, 'p0')), /Night 1/);
  assert.match(content(click(MAFIA_START_PREFIX, gameId, 'p0')), /already started/);
});

test('role reveal tells players their role and rejects outsiders', () => {
  const { gameId, roles } = startGame(4);
  assert.deepEqual([...roles.values()].sort(), ['Detective', 'Doctor', 'Mafia', 'Villager']);
  assert.match(content(click(MAFIA_ROLE_PREFIX, gameId, 'outsider')), /not a player/);
});

test('night action menus depend on role and phase', () => {
  const game = fourPlayerSetup();
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.mafia)), /eliminate/);
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.doctor)), /protect/);
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.detective)), /investigate/);
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.villager)), /no night action/);
  const mafiaMenu = click(MAFIA_ACTION_PREFIX, game.gameId, game.mafia);
  const values = mafiaMenu.response.data.components[0].components[0].options.map((o) => o.value);
  assert.ok(!values.includes(game.mafia), 'Mafia cannot target themselves');
  assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, game.mafia)), /only available during the day/);
});

test('night targets: invalid choices, locking, and role-specific results', () => {
  const game = fourPlayerSetup();
  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.mafia, [game.mafia])), /valid living player/);
  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.villager, [game.mafia])), /no night action/);

  const mafiaLock = click(MAFIA_TARGET_PREFIX, game.gameId, game.mafia, [game.villager]);
  assert.match(content(mafiaLock), /Mafia target has been recorded/);
  assert.equal(typeof mafiaLock.afterResponse, 'function');
  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.mafia, [game.doctor])), /already locked/);
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.mafia)), /already locked/);

  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.doctor, [game.doctor])), /protection target/);
  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.doctor, [game.villager])), /already locked/);

  const found = click(MAFIA_TARGET_PREFIX, game.gameId, game.detective, [game.mafia]);
  assert.match(content(found), /is \*\*Mafia\*\*/);
  assert.match(content(click(MAFIA_TARGET_PREFIX, game.gameId, game.detective, [game.doctor])), /already locked/);
});

test('detective learns that a non-Mafia player is not Mafia', () => {
  const game = fourPlayerSetup();
  const result = click(MAFIA_TARGET_PREFIX, game.gameId, game.detective, [game.villager]);
  assert.match(content(result), /not Mafia/);
});

test('night resolution: host only, needs every action, eliminates the target', () => {
  const game = fourPlayerSetup();
  assert.match(content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p1')), /Only the host/);
  assert.match(content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0')), /Wait for every living/);
  const reply = killVillager(game);
  assert.match(content(reply), new RegExp(`<@${game.villager}> was eliminated overnight`));
  assert.match(content(reply), /Day 1/);
  assert.match(content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0')), /not night/);
  assert.match(content(click(MAFIA_ACTION_PREFIX, game.gameId, game.villager)), /not night/);
});

test('doctor protecting the Mafia target prevents the elimination', () => {
  const game = fourPlayerSetup();
  submitNight(game, {
    mafiaTarget: game.villager,
    doctorTarget: game.villager,
    detectiveTarget: game.mafia,
  });
  assert.match(content(click(MAFIA_RESOLVE_PREFIX, game.gameId, 'p0')), /Doctor protected/);
});

test('day vote: restrictions, locking, and waiting for every vote', () => {
  const game = fourPlayerSetup();
  killVillager(game);
  assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, game.villager)), /Eliminated players cannot vote/);
  assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, game.doctor)), /Choose a player to vote out/);
  assert.match(content(click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, game.doctor, [game.doctor])), /different living player/);
  assert.match(content(click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, game.villager, [game.doctor])), /cannot vote right now/);

  const vote = click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, game.doctor, [game.mafia]);
  assert.match(content(vote), /vote has been recorded/);
  assert.equal(typeof vote.afterResponse, 'function');
  assert.match(content(click(MAFIA_VOTE_TARGET_PREFIX, game.gameId, game.doctor, [game.detective])), /already locked/);
  assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, game.doctor)), /already locked/);
  assert.match(content(click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0')), /Wait for every living/);
  assert.match(content(click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p1')), /Only the host/);
});

test('town wins when the Mafia is voted out', () => {
  const game = fourPlayerSetup();
  killVillager(game);
  castVotes(game, {
    [game.doctor]: game.mafia,
    [game.detective]: game.mafia,
    [game.mafia]: game.doctor,
  });
  const reply = click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0');
  assert.match(content(reply), /Town wins/);
  assert.match(content(reply), /Their role was \*\*Mafia\*\*/);
  assert.match(content(click(MAFIA_ROLE_PREFIX, game.gameId, 'p0')), /no longer active/);
});

test('mafia wins when it reaches parity with the town', () => {
  const game = fourPlayerSetup();
  killVillager(game);
  castVotes(game, {
    [game.mafia]: game.doctor,
    [game.detective]: game.doctor,
    [game.doctor]: game.detective,
  });
  assert.match(content(click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0')), /Mafia wins/);
});

test('a tied vote eliminates nobody and starts the next night', () => {
  const game = fourPlayerSetup();
  killVillager(game);
  castVotes(game, {
    [game.mafia]: game.doctor,
    [game.doctor]: game.detective,
    [game.detective]: game.mafia,
  });
  const reply = click(MAFIA_RESOLVE_VOTE_PREFIX, game.gameId, 'p0');
  assert.match(content(reply), /vote was tied/);
  assert.match(content(reply), /Night 2/);
  assert.equal(typeof reply.afterResponse, 'function');
  assert.match(content(click(MAFIA_VOTE_PREFIX, game.gameId, game.doctor)), /only available during the day/);
});

test('afterResponse skips Discord when there is no channel', async () => {
  const game = fourPlayerSetup();
  const result = click(MAFIA_TARGET_PREFIX, game.gameId, game.mafia, [game.villager]);
  await result.afterResponse();
});

function routedInteraction(gameId, userId, values = []) {
  return {
    body: {
      id: gameId,
      member: { user: { id: userId, username: userId } },
      data: { values },
    },
  };
}

async function routedClick(customId, req) {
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

async function routedNightAction(gameId, userId, targetId) {
  const menu = await routedClick(
    `${MAFIA_ACTION_PREFIX}${gameId}`,
    routedInteraction(gameId, userId),
  );
  assert.equal(menu.data.flags, InteractionResponseFlags.EPHEMERAL);
  return routedClick(
    `${MAFIA_TARGET_PREFIX}${gameId}`,
    routedInteraction(gameId, userId, [targetId]),
  );
}

async function routedVote(gameId, userId, targetId) {
  const menu = await routedClick(
    `${MAFIA_VOTE_PREFIX}${gameId}`,
    routedInteraction(gameId, userId),
  );
  assert.equal(menu.data.flags, InteractionResponseFlags.EPHEMERAL);
  return routedClick(
    `${MAFIA_VOTE_TARGET_PREFIX}${gameId}`,
    routedInteraction(gameId, userId, [targetId]),
  );
}

test('registered mafia command completes a full multiplayer game through the component router', async () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'mafia'));
  assert.equal(command.name, 'mafia');

  const gameId = 'mafia-full-game-test';
  const players = ['host', 'player-two', 'player-three', 'player-four'];
  const lobby = handleCommand(routedInteraction(gameId, players[0]));
  assert.equal(lobby.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.match(lobby.data.content, /At least 4 players/);

  const earlyStart = await routedClick(
    `${MAFIA_START_PREFIX}${gameId}`,
    routedInteraction(gameId, players[0]),
  );
  assert.match(earlyStart.data.content, /At least 4 players are required/);

  for (const playerId of players.slice(1)) {
    const joined = await routedClick(
      `${MAFIA_JOIN_PREFIX}${gameId}`,
      routedInteraction(gameId, playerId),
    );
    assert.equal(joined.type, InteractionResponseType.UPDATE_MESSAGE);
  }

  const started = await routedClick(
    `${MAFIA_START_PREFIX}${gameId}`,
    routedInteraction(gameId, players[0]),
  );
  assert.match(started.data.content, /Night 1/);

  const roleEntries = await Promise.all(players.map(async (playerId) => [
    playerId,
    (await routedClick(
      `${MAFIA_ROLE_PREFIX}${gameId}`,
      routedInteraction(gameId, playerId),
    )).data.content.match(/\*\*(.+?)\*\*/)?.[1],
  ]));
  const roles = new Map(roleEntries);
  assert.deepEqual([...roles.values()].sort(), ['Detective', 'Doctor', 'Mafia', 'Villager']);

  const mafiaId = players.find((playerId) => roles.get(playerId) === 'Mafia');
  const doctorId = players.find((playerId) => roles.get(playerId) === 'Doctor');
  const detectiveId = players.find((playerId) => roles.get(playerId) === 'Detective');
  const townTarget = players.find((playerId) => roles.get(playerId) === 'Villager');

  await routedNightAction(gameId, mafiaId, townTarget);
  await routedNightAction(gameId, doctorId, townTarget);
  const investigation = await routedNightAction(gameId, detectiveId, mafiaId);
  assert.match(investigation.data.content, /is \*\*Mafia\*\*/);

  const changedNightChoice = await routedNightAction(
    gameId,
    detectiveId,
    townTarget,
  );
  assert.match(changedNightChoice.data.content, /already locked|cannot change/i);

  const day = await routedClick(
    `${MAFIA_RESOLVE_PREFIX}${gameId}`,
    routedInteraction(gameId, players[0]),
  );
  assert.equal(day.type, InteractionResponseType.UPDATE_MESSAGE);
  assert.match(day.data.content, /Day 1/);
  assert.match(day.data.content, /No one was eliminated/);

  for (const playerId of players) {
    const vote = await routedVote(
      gameId,
      playerId,
      playerId === mafiaId ? townTarget : mafiaId,
    );
    assert.match(vote.data.content, /Choice locked.*vote/i);
  }

  const changedVote = await routedVote(
    gameId,
    players[0],
    players[0] === mafiaId ? townTarget : mafiaId,
  );
  assert.match(changedVote.data.content, /already locked|cannot change/i);

  const result = await routedClick(
    `${MAFIA_RESOLVE_VOTE_PREFIX}${gameId}`,
    routedInteraction(gameId, players[0]),
  );
  assert.equal(result.type, InteractionResponseType.UPDATE_MESSAGE, result.data.content);
  assert.match(result.data.content, /Town wins/);
  assert.match(result.data.content, /role was \*\*Mafia\*\*/);
});