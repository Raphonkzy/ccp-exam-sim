// Feature: clf02-improvements, Property 1: Error handler async selalu diteruskan ke next
// **Validates: Requirements 2.2**
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { asyncHandler } from '../src/middleware/asyncHandler.js';

const arbError = fc.oneof(
  fc.string().map((m) => new Error(m)),
  fc.string(),
  fc.object(),
  fc.integer(),
);

const flush = () => new Promise((resolve) => setImmediate(resolve));

async function run(handler, e) {
  const next = vi.fn();
  const wrapped = asyncHandler(handler);
  expect(() => wrapped({}, {}, next)).not.toThrow();
  await flush();
  expect(next).toHaveBeenCalledTimes(1);
  expect(next.mock.calls[0]).toHaveLength(1);
  expect(next.mock.calls[0][0]).toBe(e);
}

describe('Property 1: asyncHandler forwards errors to next', () => {
  it('rejected promise: next(e) called exactly once, no outward throw', async () => {
    await fc.assert(
      fc.asyncProperty(arbError, (e) => run(() => Promise.reject(e), e)),
      { numRuns: 100 },
    );
  });

  it('throw inside async handler: next(e) called exactly once, no outward throw', async () => {
    await fc.assert(
      fc.asyncProperty(arbError, (e) =>
        run(async () => {
          throw e;
        }, e),
      ),
      { numRuns: 100 },
    );
  });
});
