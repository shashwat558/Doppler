import {
  sessionFeedbackPayloadSchema,
  type FeedbackCategory,
  type SessionFeedbackPayload,
} from '@avela/contracts'

interface ReadyTurnFeedback {
  fluencyScore: number | null
  grammarScore: number | null
  vocabularyScore: number | null
  pronunciationScore: number | null
  explanations: Array<{ category: FeedbackCategory }> | null
}

const labels = {
  en: {
    fluency: 'fluency',
    grammar: 'grammar',
    vocabulary: 'vocabulary',
    pronunciation: 'pronunciation',
    noFocus: 'Keep extending your answers with specific details.',
  },
  es: {
    fluency: 'fluidez',
    grammar: 'gramática',
    vocabulary: 'vocabulario',
    pronunciation: 'pronunciación',
    noFocus: 'Sigue ampliando tus respuestas con detalles específicos.',
  },
  id: {
    fluency: 'kelancaran',
    grammar: 'tata bahasa',
    vocabulary: 'kosakata',
    pronunciation: 'pelafalan',
    noFocus: 'Terus kembangkan jawabanmu dengan detail yang spesifik.',
  },
} as const

function average(values: Array<number | null>) {
  const available = values.filter((value): value is number => value !== null)
  if (available.length === 0) return null
  return (
    Math.round((available.reduce((total, value) => total + value, 0) / available.length) * 2) / 2
  )
}

export function buildSessionFeedback(
  locale: 'en' | 'es' | 'id',
  feedback: ReadyTurnFeedback[],
): SessionFeedbackPayload {
  if (feedback.length === 0) throw new Error('No completed turn feedback is available')
  const scores = {
    fluency: average(feedback.map((turn) => turn.fluencyScore)) ?? 0,
    grammar: average(feedback.map((turn) => turn.grammarScore)) ?? 0,
    vocabulary: average(feedback.map((turn) => turn.vocabularyScore)) ?? 0,
    pronunciation: average(feedback.map((turn) => turn.pronunciationScore)),
  }
  const rankedStrengths = (
    Object.entries(scores) as Array<
      ['fluency' | 'grammar' | 'vocabulary' | 'pronunciation', number | null]
    >
  )
    .filter((entry): entry is [(typeof entry)[0], number] => entry[1] !== null)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 2)
    .map(([name]) => name)

  const occurrences = new Map<FeedbackCategory, number>()
  for (const turn of feedback) {
    for (const explanation of turn.explanations ?? []) {
      occurrences.set(explanation.category, (occurrences.get(explanation.category) ?? 0) + 1)
    }
  }
  const focusAreas = [...occurrences.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([category, count]) => ({ category, occurrences: count }))

  const strongest = labels[locale][rankedStrengths[0] ?? 'fluency']
  const summary =
    locale === 'es'
      ? `En ${feedback.length} turnos, tu punto más fuerte fue ${strongest}. ${labels.es.noFocus}`
      : locale === 'id'
        ? `Dari ${feedback.length} giliran, kekuatan utamamu adalah ${strongest}. ${labels.id.noFocus}`
        : `Across ${feedback.length} turns, your strongest area was ${strongest}. ${labels.en.noFocus}`

  return sessionFeedbackPayloadSchema.parse({
    scores,
    turnsReviewed: feedback.length,
    strengths: rankedStrengths,
    focusAreas,
    summary,
  })
}
