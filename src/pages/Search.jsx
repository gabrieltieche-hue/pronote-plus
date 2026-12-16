import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Header } from '../components/Header'
import { PageShell, PageHeader } from '../components/PageShell'
import { ErrorDisplay } from '../components/ErrorDisplay'
import { SkeletonList } from '../components/Loading'
import { IconClose } from '../components/Icons'
import {
  fetchDiscussions,
  fetchGrades,
  fetchHomeworks,
  fetchPeriods,
  fetchTimetable,
} from '../services/api'
import { useApp } from '../context/AppContext'
import { useApiAuth } from '../utils/hooks'
import { decodeHtmlEntities } from '../utils/format'

// Recherche universelle en langage élève : « DS maths », « salle physique »,
// « devoirs demain »… Tout vient des données réelles (ou démo) de l'élève :
// notes de la période par défaut, devoirs -7/+45 jours, EDT 14 jours, messages.

const SUGGESTIONS = [
  'Devoirs demain',
  'Prochain contrôle',
  'Salle de physique',
  'Mes notes de maths',
  'Cours annulés',
]

const MAX_PER_GROUP = 8

// ---------- dates ----------
function startOfDay(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function parseDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function dayLabel(date, now) {
  const diff = Math.round((startOfDay(date) - startOfDay(now)) / 86400000)
  if (diff === 0) return "aujourd'hui"
  if (diff === 1) return 'demain'
  if (diff === 2) return 'après-demain'
  if (diff === -1) return 'hier'
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

function shortDate(date) {
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

// En fin de phrase : « le 10 déc » et non « le 10 déc.. »
function shortDateInSentence(date) {
  return shortDate(date).replace(/\.$/, '')
}

function timeLabel(date) {
  const h = date.getHours()
  const m = date.getMinutes()
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

function dateTimeLabel(date, now) {
  return `${dayLabel(date, now)} à ${timeLabel(date)}`
}

function frNumber(value) {
  if (value == null || !Number.isFinite(value)) return '—'
  const rounded = Math.round(value * 100) / 100
  return String(rounded).replace('.', ',')
}

// ---------- normalisation / interprétation ----------
export function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

const SUBJECT_ALIASES = [
  { key: 'eps', display: 'EPS', aliases: ['education physique et sportive', 'education physique', 'eps', 'sport'] },
  { key: 'mathematiques', display: 'Mathématiques', aliases: ['mathematiques', 'mathematique', 'maths', 'math'] },
  { key: 'physique chimie', display: 'Physique-Chimie', aliases: ['physique chimie', 'physique', 'chimie', 'pc'] },
  { key: 'histoire geographie', display: 'Histoire-Géographie', aliases: ['histoire geographie', 'histoire geo', 'histoire', 'geographie', 'geo', 'hg'] },
  { key: 'francais', display: 'Français', aliases: ['francais'] },
  { key: 'anglais', display: 'Anglais', aliases: ['anglais', 'english', 'lv1'] },
  { key: 'espagnol', display: 'Espagnol', aliases: ['espagnol', 'espanol', 'lv2'] },
  { key: 'allemand', display: 'Allemand', aliases: ['allemand', 'deutsch'] },
  { key: 'italien', display: 'Italien', aliases: ['italien'] },
  { key: 'svt', display: 'SVT', aliases: ['sciences de la vie et de la terre', 'sciences de la vie', 'svt', 'biologie', 'bio'] },
  { key: 'ses', display: 'SES', aliases: ['sciences economiques et sociales', 'sciences economiques', 'ses', 'economie'] },
  { key: 'snt', display: 'SNT', aliases: ['sciences numeriques et technologie', 'snt', 'numerique'] },
  { key: 'philosophie', display: 'Philosophie', aliases: ['philosophie', 'philo'] },
  { key: 'emc', display: 'EMC', aliases: ['enseignement moral et civique', 'emc'] },
  { key: 'nsi', display: 'NSI', aliases: ['numerique et sciences informatiques', 'nsi', 'informatique'] },
  { key: 'technologie', display: 'Technologie', aliases: ['technologie', 'techno'] },
  { key: 'arts plastiques', display: 'Arts plastiques', aliases: ['arts plastiques', 'arts pla'] },
  { key: 'musique', display: 'Musique', aliases: ['education musicale', 'musique'] },
  { key: 'latin', display: 'Latin', aliases: ['latin'] },
  { key: 'grec', display: 'Grec', aliases: ['grec'] },
  { key: 'vie de classe', display: 'Vie de classe', aliases: ['vie de classe'] },
  { key: 'hggsp', display: 'HGGSP', aliases: ['hggsp', 'geopolitique'] },
  { key: 'hlp', display: 'HLP', aliases: ['hlp', 'humanites'] },
  { key: 'llce', display: 'LLCE', aliases: ['llce'] },
]

// Alias les plus longs d'abord : « éducation physique » (EPS) avant « physique ».
const FLAT_ALIASES = SUBJECT_ALIASES
  .flatMap((subject) => subject.aliases.map((alias) => ({ subject, alias })))
  .sort((a, b) => b.alias.length - a.alias.length)

function detectSubject(norm) {
  const padded = ` ${norm} `
  for (const { subject, alias } of FLAT_ALIASES) {
    if (padded.includes(` ${alias} `)) return { ...subject, matchedAlias: alias }
  }
  return null
}

function subjectMatchesName(name, subject) {
  if (!subject || !name) return false
  const norm = normalizeText(name)
  if (!norm) return false
  // « Éducation physique et sportive » est l'EPS, pas la physique-chimie.
  if (norm.includes('education physique')) return subject.key === 'eps'
  const padded = ` ${norm} `
  const nameTokens = new Set(norm.split(' '))
  if (subject.key.split(' ').every((token) => nameTokens.has(token))) return true
  return subject.aliases.some((alias) => (
    padded.includes(` ${alias} `) || (alias.length >= 5 && norm.includes(alias))
  ))
}

const CONTROL_WORDS = ['ds', 'dst', 'controle', 'controles', 'interro', 'interros', 'interrogation', 'interrogations', 'evaluation', 'evaluations', 'examen', 'examens', 'compo', 'test']
const WEEKDAYS = { lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6, dimanche: 0 }

const REMOVE_WORDS = new Set([
  'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'en', 'au', 'aux', 'et', 'ou', 'est',
  'ce', 'cette', 'ces', 'cet', 'que', 'qui', 'quel', 'quelle', 'quels', 'quelles', 'quand',
  'comment', 'pourquoi', 'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles',
  'me', 'se', 'mes', 'mon', 'ma', 'tes', 'ton', 'ta', 'dans', 'sur', 'avec', 'sans', 'pour',
  'par', 'a', 'ai', 'as', 'ont', 'sont', 'y', 'pas', 'plus', 'tres', 'tout', 'tous', 'toute',
  'toutes', 'faire', 'cherche', 'recherche', 'trouve', 'donne', 'dis', 'montre', 'voir',
  'savoir', 'besoin', 'veux', 'voudrais', 'merci', 'stp', 'svp', 'prochain', 'prochaine',
  'prochains', 'prochaines', 'dernier', 'derniere', 'derniers', 'dernieres', 'recent',
  'recente', 'demain', 'hier', 'aujourd', 'hui', 'aujourdhui', 'ajd', 'apres', 'semaine',
  'soir', 'matin', 'week', 'end', 'weekend', 'salle', 'salles', 'lieu', 'cours', 'edt',
  'emploi', 'temps', 'horaire', 'horaires', 'devoir', 'devoirs', 'travail', 'note', 'notes',
  'moyenne', 'moyennes', 'bulletin', 'message', 'messages', 'discussion', 'discussions',
  'mail', 'mails', 'conversation', 'conversations', 'annule', 'annulee', 'annules',
  'annulees', 'annulation', 'annulations', 'retard', 'retards', 'fait', 'faits', 'lu', 'lus', 'non', 'deja', 'restant',
  'restants', 'reste', 'rendre', 'annonce', 'annonces', 'generale', 'general',
  'globale', 'periode', 'trimestre', 'prof', 'professeur', 'professeure', 'enseignant',
  'enseignante', 'madame', 'monsieur', 'mme', 'mr',
  ...CONTROL_WORDS,
  ...Object.keys(WEEKDAYS),
])

function detectDateRange(norm, tokens, now) {
  const today = startOfDay(now)
  const dayRange = (start, label) => ({ start, end: addDays(start, 1), label })
  if (norm.includes('apres demain')) return dayRange(addDays(today, 2), 'après-demain')
  if (tokens.includes('demain')) return dayRange(addDays(today, 1), 'demain')
  if (norm.includes('aujourd hui') || tokens.includes('aujourdhui') || tokens.includes('ajd') || norm.includes('ce soir')) {
    return dayRange(today, "aujourd'hui")
  }
  if (tokens.includes('hier')) return dayRange(addDays(today, -1), 'hier')
  if (norm.includes('semaine prochaine')) {
    const monday = addDays(today, ((8 - today.getDay()) % 7) || 7)
    return { start: monday, end: addDays(monday, 7), label: 'la semaine prochaine' }
  }
  if (tokens.includes('semaine')) {
    const sunday = addDays(today, (7 - today.getDay()) % 7)
    return { start: today, end: addDays(sunday, 1), label: 'cette semaine' }
  }
  if (norm.includes('week end') || tokens.includes('weekend')) {
    const day = today.getDay()
    if (day === 6) return { start: today, end: addDays(today, 2), label: 'ce week-end' }
    if (day === 0) return { start: today, end: addDays(today, 1), label: 'ce week-end' }
    const saturday = addDays(today, 6 - day)
    return { start: saturday, end: addDays(saturday, 2), label: 'ce week-end' }
  }
  for (const token of tokens) {
    if (token in WEEKDAYS) {
      const delta = (WEEKDAYS[token] - today.getDay() + 7) % 7
      const date = addDays(today, delta)
      return dayRange(date, delta === 0 ? "aujourd'hui" : date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))
    }
  }
  return null
}

export function interpretQuery(rawQuery, now = new Date()) {
  const norm = normalizeText(rawQuery)
  const tokens = norm ? norm.split(' ') : []
  const has = (word) => tokens.includes(word)
  const hasPhrase = (phrase) => ` ${norm} `.includes(` ${phrase} `)

  const subject = detectSubject(norm)
  const dateRange = detectDateRange(norm, tokens, now)
  const flags = {
    control: CONTROL_WORDS.some(has) || hasPhrase('devoir surveille'),
    cancelled: ['annule', 'annulee', 'annules', 'annulees', 'annulation', 'annulations'].some(has),
    room: has('salle') || has('salles') || hasPhrase('ou est') || hasPhrase('ou se passe') || hasPhrase('ou a lieu'),
    notes: ['note', 'notes', 'bulletin'].some(has),
    average: has('moyenne') || has('moyennes'),
    homework: ['devoir', 'devoirs'].some(has) || hasPhrase('a faire') || hasPhrase('travail a faire'),
    lesson: has('cours') || has('edt') || hasPhrase('emploi du temps') || hasPhrase('a quelle heure'),
    message: ['message', 'messages', 'discussion', 'discussions', 'mail', 'mails', 'conversation', 'conversations'].some(has),
    next: ['prochain', 'prochaine', 'prochains', 'prochaines'].some(has),
    last: ['dernier', 'derniere', 'derniers', 'dernieres', 'recent', 'recente'].some(has),
    undone: hasPhrase('non fait') || hasPhrase('non faits') || hasPhrase('pas fait') || hasPhrase('a faire') || has('restant') || has('restants'),
    doneOnly: hasPhrase('deja fait') || hasPhrase('devoirs faits') || hasPhrase('devoir fait'),
    overdue: has('retard') || has('retards'),
    teacher: ['prof', 'professeur', 'professeure', 'enseignant', 'enseignante'].some(has),
    unread: hasPhrase('non lu') || hasPhrase('non lus') || hasPhrase('pas lu'),
  }

  const subjectWords = new Set(subject ? subject.matchedAlias.split(' ') : [])
  const terms = tokens.filter((token) => (
    token.length >= 2 && !REMOVE_WORDS.has(token) && !subjectWords.has(token)
  ))

  const isEmpty = !subject && !dateRange && terms.length === 0
    && !Object.values(flags).some(Boolean)

  return { norm, tokens, subject, dateRange, flags, terms, isEmpty }
}

function interpretationSummary(interp) {
  const parts = []
  const { flags, subject, dateRange, terms } = interp
  if (flags.room) parts.push('salle')
  if (flags.cancelled) parts.push('cours annulés')
  if (flags.control) parts.push('contrôle')
  if (flags.average) parts.push('moyenne')
  else if (flags.notes) parts.push('notes')
  if (flags.homework && !flags.control) parts.push('devoirs')
  if (flags.lesson && !flags.cancelled && !flags.room) parts.push('cours')
  if (flags.message) parts.push('messages')
  if (subject) parts.push(subject.display)
  if (dateRange) parts.push(dateRange.label)
  if (terms.length) parts.push(`« ${terms.join(' ')} »`)
  return parts.join(' · ')
}

// ---------- recherche ----------
function inRange(date, range) {
  return Boolean(date && range && date >= range.start && date < range.end)
}

function termsMatch(terms, haystack) {
  if (!terms.length) return true
  const norm = normalizeText(haystack)
  return terms.every((term) => norm.includes(term))
}

function isControlText(text) {
  const norm = normalizeText(text)
  const padded = ` ${norm} `
  return CONTROL_WORDS.some((word) => padded.includes(` ${word} `))
    || norm.includes('devoir surveille')
    || norm.includes('controle de connaissances')
}

function subjectAverage(subjectData) {
  if (!subjectData) return null
  if (Number.isFinite(subjectData.studentAverage)) return subjectData.studentAverage
  const grades = (subjectData.grades || []).filter((g) => Number.isFinite(g.value) && g.outOf)
  if (!grades.length) return null
  const weighted = grades.reduce((sum, g) => sum + (g.value / g.outOf) * 20 * (g.coefficient || 1), 0)
  const totalCoef = grades.reduce((sum, g) => sum + (g.coefficient || 1), 0)
  return totalCoef ? weighted / totalCoef : null
}

export function searchAll(data, rawQuery, now = new Date()) {
  const interp = interpretQuery(rawQuery, now)
  const { subject, dateRange, flags, terms } = interp
  if (interp.isEmpty) return { interp, direct: null, groups: [], total: 0 }

  const today = startOfDay(now)
  const subjects = data?.subjects || []
  const lessons = data?.lessons || []
  const homeworks = data?.homeworks || []
  const discussions = data?.discussions || []

  const subjectNameInData = subject
    ? [...subjects.map((s) => s.name), ...lessons.map((l) => l.subject), ...homeworks.map((h) => h.subject)]
      .find((name) => subjectMatchesName(name, subject)) || subject.display
    : null

  // Types cherchés : explicites si la question les nomme, sinon tout.
  const wanted = new Set()
  if (flags.room || flags.cancelled) wanted.add('cours')
  if (flags.control) { wanted.add('devoir'); wanted.add('cours') }
  if (flags.notes || flags.average) wanted.add('note')
  if (flags.homework || flags.overdue) wanted.add('devoir')
  if (flags.lesson || flags.teacher) wanted.add('cours')
  if (flags.message) wanted.add('message')
  if ((flags.notes || flags.average) && !flags.homework && !flags.lesson && !flags.message && !flags.room && !flags.cancelled) {
    wanted.clear()
    wanted.add('note')
  }
  const allTypes = wanted.size === 0
  const wants = (type) => allTypes || wanted.has(type)

  // --- Notes ---
  const gradeEntries = []
  if (wants('note')) {
    for (const subjectData of subjects) {
      if (subject && !subjectMatchesName(subjectData.name, subject)) continue
      for (const grade of subjectData.grades || []) {
        const date = parseDate(grade.date)
        if (dateRange && !inRange(date, dateRange)) continue
        if (flags.control && flags.notes && !isControlText(grade.name)) continue
        if (!termsMatch(terms, `${subjectData.name} ${grade.name || ''}`)) continue
        gradeEntries.push({ grade, subjectName: subjectData.name, date })
      }
    }
    gradeEntries.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
  }

  // --- Devoirs ---
  const homeworkEntries = []
  if (wants('devoir')) {
    for (const homework of homeworks) {
      const date = parseDate(homework.forDate)
      if (subject && !subjectMatchesName(homework.subject, subject)) continue
      if (flags.control && !isControlText(`${homework.subject} ${homework.description || ''}`)) continue
      if (dateRange) {
        if (!inRange(date, dateRange)) continue
      } else if (flags.notes && flags.control && noteEntries.length) {
    const { grade, subjectName, date } = noteEntries[0]
    direct = `Dernier contrôle noté${subject ? ` en ${subjectName}` : ''} : ${frNumber(grade.value)}/${grade.outOf || 20}`
      + `${grade.name ? ` — ${grade.name}` : ''}${date ? `, le ${shortDateInSentence(date)}` : ''}.`
  } else if (flags.control) {
        if (!date || startOfDay(date) < today) continue
      } else if (!terms.length && !flags.doneOnly) {
        // « Devoirs » sans précision : ce qui reste à faire, retards compris.
        if (homework.done) continue
      }
      if (flags.overdue && !(date && startOfDay(date) < today && !homework.done)) continue
      if (flags.undone && homework.done) continue
      if (flags.doneOnly && !homework.done) continue
      if (!termsMatch(terms, `${homework.subject} ${homework.description || ''}`)) continue
      homeworkEntries.push({ homework, date })
    }
    homeworkEntries.sort((a, b) => (a.date?.getTime() || 0) - (b.date?.getTime() || 0))
  }

  // --- Cours ---
  const lessonEntries = []
  if (wants('cours')) {
    for (const lesson of lessons) {
      const start = parseDate(lesson.start)
      const end = parseDate(lesson.end) || start
      if (!start) continue
      if (subject && !subjectMatchesName(lesson.subject, subject)) continue
      if (flags.cancelled && !lesson.isCancelled) continue
      if (flags.control && !lesson.isTest) continue
      if (dateRange) {
        if (!inRange(start, dateRange)) continue
        const remainingWeek = dateRange.start <= today && dateRange.end > addDays(today, 1)
        if (remainingWeek && end && end < now) continue
      } else if (end && end < now) {
        continue
      }
      if (!termsMatch(terms, `${lesson.subject} ${lesson.teacher || ''} ${lesson.classroom || ''}`)) continue
      lessonEntries.push({ lesson, start, end })
    }
    lessonEntries.sort((a, b) => a.start - b.start)
  }

  // --- Messages ---
  const discussionEntries = []
  if (wants('message')) {
    for (const discussion of discussions) {
      const date = parseDate(discussion.lastMessageDate)
      const participants = (discussion.participants || []).map((p) => p.name).filter(Boolean).join(', ')
      if (subject && !subjectMatchesName(discussion.subject, subject)) continue
      if (flags.unread && !discussion.unread) continue
      if (dateRange && !inRange(date, dateRange)) continue
      if (!termsMatch(terms, `${discussion.subject || ''} ${participants}`)) continue
      discussionEntries.push({ discussion, date, participants })
    }
    discussionEntries.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
  }

  // Contrôle sans résultat à venir : on montre les notes de DS passées,
  // en le disant clairement dans la réponse directe.
  let fallbackGrades = []
  const upcomingControls = homeworkEntries.length + lessonEntries.filter((e) => !e.lesson.isCancelled).length
  if (flags.control && !flags.notes && !dateRange && upcomingControls === 0) {
    for (const subjectData of subjects) {
      if (subject && !subjectMatchesName(subjectData.name, subject)) continue
      for (const grade of subjectData.grades || []) {
        if (!isControlText(grade.name)) continue
        if (!termsMatch(terms, `${subjectData.name} ${grade.name || ''}`)) continue
        fallbackGrades.push({ grade, subjectName: subjectData.name, date: parseDate(grade.date) })
      }
    }
    fallbackGrades.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
  }
  const noteEntries = gradeEntries.length ? gradeEntries : fallbackGrades

  // --- Réponse directe ---
  let direct = null
  const nextLesson = lessonEntries.find((e) => !e.lesson.isCancelled && e.end >= now) || null

  if (flags.room) {
    if (nextLesson) {
      const { lesson, start } = nextLesson
      direct = lesson.classroom
        ? `${lesson.subject} : ${lesson.classroom}, ${dateTimeLabel(start, now)}${lesson.teacher ? ` avec ${lesson.teacher}` : ''}.`
        : `La salle du prochain cours de ${lesson.subject} (${dateTimeLabel(start, now)}) n'est pas indiquée dans Pronote.`
    } else if (subject) {
      direct = `Aucun cours de ${subjectNameInData} dans les 14 prochains jours, donc pas de salle à donner.`
    }
  } else if (flags.average) {
    const subjectData = subject
      ? subjects.find((s) => subjectMatchesName(s.name, subject))
      : null
    if (subject) {
      const average = subjectAverage(subjectData)
      direct = average != null
        ? `Ta moyenne de ${subjectData?.name || subjectNameInData} : ${frNumber(average)}/20 sur la période en cours.`
        : `Pas encore de note de ${subjectNameInData} sur la période en cours.`
    } else if (Number.isFinite(data?.overallAverage)) {
      direct = `Ta moyenne générale : ${frNumber(data.overallAverage)}/20 sur la période en cours.`
    }
  } else if (flags.last && (flags.notes || subject) && noteEntries.length) {
    const { grade, subjectName, date } = noteEntries[0]
    direct = `Dernière note${subject ? ` de ${subjectName}` : ''} : ${frNumber(grade.value)}/${grade.outOf || 20}`
      + `${grade.name ? ` — ${grade.name}` : ''}${date ? `, le ${shortDateInSentence(date)}` : ''}.`
  } else if (flags.notes && flags.control && noteEntries.length) {
    const { grade, subjectName, date } = noteEntries[0]
    direct = `Dernier contrôle noté${subject ? ` en ${subjectName}` : ''} : ${frNumber(grade.value)}/${grade.outOf || 20}`
      + `${grade.name ? ` — ${grade.name}` : ''}${date ? `, le ${shortDateInSentence(date)}` : ''}.`
  } else if (flags.control) {
    const candidates = [
      ...homeworkEntries.map((e) => ({ date: e.date, subject: e.homework.subject, cancelled: false })),
      ...lessonEntries.map((e) => ({ date: e.start, subject: e.lesson.subject, cancelled: Boolean(e.lesson.isCancelled) })),
    ].filter((c) => c.date && !c.cancelled).sort((a, b) => a.date - b.date)
    if (candidates.length) {
      const first = candidates[0]
      direct = dateRange
        ? `${candidates.length} contrôle${candidates.length > 1 ? 's' : ''} ${dateRange.label} : ${first.subject}, ${dateTimeLabel(first.date, now)}.`
        : `Prochain contrôle : ${first.subject}, ${dateTimeLabel(first.date, now)}.`
    } else {
      direct = dateRange
        ? `Aucun contrôle annoncé ${dateRange.label}${subject ? ` en ${subjectNameInData}` : ''}.`
        : `Aucun contrôle annoncé${subject ? ` en ${subjectNameInData}` : ''} dans les devoirs des 45 prochains jours ni dans l'emploi du temps des 14 prochains jours.`
      if (fallbackGrades.length) {
        const last = fallbackGrades[0]
        direct += ` Dernier DS noté : ${frNumber(last.grade.value)}/${last.grade.outOf || 20} en ${last.subjectName}${last.date ? `, le ${shortDateInSentence(last.date)}` : ''}.`
      }
    }
  } else if (flags.cancelled) {
    if (lessonEntries.length) {
      const first = lessonEntries[0]
      direct = `${lessonEntries.length} cours annulé${lessonEntries.length > 1 ? 's' : ''} ${dateRange ? dateRange.label : 'dans les 14 prochains jours'}`
        + ` — le premier : ${first.lesson.subject}, ${dateTimeLabel(first.start, now)}.`
    } else {
      direct = `Aucun cours annulé ${dateRange ? dateRange.label : 'dans les 14 prochains jours'}${subject ? ` en ${subjectNameInData}` : ''}.`
    }
  } else if (flags.teacher && nextLesson) {
    const { lesson, start } = nextLesson
    direct = `${lesson.subject}${lesson.teacher ? ` avec ${lesson.teacher}` : ''} — prochain cours ${dateTimeLabel(start, now)}${lesson.classroom ? `, ${lesson.classroom}` : ''}.`
  } else if (flags.lesson && dateRange) {
    const first = lessonEntries.find((e) => !e.lesson.isCancelled) || lessonEntries[0]
    direct = first
      ? `${lessonEntries.length} cours ${dateRange.label} — ${startOfDay(first.start).getTime() === today.getTime() && first.end < now ? 'premier' : 'prochain'} : ${first.lesson.subject} à ${timeLabel(first.start)}${first.lesson.classroom ? `, ${first.lesson.classroom}` : ''}.`
      : `Aucun cours${subject ? ` de ${subjectNameInData}` : ''} ${dateRange.label} dans l'emploi du temps récupéré.`
  } else if (flags.message && flags.unread) {
    direct = discussionEntries.length
      ? `${discussionEntries.length} message${discussionEntries.length > 1 ? 's' : ''} non lu${discussionEntries.length > 1 ? 's' : ''}.`
      : 'Aucun message non lu.'
  } else if (dateRange && !subject && !terms.length && !flags.homework && !flags.lesson && (lessonEntries.length || homeworkEntries.length)) {
    direct = `${dateRange.label === "aujourd'hui" ? "Aujourd'hui" : dateRange.label.charAt(0).toUpperCase() + dateRange.label.slice(1)} : `
      + `${lessonEntries.length} cours et ${homeworkEntries.filter((e) => !e.homework.done).length} devoir${homeworkEntries.filter((e) => !e.homework.done).length > 1 ? 's' : ''} à rendre.`
  } else if (flags.homework && dateRange) {
    const todo = homeworkEntries.filter((e) => !e.homework.done).length
    direct = homeworkEntries.length === 0
      ? `Rien à rendre ${dateRange.label}${subject ? ` en ${subjectNameInData}` : ''}.`
      : `${homeworkEntries.length} devoir${homeworkEntries.length > 1 ? 's' : ''} pour ${dateRange.label}`
        + `${todo === homeworkEntries.length ? '' : `, dont ${todo} encore à faire`}.`
  } else if (flags.next && (flags.lesson || subject) && nextLesson) {
    const { lesson, start } = nextLesson
    direct = `Prochain cours${subject ? ` de ${lesson.subject}` : ''} : ${subject ? '' : `${lesson.subject}, `}${dateTimeLabel(start, now)}`
      + `${lesson.classroom ? `, ${lesson.classroom}` : ''}${lesson.teacher ? ` avec ${lesson.teacher}` : ''}.`
  } else if (flags.notes && subject && noteEntries.length) {
    const subjectData = subjects.find((s) => subjectMatchesName(s.name, subject))
    const average = subjectAverage(subjectData)
    direct = `${noteEntries.length} note${noteEntries.length > 1 ? 's' : ''} de ${subjectData?.name || subjectNameInData} sur la période en cours`
      + `${average != null ? `, moyenne ${frNumber(average)}/20` : ''}.`
  } else if (flags.overdue) {
    direct = homeworkEntries.length
      ? `${homeworkEntries.length} devoir${homeworkEntries.length > 1 ? 's' : ''} en retard — le plus ancien : ${homeworkEntries[0].homework.subject}, pour ${dayLabel(homeworkEntries[0].date, now)}.`
      : 'Aucun devoir en retard.'
  } else if (flags.doneOnly && homeworkEntries.length) {
    direct = `${homeworkEntries.length} devoir${homeworkEntries.length > 1 ? 's' : ''} déjà fait${homeworkEntries.length > 1 ? 's' : ''} dans la période récupérée.`
  } else if (flags.homework && !dateRange && homeworkEntries.length) {
    const first = homeworkEntries[0]
    direct = `${homeworkEntries.length} devoir${homeworkEntries.length > 1 ? 's' : ''} à faire`
      + `${first.date ? ` — le prochain pour ${dayLabel(first.date, now)} (${first.homework.subject})` : ''}.`
  }

  if (!direct && subject
    && noteEntries.length + homeworkEntries.length + lessonEntries.length + discussionEntries.length === 0) {
    direct = `Rien trouvé en ${subjectNameInData}${dateRange ? ` ${dateRange.label}` : ''} dans les données récupérées.`
  }

  // --- Résultats groupés ---
  const shownNotes = flags.last && flags.notes ? noteEntries.slice(0, 1) : noteEntries
  const shownLessons = !dateRange && (flags.next || ((flags.room || flags.lesson) && !subject && !terms.length))
    ? lessonEntries.slice(0, 5)
    : lessonEntries
  const groupsByType = {
    note: {
      type: 'note', kind: 'Note', heading: 'Notes', to: '/grades', total: shownNotes.length,
      items: shownNotes.slice(0, MAX_PER_GROUP).map(({ grade, subjectName, date }) => ({
        id: `note-${subjectName}-${grade.date || ''}-${grade.name || ''}-${grade.value}`,
        to: `/grades/subject/${encodeURIComponent(subjectName)}`,
        title: grade.name || subjectName,
        meta: `${subjectName}${date ? ` · ${shortDate(date)}` : ''}`,
        value: grade.value != null ? `${frNumber(grade.value)}/${grade.outOf || 20}` : null,
      })),
    },
    devoir: {
      type: 'devoir', kind: 'Devoir', heading: 'Devoirs', to: '/homeworks', total: homeworkEntries.length,
      items: homeworkEntries.slice(0, MAX_PER_GROUP).map(({ homework, date }) => {
        const overdue = date && startOfDay(date) < today && !homework.done
        return {
          id: `devoir-${homework.id || `${homework.subject}-${homework.forDate}`}`,
          to: '/homeworks',
          title: homework.subject,
          meta: decodeHtmlEntities(homework.description || ''),
          detail: [
            date ? `Pour ${dayLabel(date, now)}` : null,
            homework.done ? 'fait' : null,
            overdue ? 'en retard' : null,
          ].filter(Boolean).join(' · '),
          value: date ? shortDate(date) : null,
        }
      }),
    },
    cours: {
      type: 'cours', kind: 'Cours', heading: 'Cours', to: '/timetable', total: shownLessons.length,
      items: shownLessons.slice(0, MAX_PER_GROUP).map(({ lesson, start }) => ({
        id: `cours-${lesson.id || `${lesson.subject}-${lesson.start}`}`,
        to: '/timetable',
        title: lesson.subject,
        cancelled: Boolean(lesson.isCancelled),
        meta: [
          `${dayLabel(start, now)} · ${timeLabel(start)}`,
          lesson.classroom || null,
          lesson.teacher || null,
          lesson.isTest ? 'contrôle' : null,
          lesson.isCancelled ? 'annulé' : null,
        ].filter(Boolean).join(' · '),
        value: timeLabel(start),
      })),
    },
    message: {
      type: 'message', kind: 'Message', heading: 'Messages', to: '/messaging', total: discussionEntries.length,
      items: discussionEntries.slice(0, MAX_PER_GROUP).map(({ discussion, date, participants }) => ({
        id: `message-${discussion.id}`,
        to: '/messaging',
        title: discussion.subject || 'Discussion',
        meta: [participants || null, date ? shortDate(date) : null].filter(Boolean).join(' · '),
        value: discussion.unread ? 'Non lu' : null,
      })),
    },
  }

  const primary = flags.room || flags.cancelled || flags.lesson
    ? 'cours'
    : flags.notes || flags.average
      ? 'note'
      : flags.message
        ? 'message'
        : flags.homework || flags.control
          ? 'devoir'
          : null
  const order = [primary, 'note', 'devoir', 'cours', 'message'].filter(Boolean)
  const groups = [...new Set(order)]
    .map((type) => groupsByType[type])
    .filter((group) => group.total > 0)
  const total = groups.reduce((sum, group) => sum + group.total, 0)

  return { interp, direct, groups, total }
}

// ---------- page ----------
export default function Search() {
  useApiAuth()
  const navigate = useNavigate()
  const { token } = useApp()
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('q') || '')
  const [data, setData] = useState(null)
  const [errors, setErrors] = useState([])
  const [loading, setLoading] = useState(true)
  const [lastSync, setLastSync] = useState(null)
  const inputRef = useRef(null)
  const resultsRef = useRef(null)

  useEffect(() => {
    if (!token) navigate('/login', { replace: true })
  }, [token, navigate])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    const today = startOfDay(new Date())
    const edtTo = addDays(today, 14)
    edtTo.setHours(23, 59, 59, 999)
    const hwFrom = addDays(today, -7)
    const hwTo = addDays(today, 45)
    hwTo.setHours(23, 59, 59, 999)

    const gradesPromise = fetchPeriods()
      .then((periodsData) => {
        const list = Array.isArray(periodsData) ? periodsData : (periodsData?.periods || [])
        const periodId = periodsData?.defaultPeriodId || list[0]?.id
        return fetchGrades(periodId)
      })
      .catch(() => fetchGrades())

    const settled = await Promise.allSettled([
      gradesPromise,
      fetchTimetable(today.toISOString(), edtTo.toISOString()),
      fetchHomeworks(hwFrom.toISOString(), hwTo.toISOString()),
      fetchDiscussions(),
    ])

    const labels = ['les notes', "l'emploi du temps", 'les devoirs', 'les messages']
    const nextErrors = []
    const values = settled.map((result, index) => {
      if (result.status === 'fulfilled') return result.value
      nextErrors.push({ label: labels[index], message: result.reason?.message || 'Erreur inconnue' })
      return null
    })

    setData({
      subjects: values[0]?.subjects || [],
      overallAverage: values[0]?.overallAverage ?? null,
      lessons: values[1]?.lessons || (Array.isArray(values[1]) ? values[1] : []),
      homeworks: values[2]?.homeworks || (Array.isArray(values[2]) ? values[2] : []),
      discussions: Array.isArray(values[3]) ? values[3] : (values[3]?.discussions || []),
    })
    setErrors(nextErrors)
    setLoading(false)
    setLastSync(new Date().toISOString())
  }, [])

  useEffect(() => {
    if (token) load()
  }, [token, load])

  const result = useMemo(
    () => (data && query.trim() ? searchAll(data, query) : null),
    [data, query],
  )
  const summary = result ? interpretationSummary(result.interp) : ''
  const allFailed = data && errors.length === 4

  function pickSuggestion(suggestion) {
    setQuery(suggestion)
    inputRef.current?.focus()
  }

  function handleSubmit(event) {
    event.preventDefault()
    resultsRef.current?.querySelector('a')?.focus()
  }

  return (
    <PageShell>
      <Header onRefresh={load} lastSync={lastSync} loading={loading} />

      <div style={{ maxWidth: 880 }}>
        <PageHeader title="Recherche" />

        <form onSubmit={handleSubmit} role="search" style={{ marginTop: 18 }}>
          <label
            htmlFor="recherche-pronote"
            style={{
              display: 'block', marginBottom: 8,
              fontSize: 'var(--font-size-13)', fontWeight: 700,
              letterSpacing: '0.08em', textTransform: 'uppercase',
              color: 'rgb(var(--pen))',
            }}
          >
            Que cherches-tu ?
          </label>
          <div className="search-hero" style={{ position: 'relative' }}>
            <input
              ref={inputRef}
              id="recherche-pronote"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="DS maths, salle physique, devoirs demain…"
              autoFocus
              autoComplete="off"
              enterKeyHint="search"
              style={query ? { paddingRight: 60 } : undefined}
            />
            {query ? (
              <button
                type="button"
                onClick={() => { setQuery(''); inputRef.current?.focus() }}
                aria-label="Effacer la recherche"
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  width: 44, height: 44, display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center',
                  background: 'none', border: 'none', borderRadius: 12,
                  color: 'rgb(var(--text-color-alt))',
                }}
              >
                <IconClose size={18} />
              </button>
            ) : null}
          </div>
        </form>

        <div className="search-suggestions" style={{ marginTop: 14 }} aria-label="Suggestions de recherche">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" onClick={() => pickSuggestion(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>

        {errors.length > 0 && !allFailed ? (
          <div
            role="alert"
            style={{
              marginTop: 18, padding: '12px 16px', borderRadius: 14,
              border: '1px solid rgba(var(--border-color-contrast), 1)',
              background: 'rgb(var(--background-color-1))',
              fontSize: 'var(--font-size-14)', lineHeight: 1.5,
            }}
          >
            <strong>Recherche incomplète :</strong>{' '}
            {errors.map((error) => `${error.label} (${error.message})`).join(', ')}
            {' '}n'ont pas pu être récupérés. Les résultats ci-dessous peuvent donc être partiels.{' '}
            <button
              type="button"
              onClick={load}
              style={{
                background: 'none', border: 'none', padding: '2px 0',
                color: 'rgb(var(--pen))', fontWeight: 700, fontSize: 'inherit',
                minHeight: 44,
              }}
            >
              Réessayer
            </button>
          </div>
        ) : null}

        <div ref={resultsRef} style={{ marginTop: 22 }}>
          {loading && !data ? (
            <div role="status" aria-live="polite">
              <p style={{ margin: '0 0 14px', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-15)' }}>
                Je récupère tes notes, tes devoirs, ton emploi du temps et tes messages…
              </p>
              <SkeletonList count={4} itemHeight={52} />
            </div>
          ) : allFailed ? (
            <ErrorDisplay
              error={{ message: `Aucune donnée n'a pu être récupérée (${errors[0]?.message || 'erreur réseau'}). Vérifie ta connexion, puis réessaie.` }}
              onRetry={load}
            />
          ) : !query.trim() ? (
            <p style={{ margin: 0, color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-15)', lineHeight: 1.6, maxWidth: '62ch' }}>
              Écris comme tu parlerais : « moyenne de maths », « cours de demain »,
              « messages non lus »… Je cherche dans les notes de la période en cours,
              les devoirs des 45 prochains jours, l'emploi du temps des 14 prochains
              jours et tes messages.
            </p>
          ) : result?.interp.isEmpty ? (
            <p role="status" style={{ margin: 0, color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-15)', lineHeight: 1.6 }}>
              Précise un peu : une matière, un jour, ou un mot du devoir ou du message
              que tu cherches.
            </p>
          ) : result ? (
            <>
              <p
                role="status"
                aria-live="polite"
                style={{ margin: '0 0 6px', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)' }}
              >
                {summary ? `Compris : ${summary}. ` : ''}
                {result.total > 0
                  ? `${result.total} résultat${result.total > 1 ? 's' : ''}.`
                  : 'Aucun résultat.'}
              </p>

              {result.direct ? (
                <div
                  className="urgent-strip"
                  style={{ marginTop: 10, fontSize: 'var(--font-size-16, 16px)' }}
                >
                  <span>{result.direct}</span>
                </div>
              ) : null}

              {result.total === 0 ? (
                <div style={{ marginTop: 18 }}>
                  <p style={{ margin: '0 0 12px', fontSize: 'var(--font-size-15)', lineHeight: 1.6 }}>
                    {result.direct
                      ? 'Rien d’autre à montrer pour cette recherche.'
                      : `Rien trouvé pour « ${query.trim()} ». Essaie avec une matière (« maths »), un jour (« demain ») ou un mot du devoir.`}
                  </p>
                  <div className="search-suggestions" aria-label="Autres idées de recherche">
                    {SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => pickSuggestion(suggestion)}>
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                result.groups.map((group) => (
                  <section key={group.type} aria-label={group.heading} style={{ marginTop: 26 }}>
                    <h2
                      style={{
                        margin: '0 0 4px', fontFamily: 'var(--font-display)',
                        fontSize: 'var(--font-size-20)', fontWeight: 750,
                      }}
                    >
                      {group.heading}{' '}
                      <span style={{ color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-14)', fontWeight: 600 }}>
                        ({group.total})
                      </span>
                    </h2>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                      {group.items.map((item) => (
                        <li key={item.id}>
                          <Link className="search-result" to={item.to} style={{ flexWrap: 'wrap' }}>
                            <span className="search-result-kind">{group.kind}</span>
                            <span style={{ flex: '1 1 220px', minWidth: 0 }}>
                              <span
                                style={{
                                  display: 'block', fontWeight: 650,
                                  textDecoration: item.cancelled ? 'line-through' : 'none',
                                  overflowWrap: 'anywhere',
                                }}
                              >
                                {item.title}
                              </span>
                              {item.meta ? (
                                <span
                                  style={{
                                    display: '-webkit-box', WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical', overflow: 'hidden',
                                    marginTop: 2, color: 'rgb(var(--text-color-alt))',
                                    fontSize: 'var(--font-size-14)', lineHeight: 1.45,
                                  }}
                                >
                                  {item.meta}
                                </span>
                              ) : null}
                              {item.detail ? (
                                <span
                                  style={{
                                    display: 'block', marginTop: 2,
                                    color: 'rgb(var(--pen))',
                                    fontSize: 'var(--font-size-13)', fontWeight: 650,
                                  }}
                                >
                                  {item.detail}
                                </span>
                              ) : null}
                            </span>
                            {item.value ? (
                              <span
                                style={{
                                  marginLeft: 'auto', flexShrink: 0, textAlign: 'right',
                                  fontFamily: 'var(--font-display)', fontWeight: 750,
                                  fontVariantNumeric: 'tabular-nums',
                                  color: 'rgb(var(--pen))',
                                }}
                              >
                                {item.value}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {group.total > group.items.length ? (
                      <p style={{ margin: '10px 0 0', fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))' }}>
                        Et {group.total - group.items.length} autre{group.total - group.items.length > 1 ? 's' : ''} —{' '}
                        <Link
                          to={group.to}
                          style={{ color: 'rgb(var(--pen))', fontWeight: 700, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
                        >
                          tout voir dans {group.heading}
                        </Link>
                      </p>
                    ) : null}
                  </section>
                ))
              )}
            </>
          ) : null}
        </div>

      </div>
    </PageShell>
  )
}
