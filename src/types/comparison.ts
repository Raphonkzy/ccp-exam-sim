import { z } from 'zod'

/*
 * Comparison card v2. Content is English (the exam language). An optional Indonesian overlay
 * (src/data/comparisons/id/*.json) holds the same text fields; when the learner turns on
 * "Show Indonesian", the whole card switches, so one screen never mixes languages.
 *
 * Length limits keep the card scannable: short values fit in a grid cell, long text is banned.
 */

const short = (max: number) => z.string().min(1).max(max)

export const comparisonServiceSchema = z.object({
  /** Official service name; also the key used in dimension values and scenario answers. */
  name: z.string().min(2).max(60),
  /** Its job in a few words, e.g. "Who did what, when". */
  role: short(48),
  /** One sentence on what it does. */
  tagline: short(140),
  /** Words in a question stem that point to this service. */
  keywords: z.array(short(40)).min(2).max(6),
  /** Situations where this is the answer, each a short phrase. */
  useWhen: z.array(short(90)).min(1).max(4),
})

export const comparisonDimensionSchema = z.object({
  label: short(40),
  /** key = services[].name; a grid cell, so it must stay short. */
  values: z.record(z.string(), short(70)),
})

export const comparisonScenarioSchema = z.object({
  /** A one-sentence exam-style situation. */
  prompt: short(170),
  /** services[].name of the correct pick. */
  answer: z.string().min(2),
  /** Why that pick, in one sentence. */
  why: short(170),
})

export const comparisonMistakeSchema = z.object({
  myth: short(120),
  fact: short(170),
})

export const comparisonSourceSchema = z.object({
  title: z.string().min(3),
  url: z.string().url(),
})

const cardText = {
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().min(5).max(70),
  summary: short(220),
  services: z.array(comparisonServiceSchema).min(2).max(8),
  dimensions: z.array(comparisonDimensionSchema).min(3).max(7),
  scenarios: z.array(comparisonScenarioSchema).min(3).max(6),
  mistakes: z.array(comparisonMistakeSchema).min(2).max(5),
  tips: z.array(short(160)).min(1).max(4),
}

export const comparisonCardSchema = z
  .object({
    ...cardText,
    relatedQuestionIds: z.array(z.string().regex(/^d[1-4]-\d{4}$/)).min(3),
    sources: z.array(comparisonSourceSchema).min(1),
    verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict()

/** Indonesian overlay: same text fields, same service names and order, no links or dates. */
export const comparisonCardTextSchema = z.object(cardText).strict()

export type ComparisonCard = z.infer<typeof comparisonCardSchema>
export type ComparisonCardText = z.infer<typeof comparisonCardTextSchema>
export type ComparisonService = z.infer<typeof comparisonServiceSchema>
