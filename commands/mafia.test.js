import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { ALL_COMMANDS } from '../modular-architecture/commands.js';
import { command, handleCommand } from './mafia.js';

test('mafia command is registered and privately assigns one of the game roles', () => {
  assert.ok(ALL_COMMANDS.some((registeredCommand) => registeredCommand.name === 'mafia'));

  const response = handleCommand();
  const assignedRole = response.data.content.match(/\*\*(.+)\*\*/)?.[1];

  assert.equal(command.name, 'mafia');
  assert.equal(response.type, InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE);
  assert.equal(response.data.flags, InteractionResponseFlags.EPHEMERAL);
  assert.ok(['Mafia', 'Doctor', 'Detective', 'Villager'].includes(assignedRole));
  assert.ok(response.data.content.split('\n')[1].length > 0);
});
