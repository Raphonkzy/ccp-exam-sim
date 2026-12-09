// Feature: clf02-improvements, Property 7: Hash IP deterministik dan bergantung pada salt
// **Validates: Requirements 2.18, 3.14**
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { hashIp } from '../src/routes/visitors.js';

const arbIp = fc.oneof(fc.ipV4(), fc.ipV6());
const arbSalt = fc.string({ minLength: 1 });

describe('Property 7: hashIp deterministik dan bergantung pada salt', () => {
  it('same (ip, salt) always yields the same 16-char lowercase hex hash', () => {
    fc.assert(
      fc.property(arbIp, arbSalt, (ip, salt) => {
        const a = hashIp(ip, salt);
        expect(hashIp(ip, salt)).toBe(a);
        expect(a).toMatch(/^[0-9a-f]{16}$/);
      }),
      { numRuns: 100 },
    );
  });

  it('different salts yield different hashes for the same ip', () => {
    fc.assert(
      fc.property(
        arbIp,
        fc.tuple(arbSalt, arbSalt).filter(([a, b]) => a !== b),
        (ip, [s1, s2]) => {
          expect(hashIp(ip, s1)).not.toBe(hashIp(ip, s2));
        },
      ),
      { numRuns: 100 },
    );
  });
});
