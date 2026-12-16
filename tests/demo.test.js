import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEMO_TOKEN,
  DEMO_USER,
  isDemoToken,
  demoPeriods,
  demoGrades,
  demoTimetable,
  demoHomeworks,
  demoVieScolaire,
  demoDiscussions,
  demoDiscussionMessages,
  demoResponse,
} from '../src/services/demo.js'
import { computeLessonColumns } from '../src/utils/timetable.js'

const NOW = new Date('2026-12-16T10:00:00')

test('demo token detection is strict', () => {
  assert.equal(isDemoToken(DEMO_TOKEN), true)
  assert.equal(isDemoToken('real-jwt'), false)
  assert.equal(isDemoToken(null), false)
  assert.equal(DEMO_USER.demo, true)
})

test('demo grades are coherent: averages match grades and overall is weighted', () => {
  const { periods, defaultPeriodId } = demoPeriods(NOW)
  assert.equal(periods.length, 3)
  assert.ok(periods.some((p) => p.id === defaultPeriodId))

  const data = demoGrades(defaultPeriodId, NOW)
  assert.ok(data.subjects.length >= 8)
  for (const subject of data.subjects) {
    assert.ok(subject.grades.length >= 2, subject.name)
    const weighted = subject.grades.reduce((s, g) => s + (g.value / g.outOf) * 20 * g.coefficient, 0)
    const coef = subject.grades.reduce((s, g) => s + g.coefficient, 0)
    assert.ok(Math.abs(subject.studentAverage - weighted / coef) < 0.011, subject.name)
    for (const g of subject.grades) {
      assert.ok(g.value >= 0 && g.value <= g.outOf)
      assert.ok(!Number.isNaN(Date.parse(g.date)))
    }
  }
  const totalCoef = data.subjects.reduce((s, x) => s + x.coefficient, 0)
  const overall = data.subjects.reduce((s, x) => s + x.studentAverage * x.coefficient, 0) / totalCoef
  assert.ok(Math.abs(data.overallAverage - overall) < 0.011)
  assert.ok(data.overallAverage > 10 && data.overallAverage < 18)
})

test('demo timetable covers the requested week with valid lessons', () => {
  const monday = new Date('2026-12-14T00:00:00')
  const sunday = new Date('2026-12-20T23:59:59')
  const { lessons } = demoTimetable(monday.toISOString(), sunday.toISOString(), NOW)
  assert.ok(lessons.length >= 20)
  for (const lesson of lessons) {
    assert.ok(new Date(lesson.end) > new Date(lesson.start))
    assert.ok(lesson.subject && lesson.teacher && lesson.classroom)
  }
  const sorted = [...lessons].sort((a, b) => new Date(a.start) - new Date(b.start))
  assert.deepEqual(lessons.map((l) => l.id), sorted.map((l) => l.id))
})

test('demo homeworks, vie scolaire and discussions have server shapes', () => {
  const { homeworks } = demoHomeworks(NOW.toISOString(), new Date(NOW.getTime() + 14 * 864e5).toISOString(), NOW)
  assert.ok(homeworks.length >= 5)
  assert.ok(homeworks.every((h) => h.id && h.subject && h.description && h.forDate))

  const vs = demoVieScolaire(NOW)
  assert.ok(Array.isArray(vs.absences) && Array.isArray(vs.delays))
  assert.ok(Array.isArray(vs.punishments) && Array.isArray(vs.observations))

  const discussions = demoDiscussions(NOW)
  assert.ok(discussions.length >= 3)
  const messages = demoDiscussionMessages(discussions[0].id, NOW)
  assert.ok(messages.messages.length >= 1)
  assert.ok(messages.messages.every((m) => typeof m.content === 'string' && m.content.length > 0))
})

test('demoResponse routes every API endpoint used by the UI', () => {
  assert.equal(demoResponse('/api/user').name, DEMO_USER.name)
  assert.ok(demoResponse('/api/periods').periods.length)
  assert.ok(demoResponse('/api/grades?periodId=demo-t1').subjects.length)
  assert.ok(demoResponse('/api/timetable').lessons.length)
  assert.ok(demoResponse('/api/homeworks').homeworks.length)
  assert.ok(demoResponse('/api/vie-scolaire').absences.length)
  assert.ok(demoResponse('/api/discussions').length)
  assert.equal(demoResponse('/api/health').demo, true)

  const toggle = demoResponse('/api/homeworks/demo-hw-1/done', {
    method: 'PUT',
    body: JSON.stringify({ done: true }),
  })
  assert.equal(toggle.ok, true)
  const after = demoResponse('/api/homeworks')
  assert.equal(after.homeworks.find((h) => h.id === 'demo-hw-1').done, true)
})

test('computeLessonColumns: sequential lessons take full width, overlaps share it', () => {
  const day = '2026-12-14T'
  const lessons = [
    { id: 'a', start: `${day}08:00:00`, end: `${day}09:55:00` },
    { id: 'b', start: `${day}10:10:00`, end: `${day}11:05:00` },
    { id: 'c', start: `${day}13:30:00`, end: `${day}14:25:00` },
    { id: 'd', start: `${day}13:30:00`, end: `${day}15:25:00` },
    { id: 'e', start: `${day}15:40:00`, end: `${day}16:35:00` },
  ]
  const placed = computeLessonColumns(lessons)
  const byId = Object.fromEntries(placed.map((l) => [l.id, l]))
  assert.equal(byId.a._totalCols, 1)
  assert.equal(byId.b._totalCols, 1)
  assert.equal(byId.c._totalCols, 2)
  assert.equal(byId.d._totalCols, 2)
  assert.notEqual(byId.c._col, byId.d._col)
  assert.equal(byId.e._totalCols, 1)
})
