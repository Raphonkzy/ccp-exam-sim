import { describe, it, expect } from 'vitest'
import { normalize, jaccard, dice, similarity, features, similarityOfFeatures } from '../similarity'

const A = 'Which AWS service provides object storage with high durability?'
const B = 'Which AWS service offers object storage with high durability?'
const C = 'How do you configure a VPC peering connection between regions?'

describe('normalize', () => {
  it('lowercases, strips punctuation and collapses whitespace', () => {
    expect(normalize('  Hello,   WORLD!!\n Amazon-S3 ')).toBe('hello world amazon s3')
  })
})

describe('similarity', () => {
  it('is 1 for identical texts', () => {
    expect(similarity(A, A)).toBe(1)
  })

  it('is 0 for disjoint texts', () => {
    expect(similarity('aaa bbb', 'ccc ddd')).toBe(0)
  })

  it('is 0 when either side is empty', () => {
    expect(similarity('', A)).toBe(0)
    expect(similarity('', '')).toBe(0)
  })

  it('is symmetric', () => {
    expect(similarity(A, C)).toBe(similarity(C, A))
    expect(similarity(A, B)).toBe(similarity(B, A))
  })

  it('ignores case and punctuation', () => {
    expect(similarity('Hello, World!', 'hello world')).toBe(1)
  })

  it('falls back on bigrams when all tokens are 2 chars or shorter', () => {
    expect(jaccard('a b', 'a b')).toBe(0)
    expect(similarity('a b', 'a b')).toBe(1)
  })

  it('near-duplicate questions exceed 0.80, unrelated ones stay below', () => {
    expect(similarity(A, B)).toBeGreaterThan(0.8)
    expect(similarity(A, C)).toBeLessThan(0.8)
  })

  it('is the max of jaccard and dice', () => {
    expect(similarity(A, B)).toBe(Math.max(jaccard(A, B), dice(A, B)))
    expect(similarity(A, C)).toBe(Math.max(jaccard(A, C), dice(A, C)))
  })

  it('jaccard computes exact token overlap', () => {
    // tokens {the, cat, sat} vs {the, cat, ran}: inter 2, union 4
    expect(jaccard('the cat sat', 'the cat ran')).toBe(0.5)
  })

  it('dice counts repeated bigrams by multiplicity', () => {
    // "aaa" -> aa x2 ; "aa" -> aa x1 ; dice = 2*1/3
    expect(dice('aaa', 'aa')).toBeCloseTo(2 / 3, 10)
  })
})

describe('features / similarityOfFeatures', () => {
  it('agrees with similarity()', () => {
    for (const [x, y] of [[A, B], [A, C], [A, A], ['', A], ['a b', 'a b'], ['Hello, World!', 'hello world']]) {
      expect(similarityOfFeatures(features(x), features(y))).toBe(similarity(x, y))
    }
  })

  it('computes bigramTotal and token set', () => {
    const f = features('abc abc')
    expect(f.tokens).toEqual(new Set(['abc']))
    expect(f.bigramTotal).toBe(5) // "abcabc" has 5 bigrams
    expect(f.bigrams.get('ab')).toBe(2)
  })

  it('is symmetric', () => {
    const fa = features(A)
    const fc = features(C)
    expect(similarityOfFeatures(fa, fc)).toBe(similarityOfFeatures(fc, fa))
  })
})
