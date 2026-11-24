import {
  ButtonStyleTypes,
  InteractionResponseFlags,
  InteractionResponseType,
  MessageComponentTypes,
} from 'discord-interactions';

export const ROULETTE_BUTTON_PREFIX = 'roulette_shoot_';
export const ROULETTE_SELECT_PREFIX = 'roulette_bullets_';

export const command = {
  name: 'roulette',
  description: 'Play a seven-chamber game of roulette',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
};

const activeGames = new Map();
const pendingGames = new Map();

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

export function handleCommand(req) {
  const gameId = req.body.id;
  const playerId = getUserId(req);
  pendingGames.set(gameId, playerId);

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
    if (pendingGames.get(gameId) !== playerId) {
      return {
        response: {
          type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
          data: {
            flags: InteractionResponseFlags.IS_COMPONENTS_V2 | InteractionResponseFlags.EPHEMERAL,
            components: [
              {
                type: MessageComponentTypes.TEXT_DISPLAY,
                content: 'Only the player who started this roulette can choose the bullets.',
              },
            ],
          },
        },
      };
    }
    const bulletCount = Number(req.body.data.values?.[0]);

    if (!Number.isInteger(bulletCount) || bulletCount < 1 || bulletCount > 6) {
      return {
        response: {
          type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
          data: {
            flags: InteractionResponseFlags.IS_COMPONENTS_V2 | InteractionResponseFlags.EPHEMERAL,
            components: [
              {
                type: MessageComponentTypes.TEXT_DISPLAY,
                content: 'Choose between 1 and 6 bullets.',
              },
            ],
          },
        },
      };
    }

    const chambers = shuffle([
      ...Array(bulletCount).fill('bullet'),
      ...Array(7 - bulletCount).fill('blank'),
    ]);
    activeGames.set(gameId, { playerId, chambers, survivedShots: 0 });
    pendingGames.delete(gameId);

    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: `<@${playerId}> loaded **${bulletCount}** bullet${bulletCount === 1 ? '' : 's'} into a seven-chamber roulette. **${7 - bulletCount}** blanks remain. Ready?`,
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
    return {
      response: {
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2 | InteractionResponseFlags.EPHEMERAL,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: 'This roulette game is no longer active.',
            },
          ],
        },
      },
    };
  }

  const playerId = getUserId(req);
  if (playerId !== game.playerId) {
    return {
      response: {
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2 | InteractionResponseFlags.EPHEMERAL,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: 'Only the player who started this roulette can pull the trigger.',
            },
          ],
        },
      },
    };
  }

  const shotIndex = Math.floor(Math.random() * game.chambers.length);
  const [shot] = game.chambers.splice(shotIndex, 1);

  if (shot === 'bullet') {
    activeGames.delete(gameId);
    return {
      response: {
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: {
          flags: InteractionResponseFlags.IS_COMPONENTS_V2,
          components: [
            {
              type: MessageComponentTypes.TEXT_DISPLAY,
              content: `<@${playerId}> found a real bullet.\n⠀⠀⠀⠀⢀⣀⣤⣤⣤⣤⣄⡀⠀⠀⠀⠀\n⠀⢀⣤⣾⣿⣾⣿⣿⣿⣿⣿⣿⣷⣄⠀⠀\n⢠⣾⣿⢛⣼⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⡀\n⣾⣯⣷⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣧\n⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿\n⣿⡿⠻⢿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠻⢿⡵\n⢸⡇⠀⠀⠉⠛⠛⣿⣿⠛⠛⠉⠀⠀⣿⡇\n⢸⣿⣀⠀⢀⣠⣴⡇⠹⣦⣄⡀⠀⣠⣿⡇\n⠈⠻⠿⠿⣟⣿⣿⣦⣤⣼⣿⣿⠿⠿⠟⠀\n⠀⠀⠀⠀⠸⡿⣿⣿⢿⡿⢿⠇⠀⠀⠀⠀\n⠀⠀⠀⠀⠀⠀⠈⠁⠈⠁⠀⠀⠀⠀\n⠀⠀⠀⠀𖦏 **𝖸𝗈𝗎 𝖣𝗂𝖾𝖽** 𖦏\n   ☠︎︎ You survived **${game.survivedShots}** shot${game.survivedShots === 1 ? '' : 's'} ☠︎︎`,
            },
          ],
        },
      },
    };
  }

  game.survivedShots += 1;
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
            content: `⠀⠀⠀<@${playerId}> got a blank.\n⠀⠀⠀⠀⠀⠀⠀⢰⡞⡿⡦\n⠀⠀⠀⠀⠀⠀⠀⢸⣇⠃⡇\n⠀⠀⠀⠀⠀⠀⠀⢸⣿⢁⡇\n⠀⠀⠀⠀⠀⠀⢀⣸⢿⠃⡇\n⠀⠀⠀⠀⠀⢺⠉⣿⢺⠊⡇\n⠀⠀⠀⠀⢀⢞⣶⡿⣿⣠⡇\n⢠⡔⠦⠙⠂⠉⠀⠐⢸⣿⡇\n⢸⠤⠀⠀⡀⡤⢒⡬⡻⣭⠃\n⠈⠴⠆⠃⠁⠀⠀⠓⠁⠈⠀\n**${blanksRemaining}** blank${blanksRemaining === 1 ? '' : 's'} and **${chambersRemaining}** chamber${chambersRemaining === 1 ? '' : 's'} remain. \n              𖦏 Shoot again 𖦏`,
          },
          shootButton(gameId),
        ],
      },
    },
  };
}
