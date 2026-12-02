import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const ROULETTE_BUTTON_PREFIX = 'roulette_shoot_';
export const ROULETTE_SELECT_PREFIX = 'roulette_bullets_';
export const ROULETTE_PLAYERS_PREFIX = 'roulette_players_';
export const ROULETTE_MODE_PREFIX = 'roulette_mode_';
export const ROULETTE_JOIN_PREFIX = 'roulette_join_';
export const ROULETTE_START_PREFIX = 'roulette_start_';

export const command = {
  name: 'roulette',
  description: 'Play multiplayer seven-chamber roulette',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

const activeGames = new Map();
const pendingGames = new Map();
const lobbyGames = new Map();

function getUserId(req) {
  return req.body.member?.user?.id || req.body.user?.id;
}

function shuffle(chambers) {
  for (let i = chambers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chambers[i], chambers[j]] = [chambers[j], chambers[i]];
  }
  return chambers;
}

function shootButton(gameId) {
  return {
    type: MessageComponentTypes.ACTION_ROW,
    components: [
      {
        type: MessageComponentTypes.BUTTON,
        custom_id: `${ROULETTE_BUTTON_PREFIX}${gameId}`,
        label: 'Ready - pull the trigger',
        style: ButtonStyleTypes.DANGER,
      },
    ],
  };
}

function playerCountSelect(gameId) {
  return {
    type: MessageComponentTypes.ACTION_ROW,
    components: [
      {
        type: MessageComponentTypes.STRING_SELECT,
        custom_id: `${ROULETTE_PLAYERS_PREFIX}${gameId}`,
        options: [0, 1, 2, 3, 4, 5, 6].map((count) => ({
          label: String(count),
          value: String(count),
          description: `${count} additional player${count === 1 ? '' : 's'} can join`,
        })),
      },
    ],
  };
}

function modeSelect(gameId) {
  return {
    type: MessageComponentTypes.ACTION_ROW,
    components: [
      {
        type: MessageComponentTypes.STRING_SELECT,
        custom_id: `${ROULETTE_MODE_PREFIX}${gameId}`,
        options: [
          {
            label: 'First death',
            value: 'first_death',
            description: 'End the game as soon as someone dies',
          },
          {
            label: 'Last person standing',
            value: 'last_standing',
            description: 'Reload after each death until one player remains',
          },
        ],
      },
    ],
  };
}

function createLobby(gameId, pendingGame, mode) {
  const lobby = {
    playerId: pendingGame.playerId,
    bulletCount: pendingGame.bulletCount,
    maxJoiners: pendingGame.maxJoiners,
    mode,
    players: [pendingGame.playerId],
  };
  pendingGames.delete(gameId);
  lobbyGames.set(gameId, lobby);
  return lobby;
}

function lobbyComponents(gameId, lobby) {
  const buttons = [];
  if (lobby.maxJoiners > 0) {
    buttons.push({
      type: MessageComponentTypes.BUTTON,
      custom_id: `${ROULETTE_JOIN_PREFIX}${gameId}`,
      label: 'Join',
      style: ButtonStyleTypes.PRIMARY,
      disabled: lobby.players.length >= lobby.maxJoiners + 1,
    });
  }
  buttons.push({
    type: MessageComponentTypes.BUTTON,
    custom_id: `${ROULETTE_START_PREFIX}${gameId}`,
    label: 'Start game',
    style: ButtonStyleTypes.SUCCESS,
  });

  return [
    {
      type: MessageComponentTypes.TEXT_DISPLAY,
      content: `<@${lobby.playerId}> opened a roulette game with **${lobby.bulletCount}** bullet${lobby.bulletCount === 1 ? '' : 's'}${lobby.maxJoiners > 0 ? ` (${lobby.mode === 'last_standing' ? 'last person standing' : 'first death'})` : ''}. **${lobby.players.length}/${lobby.maxJoiners + 1}** player${lobby.players.length === 1 ? '' : 's'} joined: ${lobby.players.map((id) => `<@${id}>`).join(', ')}.\nThe host can start the game at any time.`,
    },
    {
      type: MessageComponentTypes.ACTION_ROW,
      components: buttons,
    },
  ];
}

function ephemeralMessage(content) {
  return {
    response: {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.IS_COMPONENTS_V2 | InteractionResponseFlags.EPHEMERAL,
        components: [{ type: MessageComponentTypes.TEXT_DISPLAY, content }],
      },
    },
  };
}

export function handleCommand(req) {
  const gameId = req.body.id;
  const playerId = getUserId(req);
  pendingGames.set(gameId, { playerId });

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: InteractionResponseFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: MessageComponentTypes.TEXT_DISPLAY,
          content: `<@${playerId}> is setting up a seven-chamber roulette. Choose how many bullets to load.`,
        },
        {
          type: MessageComponentTypes.ACTION_ROW,
          components: [
            {
              type: MessageComponentTypes.STRING_SELECT,
              custom_id: `${ROULETTE_SELECT_PREFIX}${gameId}`,
              options: [1, 2, 3, 4, 5, 6].map((count) => ({
                label: String(count),
                value: String(count),
                description: `${count} bullet${count === 1 ? '' : 's'} loaded`,
              })),
            },
          ],
        },
      ],
    },
  };
}

export function handleComponent(componentId, req) {
  if (componentId.startsWith(ROULETTE_SELECT_PREFIX)) {
    const gameId = componentId.slice(ROULETTE_SELECT_PREFIX.length);
    const playerId = getUserId(req);
    const pendingGame = pendingGames.get(gameId);
    if (!pendingGame || pendingGame.playerId !== playerId) {
      return ephemeralMessage('Only the player who started this roulette can choose the bullets.');
    }
    const bulletCount = Number(req.body.data.values?.[0]);

    if (!Number.isInteger(bulletCount) || bulletCount < 1 || bulletCount > 6) {
      return ephemeralMessage('Choose between 1 and 6 bullets.');
    }

    pendingGame.bulletCount = bulletCount;

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: `<@${playerId}> chose **${bulletCount}** bullet${bulletCount === 1 ? '' : 's'}. How many additional people should be able to join?`,
            },
            playerCountSelect(gameId),
          ],
        },
      },
    };
  }

  if (componentId.startsWith(ROULETTE_PLAYERS_PREFIX)) {
    const gameId = componentId.slice(ROULETTE_PLAYERS_PREFIX.length);
    const playerId = getUserId(req);
    const pendingGame = pendingGames.get(gameId);
    if (!pendingGame || pendingGame.playerId !== playerId || !pendingGame.bulletCount) {
      return ephemeralMessage('Only the player who started this roulette can choose how many people can join.');
    }

    const maxJoiners = Number(req.body.data.values?.[0]);
    if (!Number.isInteger(maxJoiners) || maxJoiners < 0 || maxJoiners > 6) {
      return ephemeralMessage('Choose between 0 and 6 additional players.');
    }

    pendingGame.maxJoiners = maxJoiners;
    if (maxJoiners > 0) {
      return {
        response: {
          type: InteractionResponseType.UPDATE_MESSAGE,
          data: {
            flags: InteractionResponseFlags.IS_COMPONENTS_V2,
            components: [
              {
                type: MessageComponentTypes.TEXT_DISPLAY,
                content: 'Choose when the multiplayer roulette game should end.',
              },
              modeSelect(gameId),
            ],
          },
        },
      };
    }

    const lobby = createLobby(gameId, pendingGame, 'first_death');

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: lobbyComponents(gameId, lobby),
        },
      },
    };
  }

  if (componentId.startsWith(ROULETTE_MODE_PREFIX)) {
    const gameId = componentId.slice(ROULETTE_MODE_PREFIX.length);
    const playerId = getUserId(req);
    const pendingGame = pendingGames.get(gameId);
    if (
      !pendingGame
      || pendingGame.playerId !== playerId
      || !pendingGame.bulletCount
      || !Number.isInteger(pendingGame.maxJoiners)
      || pendingGame.maxJoiners < 1
    ) {
      return ephemeralMessage('Only the player who started this multiplayer roulette can choose its mode.');
    }

    const mode = req.body.data.values?.[0];
    if (mode !== 'first_death' && mode !== 'last_standing') {
      return ephemeralMessage('Choose either first death or last person standing.');
    }

    const lobby = createLobby(gameId, pendingGame, mode);
    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: lobbyComponents(gameId, lobby),
        },
      },
    };
  }

  if (componentId.startsWith(ROULETTE_JOIN_PREFIX)) {
    const gameId = componentId.slice(ROULETTE_JOIN_PREFIX.length);
    const lobby = lobbyGames.get(gameId);
    if (!lobby) {
      return ephemeralMessage('This roulette lobby is no longer open.');
    }

    const playerId = getUserId(req);
    if (lobby.players.includes(playerId)) {
      return ephemeralMessage('You have already joined this roulette game.');
    }
    if (lobby.players.length >= lobby.maxJoiners + 1) {
      return ephemeralMessage('This roulette lobby is full.');
    }

    lobby.players.push(playerId);
    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: lobbyComponents(gameId, lobby),
        },
      },
    };
  }

  if (componentId.startsWith(ROULETTE_START_PREFIX)) {
    const gameId = componentId.slice(ROULETTE_START_PREFIX.length);
    const lobby = lobbyGames.get(gameId);
    if (!lobby) {
      return ephemeralMessage('This roulette lobby is no longer open.');
    }

    const playerId = getUserId(req);
    if (playerId !== lobby.playerId) {
      return ephemeralMessage('Only the player who started this roulette can start the game.');
    }
    if (lobby.mode === 'last_standing' && lobby.players.length < 2) {
      return ephemeralMessage('Last person standing mode needs at least one other player to join.');
    }

    const chambers = shuffle([
      ...Array(lobby.bulletCount).fill('bullet'),
      ...Array(7 - lobby.bulletCount).fill('blank'),
    ]);
    activeGames.set(gameId, {
      playerId: lobby.playerId,
      players: lobby.players,
      bulletCount: lobby.bulletCount,
      mode: lobby.mode,
      currentPlayerIndex: 0,
      chambers,
      playerSurvivedShots: new Map(lobby.players.map((id) => [id, 0])),
      survivedShots: 0,
    });
    lobbyGames.delete(gameId);

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: `<@${lobby.playerId}> started the roulette with **${lobby.bulletCount}** bullet${lobby.bulletCount === 1 ? '' : 's'} and **${7 - lobby.bulletCount}** blanks. Players: ${lobby.players.map((id) => `<@${id}>`).join(', ')}. It's <@${lobby.players[0]}>'s turn.`,
            },
            shootButton(gameId),
          ],
        },
      },
    };
  }

  const gameId = componentId.slice(ROULETTE_BUTTON_PREFIX.length);
  const game = activeGames.get(gameId);

  if (!game) {
    return ephemeralMessage('This roulette game is no longer active.');
  }

  const playerId = getUserId(req);
  if (!game.players.includes(playerId)) {
    return ephemeralMessage('Only players who joined this roulette can pull the trigger.');
  }
  const currentPlayerId = game.players[game.currentPlayerIndex];
  if (playerId !== currentPlayerId) {
    return ephemeralMessage(`It's <@${currentPlayerId}>'s turn to pull the trigger.`);
  }

  const shotIndex = Math.floor(Math.random() * game.chambers.length);
  const [shot] = game.chambers.splice(shotIndex, 1);

  if (shot === 'bullet') {
    const playerSurvivedShots = game.playerSurvivedShots.get(playerId);
    let deathOutcome = '';
    if (game.mode === 'last_standing') {
      game.players.splice(game.currentPlayerIndex, 1);
      if (game.players.length === 1) {
        deathOutcome = `<@${playerId}> is eliminated. 🏆 <@${game.players[0]}> is the last person standing!`;
        activeGames.delete(gameId);
      } else {
        game.currentPlayerIndex %= game.players.length;
        game.chambers = shuffle([
          ...Array(game.bulletCount).fill('bullet'),
          ...Array(7 - game.bulletCount).fill('blank'),
        ]);
        deathOutcome = `<@${playerId}> is eliminated. The gun has been reloaded with **${game.bulletCount}** bullet${game.bulletCount === 1 ? '' : 's'} and **${7 - game.bulletCount}** blanks. It's <@${game.players[game.currentPlayerIndex]}>'s turn.`;
      }
    } else {
      activeGames.delete(gameId);
    }
    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: `<@${playerId}> found a real bullet.\n⠀⠀⠀⠀⢀⣀⣤⣤⣤⣤⣄⡀⠀⠀⠀⠀\n⠀⢀⣤⣾⣿⣾⣿⣿⣿⣿⣿⣿⣷⣄⠀⠀\n⢠⣾⣿⢛⣼⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⡀\n⣾⣯⣷⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣧\n⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿\n⣿⡿⠻⢿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠻⢿⡵\n⢸⡇⠀⠀⠉⠛⠛⣿⣿⠛⠛⠉⠀⠀⣿⡇\n⢸⣿⣀⠀⢀⣠⣴⡇⠹⣦⣄⡀⠀⣠⣿⡇\n⠈⠻⠿⠿⣟⣿⣿⣦⣤⣼⣿⣿⠿⠿⠟⠀\n⠀⠀⠀⠀⠸⡿⣿⣿⢿⡿⢿⠇⠀⠀⠀⠀\n⠀⠀⠀⠀⠀⠀⠈⠁⠈⠁⠀⠀⠀⠀\n𖦏 **<@${playerId}> 𝖣𝗂𝖾𝖽** 𖦏\n ☠︎ <@${playerId}> survived **${playerSurvivedShots}** blank${playerSurvivedShots === 1 ? '' : 's'} before dying ☠︎ \n💥 **${game.survivedShots}** shot${game.survivedShots === 1 ? '' : 's'} were survived in total ︎💥`,
            },
            ...(deathOutcome ? [{
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: deathOutcome,
            }] : []),
            ...(game.mode === 'last_standing' && game.players.length > 1 ? [shootButton(gameId)] : []),
          ],
        },
      },
    };
  }

  game.survivedShots += 1;
  game.playerSurvivedShots.set(
    playerId,
    game.playerSurvivedShots.get(playerId) + 1,
  );
  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
  const nextPlayerId = game.players[game.currentPlayerIndex];
  const blanksRemaining = game.chambers.filter((chamber) => chamber === 'blank').length;
  const chambersRemaining = game.chambers.length;
  return {
    response: {
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: {
        flags: InteractionResponseFlags.IS_COMPONENTS_V2,
        components: [
          {
            type: MessageComponentTypes.TEXT_DISPLAY,
            content: `⠀⠀⠀<@${playerId}> got a blank.\n⠀⠀⠀⠀⠀⠀⠀⢰⡞⡿⡦\n⠀⠀⠀⠀⠀⠀⠀⢸⣇⠃⡇\n⠀⠀⠀⠀⠀⠀⠀⢸⣿⢁⡇\n⠀⠀⠀⠀⠀⠀⢀⣸⢿⠃⡇\n⠀⠀⠀⠀⠀⢺⠉⣿⢺⠊⡇\n⠀⠀⠀⠀⢀⢞⣶⡿⣿⣠⡇\n⢠⡔⠦⠙⠂⠉⠀⠐⢸⣿⡇\n⢸⠤⠀⠀⡀⡤⢒⡬⡻⣭⠃\n⠈⠴⠆⠃⠁⠀⠀⠓⠁⠈⠀\n**${blanksRemaining}** blank${blanksRemaining === 1 ? '' : 's'} and **${chambersRemaining}** chamber${chambersRemaining === 1 ? '' : 's'} remain. It's <@${nextPlayerId}>'s turn.`,
          },
          shootButton(gameId),
        ],
      },
    },
  };
}
