import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import { handleComponent } from '../commands/flashcards.js';

test('fuzz: arbitrary component ID strings do not crash', () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 200 }), (componentId) => {
      assert.doesNotThrow(() => {
        handleComponent(componentId);
      });
    }),
    {
      numRuns: 1000,
      seed: 123456789,
    }
  );
});

test('fuzz: unknown answer sessions return null', () => {
  fc.assert(
    fc.property(
      fc.uuid(),
      fc.integer({ min: -10000, max: 10000 }),
      fc.integer({ min: -10000, max: 10000 }),
      (sessionId, questionIndex, answerIndex) => {
        const componentId =
          `flashcards:answer:${sessionId}:${questionIndex}:${answerIndex}`;

        assert.equal(handleComponent(componentId), null);
      }
    ),
    {
      numRuns: 500,
      seed: 987654321,
    }
  );
});

test('fuzz: unknown next-question sessions return null', () => {
  fc.assert(
    fc.property(
      fc.uuid(),
      fc.integer({ min: -10000, max: 10000 }),
      (sessionId, questionIndex) => {
        const componentId =
          `flashcards:next:${sessionId}:${questionIndex}`;

        assert.equal(handleComponent(componentId), null);
      }
    ),
    {
      numRuns: 500,
      seed: 246813579,
    }
  );
});
