import {
  handleModalSubmit as handleTestModalSubmit,
  TEST_MODAL_ID,
} from '../commands/test-modal.js';
import {
  handleModalSubmit as handleWaterModalSubmit,
  WATER_MODAL_ID,
} from '../commands/water.js';

import {
  handleModalSubmit as handleFormatModalSubmit,
  FORMAT_MODAL_ID,
} from '../commands/format.js';

const modalHandlers = {
  [TEST_MODAL_ID]: handleTestModalSubmit,
  [FORMAT_MODAL_ID]: handleFormatModalSubmit,
  [WATER_MODAL_ID]: handleWaterModalSubmit,
};

/**
 * Uses the modal custom ID to look up its handler directly.
 */
export async function handleModalSubmit(req, res) {
  const modalId = req.body.data.custom_id;
  const modalHandler = modalHandlers[modalId];

  if (modalHandler) {
    const result = modalHandler(req);

    if (result.afterResponse) {
      res.send(result.response);

      try {
        await result.afterResponse();
      } catch (err) {
        console.error('Error completing modal submission:', err);
      }

      return;
    }

    return res.send(result);
  }

  console.error(`unknown modal: ${modalId}`);
  return res.status(400).json({ error: 'unknown modal' });
}
