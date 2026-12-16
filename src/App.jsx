import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { AppProvider, useApp } from './context/AppContext'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Grades from './pages/Grades'
import Timetable from './pages/Timetable'
import Homeworks from './pages/Homeworks'
import VieScolaire from './pages/VieScolaire'
import Messaging from './pages/Messaging'
import Settings from './pages/Settings'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ToastContainer } from './components/Toast'

function ProtectedRoute({ children }) {
  const { token } = useApp()
  const location = useLocation()
  if (!token) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }
  return children
}

function AppRoutes() {
  const { token } = useApp()
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={token ? <Navigate to="/app" replace /> : <Login />} />
      <Route path="/app" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/grades" element={<ProtectedRoute><Grades /></ProtectedRoute>} />
      <Route path="/grades/subject/:subjectName" element={<ProtectedRoute><Grades /></ProtectedRoute>} />
      <Route path="/app/subject/:subjectName" element={<ProtectedRoute><Grades /></ProtectedRoute>} />
      <Route path="/timetable" element={<ProtectedRoute><Timetable /></ProtectedRoute>} />
      <Route path="/homeworks" element={<ProtectedRoute><Homeworks /></ProtectedRoute>} />
      <Route path="/vie-scolaire" element={<ProtectedRoute><VieScolaire /></ProtectedRoute>} />
      <Route path="/messaging" element={<ProtectedRoute><Messaging /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function DemoBootstrap() {
  const { token, isDemo, startDemo } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get('demo') === '1' && (!token || isDemo)) {
      if (!isDemo) startDemo()
      navigate('/app', { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

function DemoBanner() {
  const { isDemo, logout } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  if (!isDemo || location.pathname === '/' || location.pathname === '/login') return null
  return (
    <div
      role="status"
      className="demo-banner"
      style={{
        position: 'fixed', left: '50%', bottom: 18, transform: 'translateX(-50%)',
        zIndex: 200, display: 'flex', alignItems: 'center', gap: 12,
        padding: '9px 10px 9px 18px', borderRadius: 99,
        background: 'rgba(17, 20, 22, 0.92)', color: '#F6F8F9',
        border: '1px solid rgba(201, 169, 110, 0.55)',
        boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
        fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
        backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <span>Mode démo — données fictives</span>
      <button
        type="button"
        onClick={async () => { await logout(); navigate('/', { replace: true }) }}
        style={{
          border: 'none', cursor: 'pointer', borderRadius: 99,
          padding: '6px 14px', fontSize: 13, fontWeight: 700,
          background: 'linear-gradient(135deg, #C9A96E, #E8D5A8)', color: '#1c1710',
        }}
      >
        Quitter la démo
      </button>
    </div>
  )
}

function ConsoleBanner() {
  const { theme } = useApp()
  useEffect(() => {
    const c = theme === 'dark' ? '#B8BEFD' : '#4742df'
    console.log(
      `%c\n  Pronote+ v0.3.2\n  L'interface augmentée de Pronote\n`,
      `color: ${c}; font-size: 13px; font-weight: 600;`
    )
    console.log(
      '%c⚠️ Avertissement\n%cUtiliser cette console peut permettre à des attaquants de t\'usurper. Ne colle jamais de code que tu ne comprends pas.',
      'color: rgb(223, 98, 98); font-size: 14px; font-weight: bold; -webkit-text-stroke: 1px black;',
      'color: inherit; font-size: 12px;'
    )
  }, [theme])
  return null
}

function ReduceMotion() {
  const { prefs } = useApp()
  useEffect(() => {
    if (prefs.reduceMotion) document.documentElement.classList.add('reduce-motion')
    else document.documentElement.classList.remove('reduce-motion')
  }, [prefs.reduceMotion])
  return null
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <ReduceMotion />
        <ConsoleBanner />
        <DemoBootstrap />
        <AppRoutes />
        <DemoBanner />
        <ToastContainer />
      </AppProvider>
    </ErrorBoundary>
  )
}
