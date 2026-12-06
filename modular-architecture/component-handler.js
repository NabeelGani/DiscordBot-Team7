// These imports allow this code to have access to handlers and IDs
import {
  ACCEPT_BUTTON_PREFIX,
  handleComponent as handleChallengeComponent,
  SELECT_CHOICE_PREFIX,
} from '../commands/challenge.js';
import {
  BUTTON_COMPONENT_ID,
  handleComponent as handleTestButtonComponent,
} from '../commands/test-button.js';
import {
  handleComponent as handleTestSelectComponent,
  SELECT_COMPONENT_ID,
} from '../commands/test-select.js';

import {
  ROULETTE_BUTTON_PREFIX,
  ROULETTE_JOIN_PREFIX,
  ROULETTE_MODE_PREFIX,
  ROULETTE_PLAYERS_PREFIX,
  ROULETTE_SELECT_PREFIX,
  ROULETTE_START_PREFIX,
  handleComponent as handleRouletteComponent,
} from '../commands/roulette.js';

import {
  WATER_CANCEL_PREFIX,
  handleComponent as handleWaterComponent,
} from '../commands/water.js';
import {
  MAFIA_ACTION_PREFIX,
  MAFIA_JOIN_PREFIX,
  MAFIA_LEAVE_PREFIX,
  MAFIA_TARGET_PREFIX,
  MAFIA_RESOLVE_PREFIX,
  MAFIA_RESOLVE_VOTE_PREFIX,
  MAFIA_ROLE_PREFIX,
  MAFIA_START_PREFIX,
  MAFIA_VOTE_PREFIX,
  MAFIA_VOTE_TARGET_PREFIX,
  handleComponent as handleMafiaComponent,
} from '../commands/mafia.js';
import {
  FLASHCARDS_COMPONENT_PREFIX,
  handleComponent as handleFlashcardsComponent,
} from '../commands/flashcards.js';

// Create a Map to quickly get our handler by ID
const componentHandlers = {
  [BUTTON_COMPONENT_ID]: handleTestButtonComponent,
  [SELECT_COMPONENT_ID]: handleTestSelectComponent,
  [ACCEPT_BUTTON_PREFIX]: handleChallengeComponent,
  [SELECT_CHOICE_PREFIX]: handleChallengeComponent,
  [ROULETTE_BUTTON_PREFIX]: handleRouletteComponent,
  [ROULETTE_JOIN_PREFIX]: handleRouletteComponent,
  [ROULETTE_MODE_PREFIX]: handleRouletteComponent,
  [ROULETTE_PLAYERS_PREFIX]: handleRouletteComponent,
  [ROULETTE_SELECT_PREFIX]: handleRouletteComponent,
  [ROULETTE_START_PREFIX]: handleRouletteComponent,
  [WATER_CANCEL_PREFIX]: handleWaterComponent,
  [MAFIA_JOIN_PREFIX]: handleMafiaComponent,
  [MAFIA_LEAVE_PREFIX]: handleMafiaComponent,
  [MAFIA_START_PREFIX]: handleMafiaComponent,
  [MAFIA_ROLE_PREFIX]: handleMafiaComponent,
  [MAFIA_ACTION_PREFIX]: handleMafiaComponent,
  [MAFIA_TARGET_PREFIX]: handleMafiaComponent,
  [MAFIA_VOTE_TARGET_PREFIX]: handleMafiaComponent,
  [MAFIA_VOTE_PREFIX]: handleMafiaComponent,
  [MAFIA_RESOLVE_VOTE_PREFIX]: handleMafiaComponent,
  [MAFIA_RESOLVE_PREFIX]: handleMafiaComponent,
  [FLASHCARDS_COMPONENT_PREFIX]: handleFlashcardsComponent,
};

// Looks up handlers by matching IDs that match exactly or that startWith the key
function getComponentHandler(componentId) {
  const handlerKey = Object.keys(componentHandlers).find((key) =>
    componentId === key || componentId.startsWith(key)
  );

  return componentHandlers[handlerKey];
}

/**
 * Dispatch the request by ID.
 * Looks up a component handler by its exact ID or dynamic ID prefix. A handler
 * may include work that must run after Discord receives the interaction
 * response, such as editing the original message.
 */
export async function handleComponent(req, res) {
  const componentId = req.body.data.custom_id;
  const componentHandler = getComponentHandler(componentId);

  if (componentHandler) {
    const result = componentHandler(componentId, req);

    if (!result) {
      console.error(`component could not be handled: ${componentId}`);
      return res.status(400).json({ error: 'component could not be handled' });
    }

    res.send(result.response);

    if (result.afterResponse) {
      try {
        await result.afterResponse();
      } catch (err) {
        console.error('Error updating component message:', err);
      }
    }

    return;
  }

  console.error(`unknown component: ${componentId}`);
  return res.status(400).json({ error: 'unknown component' });
}
