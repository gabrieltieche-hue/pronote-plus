import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { Window, WindowContent, WindowHeader } from '../components/Window'
import { LoadingCenter } from '../components/Loading'
import { EmptyState } from '../components/EmptyState'
import { ErrorDisplay } from '../components/ErrorDisplay'
import { PageHeader, PageShell } from '../components/PageShell'
import { StatCard } from '../components/StatCard'
import { fetchTimetable } from '../services/api'
import { useApp } from '../context/AppContext'
import { useApiAuth, useApiResource } from '../utils/hooks'
import { Modal } from '../components/Modal'
import { formatDate, formatTime, formatTimeRange } from '../utils/format'
import {
  formatWeekRange,
  getDayLabels,
  getDayLabelsMini,
  getMondayOf,
  getWeekRange,
  groupLessonsByDay,
  isSameDay,
  isToday,
  lessonColorFromSubject,
  shiftWeek,
  computeLessonColumns,
  computeHourRange,
  DEFAULT_HOUR_START,
  DEFAULT_HOUR_END,
  HOUR_HEIGHT_PX,
} from '../utils/timetable'
import {
  IconAlert,
  IconArrowLeft,
  IconArrowRight,
  IconBook,
  IconCalendar,
  IconClock,
  IconMap,
  IconUsers,
} from '../components/Icons'

const MOBILE_BREAKPOINT = 920

export default function Timetable() {
  useApiAuth()
  const navigate = useNavigate()
  const { token, logout } = useApp()
  const [weekStart, setWeekStart] = useState(() => getMondayOf(new Date()))
  const [showWeekend, setShowWeekend] = useState(false)
  const [selectedLesson, setSelectedLesson] = useState(null)
  const [lastSync, setLastSync] = useState(null)
  const [isCompact, setIsCompact] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.innerWidth < MOBILE_BREAKPOINT
  })

  useEffect(() => {
    if (!token) navigate('/login', { replace: true })
  }, [token, navigate])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    function onResize() {
      setIsCompact(window.innerWidth < MOBILE_BREAKPOINT)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const daysCount = showWeekend ? 7 : 5

  const fetcher = useCallback(() => {
    const from = new Date(weekStart)
    const to = new Date(weekStart)
    to.setDate(to.getDate() + daysCount)
    return fetchTimetable(from.toISOString(), to.toISOString())
  }, [weekStart, daysCount])

  const { data, loading, error, refetch } = useApiResource(fetcher, { deps: [token, weekStart, daysCount], skip: !token })

  const lessons = data?.lessons || []
  const { days, map } = useMemo(() => groupLessonsByDay(lessons, weekStart, daysCount), [lessons, weekStart, daysCount])

  useEffect(() => {
    if (data) setLastSync(new Date().toISOString())
  }, [data])

  async function handleRefresh() {
    await refetch()
    setLastSync(new Date().toISOString())
  }

  const weekRange = getWeekRange(weekStart)
  const nextLesson = lessons
    .filter((lesson) => new Date(lesson.end || lesson.start).getTime() >= Date.now())
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())[0] || null
  const todayLessons = lessons.filter((lesson) => isSameDay(new Date(lesson.start), new Date()))
  const totalHours = lessons.reduce((sum, lesson) => {
    const start = new Date(lesson.start)
    const end = new Date(lesson.end)
    return sum + Math.max(0, (end - start) / 3600000)
  }, 0)
  const cancelledCount = lessons.filter((lesson) => lesson.isCancelled).length
  const { hourStart, hourEnd } = useMemo(
    () => computeHourRange(lessons, DEFAULT_HOUR_START, DEFAULT_HOUR_END),
    [lessons]
  )

  return (
    <PageShell>
      <Header onRefresh={handleRefresh} lastSync={lastSync} loading={loading} />

      <PageHeader
        title="Emploi du temps"
        meta={<span className="section-eyebrow">{formatWeekRange(weekRange.start, weekRange.end)}</span>}
      >
        {!loading && !error && (
        <div className="stat-cards-grid">
          <StatCard
            label="Prochain cours"
            value={nextLesson ? nextLesson.subject : '—'}
            sublabel={nextLesson
              ? `${formatDate(nextLesson.start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${formatTimeRange(nextLesson.start, nextLesson.end)}${nextLesson.classroom ? ` · ${nextLesson.classroom}` : ''}`
              : 'Aucun cours à venir cette semaine'}
            icon={<IconClock size={18} />}
          />
          <StatCard label="Aujourd’hui" value={todayLessons.length} sublabel={todayLessons.length > 0 ? `cours ce ${formatDate(new Date().toISOString(), { weekday: 'long' })}` : 'Aucun cours aujourd’hui'} icon={<IconCalendar size={18} />} />
          <StatCard label="Cours annulés" value={cancelledCount} sublabel={cancelledCount > 0 ? 'Sur la semaine affichée' : 'Aucune annulation'} icon={<IconAlert size={18} />} color={cancelledCount > 0 ? 'rgb(var(--color-very-bad))' : 'rgb(var(--color-good))'} />
          <StatCard label="Volume semaine" value={`${totalHours.toFixed(1).replace('.', ',')} h`} sublabel={`${lessons.length} cours planifiés`} icon={<IconBook size={18} />} />
        </div>
        )}
      </PageHeader>

      <div className="toolbar-row">
        <button type="button" className="edp-btn-ghost" onClick={() => setWeekStart((value) => shiftWeek(value, -1))} aria-label="Afficher la semaine précédente">
          <IconArrowLeft size={14} /> Semaine précédente
        </button>
        <button type="button" className="edp-btn" onClick={() => setWeekStart(getMondayOf(new Date()))} aria-label="Afficher la semaine en cours">
          <IconCalendar size={14} /> Cette semaine
        </button>
        <button type="button" className="edp-btn-ghost" onClick={() => setWeekStart((value) => shiftWeek(value, 1))} aria-label="Afficher la semaine suivante">
          Semaine suivante <IconArrowRight size={14} />
        </button>
        <label className="toolbar-checkbox">
          <input type="checkbox" checked={showWeekend} onChange={(event) => setShowWeekend(event.target.checked)} />
          <span>Afficher le week-end</span>
        </label>
      </div>

      {loading ? <LoadingCenter message="Chargement de l’emploi du temps…" /> : null}

      {error && !loading ? (
        <Window>
          <WindowContent>
            <ErrorDisplay error={error} onRetry={handleRefresh} onLogout={logout} />
          </WindowContent>
        </Window>
      ) : null}

      {!loading && !error ? (
        <div className="windows-layout d-column animate-fade-in">
          <Window>
            <WindowHeader>
              <h2><IconCalendar size={18} /> {lessons.length === 0 ? 'Aucun cours cette semaine' : `${lessons.length} cours planifiés`}</h2>
            </WindowHeader>
            <WindowContent>
              {lessons.length === 0 ? (
                <EmptyState
                  icon={null}
                  title="Aucun cours cette semaine"
                  description="Pronote ne renvoie aucun cours sur ces dates."
                  action={<button type="button" className="edp-btn-ghost" onClick={() => setWeekStart(getMondayOf(new Date()))}>Voir la semaine en cours</button>}
                />
              ) : isCompact ? (
                <CompactWeekView days={days} lessonsByDay={map} onLessonClick={setSelectedLesson} />
              ) : (
                <DesktopWeekView
                  days={days}
                  lessonsByDay={map}
                  onLessonClick={setSelectedLesson}
                  hourStart={hourStart}
                  hourEnd={hourEnd}
                />
              )}
            </WindowContent>
          </Window>
        </div>
      ) : null}

      <LessonDetailModal lesson={selectedLesson} onClose={() => setSelectedLesson(null)} />
    </PageShell>
  )
}

function DesktopWeekView({ days, lessonsByDay, onLessonClick, hourStart, hourEnd }) {
  const dayLabels = getDayLabels()
  const dayLabelsMini = getDayLabelsMini()
  const gridHeight = (hourEnd - hourStart) * HOUR_HEIGHT_PX
  const hours = Array.from({ length: hourEnd - hourStart + 1 }, (_, index) => hourStart + index)

  return (
    <div className="tt-desktop-shell">
      {/* Hours gutter */}
      <div className="tt-hours-gutter">
        <div style={{ height: 54 }} /> {/* spacer for day headers */}
        {hours.map((hour) => (
          <div key={hour} className="tt-hour-label" style={{ height: HOUR_HEIGHT_PX }}>
            <span>{String(hour).padStart(2, '0')}:00</span>
          </div>
        ))}
      </div>

      {/* Day columns */}
      <div className="tt-days-grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        {days.map((day) => {
          const lessons = lessonsByDay.get(day.toDateString()) || []
          const today = isToday(day)
          return (
            <div key={day.toISOString()} className={`tt-day-col${today ? ' is-today' : ''}`} aria-current={today ? 'date' : undefined}>
              {/* Day header */}
              <div className="tt-day-header">
                <span className="tt-day-header-mini">{dayLabelsMini[day.getDay()]}</span>
                <strong>{dayLabels[day.getDay()]}</strong>
                <span className="tt-day-header-date">{formatDate(day.toISOString(), { day: 'numeric', month: 'long' })}</span>
                {today && <span className="tt-active-badge">Aujourd’hui</span>}
              </div>
              {/* Timeline body */}
              <div className="tt-day-body" style={{ height: gridHeight }}>
                {/* Grid lines */}
                {hours.map((hour) => (
                  <div key={hour} className="tt-grid-row" style={{ top: (hour - hourStart) * HOUR_HEIGHT_PX, height: HOUR_HEIGHT_PX }} />
                ))}
                {/* Now indicator */}
                {(() => {
                  const now = new Date()
                  if (!today) return null
                  const nowMin = now.getHours() * 60 + now.getMinutes()
                  if (nowMin < hourStart * 60 || nowMin > hourEnd * 60) return null
                  const top = ((nowMin - hourStart * 60) / 60) * HOUR_HEIGHT_PX
                  return (
                    <div className="tt-now-line" style={{ top }}>
                      <div className="tt-now-dot" style={{ top: -4, left: -4 }} />
                    </div>
                  )
                })()}
                {/* Lesson cards */}
                {computeLessonColumns(lessons).map((lesson, index) => {
                  const start = new Date(lesson.start)
                  const end = new Date(lesson.end)
                  const startMin = start.getHours() * 60 + start.getMinutes()
                  const endMin = end.getHours() * 60 + end.getMinutes()
                  const top = ((startMin - hourStart * 60) / 60) * HOUR_HEIGHT_PX
                  const h = Math.max(52, ((endMin - startMin) / 60) * HOUR_HEIGHT_PX)
                  const total = lesson._totalCols
                  const col = lesson._col
                  const width = total > 1 ? `calc(${(100 / total) * 100 / 100}% - 4px)` : 'calc(100% - 12px)'
                  const left = total > 1 ? `calc(${(col / total) * 100}% + 2px)` : '6px'
                  return (
                    <LessonCard
                      key={lesson.id || `${lesson.subject}-${lesson.start}-${index}`}
                      lesson={lesson}
                      style={{ top, height: h, left, width }}
                      onClick={() => onLessonClick(lesson)}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CompactWeekView({ days, lessonsByDay, onLessonClick }) {
  const dayLabels = getDayLabels()

  return (
    <div className="tt-compact-stack">
      {days.map((day) => {
        const lessons = lessonsByDay.get(day.toDateString()) || []
        const today = isToday(day)
        return (
          <section key={day.toISOString()} className={`tt-compact-day${today ? ' is-today' : ''}`} aria-current={today ? 'date' : undefined}>
            <div className="tt-compact-head">
              <div className="tt-compact-head-left">
                <h3 style={{ margin: 0, fontSize: 'inherit' }}>{dayLabels[day.getDay()]}</h3>
                <span>{formatDate(day.toISOString(), { day: 'numeric', month: 'long' })}</span>
                {today && <span className="tt-active-badge">Aujourd’hui</span>}
              </div>
              <span className="edp-pill">{lessons.length} cours</span>
            </div>

            {lessons.length > 0 ? (
              <div className="tt-daylist">
                {lessons.map((lesson, index) => {
                  const color = lessonColorFromSubject(lesson.subject)
                  const now = new Date()
                  const start = new Date(lesson.start)
                  const end = new Date(lesson.end)
                  const isActive = today && now >= start && now < end
                  return (
                    <div key={lesson.id || `${lesson.subject}-${lesson.start}-${index}`} className="tt-daylist-item">
                      <div className="tt-daylist-time">
                        <span className="tt-daylist-time-start">{formatTime(lesson.start)}</span>
                        <span className="tt-daylist-time-dash">–</span>
                        <span className="tt-daylist-time-end">{formatTime(lesson.end)}</span>
                      </div>
                      <button
                        type="button"
                        className={`tt-daylist-card${lesson.isCancelled ? ' is-cancelled' : ''}${isActive ? ' is-active' : ''}`}
                        style={{ borderLeftColor: color?.border || 'rgba(var(--border-color-contrast), 0.76)', background: isActive ? color?.bg || '' : '' }}
                        onClick={() => onLessonClick(lesson)}
                        aria-label={`${lesson.subject || 'Cours'} de ${formatTime(lesson.start)} à ${formatTime(lesson.end)}${lesson.classroom ? `, salle ${lesson.classroom}` : ''}${lesson.isCancelled ? ', annulé' : ''}${isActive ? ', en cours' : ''}`}
                      >
                        <div className="tt-daylist-card-title">{lesson.subject}</div>
                        <div className="tt-daylist-card-meta">
                          {[lesson.teacher, lesson.classroom].filter(Boolean).join(' · ') || 'Cours'}
                        </div>
                        {lesson.isCancelled ? <span className="edp-pill danger">Annulé</span> : null}
                        {isActive ? <span className="tt-active-badge">En cours</span> : null}
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="tt-compact-empty">Aucun cours ce jour</div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function LessonCard({ lesson, style, onClick }) {
  const color = lessonColorFromSubject(lesson.subject)
  return (
    <button
      type="button"
      className={lesson.isCancelled ? 'tt-lesson-card is-cancelled' : 'tt-lesson-card'}
      onClick={onClick}
      style={{
        ...style,
        background: color?.bg,
        borderColor: color?.border,
      }}
      aria-label={`${lesson.subject || 'Cours'} de ${formatTime(lesson.start)} à ${formatTime(lesson.end)}${lesson.classroom ? `, salle ${lesson.classroom}` : ''}${lesson.teacher ? `, ${lesson.teacher}` : ''}${lesson.isCancelled ? ', annulé' : ''}`}
    >
      <strong>{lesson.subject}</strong>
      <span>{formatTimeRange(lesson.start, lesson.end)}</span>
      {lesson.isCancelled ? <span className="edp-pill danger">Annulé</span> : null}
      {(lesson.teacher || lesson.classroom) ? (
        <span>{[lesson.teacher, lesson.classroom].filter(Boolean).join(' · ')}</span>
      ) : null}
    </button>
  )
}

function LessonDetailModal({ lesson, onClose }) {
  if (!lesson) return null

  return (
    <Modal open={!!lesson} onClose={onClose} title="Détail du cours" size="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 'var(--font-size-20)', fontWeight: 'var(--font-weight-extra-bold)' }}>
            {lesson.subject}
          </h3>
          {lesson.isCancelled ? <span className="edp-pill danger" style={{ marginTop: 8 }}>Cours annulé</span> : null}
        </div>

        <div className="stat-cards-grid">
          <InfoLine icon={<IconClock size={16} />} label="Horaire" value={formatTimeRange(lesson.start, lesson.end)} />
          <InfoLine icon={<IconCalendar size={16} />} label="Date" value={formatDate(lesson.start, { weekday: 'long', day: 'numeric', month: 'long' })} />
          {lesson.teacher ? <InfoLine icon={<IconUsers size={16} />} label="Professeur" value={lesson.teacher} /> : null}
          {lesson.classroom ? <InfoLine icon={<IconMap size={16} />} label="Salle" value={lesson.classroom} /> : null}
          {lesson.groupName ? <InfoLine icon={<IconBook size={16} />} label="Groupe" value={lesson.groupName} /> : null}
        </div>
      </div>
    </Modal>
  )
}

function InfoLine({ icon, label, value }) {
  return (
    <div>
      <div style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 2 }}>
        {icon} {label}
      </div>
      <div style={{ fontSize: 'var(--font-size-14)', fontWeight: 'var(--font-weight-semi-bold)' }}>{value}</div>
    </div>
  )
}
