import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import {
  fetchDiscussions,
  fetchGrades,
  fetchHomeworks,
  fetchPeriods,
  fetchTimetable,
  fetchUser,
  toggleHomeworkDone,
} from '../services/api'
import { Header } from '../components/Header'
import { Window, WindowContent, WindowHeader } from '../components/Window'
import { PageShell } from '../components/PageShell'
import { LoadingBlock } from '../components/Loading'
import { EmptyState } from '../components/EmptyState'
import { ErrorDisplay } from '../components/ErrorDisplay'
import { GradeBadge } from '../components/GradeBadge'
import { SubjectAvatar } from '../components/SubjectAvatar'
import { ShareProgressButton } from '../components/ShareCard'
import { useApiAuth, useApiResource } from '../utils/hooks'
import {
  formatDate,
  formatNumber,
  formatTime,
  formatTimeRange,
  decodeHtmlEntities,
  getFirstName,
  pluralize,
} from '../utils/format'
import { calcOverallAverage } from '../utils/grades'
import {
  IconAlert,
  IconCalendar,
  IconChart,
  IconCheck,
  IconChevronRight,
  IconClipboard,
} from '../components/Icons'

export default function Dashboard() {
  useApiAuth()
  const navigate = useNavigate()
  const { token, user, setUser, addToast, logout } = useApp()
  const [selectedPeriod, setSelectedPeriod] = useState('')
  const [lastSync, setLastSync] = useState(null)

  useEffect(() => {
    if (!token) navigate('/login', { replace: true })
  }, [token, navigate])

  const userFetcher = useCallback(() => fetchUser().catch(() => null), [])
  const { data: userData, refetch: refetchUser } = useApiResource(userFetcher, { deps: [token], skip: !token })

  useEffect(() => {
    if (userData) setUser(userData)
  }, [userData, setUser])

  const periodsFetcher = useCallback(() => fetchPeriods(), [])
  const { data: periodsData, loading: periodsLoading, error: periodsError, refetch: refetchPeriods } = useApiResource(
    periodsFetcher,
    { deps: [token], skip: !token }
  )

  useEffect(() => {
    if (!periodsData) return
    const list = Array.isArray(periodsData) ? periodsData : (periodsData?.periods || [])
    const selectedStillExists = list.some((period) => period.id === selectedPeriod)
    if (list.length > 0 && (!selectedPeriod || !selectedStillExists)) {
      setSelectedPeriod(periodsData?.defaultPeriodId || list[0].id)
    }
  }, [periodsData, selectedPeriod])

  const gradesFetcher = useCallback(() => {
    if (!selectedPeriod) return Promise.resolve(null)
    return fetchGrades(selectedPeriod).catch(() => null)
  }, [selectedPeriod])
  const { data: gradesData, loading: gradesLoading, refetch: refetchGrades } = useApiResource(
    gradesFetcher,
    { deps: [token, selectedPeriod], skip: !token || !selectedPeriod }
  )

  const timetableFetcher = useCallback(() => {
    const from = new Date()
    from.setHours(0, 0, 0, 0)
    const to = new Date(from)
    to.setDate(to.getDate() + 7)
    to.setHours(23, 59, 59, 999)
    return fetchTimetable(from.toISOString(), to.toISOString()).catch(() => null)
  }, [])
  const { data: timetableData, loading: timetableLoading, error: timetableError, refetch: refetchTimetable } = useApiResource(
    timetableFetcher,
    { deps: [token], skip: !token }
  )

  const homeworkFetcher = useCallback(() => {
    const from = new Date()
    from.setHours(0, 0, 0, 0)
    from.setDate(from.getDate() - 7)
    const to = new Date(from)
    to.setDate(to.getDate() + 45)
    return fetchHomeworks(from.toISOString(), to.toISOString()).catch(() => null)
  }, [])
  const { data: homeworksData, loading: homeworksLoading, error: homeworksError, refetch: refetchHomeworks } = useApiResource(
    homeworkFetcher,
    { deps: [token], skip: !token }
  )

  const discussionsFetcher = useCallback(() => fetchDiscussions().catch(() => []), [])
  const { data: discussionsRaw, loading: discussionsLoading, error: discussionsError, refetch: refetchDiscussions } = useApiResource(
    discussionsFetcher,
    { deps: [token], skip: !token }
  )

  const discussions = useMemo(() => {
    if (Array.isArray(discussionsRaw)) return discussionsRaw
    if (Array.isArray(discussionsRaw?.discussions)) return discussionsRaw.discussions
    return []
  }, [discussionsRaw])

  async function handleRefresh() {
    await Promise.allSettled([
      refetchUser(),
      refetchPeriods(),
      refetchGrades(),
      refetchTimetable(),
      refetchHomeworks(),
      refetchDiscussions(),
    ])
    setLastSync(new Date().toISOString())
    addToast({ type: 'success', title: 'Tableau de bord actualisé' })
  }

  useEffect(() => {
    if (gradesData || timetableData || homeworksData || discussionsRaw) {
      setLastSync(new Date().toISOString())
    }
  }, [gradesData, timetableData, homeworksData, discussionsRaw])

  const now = new Date()
  const todayStart = startOfDay(now)
  const tomorrowStart = addDays(todayStart, 1)
  const tomorrowEnd = addDays(todayStart, 2)

  const lessons = (timetableData?.lessons || [])
    .filter((lesson) => lesson.start && !Number.isNaN(new Date(lesson.start).getTime()))
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
  const todayLessons = lessons.filter(
    (lesson) => startOfDay(new Date(lesson.start)).getTime() === todayStart.getTime()
  )
  // Cours en cours ou prochain cours non annulé, aujourd'hui ou dans les 7 jours récupérés.
  const focusLesson = lessons.find(
    (lesson) => !lesson.isCancelled && lessonEnd(lesson) > now
  ) || null
  const cancelledToday = todayLessons.filter(
    (lesson) => lesson.isCancelled && lessonEnd(lesson) > now
  )

  const homeworks = homeworksData?.homeworks || []
  const pendingHomeworks = homeworks.filter((homework) => !homework.done)
  const overdueHomeworks = pendingHomeworks.filter(
    (homework) => homework.forDate && new Date(homework.forDate) < todayStart
  )
  const tomorrowHomeworks = pendingHomeworks.filter((homework) => {
    if (!homework.forDate) return false
    const forDate = new Date(homework.forDate)
    return forDate >= tomorrowStart && forDate < tomorrowEnd
  })

  const subjects = gradesData?.subjects || []
  const overallAvg = gradesData?.overallAverage ?? calcOverallAverage(subjects)
  const latestGrades = subjects
    .flatMap((subject) => (subject.grades || []).map((grade) => ({ ...grade, subjectName: subject.name })))
    .filter((grade) => grade.value != null)
    .sort((a, b) => {
      if (!a.date) return 1
      if (!b.date) return -1
      return new Date(b.date).getTime() - new Date(a.date).getTime()
    })
    .slice(0, 5)

  const unreadCount = discussions.filter((discussion) => discussion.unread).length

  const loading =
    periodsLoading ||
    (gradesLoading && !gradesData) ||
    (timetableLoading && !timetableData) ||
    (homeworksLoading && !homeworksData) ||
    (discussionsLoading && !discussionsRaw)
  const error = periodsError || timetableError || homeworksError || discussionsError

  return (
    <PageShell>
      <Header
        onRefresh={handleRefresh}
        lastSync={lastSync}
        loading={loading}
        minimal
        subtitle={user?.establishment}
        welcome={user?.name ? `Salut ${getFirstName(user.name)}` : 'Salut'}
      />

      {error && !loading ? (
        <Window>
          <WindowContent>
            <ErrorDisplay error={error} onRetry={handleRefresh} onLogout={logout} />
          </WindowContent>
        </Window>
      ) : null}

      {loading && !error ? (
        <div className="windows-layout d-column" role="status" aria-label="Chargement du tableau de bord">
          <Window><WindowContent><LoadingBlock lines={4} /></WindowContent></Window>
          <div className="windows-layout d-row">
            <Window><WindowContent><LoadingBlock lines={4} /></WindowContent></Window>
            <Window><WindowContent><LoadingBlock lines={4} /></WindowContent></Window>
          </div>
        </div>
      ) : null}

      {!loading && !error ? (
        <>
          <TodayHero todayLessons={todayLessons} focusLesson={focusLesson} now={now} />

          <UrgentStrip
            tomorrowHomeworks={tomorrowHomeworks}
            unreadCount={unreadCount}
            cancelledToday={cancelledToday}
          />

          <DemainCard lessons={lessons} homeworks={homeworks} now={now} />

          <DsWatch lessons={lessons} homeworks={homeworks} now={now} />

          <div className="windows-layout d-row animate-fade-in">
            <WeekCharge lessons={lessons} homeworks={homeworks} now={now} />
            <CommonGapsPrototype lessons={lessons} now={now} />
          </div>

          <div className="windows-layout d-row dashboard-layout animate-fade-in">
            <div className="dashboard-col dashboard-col-secondary">
              <LastGrades
                grades={latestGrades}
                overallAvg={overallAvg}
                subjects={subjects}
              />
            </div>

            <div className="dashboard-col dashboard-col-primary">
              <Window className="window-fit-content">
                <WindowHeader>
                  <h2><IconClipboard size={18} /> Cahier de texte</h2>
                  {overdueHomeworks.length > 0 ? (
                    <span
                      style={{
                        color: 'rgb(var(--color-very-bad))',
                        fontSize: 'var(--font-size-13)',
                        fontWeight: 650,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {overdueHomeworks.length} en retard
                    </span>
                  ) : null}
                </WindowHeader>
                <WindowContent style={{ padding: 0 }}>
                  <Notebook homeworks={homeworks} />
                </WindowContent>
              </Window>
            </div>
          </div>
        </>
      ) : null}
    </PageShell>
  )
}

function TodayHero({ todayLessons, focusLesson, now }) {
  const todayStart = startOfDay(now)
  const focusStart = focusLesson ? new Date(focusLesson.start) : null
  const focusIsToday = focusStart
    ? startOfDay(focusStart).getTime() === todayStart.getTime()
    : false
  const isCurrent = Boolean(focusLesson && focusStart <= now && lessonEnd(focusLesson) > now)

  let kicker = null
  if (focusLesson && isCurrent) {
    kicker = `En cours · jusqu'à ${formatTime(focusLesson.end)}`
  } else if (focusLesson && focusIsToday) {
    kicker = `Prochain cours · ${relativeUntil(focusStart, now)}`
  } else if (focusLesson && todayLessons.length > 0) {
    kicker = `Journée terminée · reprise ${dayLabel(focusStart, todayStart)}`
  } else if (focusLesson) {
    kicker = `Aucun cours aujourd'hui · reprise ${dayLabel(focusStart, todayStart)}`
  }

  const subject = focusLesson
    ? (focusLesson.subject || 'Cours')
    : (todayLessons.length > 0 ? 'Journée terminée' : "Aucun cours aujourd'hui")
  const meta = focusLesson
    ? [focusLesson.teacher, focusLesson.classroom].filter(Boolean).join(' · ')
    : 'Aucun cours dans les 7 prochains jours.'

  return (
    <section className="today-hero animate-fade-in" aria-labelledby="today-hero-title">
      <div className="today-hero-top">
        <h1 className="today-hero-eyebrow" id="today-hero-title">{focusIsToday || !focusLesson ? "Aujourd'hui" : 'Prochain cours'}</h1>
        <span className="today-hero-date">
          {formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </div>

      <div className="next-lesson">
        {focusLesson ? (
          <span className="next-lesson-time">{formatTime(focusLesson.start)}</span>
        ) : null}
        <div className="next-lesson-main">
          {kicker ? <span className="next-lesson-kicker">{kicker}</span> : null}
          <p className="next-lesson-subject">{subject}</p>
          {meta ? <p className="next-lesson-meta">{meta}</p> : null}
        </div>
      </div>

      {todayLessons.length > 0 ? (
        <ul className="today-timeline" aria-label="Cours du jour">
          {todayLessons.map((lesson, idx) => {
            const isFocus = lesson === focusLesson
            const isPast = !isFocus && lessonEnd(lesson) <= now
            const rowClass = [
              'today-timeline-row',
              isPast ? 'is-past' : '',
              isFocus ? 'is-next' : '',
            ].filter(Boolean).join(' ')
            return (
              <li
                key={lesson.id || `${lesson.start}-${idx}`}
                className={rowClass}
                aria-current={isFocus ? 'true' : undefined}
              >
                <span className="today-timeline-time">{formatTimeRange(lesson.start, lesson.end)}</span>
                <span className="today-timeline-subject">
                  {lesson.subject || 'Cours'}
                  {isFocus ? (
                    <span className="sr-only">{isCurrent ? ' (en cours)' : ' (prochain cours)'}</span>
                  ) : null}
                  {isPast ? <span className="sr-only"> (terminé)</span> : null}
                </span>
                <span className="today-timeline-room">
                  {lesson.isCancelled ? 'Annulé' : (lesson.classroom || '')}
                </span>
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className="today-hero-foot">
        <Link to="/timetable" className="today-hero-link">
          <IconCalendar size={16} /> Emploi du temps
        </Link>
        <Link to="/homeworks" className="today-hero-link is-ghost">
          <IconClipboard size={16} /> Devoirs
        </Link>
      </div>
    </section>
  )
}

function UrgentStrip({ tomorrowHomeworks, unreadCount, cancelledToday }) {
  const items = []

  if (tomorrowHomeworks.length > 0) {
    const count = tomorrowHomeworks.length
    const subjectNames = [...new Set(tomorrowHomeworks.map((hw) => hw.subject).filter(Boolean))]
    const shown = subjectNames.slice(0, 3).join(', ')
    items.push({
      key: 'homeworks',
      content: (
        <>
          <strong>{count} devoir{pluralize(count, '', 's')} pour demain</strong>
          {' '}pas encore fait{pluralize(count, '', 's')}
          {shown ? ` · ${shown}${subjectNames.length > 3 ? '…' : ''}` : ''}
        </>
      ),
      actionLabel: 'Voir les devoirs',
      to: '/homeworks',
    })
  }

  if (cancelledToday.length > 0) {
    const [first] = cancelledToday
    items.push({
      key: 'cancelled',
      content: cancelledToday.length === 1 ? (
        <>
          <strong>{first.subject || 'Cours'} annulé</strong>
          {' '}aujourd'hui à {formatTime(first.start)}
        </>
      ) : (
        <>
          <strong>{cancelledToday.length} cours annulés</strong>
          {' '}aujourd'hui · {cancelledToday.map((lesson) => lesson.subject || 'Cours').join(', ')}
        </>
      ),
      actionLabel: "Voir l'emploi du temps",
      to: '/timetable',
    })
  }

  if (unreadCount > 0) {
    items.push({
      key: 'messages',
      content: (
        <strong>
          {unreadCount} message{pluralize(unreadCount, '', 's')} non lu{pluralize(unreadCount, '', 's')}
        </strong>
      ),
      actionLabel: 'Ouvrir la messagerie',
      to: '/messaging',
    })
  }

  if (items.length === 0) return null

  return (
    <section className="urgent-strip" aria-label="Points urgents">
      <IconAlert size={18} />
      {items.map((item, idx) => (
        <span key={item.key}>
          {idx > 0 ? <span aria-hidden="true">· </span> : null}
          {item.content}
        </span>
      ))}
      {items.map((item) => (
        <Link key={`${item.key}-action`} to={item.to}>
          {item.actionLabel} <IconChevronRight size={14} />
        </Link>
      ))}
    </section>
  )
}

function DemainCard({ lessons, homeworks, now }) {
  const todayStart = startOfDay(now)
  const nextDay = nextSchoolDay(lessons, todayStart)

  if (!nextDay) {
    return (
      <section className="demain-card animate-fade-in" aria-labelledby="demain-title">
        <div className="demain-head">
          <h2 className="demain-title" id="demain-title">
            Prochains jours <span className="hl">en 10 secondes</span>
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: 'var(--font-size-15)', lineHeight: 1.55 }}>
          Aucun jour de cours dans les 7 prochains jours récupérés.
          Rien à préparer de ce côté-là pour le moment.
        </p>
      </section>
    )
  }

  const { date, lessons: dayLessons } = nextDay
  const dayEnd = addDays(date, 1)
  const activeLessons = dayLessons.filter((lesson) => !lesson.isCancelled)
  const firstLesson = activeLessons[0] || null
  const dayHomeworks = homeworks.filter((homework) => {
    if (!homework.forDate) return false
    const forDate = new Date(homework.forDate)
    return forDate >= date && forDate < dayEnd
  })
  const pendingDayHomeworks = dayHomeworks.filter((homework) => !homework.done)
  const pendingBySubject = countBySubject(pendingDayHomeworks)
  const controls = detectControls(dayLessons, dayHomeworks)
  const changes = dayLessons.flatMap((lesson) => {
    const items = []
    if (lesson.isCancelled) {
      items.push(`${lesson.subject || 'Cours'} annulé (${formatTime(lesson.start)})`)
    } else if (lesson.isExempted) {
      items.push(`${lesson.subject || 'Cours'} : dispense signalée (${formatTime(lesson.start)})`)
    }
    const room = roomChangeLabel(lesson)
    if (room) items.push(room)
    return items
  })
  const bagSuggestions = bagSuggestionsFor(activeLessons, dayHomeworks, controls)
  const label = schoolDayLabel(date, todayStart)

  return (
    <section className="demain-card animate-fade-in" aria-labelledby="demain-title">
      <div className="demain-head">
        <h2 className="demain-title" id="demain-title">
          <span className="hl">{label}</span> en 10 secondes
        </h2>
        <span style={{ color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)', fontWeight: 600 }}>
          {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </div>

      <div className="demain-grid">
        <div className="demain-block">
          <h3>Premier cours</h3>
          {firstLesson ? (
            <ul>
              <li><span className="demain-big">{formatTime(firstLesson.start)}</span></li>
              <li>
                <strong>{firstLesson.subject || 'Cours'}</strong>
                {firstLesson.classroom ? <span>· salle {firstLesson.classroom}</span> : null}
              </li>
              {firstLesson.teacher ? <li>{firstLesson.teacher}</li> : null}
            </ul>
          ) : (
            <ul><li>Tous les cours de ce jour sont annulés.</li></ul>
          )}
        </div>

        <div className="demain-block">
          <h3>À rendre</h3>
          {pendingBySubject.length > 0 ? (
            <ul>
              {pendingBySubject.map(([subject, count]) => (
                <li key={subject}>
                  <strong>{subject}</strong>
                  {count > 1 ? <span>· {count} devoirs</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <ul>
              <li>{dayHomeworks.length > 0
                ? 'Tout est coché pour ce jour.'
                : 'Rien à rendre ce jour-là.'}</li>
            </ul>
          )}
        </div>

        <div className="demain-block">
          <h3>Contrôles détectés</h3>
          {controls.length > 0 ? (
            <ul>
              {controls.map((control) => (
                <li key={`${control.subject}-${control.date.getTime()}`}>
                  <span className="demain-alert">{control.subject}</span>
                  <span>· {controlSourceLabel(control)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ul><li>Aucun contrôle repéré pour ce jour.</li></ul>
          )}
        </div>

        <div className="demain-block">
          <h3>Changements</h3>
          {changes.length > 0 ? (
            <ul>
              {changes.map((change) => (
                <li key={change}><span className="demain-alert">{change}</span></li>
              ))}
            </ul>
          ) : (
            <ul><li>Aucun changement signalé : journée comme prévu.</li></ul>
          )}
        </div>

        <div className="demain-block">
          <h3>Dans ton sac</h3>
          {bagSuggestions.length > 0 ? (
            <ul>
              {bagSuggestions.map((suggestion) => (
                <li key={suggestion}><strong>{suggestion}</strong></li>
              ))}
            </ul>
          ) : (
            <ul><li>Rien de spécial : ton sac habituel suffit.</li></ul>
          )}
          <p style={{ margin: '8px 0 0', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-12)', lineHeight: 1.45 }}>
            Suggestions déduites des matières du jour, pas une consigne du prof.
          </p>
        </div>
      </div>
    </section>
  )
}

function WeekCharge({ lessons, homeworks, now }) {
  const todayStart = startOfDay(now)
  const windowEnd = addDays(todayStart, 7)
  const pending = homeworks.filter((homework) => {
    if (homework.done || !homework.forDate) return false
    return new Date(homework.forDate) < windowEnd
  })
  const controls = detectControls(lessons, homeworks).filter(
    (control) => control.date >= todayStart && control.date < windowEnd
  )
  const score = pending.length + controls.length * 2
  const label = score <= 2
    ? 'Semaine légère'
    : score <= 6
      ? 'Semaine normale'
      : score <= 11
        ? 'Semaine chargée'
        : 'Semaine infernale'
  const fillClass = score >= 12 ? 'charge-fill is-max' : score >= 7 ? 'charge-fill is-high' : 'charge-fill'
  const fillWidth = Math.min(100, Math.round((score / 14) * 100))

  const days = Array.from({ length: 7 }, (_, idx) => {
    const date = addDays(todayStart, idx)
    const dayEnd = addDays(date, 1)
    // Les devoirs en retard pèsent sur aujourd'hui, pas sur un jour passé.
    const dayPending = pending.filter((homework) => {
      const forDate = new Date(homework.forDate)
      return idx === 0 ? forDate < dayEnd : forDate >= date && forDate < dayEnd
    }).length
    const dayControls = controls.filter(
      (control) => control.date >= date && control.date < dayEnd
    ).length
    return { date, pending: dayPending, controls: dayControls, load: dayPending + dayControls * 2 }
  })
  const heaviest = days.reduce((best, day) => (day.load > best.load ? day : best), days[0])

  return (
    <Window>
      <WindowHeader>
        <h2>Charge de la semaine</h2>
        <span style={{ fontWeight: 750, whiteSpace: 'nowrap' }}>{label}</span>
      </WindowHeader>
      <WindowContent>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
          <span className="demain-big" aria-hidden="true">{score}</span>
          <p style={{ margin: 0, paddingBottom: 4, fontSize: 'var(--font-size-14)', lineHeight: 1.5 }}>
            {heaviest.load > 0 ? (
              <>
                Jour le plus chargé :{' '}
                <strong>{formatDate(heaviest.date, { weekday: 'long', day: 'numeric', month: 'short' })}</strong>
                {' '}({heaviest.pending} devoir{pluralize(heaviest.pending, '', 's')} non fait{pluralize(heaviest.pending, '', 's')}
                {heaviest.controls > 0
                  ? `, ${heaviest.controls} contrôle${pluralize(heaviest.controls, '', 's')}`
                  : ''}).
              </>
            ) : (
              'Aucun jour chargé : rien en attente sur les 7 prochains jours.'
            )}
          </p>
        </div>
        <div
          className="charge-bar"
          role="progressbar"
          aria-label="Charge de la semaine"
          aria-valuemin={0}
          aria-valuemax={14}
          aria-valuenow={Math.min(score, 14)}
          aria-valuetext={`${label}, score ${score}`}
          style={{ marginTop: 16 }}
        >
          <div className={fillClass} style={{ width: `${fillWidth}%` }} />
        </div>
        <p style={{ margin: '12px 0 0', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)', lineHeight: 1.55 }}>
          Score transparent : {pending.length} devoir{pluralize(pending.length, '', 's')} non fait{pluralize(pending.length, '', 's')}
          {' '}+ 2 points par contrôle repéré ({controls.length}), sur les 7 prochains jours,
          retards comptés aujourd'hui.
        </p>
      </WindowContent>
    </Window>
  )
}

function DsWatch({ lessons, homeworks, now }) {
  const todayStart = startOfDay(now)
  const upcoming = detectControls(lessons, homeworks)
    .map((control) => ({
      ...control,
      dayDiff: Math.round((startOfDay(control.date) - todayStart) / 86400000),
    }))
    .filter((control) => control.dayDiff >= 0 && control.dayDiff <= 3)
  if (upcoming.length === 0) return null

  const [next, ...others] = upcoming
  const msLeft = next.date.getTime() - now.getTime()
  let countdown
  if (next.dayDiff === 0) countdown = "C'est aujourd'hui"
  else if (next.dayDiff === 1) countdown = "C'est demain"
  else countdown = `Dans ${next.dayDiff} jours`
  if (msLeft > 0) {
    const totalHours = Math.floor(msLeft / 3600000)
    const days = Math.floor(totalHours / 24)
    const hours = totalHours % 24
    countdown += days > 0
      ? ` · environ ${days} j et ${hours} h`
      : ` · environ ${totalHours} h`
  }

  return (
    <Window>
      <WindowHeader>
        <h2>Veille de DS</h2>
        <span style={{ color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)', fontWeight: 600, whiteSpace: 'nowrap' }}>
          {formatDate(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      </WindowHeader>
      <WindowContent>
        <div style={{ display: 'flex', gap: 'clamp(20px, 4vw, 48px)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <p className="demain-big" style={{ margin: 0 }}>{next.subject}</p>
            <p style={{ margin: '10px 0 0', fontSize: 'var(--font-size-15)', lineHeight: 1.55 }}>
              <strong>{countdown}.</strong>{' '}
              Contrôle {controlSourceLabel(next)}.
              {others.length > 0
                ? ` Aussi repéré${pluralize(others.length, '', 's')} : ${others.map((control) => `${control.subject} ${schoolDayLabel(startOfDay(control.date), todayStart).toLowerCase()}`).join(', ')}.`
                : ''}
            </p>
            <p style={{ margin: '8px 0 0', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)', lineHeight: 1.55 }}>
              Une session de 25 minutes vaut mieux qu'une soirée à stresser devant le cahier fermé.
            </p>
          </div>
          <Pomodoro key={`${next.subject}-${next.date.getTime()}`} subject={next.subject} />
        </div>
      </WindowContent>
    </Window>
  )
}

function Pomodoro({ subject }) {
  const SESSION_SECONDS = 25 * 60
  const [secondsLeft, setSecondsLeft] = useState(SESSION_SECONDS)
  const [running, setRunning] = useState(false)
  const endAtRef = useRef(null)

  useEffect(() => {
    if (!running) return undefined
    const tick = () => {
      const remaining = Math.ceil((endAtRef.current - Date.now()) / 1000)
      if (remaining <= 0) {
        setSecondsLeft(0)
        setRunning(false)
        endAtRef.current = null
      } else {
        setSecondsLeft(remaining)
      }
    }
    const intervalId = setInterval(tick, 250)
    return () => clearInterval(intervalId)
  }, [running])

  function handleStart() {
    const from = secondsLeft > 0 ? secondsLeft : SESSION_SECONDS
    setSecondsLeft(from)
    endAtRef.current = Date.now() + from * 1000
    setRunning(true)
  }

  function handlePause() {
    if (endAtRef.current) {
      setSecondsLeft(Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000)))
    }
    endAtRef.current = null
    setRunning(false)
  }

  function handleReset() {
    endAtRef.current = null
    setRunning(false)
    setSecondsLeft(SESSION_SECONDS)
  }

  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60
  const status = running
    ? `Session de ${subject} en cours.`
    : secondsLeft === 0
      ? 'Session terminée. Pause de 5 minutes, puis tu repars si besoin.'
      : secondsLeft < SESSION_SECONDS
        ? 'Session en pause.'
        : 'Prêt quand tu l\'es : 25 minutes, puis une vraie pause.'

  return (
    <div style={{ flex: '0 1 320px', minWidth: 'min(100%, 260px)' }}>
      <p
        className="pomodoro-time"
        role="timer"
        aria-label={`Temps restant : ${minutes} minutes et ${seconds} secondes`}
        style={{ margin: 0 }}
      >
        {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
      </p>
      <p aria-live="polite" style={{ margin: '10px 0 14px', fontSize: 'var(--font-size-14)', lineHeight: 1.5 }}>
        {status}
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="edp-btn" onClick={handleStart} disabled={running}>
          Démarrer
        </button>
        <button type="button" className="edp-btn-ghost" onClick={handlePause} disabled={!running}>
          Pause
        </button>
        <button type="button" className="edp-btn-ghost" onClick={handleReset}>
          Réinitialiser
        </button>
      </div>
    </div>
  )
}

function CommonGapsPrototype({ lessons, now }) {
  const slots = useMemo(() => commonFreeSlots(lessons, now), [lessons, now])

  return (
    <Window>
      <WindowHeader>
        <h2>Trous communs</h2>
        <span className="proto-badge">Prototype démo</span>
      </WindowHeader>
      <WindowContent>
        <p style={{ margin: 0, fontSize: 'var(--font-size-14)', lineHeight: 1.55 }}>
          <strong>Nino, 2de 4 — emploi du temps fictif</strong>, généré pour la démo
          en décalant et en retirant certains de tes cours. Ce n'est pas un vrai pote connecté.
        </p>
        {slots.length > 0 ? (
          <ul style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {slots.map((slot) => (
              <li
                key={`${slot.start.getTime()}-${slot.end.getTime()}`}
                style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 'var(--font-size-14)' }}
              >
                <strong>{formatDate(slot.start, { weekday: 'long', day: 'numeric', month: 'short' })}</strong>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatTimeRange(slot.start, slot.end)}
                </span>
                <span style={{ color: 'rgb(var(--text-color-alt))' }}>
                  · {formatDuration(slot.end - slot.start)} libres en commun
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: '14px 0 0', fontSize: 'var(--font-size-14)', lineHeight: 1.55 }}>
            Aucun trou commun d'au moins 45 minutes dans cette simulation
            sur les jours de cours récupérés.
          </p>
        )}
        <p style={{ margin: '14px 0 0', color: 'rgb(var(--text-color-alt))', fontSize: 'var(--font-size-13)', lineHeight: 1.55 }}>
          Dans la vraie version : partage en opt-in, avec le consentement des deux,
          emploi du temps seulement — aucun échange de notes ni de moyennes.
          Ici, rien n'est partagé.
        </p>
      </WindowContent>
    </Window>
  )
}

function LastGrades({ grades, overallAvg, subjects }) {
  return (
    <Window>
      <WindowHeader>
        <h2><IconChart size={18} /> Dernières notes</h2>
        <ShareProgressButton subjects={subjects} overallAvg={overallAvg} />
      </WindowHeader>
      <WindowContent>
        {grades.length > 0 ? (
          <div className="d2-last-grades">
            <div className="d2-last-grades-summary">
              <div>
                <span className="d2-eyebrow">Moyenne générale</span>
                <span className="d2-average">{overallAvg != null ? formatNumber(overallAvg) : '—'}</span>
                <span className="d2-outof">/20</span>
              </div>
            </div>
            <div className="d2-last-grades-divider" />
            <div className="d2-last-grades-list">
              {grades.map((grade, idx) => (
                <div key={`${grade.subjectName}-${grade.date || idx}`} className="d2-last-grade-row">
                  <GradeBadge value={grade.value} outOf={grade.outOf} />
                  <span className="d2-last-grade-subject">{grade.subjectName}</span>
                  <span className="d2-last-grade-date">
                    {grade.date ? formatDate(grade.date, { weekday: 'short', day: 'numeric', month: 'short' }) : ''}
                  </span>
                </div>
              ))}
            </div>
            <Link to="/grades" className="d2-ghost-btn">
              Toutes les notes <IconChevronRight size={14} />
            </Link>
          </div>
        ) : (
          <EmptyState
            icon={null}
            title="Aucune note récente"
            description="Rien à afficher pour la période en cours."
            action={<Link to="/grades" className="edp-btn-ghost">Aller dans les notes</Link>}
          />
        )}
      </WindowContent>
    </Window>
  )
}

function Notebook({ homeworks }) {
  const scrollRef = useRef(null)
  const todayStart = startOfDay(new Date())

  const groupedByDay = useMemo(() => {
    const map = {}
    homeworks.forEach((hw) => {
      if (!hw.forDate) return
      const dayKey = new Date(hw.forDate).toDateString()
      if (!map[dayKey]) map[dayKey] = { key: dayKey, date: hw.forDate, items: [] }
      map[dayKey].items.push(hw)
    })
    const days = Object.values(map).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    )
    // Garder les 2 derniers jours passés (devoirs en retard) puis les jours à venir.
    const firstUpcoming = days.findIndex((day) => startOfDay(new Date(day.date)) >= todayStart)
    const startIdx = firstUpcoming === -1
      ? Math.max(0, days.length - 14)
      : Math.max(0, firstUpcoming - 2)
    return days.slice(startIdx, startIdx + 14)
    // todayStart est recréé à chaque rendu mais représente toujours le jour courant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeworks])

  const [selectedDay, setSelectedDay] = useState(null)
  const defaultDay = (
    groupedByDay.find((day) => startOfDay(new Date(day.date)) >= todayStart)
    || groupedByDay[groupedByDay.length - 1]
  )?.key
  const selectedKey = groupedByDay.some((day) => day.key === selectedDay)
    ? selectedDay
    : defaultDay

  const visibleDays = useMemo(() => {
    const idx = groupedByDay.findIndex((day) => day.key === selectedKey)
    if (idx === -1) return groupedByDay.slice(0, 5)
    const start = Math.max(0, Math.min(idx - 2, groupedByDay.length - 5))
    return groupedByDay.slice(start, start + 5)
  }, [groupedByDay, selectedKey])

  const selectedDayData = groupedByDay.find((day) => day.key === selectedKey) || null

  useEffect(() => {
    if (scrollRef.current) {
      const el = scrollRef.current
      const selected = el.querySelector('.d2-notebook-day.is-selected')
      if (selected) {
        const scrollLeft = selected.offsetLeft - el.offsetLeft - (el.clientWidth - selected.offsetWidth) / 2
        el.scrollTo({ left: scrollLeft, behavior: 'smooth' })
      }
    }
  }, [selectedKey, visibleDays])

  if (!groupedByDay.length) {
    return (
      <div style={{ padding: 'clamp(14px, 1.8vw, 20px)' }}>
        <EmptyState
          icon={null}
          title="Aucun devoir à venir"
          description="Rien de planifié dans le cahier de texte."
          action={<Link to="/homeworks" className="edp-btn-ghost">Voir tous les devoirs</Link>}
        />
      </div>
    )
  }

  return (
    <div className="d2-notebook">
      <div className="d2-notebook-scroll" ref={scrollRef}>
        {visibleDays.map((day) => {
          const dayDate = new Date(day.date)
          const isToday = startOfDay(dayDate).getTime() === todayStart.getTime()
          const isSelected = day.key === selectedKey
          const isPast = dayDate < todayStart
          const weekday = dayDate.toLocaleDateString('fr-FR', { weekday: 'short' })
          const dayNum = dayDate.getDate()
          const month = dayDate.toLocaleDateString('fr-FR', { month: 'short' })
          const subjectNames = day.items.map((hw) => hw.subject).filter(Boolean).slice(0, 2).join(' · ')
          const fullLabel = `${formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}${isToday ? " (aujourd'hui)" : ''} — ${day.items.length} devoir${pluralize(day.items.length, '', 's')}`
          return (
            <button
              key={day.key}
              type="button"
              className={`d2-notebook-day${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}${isPast ? ' is-past' : ''}`}
              onClick={() => setSelectedDay(day.key)}
              aria-pressed={isSelected}
              aria-label={fullLabel}
            >
              <span className="d2-notebook-day-header">
                <span className="d2-notebook-day-weekday">{weekday}</span>
                <span className="d2-notebook-day-number">{dayNum}</span>
                <span className="d2-notebook-day-month">{month}</span>
              </span>
              <span className="d2-notebook-day-meta">
                <span className="d2-notebook-day-count">
                  {day.items.length} devoir{pluralize(day.items.length, '', 's')}
                </span>
                {subjectNames ? (
                  <span className="d2-notebook-day-subjects">{subjectNames}</span>
                ) : null}
              </span>
            </button>
          )
        })}
      </div>

      <div className="d2-notebook-details">
        {selectedDayData ? (
          <>
            <div className="d2-notebook-details-header">
              <span className="d2-notebook-details-date">
                {formatDate(selectedDayData.date, { weekday: 'long', day: 'numeric', month: 'long' })}
              </span>
              <span className="d2-notebook-details-count">
                {selectedDayData.items.length} devoir{pluralize(selectedDayData.items.length, '', 's')}
              </span>
            </div>
            <div className="d2-notebook-details-list">
              {selectedDayData.items.map((hw) => (
                <NotebookHomework key={hw.id} homework={hw} />
              ))}
            </div>
          </>
        ) : (
          <div className="d2-notebook-details-empty">
            Aucun devoir pour ce jour
          </div>
        )}
      </div>
    </div>
  )
}

function NotebookHomework({ homework }) {
  const [localDone, setLocalDone] = useState(null)
  const isDone = localDone !== null ? localDone : !!homework.done

  // Après un refresh, l'état serveur redevient la référence.
  useEffect(() => {
    setLocalDone(null)
  }, [homework.done])

  const handleToggle = useCallback(async () => {
    const newDone = !isDone
    setLocalDone(newDone)
    try {
      await toggleHomeworkDone(homework.id, newDone)
    } catch {
      setLocalDone(null)
    }
  }, [homework.id, isDone])

  const subject = homework.subject || 'Sans matière'

  return (
    <div className={`d2-notebook-hw${isDone ? ' is-done' : ''}`}>
      <button
        type="button"
        className={`hw-checkbox ${isDone ? 'is-checked' : ''}`}
        onClick={handleToggle}
        aria-pressed={isDone}
        aria-label={isDone
          ? `Marquer le devoir de ${subject} comme non fait`
          : `Marquer le devoir de ${subject} comme fait`}
      >
        {isDone && <IconCheck size={12} />}
      </button>
      <SubjectAvatar name={homework.subject} size={28} />
      <div className="d2-notebook-hw-info">
        <div className="d2-notebook-hw-subject">{subject}</div>
        {homework.description ? (
          <div className="d2-notebook-hw-desc">{decodeHtmlEntities(homework.description)}</div>
        ) : null}
      </div>
    </div>
  )
}

function startOfDay(date) {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function addDays(date, days) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

function lessonEnd(lesson) {
  return new Date(lesson.end || lesson.start)
}

function dayLabel(date, todayStart) {
  const diffDays = Math.round((startOfDay(date) - todayStart) / 86400000)
  if (diffDays === 1) return 'demain'
  return formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })
}

// ---------- Demain / charge / DS / trous communs ----------

function nextSchoolDay(lessons, todayStart) {
  const byDay = new Map()
  lessons.forEach((lesson) => {
    const day = startOfDay(new Date(lesson.start))
    if (day <= todayStart) return
    const key = day.getTime()
    if (!byDay.has(key)) byDay.set(key, { date: day, lessons: [] })
    byDay.get(key).lessons.push(lesson)
  })
  const days = [...byDay.values()].sort((a, b) => a.date - b.date)
  return days[0] || null
}

function schoolDayLabel(date, todayStart) {
  const diffDays = Math.round((startOfDay(date) - todayStart) / 86400000)
  if (diffDays === 0) return "Aujourd'hui"
  if (diffDays === 1) return 'Demain'
  const weekday = formatDate(date, { weekday: 'long' })
  return weekday ? weekday.charAt(0).toUpperCase() + weekday.slice(1) : 'Prochain jour'
}

function normalizeText(value) {
  return decodeHtmlEntities(String(value || ''))
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

// Détection prudente : mots entiers seulement, accents ignorés.
// « auto-évaluation » ne compte pas comme un contrôle.
const CONTROL_PATTERN = /\b(ds|dst|devoir surveille|devoir en classe|controle|interro|interrogation|evaluation|examen|test)\b/

function isControlHomework(homework) {
  if (homework.isTest || homework.test) return true
  const text = normalizeText(homework.description).replace(/auto[-\s]?evaluation/g, '')
  return CONTROL_PATTERN.test(text)
}

// Contrôles repérés dans les devoirs (description ou marqueur DS) et dans
// les cours marqués « test » par Pronote. Dédoublonnés par matière + jour.
function detectControls(lessons, homeworks) {
  const byKey = new Map()
  const add = (subject, date, source) => {
    if (!subject || !date || Number.isNaN(date.getTime())) return
    const key = `${normalizeText(subject)}-${startOfDay(date).getTime()}`
    const existing = byKey.get(key)
    if (existing) {
      existing.sources.add(source)
      // L'heure du cours est plus précise que l'échéance du devoir.
      if (source === 'edt') existing.date = date
    } else {
      byKey.set(key, { subject, date, sources: new Set([source]) })
    }
  }
  homeworks.forEach((homework) => {
    if (homework.forDate && isControlHomework(homework)) {
      add(homework.subject || 'Sans matière', new Date(homework.forDate), 'cahier')
    }
  })
  lessons.forEach((lesson) => {
    if (lesson.isTest && !lesson.isCancelled) {
      add(lesson.subject || 'Cours', new Date(lesson.start), 'edt')
    }
  })
  return [...byKey.values()].sort((a, b) => a.date - b.date)
}

function controlSourceLabel(control) {
  if (control.sources.has('edt') && control.sources.has('cahier')) {
    return "dans l'emploi du temps et le cahier de texte"
  }
  if (control.sources.has('edt')) return "marqué DS dans l'emploi du temps"
  return 'repéré dans le cahier de texte'
}

function countBySubject(homeworks) {
  const counts = new Map()
  homeworks.forEach((homework) => {
    const subject = homework.subject || 'Sans matière'
    counts.set(subject, (counts.get(subject) || 0) + 1)
  })
  return [...counts.entries()]
}

// Aucun champ « changement de salle » n'existe dans les données actuelles :
// on ne l'affiche que si un champ explicite apparaît un jour, sans inventer.
function roomChangeLabel(lesson) {
  const subject = lesson.subject || 'Cours'
  const previous = lesson.previousClassroom || lesson.originalClassroom || lesson.oldClassroom
  if (previous && lesson.classroom && previous !== lesson.classroom) {
    return `${subject} : salle ${previous} → ${lesson.classroom}`
  }
  const flagged = lesson.roomChanged || lesson.classroomChanged || lesson.isRoomChanged
    || (typeof lesson.status === 'string' && /room|salle/i.test(lesson.status))
  if (flagged) {
    return lesson.classroom
      ? `${subject} : changement de salle signalé (salle ${lesson.classroom})`
      : `${subject} : changement de salle signalé`
  }
  return null
}

function bagSuggestionsFor(activeLessons, dayHomeworks, controls) {
  const subjects = [...new Set(activeLessons.map((lesson) => lesson.subject).filter(Boolean))]
  const normalized = subjects.map((subject) => normalizeText(subject))
  const suggestions = []

  if (normalized.some((s) => s === 'eps' || s.includes('education physique'))) {
    suggestions.push('Tenue de sport (EPS)')
  }
  const calculatorSubjects = subjects.filter((subject) => {
    const s = normalizeText(subject)
    return s.includes('mathematiques') || s.includes('physique')
  })
  if (calculatorSubjects.length > 0) {
    suggestions.push(`Calculatrice (${calculatorSubjects.join(', ')})`)
  }
  const tpHomework = dayHomeworks.find((homework) => {
    const subject = normalizeText(homework.subject)
    return (subject.includes('svt') || subject.includes('physique'))
      && /\btp\b/.test(normalizeText(homework.description))
  })
  if (tpHomework) {
    suggestions.push(`Blouse (TP de ${tpHomework.subject})`)
  }
  if (normalized.some((s) => s.includes('arts plastiques'))) {
    suggestions.push("Matériel d'arts plastiques")
  }
  if (controls.length > 0) {
    suggestions.push('Trousse complète pour le contrôle')
  }
  return suggestions
}

// Prototype : l'emploi du temps fictif de Nino est dérivé du tien de façon
// déterministe (même résultat à chaque affichage) : sur 5 cours, un est
// retiré, un est décalé d'une heure, les autres sont identiques.
function fakeFriendLessons(lessons, todayStart) {
  const byDay = new Map()
  lessons
    .filter((lesson) => !lesson.isCancelled && lesson.end)
    .forEach((lesson) => {
      const key = startOfDay(new Date(lesson.start)).getTime()
      if (!byDay.has(key)) byDay.set(key, [])
      byDay.get(key).push(lesson)
    })

  const friend = []
  byDay.forEach((dayLessons, dayKey) => {
    const dayOffset = Math.round((dayKey - todayStart.getTime()) / 86400000)
    dayLessons.forEach((lesson, idx) => {
      const hash = ((dayOffset * 7 + idx * 3) % 5 + 5) % 5
      if (hash === 4) return // cours retiré chez Nino
      const start = new Date(lesson.start)
      const end = new Date(lesson.end)
      if (hash === 3) {
        const shiftedStart = new Date(start.getTime() + 3600000)
        const shiftedEnd = new Date(end.getTime() + 3600000)
        const dayLimit = addDays(startOfDay(start), 0)
        dayLimit.setHours(18, 0, 0, 0)
        if (shiftedEnd <= dayLimit) {
          friend.push({ start: shiftedStart, end: shiftedEnd })
          return
        }
      }
      friend.push({ start, end })
    })
  })
  return friend
}

function commonFreeSlots(lessons, now) {
  const todayStart = startOfDay(now)
  const mine = lessons
    .filter((lesson) => !lesson.isCancelled && lesson.end)
    .map((lesson) => ({ start: new Date(lesson.start), end: new Date(lesson.end) }))
  const friend = fakeFriendLessons(lessons, todayStart)

  // Jours d'école = jours présents dans l'emploi du temps récupéré.
  const schoolDays = [...new Set(mine.map((slot) => startOfDay(slot.start).getTime()))]
    .sort((a, b) => a - b)

  const slots = []
  schoolDays.forEach((dayKey) => {
    // Fenêtre 8 h – 18 h, resserrée sur ta journée de cours réelle :
    // un trou après le dernier cours n'est pas un trou au lycée.
    const dayMine = mine.filter((slot) => startOfDay(slot.start).getTime() === dayKey)
    const earliest = new Date(dayKey)
    earliest.setHours(8, 0, 0, 0)
    const latest = new Date(dayKey)
    latest.setHours(18, 0, 0, 0)
    const firstStart = dayMine.reduce((min, slot) => (slot.start < min ? slot.start : min), dayMine[0].start)
    const lastEnd = dayMine.reduce((max, slot) => (slot.end > max ? slot.end : max), dayMine[0].end)
    const dayStart = firstStart > earliest ? firstStart : earliest
    const dayEnd = lastEnd < latest ? lastEnd : latest
    if (dayEnd <= dayStart) return

    const busy = [...mine, ...friend]
      .filter((slot) => slot.end > dayStart && slot.start < dayEnd)
      .map((slot) => ({
        start: slot.start < dayStart ? dayStart : slot.start,
        end: slot.end > dayEnd ? dayEnd : slot.end,
      }))
      .sort((a, b) => a.start - b.start)

    const merged = []
    busy.forEach((slot) => {
      const last = merged[merged.length - 1]
      if (last && slot.start <= last.end) {
        if (slot.end > last.end) last.end = slot.end
      } else {
        merged.push({ ...slot })
      }
    })

    let cursor = dayStart
    const gaps = []
    merged.forEach((slot) => {
      if (slot.start > cursor) gaps.push({ start: cursor, end: slot.start })
      if (slot.end > cursor) cursor = slot.end
    })
    if (cursor < dayEnd) gaps.push({ start: cursor, end: dayEnd })

    gaps.forEach((gap) => {
      // Aujourd'hui, on ne propose pas un trou déjà passé.
      const start = gap.start < now ? new Date(Math.ceil(now.getTime() / 300000) * 300000) : gap.start
      if (gap.end - start >= 45 * 60000) {
        slots.push({ start, end: gap.end })
      }
    })
  })

  return slots.sort((a, b) => a.start - b.start).slice(0, 3)
}

function formatDuration(ms) {
  const minutes = Math.round(ms / 60000)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${minutes} min`
  return rest > 0 ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`
}

function relativeUntil(start, now) {
  const minutes = Math.max(1, Math.ceil((start - now) / 60000))
  if (minutes < 60) return `dans ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `dans ${hours} h ${String(rest).padStart(2, '0')}` : `dans ${hours} h`
}
