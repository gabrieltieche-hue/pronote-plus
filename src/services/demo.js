// Mode démo Pronote+ — données 100 % fictives, aucun appel réseau.
// Intercepté dans services/api.js quand le token de session est DEMO_TOKEN.
// Le flux réel (backend + Pawnote) n'est jamais touché.

export const DEMO_TOKEN = 'pronoteplus-demo-session'

export const DEMO_USER = {
  // Format Pronote : NOM Prénom (getFirstName prend le dernier mot).
  name: 'MARTIN Léa',
  class: '2de 4',
  establishment: 'Lycée Les Oliviers',
  kind: 'student',
  demo: true,
}

export function isDemoToken(token) {
  return token === DEMO_TOKEN
}

// ---------- helpers dates ----------
const DAY = 24 * 60 * 60 * 1000

function at(base, daysOffset, hour, minute = 0) {
  const d = new Date(base)
  d.setDate(d.getDate() + daysOffset)
  d.setHours(hour, minute, 0, 0)
  return d
}

function mondayOf(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  const shift = (d.getDay() + 6) % 7 // lundi = 0
  d.setDate(d.getDate() - shift)
  return d
}

function iso(d) {
  return d.toISOString()
}

function round2(n) {
  return Math.round(n * 100) / 100
}

// ---------- périodes ----------
export function demoPeriods(now = new Date()) {
  const year = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1
  const periods = [
    { id: 'demo-t1', name: 'Trimestre 1', start: iso(new Date(year, 8, 1)), end: iso(new Date(year, 11, 19)) },
    { id: 'demo-t2', name: 'Trimestre 2', start: iso(new Date(year + 1, 0, 5)), end: iso(new Date(year + 1, 2, 27)) },
    { id: 'demo-t3', name: 'Trimestre 3', start: iso(new Date(year + 1, 2, 30)), end: iso(new Date(year + 1, 5, 26)) },
  ]
  const current =
    periods.find((p) => now >= new Date(p.start) && now <= new Date(p.end)) || periods[0]
  return { periods, defaultPeriodId: current.id }
}

// ---------- notes ----------
// [matière, coefficient, moyenne classe, [[valeur, /20 ou autre, coef note, intitulé, jours avant aujourd'hui], ...]]
const SUBJECTS = [
  ['Mathématiques', 4, 12.4, [
    [16.5, 20, 2, 'DS — Fonctions et variations', 6],
    [14, 20, 1, 'Interro — Suites numériques', 13],
    [17, 20, 2, 'DS — Probabilités', 27],
    [12.5, 20, 1, 'DM — Géométrie repérée', 34],
    [15, 20, 1, 'Interro — Dérivation', 41],
  ]],
  ['Français', 4, 12.1, [
    [14.5, 20, 2, 'Commentaire composé — Phèdre, acte II', 8],
    [13, 20, 1, 'Dictée et grammaire', 15],
    [16, 20, 1, 'Oral — Lecture expressive', 22],
    [12, 20, 2, 'Dissertation — Le roman et ses personnages', 36],
  ]],
  ['Physique-Chimie', 3, 11.8, [
    [15.5, 20, 2, 'DS — Mouvements et forces', 5],
    [13.5, 20, 1, 'TP noté — Dosage par étalonnage', 12],
    [11, 20, 1, 'Interro — Ondes sonores', 20],
    [16.5, 20, 2, 'DS — Solutions aqueuses', 33],
  ]],
  ['SVT', 2, 12.9, [
    [17.5, 20, 1, 'TP — Observation de cellules', 7],
    [14, 20, 2, 'DS — La Terre, la vie et l’organisation du vivant', 21],
    [15, 20, 1, 'Exposé — Biodiversité locale', 38],
  ]],
  ['Histoire-Géographie', 3, 12.6, [
    [15, 20, 2, 'DS — Les sociétés face aux risques', 9],
    [13.5, 20, 1, 'Étude de documents — Révolutions atlantiques', 18],
    [16, 20, 1, 'Croquis — Mobilités en France', 30],
  ]],
  ['Anglais LV1', 3, 13.2, [
    [16, 20, 1, 'Listening comprehension', 4],
    [14.5, 20, 2, 'Essay — Social media and teenagers', 16],
    [17, 20, 1, 'Oral presentation — My dream job', 25],
    [12.5, 20, 1, 'Vocabulary test — Environment', 39],
  ]],
  ['Espagnol LV2', 2, 12.3, [
    [13, 20, 1, 'Comprensión oral — Viajes', 10],
    [15.5, 20, 1, 'Expresión escrita — Mi barrio', 24],
    [11.5, 20, 2, 'DS — Conjugaison et vocabulaire', 37],
  ]],
  ['SES', 2, 12.7, [
    [15, 20, 2, 'DS — Comment les marchés fonctionnent-ils ?', 11],
    [14, 20, 1, 'Étude de tableau — Revenus et inégalités', 26],
  ]],
  ['SNT', 1, 14.1, [
    [18, 20, 1, 'Projet — Page web personnelle', 14],
    [16.5, 20, 1, 'QCM — Données et réseaux', 31],
  ]],
  ['EPS', 1, 13.8, [
    [15, 20, 1, 'Demi-fond — 3 × 500 m', 17],
    [16, 20, 1, 'Badminton — Tournoi de classe', 35],
  ]],
]

export function demoGrades(periodId, now = new Date()) {
  const { periods, defaultPeriodId } = demoPeriods(now)
  const period = periods.find((p) => p.id === periodId) || periods.find((p) => p.id === defaultPeriodId)
  // Les trimestres passés/futurs montrent une variation légère mais cohérente.
  const drift = period.id === 'demo-t1' ? 0 : period.id === 'demo-t2' ? 0.4 : 0.7

  const subjects = SUBJECTS.map(([name, coefficient, classAverage, rawGrades]) => {
    const grades = rawGrades.map(([value, outOf, coef, label, daysAgo]) => {
      const v = Math.min(outOf, round2(value + drift))
      return {
        value: v,
        outOf,
        coefficient: coef,
        name: label,
        date: iso(at(now, -daysAgo, 10)),
        classAverage: round2(Math.min(19, classAverage + ((daysAgo % 5) - 2) * 0.4)),
        max: Math.min(outOf, round2(v + 2.5)),
        min: Math.max(0, round2(v - 6)),
      }
    })
    const weighted = grades.reduce((s, g) => s + (g.value / g.outOf) * 20 * g.coefficient, 0)
    const totalCoef = grades.reduce((s, g) => s + g.coefficient, 0)
    return {
      name,
      coefficient,
      studentAverage: round2(weighted / totalCoef),
      classAverage,
      maxAverage: round2(Math.min(19.5, classAverage + 4.6)),
      minAverage: round2(Math.max(4, classAverage - 5.4)),
      grades,
    }
  })

  const totalCoef = subjects.reduce((s, x) => s + x.coefficient, 0)
  const overallAverage = round2(subjects.reduce((s, x) => s + x.studentAverage * x.coefficient, 0) / totalCoef)
  const classAverage = round2(subjects.reduce((s, x) => s + x.classAverage * x.coefficient, 0) / totalCoef)

  return { overallAverage, classAverage, period, subjects }
}

// ---------- emploi du temps ----------
// [jour 0=lundi..4, début, fin, matière, prof, salle, options]
const WEEK = [
  [0, '08:00', '09:55', 'Mathématiques', 'Mme Fabre', 'B204'],
  [0, '10:10', '11:05', 'Français', 'Mme Roche', 'A112'],
  [0, '11:10', '12:05', 'Anglais LV1', 'Mme Vidal', 'C031'],
  [0, '13:30', '14:25', 'Histoire-Géographie', 'Mme Perrin', 'A208'],
  [0, '14:30', '15:25', 'SES', 'Mme Benali', 'B105'],
  [0, '15:40', '16:35', 'SNT', 'M. Lefèvre', 'Info 2'],
  [1, '08:00', '09:55', 'Physique-Chimie', 'Mme Costa', 'Labo 1'],
  [1, '10:10', '11:05', 'Mathématiques', 'Mme Fabre', 'B204'],
  [1, '11:10', '12:05', 'Espagnol LV2', 'Mme Palmira', 'C114'],
  [1, '13:30', '15:25', 'Français', 'Mme Roche', 'A112'],
  [1, '15:40', '16:35', 'Vie de classe', 'Mme Roche', 'A112'],
  [2, '08:00', '09:55', 'SVT', 'M. Aubert', 'Labo 3'],
  [2, '10:10', '11:05', 'Anglais LV1', 'Mme Vidal', 'C031'],
  [2, '11:10', '12:05', 'Mathématiques', 'Mme Fabre', 'B204'],
  [3, '08:00', '09:55', 'Histoire-Géographie', 'Mme Perrin', 'A208'],
  [3, '10:10', '11:05', 'Physique-Chimie', 'Mme Costa', 'Labo 1'],
  [3, '11:10', '12:05', 'Français', 'Mme Roche', 'A112'],
  [3, '13:30', '15:25', 'EPS', 'M. Simon', 'Gymnase'],
  [3, '15:40', '16:35', 'Espagnol LV2', 'Mme Palmira', 'C114'],
  [4, '08:00', '08:55', 'Mathématiques', 'Mme Fabre', 'B204', { isTest: true }],
  [4, '09:00', '09:55', 'SES', 'Mme Benali', 'B105'],
  [4, '10:10', '11:05', 'SVT', 'M. Aubert', 'Labo 3'],
  [4, '11:10', '12:05', 'Anglais LV1', 'Mme Vidal', 'C031'],
  [4, '13:30', '14:25', 'Physique-Chimie', 'Mme Costa', 'Labo 1', { isCancelled: true }],
  [4, '14:30', '15:25', 'Français', 'Mme Roche', 'A112'],
]

function timeOn(dayDate, hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(dayDate)
  d.setHours(h, m, 0, 0)
  return d
}

export function demoTimetable(from, to, now = new Date()) {
  const fromDate = from ? new Date(from) : mondayOf(now)
  const toDate = to ? new Date(to) : new Date(mondayOf(now).getTime() + 7 * DAY)
  const lessons = []
  // Génère la semaine demandée ± 1 semaine pour couvrir toutes les vues.
  const firstMonday = mondayOf(new Date(fromDate.getTime() - 7 * DAY))
  for (let w = 0; w < 4; w++) {
    const monday = new Date(firstMonday.getTime() + w * 7 * DAY)
    for (const [day, start, end, subject, teacher, classroom, opts = {}] of WEEK) {
      const dayDate = new Date(monday.getTime() + day * DAY)
      const startDate = timeOn(dayDate, start)
      const endDate = timeOn(dayDate, end)
      if (endDate < fromDate || startDate > toDate) continue
      lessons.push({
        id: `demo-lesson-${iso(startDate)}-${subject}`,
        subject,
        teacher,
        classroom,
        start: iso(startDate),
        end: iso(endDate),
        groupName: '2de 4',
        isCancelled: !!opts.isCancelled,
        isDetention: false,
        isExempted: false,
        isTest: !!opts.isTest,
        kind: 'lesson',
        status: opts.isCancelled ? 'cancelled' : 'normal',
      })
    }
  }
  lessons.sort((a, b) => new Date(a.start) - new Date(b.start))
  return { lessons, from: iso(fromDate), to: iso(toDate) }
}

// ---------- devoirs ----------
const HOMEWORK_SEED = [
  [1, 'Mathématiques', 'Exercices 42 et 45 p. 187 — suites géométriques. Rédiger la démonstration complète.', false],
  [1, 'Français', 'Relire Phèdre, acte III, et préparer 5 citations commentées pour l’oral.', false],
  [2, 'Physique-Chimie', 'Compte-rendu du TP dosage à terminer (graphique + conclusion).', false],
  [2, 'Anglais LV1', 'Learn the vocabulary list “Environment” + write 10 sentences.', true],
  [3, 'Histoire-Géographie', 'Fiche de révision : les sociétés face aux risques (étude de cas au choix).', false],
  [4, 'Espagnol LV2', 'Ejercicios 3 y 4, página 64 — pretérito perfecto.', false],
  [5, 'SVT', 'Schéma légendé d’une cellule eucaryote à rendre sur feuille A4.', false],
  [6, 'SES', 'Lire le document 2 p. 92 et répondre aux questions 1 à 3.', false],
  [7, 'Mathématiques', 'DM — Problème ouvert : optimisation d’une aire. Travail en binôme autorisé.', false],
  [8, 'Français', 'Brouillon du commentaire composé (introduction + plan détaillé).', false],
]

const homeworkDone = new Map()

export function demoHomeworks(from, to, now = new Date()) {
  const fromDate = from ? new Date(from) : now
  const toDate = to ? new Date(to) : new Date(now.getTime() + 14 * DAY)
  const homeworks = HOMEWORK_SEED.map(([daysAhead, subject, description, done], i) => {
    const id = `demo-hw-${i + 1}`
    return {
      id,
      subject,
      description,
      forDate: iso(at(now, daysAhead, 8)),
      done: homeworkDone.has(id) ? homeworkDone.get(id) : done,
      files: [],
    }
  }).filter((h) => new Date(h.forDate) >= new Date(fromDate.getTime() - DAY) && new Date(h.forDate) <= new Date(toDate.getTime() + DAY))
  return { homeworks, from: iso(fromDate), to: iso(toDate) }
}

export function demoToggleHomework(id, done) {
  homeworkDone.set(id, !!done)
  return { ok: true, demo: true }
}

// ---------- vie scolaire ----------
export function demoVieScolaire(now = new Date()) {
  return {
    absences: [
      {
        id: 'demo-abs-1',
        startDate: iso(at(now, -19, 8)),
        endDate: iso(at(now, -19, 12)),
        justified: true,
        opened: false,
        daysMissed: 0,
        hoursMissed: 4,
        minutesMissed: 0,
        reason: 'Rendez-vous médical',
        isReasonUnknown: false,
        shouldParentsJustify: false,
      },
      {
        id: 'demo-abs-2',
        startDate: iso(at(now, -40, 13, 30)),
        endDate: iso(at(now, -40, 15, 30)),
        justified: true,
        opened: false,
        daysMissed: 0,
        hoursMissed: 2,
        minutesMissed: 0,
        reason: 'Maladie',
        isReasonUnknown: false,
        shouldParentsJustify: false,
      },
    ],
    delays: [
      {
        id: 'demo-del-1',
        date: iso(at(now, -9, 8, 7)),
        minutes: 7,
        justified: false,
        justification: null,
        reason: 'Bus en retard',
        isReasonUnknown: false,
        shouldParentsJustify: false,
      },
    ],
    punishments: [],
    observations: [
      {
        id: 'demo-obs-1',
        date: iso(at(now, -12, 10)),
        name: 'Encouragements',
        kind: null,
        subject: 'Mathématiques',
        reason: 'Participation très active et aide aux camarades.',
        opened: false,
        shouldParentsJustify: false,
      },
    ],
    precautionaryMeasures: [],
  }
}

// ---------- discussions ----------
const DISCUSSIONS = [
  {
    id: 'demo-disc-1',
    subject: 'Sortie géologie — informations pratiques',
    participants: [{ id: null, name: 'M. Aubert' }],
    unread: true,
    closed: false,
    messages: [
      { fromMe: false, author: 'M. Aubert', daysAgo: 1, content: 'Bonjour à toutes et à tous, la sortie géologie aura lieu jeudi prochain. Pensez à prendre des chaussures de marche, un carnet et de quoi pique-niquer. Le car part à 8 h 15 précises devant le lycée.' },
      { fromMe: false, author: 'M. Aubert', daysAgo: 0, content: 'Petit rappel : le compte-rendu de sortie comptera dans la moyenne de SVT. Bon week-end !' },
    ],
  },
  {
    id: 'demo-disc-2',
    subject: 'DS de mathématiques — chapitre suites',
    participants: [{ id: null, name: 'Mme Fabre' }],
    unread: false,
    closed: false,
    messages: [
      { fromMe: false, author: 'Mme Fabre', daysAgo: 3, content: 'Le DS de vendredi portera sur les suites arithmétiques et géométriques, ainsi que sur les variations de fonctions. La calculatrice est autorisée.' },
      { fromMe: true, author: 'MARTIN Léa', daysAgo: 3, content: 'Merci madame, est-ce que les démonstrations par récurrence sont au programme ?' },
      { fromMe: false, author: 'Mme Fabre', daysAgo: 2, content: 'Oui, une question portera dessus. Bon courage pour vos révisions.' },
    ],
  },
  {
    id: 'demo-disc-3',
    subject: 'Conseil de classe — délégués',
    participants: [{ id: null, name: 'Mme Roche' }],
    unread: false,
    closed: false,
    messages: [
      { fromMe: false, author: 'Mme Roche', daysAgo: 6, content: 'Le conseil de classe du trimestre aura lieu mardi à 17 h 30 en salle A112. Les délégués sont invités à préparer leurs remarques.' },
    ],
  },
]

const sentMessages = new Map()

export function demoDiscussions(now = new Date()) {
  return DISCUSSIONS.map((d) => {
    const extra = sentMessages.get(d.id) || []
    const last = extra[extra.length - 1] || d.messages[d.messages.length - 1]
    return {
      id: d.id,
      subject: d.subject,
      participants: d.participants,
      unread: d.unread && extra.length === 0,
      preview: (last.content || '').slice(0, 200),
      lastMessageDate: last.date || iso(at(now, -(last.daysAgo || 0), 9, 12)),
      numberOfMessages: d.messages.length + extra.length,
      closed: d.closed,
    }
  }).sort((a, b) => new Date(b.lastMessageDate) - new Date(a.lastMessageDate))
}

export function demoDiscussionMessages(id, now = new Date()) {
  const d = DISCUSSIONS.find((x) => x.id === id)
  if (!d) return { messages: [], defaultReplyMessageID: null, canIncludeStudentsAndParents: false }
  const base = d.messages.map((m, i) => ({
    id: `${d.id}-m${i + 1}`,
    content: m.content,
    author: m.author,
    fromMe: m.fromMe,
    date: iso(at(now, -m.daysAgo, 9, 12 + i * 7)),
    files: [],
  }))
  const extra = (sentMessages.get(id) || []).map((m, i) => ({
    id: `${id}-sent-${i + 1}`,
    content: m.content,
    author: DEMO_USER.name,
    fromMe: true,
    date: m.date,
    files: [],
  }))
  return {
    messages: [...base, ...extra].sort((a, b) => new Date(a.date) - new Date(b.date)),
    defaultReplyMessageID: null,
    canIncludeStudentsAndParents: false,
    sendAction: null,
  }
}

export function demoSendMessage(id, content) {
  const list = sentMessages.get(id) || []
  list.push({ content: String(content || '').trim(), date: iso(new Date()) })
  sentMessages.set(id, list)
  return { ok: true, demo: true }
}

// ---------- routeur démo (appelé par api.js) ----------
export function demoResponse(path, options = {}) {
  const [pathname, query = ''] = String(path).split('?')
  const params = new URLSearchParams(query)
  const method = (options.method || 'GET').toUpperCase()
  let body = {}
  try { body = options.body ? JSON.parse(options.body) : {} } catch {}

  if (pathname === '/api/user') return { ...DEMO_USER }
  if (pathname === '/api/periods') return demoPeriods()
  if (pathname === '/api/grades') return demoGrades(params.get('periodId'))
  if (pathname === '/api/timetable') return demoTimetable(params.get('from'), params.get('to'))
  if (pathname === '/api/homeworks' && method === 'GET') return demoHomeworks(params.get('from'), params.get('to'))
  if (pathname === '/api/vie-scolaire') return demoVieScolaire()
  if (pathname === '/api/discussions') return demoDiscussions()
  if (pathname === '/api/health') return { status: 'ok', demo: true, timestamp: iso(new Date()), version: 'demo' }

  const hwDone = pathname.match(/^\/api\/homeworks\/(.+)\/done$/)
  if (hwDone) return demoToggleHomework(decodeURIComponent(hwDone[1]), body.done)

  const discMsg = pathname.match(/^\/api\/discussions\/(.+)\/messages$/)
  if (discMsg && method === 'GET') return demoDiscussionMessages(decodeURIComponent(discMsg[1]))
  if (discMsg && method === 'POST') return demoSendMessage(decodeURIComponent(discMsg[1]), body.content)

  const discRead = pathname.match(/^\/api\/discussions\/(.+)\/read$/)
  if (discRead) {
    const d = DISCUSSIONS.find((x) => x.id === decodeURIComponent(discRead[1]))
    if (d) d.unread = false
    return { ok: true, demo: true }
  }

  return { ok: true, demo: true }
}
