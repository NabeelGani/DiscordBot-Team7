import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const MAFIA_JOIN_PREFIX = 'mafia_join_';
export const MAFIA_LEAVE_PREFIX = 'mafia_leave_';
export const MAFIA_START_PREFIX = 'mafia_start_';
export const MAFIA_ROLE_PREFIX = 'mafia_role_';
export const MAFIA_ACTION_PREFIX = 'mafia_action_';
export const MAFIA_TARGET_PREFIX = 'mafia_target_';
export const MAFIA_RESOLVE_PREFIX = 'mafia_resolve_';
export const MAFIA_VOTE_PREFIX = 'mafia_vote_';
export const MAFIA_VOTE_TARGET_PREFIX = 'mafia_vote_target_';
export const MAFIA_RESOLVE_VOTE_PREFIX = 'mafia_resolve_vote_';

const MIN_PLAYERS = 4;
const MAX_PLAYERS = 25;
const games = new Map();
const ROLE_DESCRIPTIONS = {
  Mafia: 'Secretly choose a player to eliminate each night.',
  Doctor: 'Choose a player to protect from the Mafia each night.',
  Detective: 'Investigate one player each night to learn whether they are Mafia.',
  Villager: 'Discuss and vote during the day to eliminate the Mafia.',
};

export const command = {
  name: 'mafia',
  description: 'Start a multiplayer Mafia game (minimum 4 players)',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

function playerFrom(req) {
  const user = req.body.member?.user || req.body.user;
  return user?.id ? {
    id: user.id,
    name: req.body.member?.nick || user.global_name || user.username || 'Player',
  } : null;
}

function button(id, label, style = ButtonStyleTypes.SECONDARY, disabled = false) {
  return { type: MessageComponentTypes.BUTTON, custom_id: id, label, style, disabled };
}

function row(components) {
  return { type: MessageComponentTypes.ACTION_ROW, components };
}

function update(content, components = []) {
  return { response: { type: InteractionResponseType.UPDATE_MESSAGE, data: { content, components } } };
}

function whisper(content, components = []) {
  return {
    response: {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content, components, flags: InteractionResponseFlags.EPHEMERAL },
    },
  };
}

function mention(id) {
  return `<@${id}>`;
}

function playersIn(game, ids = [...game.players.keys()]) {
  return [...ids].map((id) => mention(id)).join(', ');
}

function lobbyText(game) {
  return `**Mafia lobby**\nHost: ${mention(game.hostId)}\nPlayers (${game.players.size}/${MAX_PLAYERS}): ${playersIn(game)}\nAt least ${MIN_PLAYERS} players are required to start.`;
}

function lobbyControls(game) {
  return [row([
    button(`${MAFIA_JOIN_PREFIX}${game.id}`, 'Join game', ButtonStyleTypes.SUCCESS),
    button(`${MAFIA_LEAVE_PREFIX}${game.id}`, 'Leave game'),
    button(`${MAFIA_START_PREFIX}${game.id}`, 'Start game', ButtonStyleTypes.PRIMARY),
  ])];
}

function playerControls(game, phase) {
  const controls = [button(`${MAFIA_ROLE_PREFIX}${game.id}`, 'Reveal my role')];
  if (phase === 'night') {
    controls.push(button(`${MAFIA_ACTION_PREFIX}${game.id}`, 'Night action', ButtonStyleTypes.PRIMARY));
    controls.push(button(
      `${MAFIA_RESOLVE_PREFIX}${game.id}`,
      'Resolve night',
      ButtonStyleTypes.SUCCESS,
    ));
  } else {
    controls.push(button(`${MAFIA_VOTE_PREFIX}${game.id}`, 'Vote to eliminate', ButtonStyleTypes.PRIMARY));
    controls.push(button(
      `${MAFIA_RESOLVE_VOTE_PREFIX}${game.id}`,
      'Resolve vote',
      ButtonStyleTypes.SUCCESS,
    ));
  }
  return [row(controls)];
}

function phaseText(game, phase, updateText = '') {
  const heading = phase === 'night' ? `Night ${game.round}` : `Day ${game.round}`;
  const instructions = phase === 'night'
    ? 'Living Mafia, Doctor, and Detective players submit their actions.'
    : 'Discuss, then each living player votes to eliminate someone.';
  return `**${heading}**\nLiving players: ${playersIn(game, game.alive)}\n${instructions}${updateText ? `\n${updateText}` : ''}`;
}

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [items[index], items[swap]] = [items[swap], items[index]];
  }
  return items;
}

function startRoles(game) {
  const mafiaCount = Math.max(1, Math.floor(game.players.size / 4));
  const roles = [
    ...Array(mafiaCount).fill('Mafia'),
    'Doctor',
    'Detective',
    ...Array(game.players.size - mafiaCount - 2).fill('Villager'),
  ];
  const ids = shuffle([...game.players.keys()]);
  game.roles = new Map(ids.map((id, index) => [id, roles[index]]));
  game.alive = new Set(ids);
  game.phase = 'night';
  game.round = 1;
  game.night = { mafiaVotes: new Map(), doctorTarget: null, detectiveTarget: null };
  game.votes = new Map();
}

function livingMafia(game) {
  return [...game.alive].filter((id) => game.roles.get(id) === 'Mafia');
}

function nightIsComplete(game) {
  const doctorAlive = [...game.alive].some((id) => game.roles.get(id) === 'Doctor');
  const detectiveAlive = [...game.alive].some((id) => game.roles.get(id) === 'Detective');
  return livingMafia(game).every((id) => game.night.mafiaVotes.has(id))
    && (!doctorAlive || game.night.doctorTarget !== null)
    && (!detectiveAlive || game.night.detectiveTarget !== null);
}

function targetOptions(game, playerId, role) {
  return [...game.alive]
    .filter((id) => {
      if (role === 'Mafia') return game.roles.get(id) !== 'Mafia';
      if (role === 'Detective' || role === 'Vote') return id !== playerId;
      return true;
    })
    .map((id) => game.players.get(id));
}

function targetMenu(prefix, game, options, placeholder) {
  return [row([{
    type: MessageComponentTypes.STRING_SELECT,
    custom_id: `${prefix}${game.id}`,
    placeholder,
    min_values: 1,
    max_values: 1,
    options: options.map(({ id, name }) => ({ label: name.slice(0, 100), value: id })),
  }])];
}

function voteCounts(votes) {
  const counts = new Map();
  for (const target of votes.values()) counts.set(target, (counts.get(target) || 0) + 1);
  const highest = Math.max(...counts.values());
  return [...counts].filter(([, count]) => count === highest).map(([id]) => id);
}

function winner(game) {
  const mafia = livingMafia(game).length;
  const town = game.alive.size - mafia;
  if (mafia === 0) return 'Town';
  if (mafia >= town) return 'Mafia';
  return null;
}

function finish(game, winningSide, reason) {
  games.delete(game.id);
  return update(`**${winningSide} wins!** ${reason}`);
}

export function handleCommand(req) {
  const host = playerFrom(req);
  if (!host) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content: 'Could not identify the player starting this game.', flags: InteractionResponseFlags.EPHEMERAL },
    };
  }

  const game = {
    id: req.body.id,
    hostId: host.id,
    players: new Map([[host.id, host]]),
    phase: 'lobby',
    round: 0,
    roles: new Map(),
    alive: new Set(),
    night: null,
    votes: new Map(),
  };
  games.set(game.id, game);
  return { type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { content: lobbyText(game), components: lobbyControls(game) } };
}

function handleJoin(game, player) {
  if (game.phase !== 'lobby') return whisper('This Mafia game has already started.');
  if (game.players.has(player.id)) return whisper('You are already in this Mafia game.');
  if (game.players.size >= MAX_PLAYERS) return whisper('This Mafia lobby is full.');
  game.players.set(player.id, player);
  return update(lobbyText(game), lobbyControls(game));
}

function handleLeave(game, player) {
  if (game.phase !== 'lobby') return whisper('You can only leave before the game starts.');
  if (!game.players.has(player.id)) return whisper('You are not in this Mafia game.');
  if (player.id === game.hostId) {
    games.delete(game.id);
    return update('The host cancelled this Mafia game.');
  }
  game.players.delete(player.id);
  return update(lobbyText(game), lobbyControls(game));
}

function handleStart(game, player) {
  if (player.id !== game.hostId) return whisper('Only the host can start this Mafia game.');
  if (game.phase !== 'lobby') return whisper('This Mafia game has already started.');
  if (game.players.size < MIN_PLAYERS) {
    return whisper(`At least ${MIN_PLAYERS} players are required. ${game.players.size} have joined.`);
  }
  startRoles(game);
  return update(phaseText(game, 'night'), playerControls(game, 'night'));
}

function handleAction(game, player) {
  if (game.phase !== 'night') return whisper('It is not night right now.');
  if (!game.alive.has(player.id)) return whisper('Eliminated players cannot take actions.');
  const role = game.roles.get(player.id);
  if (!['Mafia', 'Doctor', 'Detective'].includes(role)) {
    return whisper('Your role has no night action. Wait for the day vote.');
  }
  const options = targetOptions(game, player.id, role);
  const prompts = {
    Mafia: 'Choose someone to eliminate',
    Doctor: 'Choose someone to protect',
    Detective: 'Choose someone to investigate',
  };
  return whisper(prompts[role], targetMenu(MAFIA_TARGET_PREFIX, game, options, prompts[role]));
}

function handleNightTarget(game, player, req) {
  if (game.phase !== 'night' || !game.alive.has(player.id)) return whisper('You cannot submit a night action right now.');
  const role = game.roles.get(player.id);
  const targetId = req.body.data.values?.[0];
  if (!targetOptions(game, player.id, role).some(({ id }) => id === targetId)) {
    return whisper('Choose a valid living player for your action.');
  }
  if (role === 'Mafia') {
    game.night.mafiaVotes.set(player.id, targetId);
    return whisper('Your Mafia vote has been recorded.');
  }
  if (role === 'Doctor') {
    game.night.doctorTarget = targetId;
    return whisper('Your protection choice has been recorded.');
  }
  if (role === 'Detective') {
    game.night.detectiveTarget = targetId;
    return whisper(`${mention(targetId)} is ${game.roles.get(targetId) === 'Mafia' ? '**Mafia**' : 'not Mafia'}.`);
  }
  return whisper('Your role has no night action.');
}

function handleResolveNight(game, player) {
  if (player.id !== game.hostId) return whisper('Only the host can resolve the night.');
  if (game.phase !== 'night') return whisper('It is not night right now.');
  if (!nightIsComplete(game)) return whisper('Wait for every living Mafia, Doctor, and Detective to act.');

  const targets = voteCounts(game.night.mafiaVotes);
  const targetId = targets[Math.floor(Math.random() * targets.length)];
  let result;
  if (!targetId) result = 'No one was eliminated overnight.';
  else if (targetId === game.night.doctorTarget) result = 'The Doctor protected the Mafia target. No one was eliminated.';
  else {
    game.alive.delete(targetId);
    result = `${mention(targetId)} was eliminated overnight.`;
  }

  const winningSide = winner(game);
  if (winningSide) return finish(game, winningSide, result);
  game.phase = 'day';
  game.votes.clear();
  return update(phaseText(game, 'day', result), playerControls(game, 'day'));
}

function handleVote(game, player) {
  if (game.phase !== 'day') return whisper('Voting is only available during the day.');
  if (!game.alive.has(player.id)) return whisper('Eliminated players cannot vote.');
  return whisper('Choose a player to vote out', targetMenu(
    MAFIA_VOTE_TARGET_PREFIX,
    game,
    targetOptions(game, player.id, 'Vote'),
    'Choose a player',
  ));
}

function handleVoteTarget(game, player, req) {
  if (game.phase !== 'day' || !game.alive.has(player.id)) return whisper('You cannot vote right now.');
  const targetId = req.body.data.values?.[0];
  if (!targetOptions(game, player.id, 'Vote').some(({ id }) => id === targetId)) {
    return whisper('Choose a different living player.');
  }
  game.votes.set(player.id, targetId);
  return whisper('Your vote is recorded. You can change it until the host resolves the vote.');
}

function handleResolveVote(game, player) {
  if (player.id !== game.hostId) return whisper('Only the host can resolve the vote.');
  if (game.phase !== 'day') return whisper('Voting is not open right now.');
  if (game.votes.size < game.alive.size) return whisper('Wait for every living player to vote.');

  const tied = voteCounts(game.votes);
  let result = 'The vote was tied. Nobody was eliminated.';
  if (tied.length === 1) {
    const [eliminated] = tied;
    result = `${mention(eliminated)} was voted out. Their role was **${game.roles.get(eliminated)}**.`;
    game.alive.delete(eliminated);
  }
  const winningSide = winner(game);
  if (winningSide) return finish(game, winningSide, result);

  game.phase = 'night';
  game.round += 1;
  game.night = { mafiaVotes: new Map(), doctorTarget: null, detectiveTarget: null };
  return update(phaseText(game, 'night', result), playerControls(game, 'night'));
}

export function handleComponent(componentId, req) {
  const player = playerFrom(req);
  if (!player) return whisper('Could not identify the player.');
  const prefixes = [
    MAFIA_JOIN_PREFIX, MAFIA_LEAVE_PREFIX, MAFIA_START_PREFIX, MAFIA_ROLE_PREFIX,
    MAFIA_ACTION_PREFIX, MAFIA_TARGET_PREFIX, MAFIA_RESOLVE_VOTE_PREFIX,
    MAFIA_RESOLVE_PREFIX, MAFIA_VOTE_TARGET_PREFIX, MAFIA_VOTE_PREFIX,
  ];
  const prefix = prefixes.find((candidate) => componentId.startsWith(candidate));
  if (!prefix) return null;
  const game = games.get(componentId.slice(prefix.length));
  if (!game) return whisper('This Mafia game is no longer active.');

  if (prefix === MAFIA_JOIN_PREFIX) return handleJoin(game, player);
  if (prefix === MAFIA_LEAVE_PREFIX) return handleLeave(game, player);
  if (prefix === MAFIA_START_PREFIX) return handleStart(game, player);
  if (prefix === MAFIA_ROLE_PREFIX) {
    const role = game.roles.get(player.id);
    return role
      ? whisper(`Your role is **${role}**. ${ROLE_DESCRIPTIONS[role]}`)
      : whisper('You are not a player in this Mafia game.');
  }
  if (prefix === MAFIA_ACTION_PREFIX) return handleAction(game, player);
  if (prefix === MAFIA_TARGET_PREFIX) return handleNightTarget(game, player, req);
  if (prefix === MAFIA_RESOLVE_PREFIX) return handleResolveNight(game, player);
  if (prefix === MAFIA_VOTE_PREFIX) return handleVote(game, player);
  if (prefix === MAFIA_VOTE_TARGET_PREFIX) return handleVoteTarget(game, player, req);
  return handleResolveVote(game, player);
}