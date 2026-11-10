
import { command as challenge, handleCommand as handleChallenge } from '../commands/challenge.js';
import { command as test, handleCommand as handleTest } from '../commands/test.js';
import { command as testButton, handleCommand as handleTestButton } from '../commands/test-button.js';
import { command as testModal, handleCommand as handleTestModal } from '../commands/test-modal.js';
import { command as testSelect, handleCommand as handleTestSelect } from '../commands/test-select.js';
import { command as nabeel, handleCommand as handleNabeel } from '../commands/nabeel.js';
import { command as welcome, handleCommand as handleWelcome } from '../commands/welcome.js';
import { command as marta, handleCommand as handleMarta } from '../commands/marta.js';
import { command as elsa, handleCommand as handleElsa } from '../commands/elsa.js';
import { command as derick, handleCommand as handleDerick } from '../commands/derick.js';

const commandHandlers = {
  [test.name]: handleTest,
  [testButton.name]: handleTestButton,
  [testSelect.name]: handleTestSelect,
  [testModal.name]: handleTestModal,
  [challenge.name]: handleChallenge,
  [nabeel.name]: handleNabeel,
  [welcome.name]: handleWelcome,
  [marta.name]: handleMarta,
  [elsa.name]: handleElsa,
  [derick.name]: handleDerick,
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
