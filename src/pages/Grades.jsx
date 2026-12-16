import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { fetchGrades, fetchPeriods, fetchUser } from '../services/api'
import { Window, WindowHeader, WindowContent } from '../components/Window'
import { Header } from '../components/Header'
import { GradeBadge } from '../components/GradeBadge'
import { EmptyState } from '../components/EmptyState'
import { LoadingBlock } from '../components/Loading'
import { ErrorDisplay } from '../components/ErrorDisplay'
import { TrendChart } from '../components/TrendChart'
import { SubjectAvatar } from '../components/SubjectAvatar'
import { StatCard } from '../components/StatCard'
import { PageShell, PageHeader } from '../components/PageShell'
import { useApiAuth, useApiResource } from '../utils/hooks'
import { calcSubjectAverage, calcOverallAverage, calcClassAverageFallback, calcTotalGradeCount, calcNeededGrade, getGradeLabel, normalizeGrade } from '../utils/grades'
import { cumulativeAverages, gradeImpacts, evolution } from '../utils/moyenne-vivante'
import { ShareProgressButton } from '../components/ShareCard'
import { formatDate, formatNumber, pluralize } from '../utils/format'
import { IconTarget, IconChart, IconTrophy, IconArrowUp, IconArrowDown, IconBook, IconSparkles, IconUsers } from '../components/Icons'

export default function Grades() {
  useApiAuth()
  const navigate = useNavigate()
  const { subjectName } = useParams()
  const { token, setUser, logout, prefs, addToast } = useApp()

  const [selectedPeriod, setSelectedPeriod] = useState('')
  const [lastSync, setLastSync] = useState(null)

  useEffect(() => {
    if (!token) navigate('/login', { replace: true })
  }, [token, navigate])

  const userFetcher = useCallback(() => fetchUser().catch(() => null), [])
  const { data: userData, refetch: refetchUser } = useApiResource(
    userFetcher, { deps: [token], skip: !token }
  )

  useEffect(() => {
    if (userData) setUser(userData)
  }, [userData, setUser])

  const periodsFetcher = useCallback(() => fetchPeriods(), [])
  const { data: periodsData, error: periodsError, refetch: refetchPeriods } = useApiResource(
    periodsFetcher, { deps: [token], skip: !token }
  )

  useEffect(() => {
    if (periodsData) {
      const list = Array.isArray(periodsData) ? periodsData : (periodsData?.periods || [])
      const selectedStillExists = list.some((period) => period.id === selectedPeriod)
      if (list.length > 0 && (!selectedPeriod || !selectedStillExists)) {
        setSelectedPeriod(periodsData?.defaultPeriodId || list[0].id)
      }
    }
  }, [periodsData, selectedPeriod])

  const gradesFetcher = useCallback(() => {
    if (!selectedPeriod) return Promise.resolve(null)
    return fetchGrades(selectedPeriod)
  }, [selectedPeriod])
  const { data: gradesData, loading: gradesLoading, error: gradesError, refetch: refetchGrades } = useApiResource(
    gradesFetcher, { deps: [token, selectedPeriod], skip: !token || !selectedPeriod }
  )

  async function handleRefresh() {
    await Promise.allSettled([refetchUser(), refetchPeriods(), refetchGrades()])
    setLastSync(new Date().toISOString())
    addToast({ type: 'success', title: 'Actualisé' })
  }
  useEffect(() => {
    if (gradesData && !gradesLoading) setLastSync(new Date().toISOString())
  }, [gradesData, gradesLoading])

  const periods = useMemo(() => {
    if (Array.isArray(periodsData)) return periodsData
    return periodsData?.periods || []
  }, [periodsData])

  const subjects = gradesData?.subjects || []
  const overallAvg = gradesData?.overallAverage ?? calcOverallAverage(subjects)
  const classAvg = gradesData?.classAverage ?? calcClassAverageFallback(subjects)
  const totalGrades = calcTotalGradeCount(subjects)
  const loading = gradesLoading && !gradesData
  const error = gradesError || periodsError
  const latestGrades = useMemo(() => {
    return subjects
      .flatMap((subject) =>
        (subject.grades || []).map((grade) => {
          const normalizedValue = normalizeGrade(grade.value, grade.outOf)
          return {
            ...grade,
            normalizedValue,
            subjectName: subject.name,
            subjectAverage: subject.studentAverage ?? calcSubjectAverage(subject.grades),
            classAverage: subject.classAverage,
          }
        })
      )
      .filter((grade) => grade.normalizedValue != null)
      .sort((a, b) => {
        if (!a.date) return 1
        if (!b.date) return -1
        return new Date(b.date).getTime() - new Date(a.date).getTime()
      })
      .slice(0, 8)
  }, [subjects])

  if (subjectName) {
    const decoded = decodeURIComponent(subjectName)
    const subject = subjects.find((s) => s.name === decoded)
    if (subject) {
      return <SubjectDetail subject={subject} onBack={() => navigate('/grades')} lastSync={lastSync} onRefresh={handleRefresh} loading={gradesLoading} />
    }
  }

  const strengths = computeStrengths(subjects)

  return (
    <PageShell>
      <Header onRefresh={handleRefresh} lastSync={lastSync} loading={gradesLoading} />

      <PageHeader
        title="Notes"
        actions={periods.length > 0 && (
          <>
            <label htmlFor="period-select" style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))' }}>
              Période
            </label>
            <select
              id="period-select"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="edp-input"
              style={{ padding: '6px 10px', minWidth: 200 }}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </>
        )}
      >
        {!loading && !error && (
          <div className="stat-cards-grid">
            {prefs.showOverallAverage !== false && (
              <StatCard
                label="Moyenne"
                value={overallAvg != null ? formatNumber(overallAvg) : '—'}
                unit={overallAvg != null ? '/20' : ''}
                sublabel={totalGrades ? `${totalGrades} note${pluralize(totalGrades, '', 's')} · ${subjects.length} matière${pluralize(subjects.length, '', 's')}` : 'Aucune note'}
                icon={<IconChart size={18} />}
              />
            )}
            {prefs.showClassAverage !== false && (
              <StatCard
                label="Classe"
                value={classAvg != null ? formatNumber(classAvg) : '—'}
                unit={classAvg != null ? '/20' : ''}
                sublabel={classAvg != null ? '' : '—'}
                icon={<IconUsers size={18} />}
              />
            )}
            {prefs.showOverallAverage !== false && prefs.showClassAverage !== false && (
              <StatCard
                label="Écart"
                value={overallAvg != null && classAvg != null ? `${overallAvg - classAvg > 0 ? '+' : ''}${formatNumber(overallAvg - classAvg)}` : '—'}
                unit={overallAvg != null && classAvg != null ? 'pts' : ''}
                sublabel={overallAvg != null && classAvg != null
                  ? (overallAvg >= classAvg ? 'Au-dessus' : 'En dessous')
                  : '—'}
                icon={overallAvg != null && classAvg != null && overallAvg < classAvg ? <IconArrowDown size={18} /> : <IconArrowUp size={18} />}
                color={overallAvg != null && classAvg != null ? (overallAvg >= classAvg ? 'rgb(var(--color-good))' : 'rgb(var(--color-very-bad))') : undefined}
              />
            )}
            <StatCard
              label="Dernière"
              value={latestGrades[0]?.normalizedValue != null ? formatNumber(latestGrades[0].normalizedValue) : '—'}
              unit={latestGrades[0]?.normalizedValue != null ? '/20' : ''}
              sublabel={latestGrades[0]
                ? `${latestGrades[0].subjectName}${latestGrades[0].date ? ` · ${formatDate(latestGrades[0].date, { day: 'numeric', month: 'short' })}` : ''}`
                : 'Aucune'}
              icon={<IconSparkles size={18} />}
            />
          </div>
        )}
      </PageHeader>

      {error && !loading && (
        <Window>
          <WindowContent>
            <ErrorDisplay error={error} onRetry={handleRefresh} onLogout={logout} />
          </WindowContent>
        </Window>
      )}

      {loading && !gradesData && (
        <div className="windows-layout d-column">
          <Window><WindowContent><LoadingBlock lines={4} /></WindowContent></Window>
          <Window><WindowContent><LoadingBlock lines={5} /></WindowContent></Window>
        </div>
      )}

      {!loading && !error && (
        <div className="windows-layout d-column animate-fade-in" style={{ gap: 20 }}>
          {subjects.length > 0 && (
            <MoyenneVivante subjects={subjects} overallAvg={overallAvg} />
          )}

          <Window>
            <WindowHeader>
              <h2><IconBook size={18} /> Matières</h2>
            </WindowHeader>
            <WindowContent>
              {subjects.length === 0 ? (
                <EmptyState
                  icon={null}
                  title="Aucune note"
                  action={periods.length > 1 && (
                    <button
                      className="edp-btn-ghost"
                      onClick={() => {
                        const next = periods.find((p) => p.id !== selectedPeriod)
                        if (next) setSelectedPeriod(next.id)
                      }}
                    >
                      Autre période
                    </button>
                  )}
                />
              ) : (
                <GradesTable
                  subjects={subjects}
                  onSubjectClick={(name) => navigate(`/grades/subject/${encodeURIComponent(name)}`)}
                />
              )}
            </WindowContent>
          </Window>

          <div className="windows-layout d-row grades-bottom-grid">
            <Window style={{ flex: 1 }}>
              <WindowHeader>
                <h2><IconSparkles size={18} /> Récents</h2>
              </WindowHeader>
              <WindowContent>
                <LatestGradesList grades={latestGrades} />
              </WindowContent>
            </Window>
            <Window style={{ flex: 1 }}>
              <WindowHeader>
                <h2><IconTrophy size={18} /> Statistiques</h2>
              </WindowHeader>
              <WindowContent>
                {strengths.strong.length > 0 ? (
                  <StrengthsView subjects={subjects} />
                ) : (
                  <EmptyState
                    icon={null}
                    title="Données insuffisantes"
                  />
                )}
              </WindowContent>
            </Window>

          </div>
        </div>
      )}
    </PageShell>
  )
}

function LatestGradesList({ grades }) {
  if (!grades.length) {
    return (
      <EmptyState
        icon={null}
        title="Aucune note"
      />
    )
  }

  return (
    <div className="latest-grade-list">
      {grades.map((grade, index) => (
        <div key={`${grade.subjectName}-${grade.date || index}`} className="latest-grade-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <SubjectAvatar name={grade.subjectName} size={34} />
            <div style={{ minWidth: 0 }}>
              <div className="latest-grade-title">{grade.subjectName}</div>
              <div className="latest-grade-meta">
                {grade.name || 'Éval.'}{grade.date ? ` · ${formatDate(grade.date, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {grade.classAverage != null ? (
              <span className="latest-grade-meta">Classe {formatNumber(grade.classAverage)}</span>
            ) : null}
            <GradeBadge value={grade.value} outOf={grade.outOf} />
          </div>
        </div>
      ))}
    </div>
  )
}

function computeStrengths(subjects) {
  if (!subjects?.length) return { strong: [], weak: [] }
  const enriched = subjects.map((s) => {
    const avg = s.studentAverage ?? calcSubjectAverage(s.grades)
    const classAvg = s.classAverage
    return { subject: s, avg, classAvg, diff: (avg != null && classAvg != null) ? avg - classAvg : null }
  }).filter((s) => s.avg != null)
    .sort((a, b) => b.avg - a.avg)
  return {
    strong: enriched.slice(0, 3),
    weak: enriched.slice(-3).reverse(),
  }
}

function StrengthsView({ subjects }) {
  const { strong, weak } = computeStrengths(subjects)
  return (
    <div className="strengths-grid">
      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: 'var(--font-size-14)', color: 'rgb(var(--color-good))', display: 'flex', alignItems: 'center', gap: 4 }}>
          <IconTrophy size={14} /> Forts
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {strong.map(({ subject, avg, classAvg, diff }) => (
            <SubjectStrength key={subject.name} subject={subject} avg={avg} classAvg={classAvg} diff={diff} positive />
          ))}
        </div>
      </div>
      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: 'var(--font-size-14)', color: 'rgb(var(--color-bad))', display: 'flex', alignItems: 'center', gap: 4 }}>
          <IconSparkles size={14} /> À travailler
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {weak.map(({ subject, avg, classAvg, diff }) => (
            <SubjectStrength key={subject.name} subject={subject} avg={avg} classAvg={classAvg} diff={diff} />
          ))}
        </div>
      </div>
    </div>
  )
}

function SubjectStrength({ subject, avg, classAvg, diff, positive }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
      background: 'rgb(var(--background-color-3))', borderRadius: 10,
    }}>
      <SubjectAvatar name={subject.name} size={28} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 'var(--font-weight-semi-bold)', fontSize: 'var(--font-size-13)' }}>
          {subject.name}
        </div>
        <div style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))' }}>
          {formatNumber(avg)}/20
          {classAvg != null && (
            <span style={{ color: diff > 0 ? 'rgb(var(--color-good))' : 'rgb(var(--color-very-bad))', marginLeft: 4 }}>
              ({diff > 0 ? '+' : ''}{diff.toFixed(2)} vs cl.)
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function GradesTable({ subjects, onSubjectClick }) {
  return (
    <div className="grades-table-wrap">
    <table className="grades-table">
      <thead>
        <tr>
          <th scope="col" className="head-cell" style={{ textAlign: 'left', paddingBottom: 6 }}>Matière</th>
          <th scope="col" className="head-cell" style={{ textAlign: 'center', paddingBottom: 6 }}>Moyenne</th>
          <th scope="col" className="head-cell" style={{ textAlign: 'center', paddingBottom: 6 }}>Classe</th>
        </tr>
      </thead>
      <tbody>
        {subjects.map((subject) => {
          const avg = subject.studentAverage ?? calcSubjectAverage(subject.grades)
          const classAvg = subject.classAverage
          const avgDiff = avg != null && classAvg != null ? avg - classAvg : null
          return (
            <tr key={subject.name} className="subject-row">
              <td className="head-name">
                <button
                  type="button"
                  onClick={() => onSubjectClick(subject.name)}
                  aria-label={`Voir les notes de ${subject.name}`}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: 0, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit', textAlign: 'left' }}
                >
                  <SubjectAvatar name={subject.name} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 'var(--font-weight-semi-bold)', fontSize: 'var(--font-size-15)' }}>
                      {subject.name}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))' }}>
                      Coeff {subject.coefficient ?? '?'} · {subject.grades?.length || 0} note{pluralize(subject.grades?.length || 0, '', 's')}
                    </div>
                  </div>
                </button>
              </td>
              <td className="moyenne-cell" style={{ borderRadius: avgDiff !== null ? '8px 0 0 8px' : '8px' }}>
                <span style={{ fontWeight: 'var(--font-weight-extra-bold)', fontSize: 'var(--font-size-20)' }}>
                  {formatNumber(avg)}
                </span>
              </td>
              {avgDiff !== null ? (
                <td className="moyenne-cell" style={{ borderRadius: '0 8px 8px 0', opacity: 0.85 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {avgDiff > 0 ? <IconArrowUp size={10} /> : <IconArrowDown size={10} />}
                    <span style={{ fontSize: 'var(--font-size-13)' }}>{formatNumber(classAvg)}</span>
                  </span>
                </td>
              ) : (
                <td className="moyenne-cell" style={{ opacity: 0.5 }}>—</td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
    </div>
  )
}

// ---------- Moyenne vivante ----------

function fmtFr(value, decimals = 2) {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function fmtTrim(value) {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

function fmtSigned(value, decimals = 2) {
  if (value == null || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${fmtFr(Math.abs(value), decimals)}`
}

function MoyenneVivante({ subjects, overallAvg }) {
  const series = useMemo(() => cumulativeAverages(subjects), [subjects])
  const impacts = useMemo(() => gradeImpacts(subjects), [subjects])
  const evo = useMemo(() => evolution(subjects, 30), [subjects])

  // Explication de baisse calculée : la note de la fenêtre dont le retrait
  // relèverait le plus la moyenne actuelle (impact leave-one-out le plus
  // négatif). Aucune cause inventée : sans telle note, on le dit.
  const baisseCause = useMemo(() => {
    if (evo.delta == null || evo.delta >= 0) return null
    const fromTime = evo.fromDate ? new Date(evo.fromDate).getTime() : -Infinity
    const inWindow = impacts.filter(
      (i) => i.impact != null && i.impact < 0 && new Date(i.date).getTime() > fromTime
    )
    if (!inWindow.length) return null
    return inWindow.reduce((worst, i) => (i.impact < worst.impact ? i : worst), inWindow[0])
  }, [evo, impacts])

  return (
    <Window>
      <WindowHeader>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
          <h2><IconChart size={18} /> Moyenne vivante</h2>
          <ShareProgressButton subjects={subjects} overallAvg={overallAvg} />
        </div>
      </WindowHeader>
      <WindowContent>
        {evo.delta != null ? (
          <p style={{ margin: '0 0 4px', fontSize: 'var(--font-size-15)', lineHeight: 1.5 }}>
            <strong className={evo.delta < 0 ? 'impact-neg' : 'impact-pos'} style={{ fontSize: 'var(--font-size-18)' }}>
              {fmtSigned(evo.delta)} pt
            </strong>{' '}
            {evo.fullWindow
              ? `· 30 j (${formatDate(evo.fromDate).replace(/\.$/, '')} → ${formatDate(evo.toDate).replace(/\.$/, '')})`
              : `· ${formatDate(evo.fromDate)} → ${formatDate(evo.toDate)} (${fmtTrim(evo.actualDays)} j)`}
          </p>
        ) : (
          <p style={{ margin: '0 0 4px', fontSize: 'var(--font-size-15)', lineHeight: 1.5 }}>
            Notes datées insuffisantes.
          </p>
        )}
        <details style={{ margin: '0 0 16px', fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.5 }}>
          <summary>Méthode</summary>
          Recalculée (coeff note × coeff matière) ; peut différer de Pronote.
        </details>

        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '2 1 420px', minWidth: 0 }}>
            <AverageCurve series={series} />
          </div>
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 'var(--font-size-15)', fontWeight: 700 }}>
              Impacts
            </h3>
            {impacts.length === 0 ? (
              <p style={{ margin: 0, fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.5 }}>
                Aucune note datée.
              </p>
            ) : (
              <>
                <div>
                  {impacts.slice(0, 5).map((impact, index) => (
                    <div
                      key={`${impact.subjectName}-${impact.date}-${index}`}
                      style={{
                        display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
                        gap: 12, padding: '9px 2px',
                        borderBottom: '1px solid rgba(var(--border-color-contrast), 0.65)',
                        fontSize: 'var(--font-size-14)',
                      }}
                    >
                      <span style={{ minWidth: 0 }}>
                        <strong>{fmtTrim(impact.value)}/{fmtTrim(impact.outOf)}</strong>
                        {' '}en {impact.subjectName}
                        <span style={{ color: 'rgb(var(--text-color-alt))' }}>
                          {' · '}{formatDate(impact.date, { day: 'numeric', month: 'short' })}
                        </span>
                      </span>
                      {impact.impact == null ? (
                        <span style={{ color: 'rgb(var(--text-color-alt))' }}>—</span>
                      ) : (
                        <span className={impact.impact > 0 ? 'impact-pos' : impact.impact < 0 ? 'impact-neg' : undefined}>
                          {fmtSigned(impact.impact)} pt
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.5 }}>
                  Avec − sans la note.
                </p>
              </>
            )}
            {evo.delta != null && evo.delta < 0 && (
              <p style={{ margin: '12px 0 0', fontSize: 'var(--font-size-14)', lineHeight: 1.55 }}>
                {baisseCause
                  ? `Cause : ${fmtTrim(baisseCause.value)}/${fmtTrim(baisseCause.outOf)} en ${baisseCause.subjectName}, ${formatDate(baisseCause.date)} (${fmtSigned(baisseCause.impact)} pt).`
                  : `Baisse diffuse (${fmtFr(Math.abs(evo.delta))} pt) : aucune note seule.`}
              </p>
            )}
          </div>
        </div>

        <div style={{ borderTop: '1px solid rgba(var(--border-color-contrast), 0.9)', marginTop: 22, paddingTop: 18 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 'var(--font-size-15)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconTarget size={16} /> Objectif
          </h3>
          <Simulator subjects={subjects} overallAvg={overallAvg} />
        </div>
      </WindowContent>
    </Window>
  )
}

function AverageCurve({ series }) {
  if (series.length < 2) {
    return (
      <p style={{ margin: 0, fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.55 }}>
        {series.length === 1
          ? `1 note : ${fmtFr(series[0].average)}/20, ${formatDate(series[0].date)}. Courbe dès la 2e.`
          : 'Aucune note datée.'}
      </p>
    )
  }

  const W = 720
  const H = 280
  const padL = 46
  const padR = 26
  const padT = 38
  const padB = 38
  const times = series.map((p) => new Date(p.date).getTime())
  const values = series.map((p) => p.average)
  const tMin = Math.min(...times)
  const tMax = Math.max(...times)
  let vMin = Math.min(...values)
  let vMax = Math.max(...values)
  if (vMax - vMin < 1) {
    vMin -= 0.5
    vMax += 0.5
  }
  const pad = (vMax - vMin) * 0.14
  vMin = Math.max(0, vMin - pad)
  vMax = Math.min(20, vMax + pad)

  const x = (t, i) =>
    tMax === tMin
      ? padL + (i / (series.length - 1)) * (W - padL - padR)
      : padL + ((t - tMin) / (tMax - tMin)) * (W - padL - padR)
  const y = (v) => H - padB - ((v - vMin) / (vMax - vMin)) * (H - padT - padB)
  const points = series.map((p, i) => [x(times[i], i), y(p.average)])
  const line = points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
  const area = `${line} L${points[points.length - 1][0].toFixed(1)},${H - padB} L${points[0][0].toFixed(1)},${H - padB} Z`

  const minIdx = values.indexOf(Math.min(...values))
  const maxIdx = values.indexOf(Math.max(...values))
  const lastIdx = series.length - 1
  const clampLabelX = (px) => Math.max(78, Math.min(W - 92, px))
  const dateLabel = (i) => formatDate(series[i].date, { day: 'numeric', month: 'short' })

  return (
    <div className="curve-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Courbe moyenne : ${fmtFr(values[0])} le ${dateLabel(0)}, ${fmtFr(values[lastIdx])} le ${dateLabel(lastIdx)}, minimum ${fmtFr(values[minIdx])} le ${dateLabel(minIdx)}, maximum ${fmtFr(values[maxIdx])} le ${dateLabel(maxIdx)}.`}
      >
        <path d={area} fill="rgba(var(--pen), 0.08)" stroke="none" />
        <line x1={padL} y1={padT - 14} x2={padL} y2={H - padB} stroke="rgba(var(--border-color-contrast), 0.9)" strokeWidth="1" />
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="rgba(var(--border-color-contrast), 0.9)" strokeWidth="1" />
        <path d={line} fill="none" stroke="rgb(var(--pen))" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {maxIdx !== lastIdx && (
          <>
            <circle cx={points[maxIdx][0]} cy={points[maxIdx][1]} r="3.5" fill="rgb(var(--pen))" />
            <text x={clampLabelX(points[maxIdx][0])} y={points[maxIdx][1] - 12} textAnchor="middle" fontSize="14" fill="rgb(var(--text-color-alt))">
              {fmtFr(values[maxIdx])} · {dateLabel(maxIdx)}
            </text>
          </>
        )}
        {minIdx !== lastIdx && minIdx !== maxIdx && (
          <>
            <circle cx={points[minIdx][0]} cy={points[minIdx][1]} r="3.5" fill="rgb(var(--pen))" />
            <text x={clampLabelX(points[minIdx][0])} y={points[minIdx][1] + 24} textAnchor="middle" fontSize="14" fill="rgb(var(--text-color-alt))">
              {fmtFr(values[minIdx])} · {dateLabel(minIdx)}
            </text>
          </>
        )}
        <circle cx={points[lastIdx][0]} cy={points[lastIdx][1]} r="7" fill="rgb(var(--highlight))" stroke="rgb(var(--ink))" strokeWidth="2" />
        <text
          x={Math.min(points[lastIdx][0], W - padR)}
          y={Math.max(20, points[lastIdx][1] - 16)}
          textAnchor="end"
          fontSize="17"
          fontWeight="750"
          fill="rgb(var(--text-color-main))"
        >
          {fmtFr(values[lastIdx])} · {dateLabel(lastIdx)}
        </text>
        <text x={padL} y={H - 12} fontSize="14" fill="rgb(var(--text-color-alt))">
          {dateLabel(0)}
        </text>
        <text x={W - padR} y={H - 12} textAnchor="end" fontSize="14" fill="rgb(var(--text-color-alt))">
          {dateLabel(lastIdx)}
        </text>
      </svg>
    </div>
  )
}

// Simulateur inversé : objectif de moyenne générale -> note nécessaire au
// prochain devoir, via calcNeededGrade. Fusionne l'ancien simulateur
// (matière + coefficient conservés, résultat désormais en direct).
function Simulator({ subjects, overallAvg }) {
  const defaultTarget = useMemo(() => {
    if (overallAvg == null || !Number.isFinite(overallAvg)) return 14
    const above = Math.ceil((overallAvg + 0.01) / 0.25) * 0.25
    return Math.max(10, Math.min(20, above))
  }, [overallAvg])
  const [target, setTarget] = useState(null)
  const targetValue = target ?? defaultTarget
  const [subjectIdx, setSubjectIdx] = useState(() => {
    const idx = subjects.findIndex((s) => (s.studentAverage ?? calcSubjectAverage(s.grades)) != null)
    return idx >= 0 ? idx : 0
  })
  const [newGradeCoeff, setNewGradeCoeff] = useState(1)

  useEffect(() => {
    if (subjectIdx >= subjects.length) setSubjectIdx(0)
  }, [subjects.length, subjectIdx])

  const coeff = Number(newGradeCoeff)
  const coeffValid = Number.isFinite(coeff) && coeff > 0
  const result = useMemo(() => {
    if (!subjects.length || !coeffValid) return null
    const idx = Math.max(0, Math.min(parseInt(subjectIdx) || 0, subjects.length - 1))
    return calcNeededGrade(subjects, idx, targetValue, coeff)
  }, [subjects, subjectIdx, targetValue, coeff, coeffValid])

  if (!subjects.length) {
    return (
      <EmptyState
        icon={null}
        title="Aucune matière"
      />
    )
  }

  const subject = subjects[Math.max(0, Math.min(parseInt(subjectIdx) || 0, subjects.length - 1))]
  const allMissingCoeff = subjects.every((s) => !(s.coefficient != null && s.coefficient > 0))
  const alreadyReached = overallAvg != null && targetValue <= overallAvg

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 4 }}>
      {allMissingCoeff && (
        <div className="edp-alert info" style={{ fontSize: 'var(--font-size-13)' }}>
          Coeffs inconnus : 1 partout, indicatif.
        </div>
      )}
      <div>
        <label htmlFor="sim-target" style={{ fontSize: 'var(--font-size-15)', display: 'block', marginBottom: 2 }}>
          Objectif <strong>{fmtFr(targetValue)}/20</strong>
        </label>
        <input
          id="sim-target"
          type="range"
          min="10"
          max="20"
          step="0.25"
          value={targetValue}
          onChange={(e) => setTarget(parseFloat(e.target.value))}
          className="objectif-slider"
          aria-valuetext={`${fmtFr(targetValue)} sur 20`}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', marginTop: -6 }}>
          <span>10</span>
          <span>15</span>
          <span>20</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: '2 1 220px' }}>
          <label htmlFor="sim-subject" style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', display: 'block', marginBottom: 4 }}>
            Matière
          </label>
          <select id="sim-subject" value={subjectIdx} onChange={(e) => setSubjectIdx(e.target.value)} className="edp-input">
            {subjects.map((s, i) => {
              const avg = s.studentAverage ?? calcSubjectAverage(s.grades)
              return (
                <option key={i} value={i}>
                  {s.name}{avg != null ? ` (${formatNumber(avg)})` : ''}
                </option>
              )
            })}
          </select>
        </div>
        <div style={{ flex: '1 1 140px' }}>
          <label htmlFor="sim-coeff" style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))', display: 'block', marginBottom: 4 }}>
            Coeff.
          </label>
          <input
            id="sim-coeff"
            type="number"
            min="0.5"
            max="20"
            step="0.5"
            value={newGradeCoeff}
            onChange={(e) => setNewGradeCoeff(e.target.value)}
            placeholder="1"
            className="edp-input"
          />
        </div>
      </div>
      {!coeffValid && (
        <div role="alert" className="edp-alert error">Coeff positif requis.</div>
      )}
      {result && result.needed == null && result.message && (
        <div role="alert" className="edp-alert error">{result.message}</div>
      )}
      {result && result.needed != null && alreadyReached && (
        <div role="status" className="edp-alert success">
          <span><strong>Atteint</strong> ({fmtFr(overallAvg)}/20).{' '}
          {result.alreadyMet
            ? `Même à 0 en ${subject.name} (coef ${fmtTrim(coeff)}) : ≥ ${fmtFr(targetValue)}/20.`
            : `Rester ≥ ${fmtFr(targetValue)}/20 : ≥ ${fmtFr(result.needed, 1)}/20 en ${subject.name}.`}</span>
        </div>
      )}
      {result && result.needed != null && !alreadyReached && result.achievable && (
        <div role="status" className="edp-alert info">
          <span>≥ <strong>{fmtFr(result.needed, 1)}/20</strong> en {subject.name} (coef {fmtTrim(coeff)}) → {fmtFr(targetValue)}/20.</span>
        </div>
      )}
      {result && result.needed != null && !alreadyReached && !result.achievable && (
        <div role="status" className="edp-alert error">
          <span><strong>Impossible en 1 devoir.</strong> {result.message}</span>
        </div>
      )}
      <details style={{ fontSize: 'var(--font-size-12)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.5 }}>
        <summary>Méthode</summary>
        Moyennes/coeffs connus, arrondi au dixième.
      </details>
    </div>
  )
}

function SubjectDetail({ subject, onBack, lastSync, onRefresh, loading }) {
  const avg = subject.studentAverage ?? calcSubjectAverage(subject.grades)
  const grades = useMemo(() => {
    return (subject.grades || []).slice().sort((a, b) => {
      if (!a.date) return 1
      if (!b.date) return -1
      return new Date(a.date).getTime() - new Date(b.date).getTime()
    })
  }, [subject.grades])

  const normalized = useMemo(() => grades.map((g) => normalizeGrade(g.value, g.outOf)).filter((v) => Number.isFinite(v)), [grades])
  const min = normalized.length ? Math.min(...normalized) : null
  const max = normalized.length ? Math.max(...normalized) : null

  return (
    <div className="windows-container" style={{ flexDirection: 'column', minHeight: '100vh' }}>
      <Header onRefresh={onRefresh} lastSync={lastSync} loading={loading} />
      <div className="app-page-title">
        <button type="button" className="edp-btn-ghost" onClick={onBack} aria-label="Retour aux notes">Retour</button>
        <SubjectAvatar name={subject.name} size={44} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1>{subject.name}</h1>
          <span style={{ fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))' }}>
            Coeff {subject.coefficient ?? '?'} · {subject.grades?.length || 0} note{pluralize(subject.grades?.length || 0, '', 's')}
          </span>
        </div>
      </div>

      <div className="windows-layout d-column animate-fade-in" style={{ gap: 20 }}>
        <Window>
              <WindowHeader><h2><IconChart size={18} /> Moyenne</h2></WindowHeader>
          <WindowContent>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 'var(--font-size-48)', fontWeight: 'var(--font-weight-extra-bold)' }}>
                {formatNumber(avg)}
              </span>
              <span style={{ fontSize: 'var(--font-size-20)', color: 'rgb(var(--text-color-alt))' }}>/20</span>
              {subject.classAverage != null && (
                <span style={{ fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))' }}>
                  Classe : {formatNumber(subject.classAverage)}/20
                </span>
              )}
            </div>
            {grades.length > 0 && (
              <div style={{ marginTop: 12, display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))' }}>
                {min != null && <span>Min : <strong style={{ color: 'rgb(var(--color-very-bad))' }}>{formatNumber(min)}</strong></span>}
                {max != null && <span>Max : <strong style={{ color: 'rgb(var(--color-good))' }}>{formatNumber(max)}</strong></span>}
                <span>Dernière : <strong>{formatDate(grades[grades.length - 1]?.date)}</strong></span>
              </div>
            )}
            <p style={{ marginTop: 8, fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))' }}>
              {getGradeLabel(avg)}
            </p>
          </WindowContent>
        </Window>

        {grades.length >= 2 && (
          <Window>
            <WindowHeader><h2><IconChart size={18} /> Évolution</h2></WindowHeader>
            <WindowContent>
              <TrendChart grades={grades} />
            </WindowContent>
          </Window>
        )}

        <Window>
          <WindowHeader><h2><IconBook size={18} /> Notes</h2></WindowHeader>
          <WindowContent>
            {grades.length === 0 ? (
              <EmptyState icon={null} title="Aucune note" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="grades-table" style={{ minWidth: 480 }}>
                  <thead>
                    <tr>
                      <th scope="col" className="head-cell" style={{ textAlign: 'left' }}>Date</th>
                      <th scope="col" className="head-cell" style={{ textAlign: 'left' }}>Nom</th>
                      <th scope="col" className="head-cell" style={{ textAlign: 'center' }}>Note</th>
                      <th scope="col" className="head-cell" style={{ textAlign: 'center' }}>Classe</th>
                      <th scope="col" className="head-cell" style={{ textAlign: 'center' }}>Coeff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grades.slice().reverse().map((g, i) => (
                      <tr key={i}>
                        <td style={{ padding: '6px 0', fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))' }}>
                          {formatDate(g.date)}
                        </td>
                        <td style={{ padding: '6px 0', fontSize: 'var(--font-size-14)' }}>
                          {g.name || '—'}
                        </td>
                        <td style={{ padding: '6px 0', textAlign: 'center' }}>
                          <GradeBadge value={g.value} outOf={g.outOf} />
                        </td>
                        <td style={{ padding: '6px 0', textAlign: 'center', fontSize: 'var(--font-size-14)' }}>
                          {g.classAverage != null ? formatNumber(g.classAverage) : '—'}
                        </td>
                        <td style={{ padding: '6px 0', textAlign: 'center', fontSize: 'var(--font-size-13)', color: 'rgb(var(--text-color-alt))' }}>
                          ×{g.coefficient || 1}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </WindowContent>
        </Window>
      </div>
    </div>
  )
}
