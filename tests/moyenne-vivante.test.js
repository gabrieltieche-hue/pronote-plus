import assert from 'node:assert/strict'
import test from 'node:test'

import { cumulativeAverages, gradeImpacts, evolution } from '../src/utils/moyenne-vivante.js'

// Données construites à la main. Poids d'une note = coef note × coef matière.
// Maths (coef matière 2) : 10/20 coef 1 le 01/09 -> poids 2
//                          16/20 coef 1 le 01/10 -> poids 2
// Histoire (coef matière 1) : 9/20 coef 1 le 15/09 -> poids 1
const subjects = [
  {
    name: 'Mathématiques',
    coefficient: 2,
    grades: [
      { value: 10, outOf: 20, coefficient: 1, date: '2026-09-01T10:00:00.000Z', name: 'DS 1' },
      { value: 16, outOf: 20, coefficient: 1, date: '2026-10-01T10:00:00.000Z', name: 'DS 2' },
    ],
  },
  {
    name: 'Histoire-Géographie',
    coefficient: 1,
    grades: [
      { value: 9, outOf: 20, coefficient: 1, date: '2026-09-15T10:00:00.000Z', name: 'DS' },
    ],
  },
]

test('cumulativeAverages recomputes the weighted average after each grade', () => {
  // Après le 10 : 10
  // Après le 9  : (10×2 + 9×1) / 3 = 29/3 = 9,666… -> 9,67
  // Après le 16 : (10×2 + 9×1 + 16×2) / 5 = 61/5 = 12,2
  assert.deepEqual(cumulativeAverages(subjects), [
    { date: '2026-09-01T10:00:00.000Z', average: 10 },
    { date: '2026-09-15T10:00:00.000Z', average: 9.67 },
    { date: '2026-10-01T10:00:00.000Z', average: 12.2 },
  ])
})

test('cumulativeAverages normalizes grades and falls back to coefficient 1', () => {
  const data = [
    // 30/40 = 15/20, coefficients absents -> poids 1
    { name: 'SNT', coefficient: null, grades: [{ value: 30, outOf: 40, coefficient: null, date: '2026-09-01T10:00:00.000Z' }] },
    // 10/20, coef note 2 × coef matière 3 -> poids 6
    { name: 'Mathématiques', coefficient: 3, grades: [{ value: 10, outOf: 20, coefficient: 2, date: '2026-09-02T10:00:00.000Z' }] },
  ]
  // Après la 1re : 15 ; après la 2e : (15×1 + 10×6) / 7 = 75/7 = 10,714… -> 10,71
  assert.deepEqual(cumulativeAverages(data).map((p) => p.average), [15, 10.71])
})

test('null values and undated grades are ignored', () => {
  const data = [
    {
      name: 'Mathématiques',
      coefficient: 2,
      grades: [
        { value: 10, outOf: 20, coefficient: 1, date: '2026-09-01T10:00:00.000Z' },
        { value: null, outOf: 20, coefficient: 1, date: '2026-09-10T10:00:00.000Z' },
        { value: 20, outOf: 20, coefficient: 1, date: null },
        { value: 16, outOf: 20, coefficient: 1, date: '2026-10-01T10:00:00.000Z' },
      ],
    },
  ]
  // (10×2 + 16×2) / 4 = 13, le 20 sans date et le null ne comptent pas.
  assert.deepEqual(cumulativeAverages(data).map((p) => p.average), [10, 13])
  assert.deepEqual(cumulativeAverages([]), [])
  assert.deepEqual(cumulativeAverages(null), [])
})

test('gradeImpacts is leave-one-out, sorted by date descending', () => {
  // Moyenne actuelle : 12,2
  // Sans le 16 : (20 + 9) / 3 = 9,666…  -> impact 12,2 − 9,666… = +2,53
  // Sans le 9  : (20 + 32) / 4 = 13     -> impact 12,2 − 13 = −0,8
  // Sans le 10 : (9 + 32) / 3 = 13,666… -> impact 12,2 − 13,666… = −1,47
  const impacts = gradeImpacts(subjects)
  assert.deepEqual(
    impacts.map(({ subjectName, value, impact }) => ({ subjectName, value, impact })),
    [
      { subjectName: 'Mathématiques', value: 16, impact: 2.53 },
      { subjectName: 'Histoire-Géographie', value: 9, impact: -0.8 },
      { subjectName: 'Mathématiques', value: 10, impact: -1.47 },
    ]
  )
})

test('gradeImpacts reports null impact when removing the only grade', () => {
  const data = [
    { name: 'EPS', coefficient: 1, grades: [{ value: 15, outOf: 20, coefficient: 1, date: '2026-09-01T10:00:00.000Z' }] },
  ]
  assert.equal(gradeImpacts(data)[0].impact, null)
  assert.deepEqual(gradeImpacts([]), [])
})

test('evolution over a full 30-day window ending at the last grade', () => {
  // Dernière note le 01/10, coupure le 01/09 : à cette date la moyenne
  // recalculée valait 10 (seul le premier DS comptait, note du jour incluse).
  // Delta : 12,2 − 10 = +2,2 sur exactement 30 jours.
  const evo = evolution(subjects, 30)
  assert.equal(evo.delta, 2.2)
  assert.equal(evo.current, 12.2)
  assert.equal(evo.previous, 10)
  assert.equal(evo.fullWindow, true)
  assert.equal(evo.actualDays, 30)
  assert.equal(evo.fromDate, '2026-09-01T10:00:00.000Z')
  assert.equal(evo.toDate, '2026-10-01T10:00:00.000Z')
})

test('evolution uses the average as it stood at the cutoff date', () => {
  // Fenêtre de 20 jours : coupure le 11/09, avant la note d'histoire du 15/09.
  // La moyenne valait alors toujours 10 -> delta +2,2, fenêtre pleine.
  const evo = evolution(subjects, 20)
  assert.equal(evo.delta, 2.2)
  assert.equal(evo.previous, 10)
  assert.equal(evo.fullWindow, true)
  assert.equal(evo.actualDays, 20)
  assert.equal(evo.fromDate, '2026-09-11T10:00:00.000Z')
})

test('evolution is honest when history is shorter than the window', () => {
  // Historique de 30 jours seulement pour une fenêtre demandée de 90 jours :
  // on compare à la première note et on le dit (fullWindow false).
  const evo = evolution(subjects, 90)
  assert.equal(evo.delta, 2.2)
  assert.equal(evo.previous, 10)
  assert.equal(evo.fullWindow, false)
  assert.equal(evo.actualDays, 30)
  assert.equal(evo.fromDate, '2026-09-01T10:00:00.000Z')

  // Historique d'une semaine : 12 puis (12 + 15) / 2 = 13,5 -> +1,5 en 7 jours.
  const short = [
    {
      name: 'Mathématiques',
      coefficient: 1,
      grades: [
        { value: 12, outOf: 20, coefficient: 1, date: '2026-09-20T10:00:00.000Z' },
        { value: 15, outOf: 20, coefficient: 1, date: '2026-09-27T10:00:00.000Z' },
      ],
    },
  ]
  const evoShort = evolution(short) // fenêtre par défaut : 30 jours
  assert.equal(evoShort.delta, 1.5)
  assert.equal(evoShort.fullWindow, false)
  assert.equal(evoShort.actualDays, 7)
})

test('evolution returns null delta with fewer than two dated grades', () => {
  assert.equal(evolution([]).delta, null)
  assert.equal(evolution([]).current, null)
  const single = [
    { name: 'EPS', coefficient: 1, grades: [{ value: 15, outOf: 20, coefficient: 1, date: '2026-09-01T10:00:00.000Z' }] },
  ]
  const evo = evolution(single, 30)
  assert.equal(evo.delta, null)
  assert.equal(evo.current, 15)
})
