// Moyenne vivante — recalculs purs à partir des notes datées.
//
// Modèle (assumé et documenté, pas celui de Pronote) : chaque note datée
// compte pour un poids = coefficient de la note × coefficient de la matière
// (1 quand un coefficient est absent ou invalide), valeur normalisée /20.
// La « moyenne générale recalculée » est la moyenne pondérée plate de toutes
// les notes datées connues à un instant donné. Elle peut donc différer
// légèrement de la moyenne officielle de Pronote (qui moyenne d'abord par
// matière, puis pondère les matières) : l'UI doit la présenter comme
// recalculée, jamais comme la moyenne officielle.
//
// Notes ignorées : valeur null / non finie, ou date absente / invalide
// (impossible à placer dans une série chronologique).

import { normalizeGrade } from './grades.js'

const DAY_MS = 24 * 60 * 60 * 1000

function round2(n) {
  const r = Math.round(n * 100) / 100
  return r === 0 ? 0 : r // évite -0
}

function coeffOrOne(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 1
}

// Aplatit les matières en notes datées exploitables, triées par date croissante.
// Tri stable : à date égale, ordre des matières puis ordre des notes d'origine.
function datedGrades(subjects) {
  const entries = []
  ;(subjects || []).forEach((subject, subjectIndex) => {
    const subjectCoefficient = coeffOrOne(subject?.coefficient)
    ;(subject?.grades || []).forEach((grade, gradeIndex) => {
      const normalizedValue = normalizeGrade(grade?.value, grade?.outOf)
      if (normalizedValue == null) return
      const time = grade?.date ? new Date(grade.date).getTime() : NaN
      if (!Number.isFinite(time)) return
      const coefficient = coeffOrOne(grade?.coefficient)
      entries.push({
        subjectName: subject?.name || '',
        name: grade?.name || '',
        date: grade.date,
        time,
        value: grade.value,
        outOf: grade.outOf ?? 20,
        normalizedValue,
        coefficient,
        subjectCoefficient,
        weight: coefficient * subjectCoefficient,
        subjectIndex,
        gradeIndex,
      })
    })
  })
  entries.sort(
    (a, b) =>
      a.time - b.time || a.subjectIndex - b.subjectIndex || a.gradeIndex - b.gradeIndex
  )
  return entries
}

// Série brute (non arrondie) : un point après chaque note.
function rawSeries(subjects) {
  const entries = datedGrades(subjects)
  let weightedSum = 0
  let weightSum = 0
  return entries.map((entry) => {
    weightedSum += entry.normalizedValue * entry.weight
    weightSum += entry.weight
    return { entry, average: weightedSum / weightSum }
  })
}

/**
 * Série chronologique de la moyenne générale recalculée après chaque note.
 * @returns {{date: string, average: number}[]} moyenne arrondie à 2 décimales.
 */
export function cumulativeAverages(subjects) {
  return rawSeries(subjects).map(({ entry, average }) => ({
    date: entry.date,
    average: round2(average),
  }))
}

/**
 * Impact de chaque note datée : moyenne recalculée actuelle moins moyenne
 * recalculée sans cette note (leave-one-out), arrondi à 2 décimales.
 * Trié par date décroissante. `impact` vaut null quand il ne resterait
 * aucune note après retrait (impact indéfinissable, pas zéro).
 */
export function gradeImpacts(subjects) {
  const entries = datedGrades(subjects)
  const totalWeighted = entries.reduce((s, e) => s + e.normalizedValue * e.weight, 0)
  const totalWeight = entries.reduce((s, e) => s + e.weight, 0)
  const current = totalWeight > 0 ? totalWeighted / totalWeight : null

  return entries
    .map((entry) => {
      const restWeight = totalWeight - entry.weight
      const without =
        restWeight > 0
          ? (totalWeighted - entry.normalizedValue * entry.weight) / restWeight
          : null
      return {
        subjectName: entry.subjectName,
        name: entry.name,
        date: entry.date,
        value: entry.value,
        outOf: entry.outOf,
        normalizedValue: round2(entry.normalizedValue),
        coefficient: entry.coefficient,
        subjectCoefficient: entry.subjectCoefficient,
        impact: current != null && without != null ? round2(current - without) : null,
        _time: entry.time,
        _subjectIndex: entry.subjectIndex,
        _gradeIndex: entry.gradeIndex,
      }
    })
    .sort(
      (a, b) =>
        b._time - a._time || a._subjectIndex - b._subjectIndex || a._gradeIndex - b._gradeIndex
    )
    .map(({ _time, _subjectIndex, _gradeIndex, ...rest }) => rest)
}

/**
 * Évolution de la moyenne recalculée sur une fenêtre honnête.
 *
 * La fenêtre se termine à la date de la note la plus récente (pas
 * « aujourd'hui » : si la dernière note date d'il y a deux mois, on ne
 * prétend pas mesurer les 30 derniers jours calendaires).
 * - Si une note existait déjà `days` jours avant cette date, `previous`
 *   est la moyenne recalculée telle qu'elle était à cette date de coupure
 *   (`fullWindow: true`, `actualDays: days`, `fromDate` = date de coupure).
 * - Sinon, l'historique est plus court que la fenêtre : `previous` est la
 *   moyenne après la première note datée (`fullWindow: false`,
 *   `fromDate` = date de cette première note, `actualDays` = durée réelle).
 * `delta` vaut null s'il y a moins de deux notes datées : rien à mesurer.
 */
export function evolution(subjects, days = 30) {
  const windowDays = Number.isFinite(Number(days)) && Number(days) > 0 ? Number(days) : 30
  const series = rawSeries(subjects)
  const empty = {
    delta: null,
    current: null,
    previous: null,
    days: windowDays,
    actualDays: 0,
    fromDate: null,
    toDate: null,
    fullWindow: false,
  }
  if (series.length === 0) return empty

  const last = series[series.length - 1]
  const current = last.average
  const toDate = last.entry.date
  if (series.length < 2) {
    return { ...empty, current: round2(current), toDate }
  }

  const cutoffTime = last.entry.time - windowDays * DAY_MS
  let previousPoint = null
  for (const point of series) {
    if (point.entry.time <= cutoffTime) previousPoint = point
    else break
  }

  if (previousPoint) {
    return {
      delta: round2(current - previousPoint.average),
      current: round2(current),
      previous: round2(previousPoint.average),
      days: windowDays,
      actualDays: windowDays,
      fromDate: new Date(cutoffTime).toISOString(),
      toDate,
      fullWindow: true,
    }
  }

  const first = series[0]
  return {
    delta: round2(current - first.average),
    current: round2(current),
    previous: round2(first.average),
    days: windowDays,
    actualDays: Math.round(((last.entry.time - first.entry.time) / DAY_MS) * 10) / 10,
    fromDate: first.entry.date,
    toDate,
    fullWindow: false,
  }
}
