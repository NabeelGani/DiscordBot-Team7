
import { command as challenge, handleCommand as handleChallenge } from '../commands/challenge.js';
import { command as test, handleCommand as handleTest } from '../commands/test.js';
import { command as testButton, handleCommand as handleTestButton } from '../commands/test-button.js';
import { command as testModal, handleCommand as handleTestModal } from '../commands/test-modal.js';
import { command as testSelect, handleCommand as handleTestSelect } from '../commands/test-select.js';
import { command as nabeel, handleCommand as handleNabeel } from '../commands/nabeel.js';
import { command as lekhana, handleCommand as handleLekhana } from '../commands/lekhana.js';
import { command as marta, handleCommand as handleMarta } from '../commands/marta.js';
import { command as elsa, handleCommand as handleElsa } from '../commands/elsa.js';
import { command as derick, handleCommand as handleDerick } from '../commands/derick.js';
import { command as format, handleCommand as handleFormat } from '../commands/format.js';
import { command as roulette, handleCommand as handleRoulette } from '../commands/roulette.js';
import { command as water, handleCommand as handleWater } from '../commands/water.js';
import { command as chess, handleCommand as handleChess } from '../commands/chess.js';
import { command as mafia, handleCommand as handleMafia } from '../commands/mafia.js';
import { command as flashcards, handleCommand as handleFlashcards } from '../commands/flashcards.js';
import { command as babyName, handleCommand as handleBabyName } from '../commands/baby.js';

const commandHandlers = {
  [test.name]: handleTest,
  [testButton.name]: handleTestButton,
  [testSelect.name]: handleTestSelect,
  [testModal.name]: handleTestModal,
  [challenge.name]: handleChallenge,
  [nabeel.name]: handleNabeel,
  [lekhana.name]: handleLekhana,
  [marta.name]: handleMarta,
  [elsa.name]: handleElsa,
  [derick.name]: handleDerick,
  [format.name]: handleFormat,
  [roulette.name]: handleRoulette,
  [water.name]: handleWater,
  [chess.name]: handleChess,
  [mafia.name]: handleMafia,
  [flashcards.name]: handleFlashcards,
  [babyName.name]: handleBabyName,
};
/**
 * Uses the command name to look up its handler directly.
 */
export function handleCommand(req, res) {
  const { name } = req.body.data;
  const commandHandler = commandHandlers[name];

  if (commandHandler) {
    return res.send(commandHandler(req));
  }

  console.error(`unknown command: ${name}`);
  return res.status(400).json({ error: 'unknown command' });
}
