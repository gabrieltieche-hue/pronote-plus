import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Modal } from './Modal'
import { calcOverallAverage } from '../utils/grades'
import { cumulativeAverages, evolution } from '../utils/moyenne-vivante'

// Carte de progression partageable (format story 1080×1920), générée
// entièrement côté client sur un canvas. Confidentialité par construction :
// seuls la moyenne générale, son évolution et la courbe de cette moyenne
// sont dessinés — aucune note détaillée, aucun nom d'élève, aucune matière.

// URL de la démo telle qu'elle figure dans README.md (pas de faux QR).
const DEMO_URL = 'https://gabrieltieche-hue.github.io/pronote-plus/?demo=1'

const INK = '#111827'
const CREAM = '#F5F1E6'
const HIGHLIGHT = '#FFD640'
const PEN_LIGHT = '#82A8FF'
const MARGIN_RED = 'rgba(220, 80, 70, 0.75)'

function formatFr(value, decimals = 2) {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function formatSigned(value, decimals = 2) {
  if (value == null || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${formatFr(Math.abs(value), decimals)}`
}

function formatDay(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function drawShareCard(canvas, { average, series, evo }) {
  const ctx = canvas.getContext('2d')
  const W = canvas.width
  const H = canvas.height
  const left = 152
  const right = W - 120

  // Fond encre + marge rouge du cahier.
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = MARGIN_RED
  ctx.fillRect(88, 0, 5, H)

  ctx.textBaseline = 'alphabetic'

  // Marque, en haut.
  ctx.fillStyle = HIGHLIGHT
  ctx.font = '700 34px "Instrument Sans", system-ui, sans-serif'
  ctx.fillText('P R O N O T E +', left, 168)

  // Moyenne en très gros.
  ctx.fillStyle = 'rgba(245, 241, 230, 0.72)'
  ctx.font = '600 44px "Instrument Sans", system-ui, sans-serif'
  ctx.fillText('Ma moyenne', left, 330)

  const avgText = formatFr(average, 2)
  // Taille ajustée pour que « 14,74 /20 » tienne toujours dans la carte,
  // quelle que soit la police réellement chargée.
  let avgSize = 300
  const setAvgFont = () => {
    ctx.font = `800 ${avgSize}px "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif`
  }
  setAvgFont()
  while (ctx.measureText(avgText).width + 190 > right - left && avgSize > 140) {
    avgSize -= 10
    setAvgFont()
  }
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(avgText, left - 8, 610)
  const avgWidth = ctx.measureText(avgText).width
  ctx.fillStyle = 'rgba(245, 241, 230, 0.6)'
  ctx.font = '700 84px "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif'
  ctx.fillText('/20', left + avgWidth + 18, 610)

  // Surlignement sous le chiffre, comme au marqueur.
  ctx.fillStyle = HIGHLIGHT
  ctx.fillRect(left, 648, Math.min(avgWidth, right - left), 14)

  // Évolution signée, fenêtre honnête (voir evolution()).
  let y = 790
  if (evo?.delta != null) {
    ctx.fillStyle = evo.delta < 0 ? '#F8786E' : HIGHLIGHT
    ctx.font = '800 96px "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif'
    ctx.fillText(`${formatSigned(evo.delta)} pt`, left, y)
    y += 64
    ctx.fillStyle = 'rgba(245, 241, 230, 0.72)'
    ctx.font = '500 40px "Instrument Sans", system-ui, sans-serif'
    const since = evo.fullWindow
      ? `depuis le ${formatDay(evo.fromDate)}`
      : `depuis ma première note datée, le ${formatDay(evo.fromDate)}`
    ctx.fillText(since, left, y)
    y += 52
    ctx.fillText(`jusqu'à ma dernière note, le ${formatDay(evo.toDate)}`, left, y)
  } else {
    ctx.fillStyle = 'rgba(245, 241, 230, 0.72)'
    ctx.font = '500 40px "Instrument Sans", system-ui, sans-serif'
    ctx.fillText('Pas encore assez de notes datées', left, y)
    ctx.fillText('pour mesurer une évolution.', left, y + 52)
  }

  // Courbe de la moyenne recalculée (aucune note détaillée).
  const chartTop = 1080
  const chartBottom = 1480
  if (series.length >= 2) {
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
    const pad = (vMax - vMin) * 0.12
    vMin = Math.max(0, vMin - pad)
    vMax = Math.min(20, vMax + pad)

    const x = (t) =>
      tMax === tMin ? (left + right) / 2 : left + ((t - tMin) / (tMax - tMin)) * (right - left)
    const yy = (v) => chartBottom - ((v - vMin) / (vMax - vMin)) * (chartBottom - chartTop)
    const points = series.map((p, i) => [x(times[i]), yy(p.average)])

    // Aire très légère sous la ligne.
    ctx.beginPath()
    points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)))
    ctx.lineTo(points[points.length - 1][0], chartBottom)
    ctx.lineTo(points[0][0], chartBottom)
    ctx.closePath()
    ctx.fillStyle = 'rgba(130, 168, 255, 0.14)'
    ctx.fill()

    // Ligne bleu stylo.
    ctx.beginPath()
    points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)))
    ctx.strokeStyle = PEN_LIGHT
    ctx.lineWidth = 9
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()

    // Axe du bas, minimaliste.
    ctx.beginPath()
    ctx.moveTo(left, chartBottom)
    ctx.lineTo(right, chartBottom)
    ctx.strokeStyle = 'rgba(245, 241, 230, 0.28)'
    ctx.lineWidth = 3
    ctx.stroke()

    // Point final surligné.
    const [lastX, lastY] = points[points.length - 1]
    ctx.beginPath()
    ctx.arc(lastX, lastY, 20, 0, Math.PI * 2)
    ctx.fillStyle = HIGHLIGHT
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = INK
    ctx.stroke()

    // Dates de début / fin seulement.
    ctx.fillStyle = 'rgba(245, 241, 230, 0.6)'
    ctx.font = '500 36px "Instrument Sans", system-ui, sans-serif'
    ctx.fillText(formatDay(series[0].date), left, chartBottom + 62)
    const lastLabel = formatDay(series[series.length - 1].date)
    ctx.fillText(lastLabel, right - ctx.measureText(lastLabel).width, chartBottom + 62)
  }

  // Honnêteté du chiffre : l'évolution est recalculée depuis les notes datées.
  ctx.fillStyle = 'rgba(245, 241, 230, 0.5)'
  ctx.font = '500 32px "Instrument Sans", system-ui, sans-serif'
  ctx.fillText('Évolution recalculée à partir des notes datées.', left, 1618)

  // Pied : marque + URL de la démo en texte lisible.
  ctx.fillStyle = CREAM
  ctx.font = '800 58px "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif'
  ctx.fillText('Pronote+', left, 1708)

  ctx.fillStyle = 'rgba(245, 241, 230, 0.78)'
  let urlSize = 40
  ctx.font = `500 ${urlSize}px "Instrument Sans", system-ui, sans-serif`
  while (ctx.measureText(DEMO_URL).width > right - left && urlSize > 24) {
    urlSize -= 2
    ctx.font = `500 ${urlSize}px "Instrument Sans", system-ui, sans-serif`
  }
  ctx.fillText(DEMO_URL, left, 1784)
}

export function ShareProgressButton({ subjects = [], overallAvg = null }) {
  const [open, setOpen] = useState(false)
  const [imageUrl, setImageUrl] = useState(null)
  const [status, setStatus] = useState('')
  const blobRef = useRef(null)
  const urlRef = useRef(null)

  const average = useMemo(() => {
    if (overallAvg != null && Number.isFinite(overallAvg)) return overallAvg
    return calcOverallAverage(subjects)
  }, [subjects, overallAvg])

  useEffect(() => {
    if (!open || average == null) return undefined
    let cancelled = false
    setStatus('')

    async function generate() {
      try {
        if (document.fonts?.ready) await document.fonts.ready
        const canvas = document.createElement('canvas')
        canvas.width = 1080
        canvas.height = 1920
        drawShareCard(canvas, {
          average,
          series: cumulativeAverages(subjects),
          evo: evolution(subjects, 30),
        })
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (cancelled) return
        if (!blob) {
          setStatus("L'image n'a pas pu être générée sur cet appareil.")
          return
        }
        blobRef.current = blob
        if (urlRef.current) URL.revokeObjectURL(urlRef.current)
        const url = URL.createObjectURL(blob)
        urlRef.current = url
        setImageUrl(url)
      } catch {
        if (!cancelled) setStatus("L'image n'a pas pu être générée sur cet appareil.")
      }
    }
    generate()
    return () => {
      cancelled = true
    }
  }, [open, subjects, average])

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    []
  )

  function download() {
    if (!urlRef.current) return false
    const a = document.createElement('a')
    a.href = urlRef.current
    a.download = 'pronote-plus-progression.png'
    document.body.appendChild(a)
    a.click()
    a.remove()
    return true
  }

  async function share() {
    const blob = blobRef.current
    if (!blob) return
    const file = new File([blob], 'pronote-plus-progression.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Ma progression sur Pronote+' })
        setStatus('')
        return
      } catch (err) {
        if (err?.name === 'AbortError') return // partage annulé par l'élève
        // Sinon, repli téléchargement ci-dessous.
      }
    }
    if (download()) {
      setStatus('Partage direct non disponible ici : image téléchargée, tu peux la poster en story.')
    }
  }

  return (
    <>
      <button
        type="button"
        className="edp-btn-ghost"
        onClick={() => setOpen(true)}
        disabled={average == null}
        title={average == null ? 'Pas encore de moyenne à partager' : undefined}
      >
        Partager ma progression
      </button>
      {/* Portail : la modale fixe ne doit pas hériter du transform
          d'animation de la page (sinon elle se centre sur la page entière). */}
      {createPortal(
      <Modal
        open={open}
        title="Partager ma progression"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="edp-btn-ghost" onClick={download} disabled={!imageUrl}>
              Télécharger l'image
            </button>
            <button type="button" className="edp-btn" onClick={share} disabled={!imageUrl}>
              Partager
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {imageUrl ? (
            <img
              className="share-preview"
              style={{ width: 'auto', maxWidth: '100%', maxHeight: '54vh' }}
              src={imageUrl}
              alt="Aperçu de la carte de progression au format story : moyenne générale, évolution et courbe, sans note détaillée"
            />
          ) : (
            <p style={{ margin: 0, fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))' }}>
              Génération de l'image…
            </p>
          )}
          <p style={{ margin: 0, fontSize: 'var(--font-size-14)', lineHeight: 1.5 }}>
            Aucune note détaillée, juste ta progression.
          </p>
          {status && (
            <p role="status" style={{ margin: 0, fontSize: 'var(--font-size-14)', color: 'rgb(var(--text-color-alt))', lineHeight: 1.5 }}>
              {status}
            </p>
          )}
        </div>
      </Modal>,
      document.body
      )}
    </>
  )
}
