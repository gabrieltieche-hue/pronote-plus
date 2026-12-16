export function Logo({ size = 32, withText = true }) {
  const fs = Math.round(size * 0.5)
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Pronote+"
        style={{ flexShrink: 0, borderRadius: size * 0.22 }}
      >
        
        <rect width="100" height="100" rx="22" fill="#111827" />
        <text
          x="43"
          y="68"
          textAnchor="middle"
          fontFamily="Bricolage Grotesque, system-ui, sans-serif"
          fontSize="54"
          fontWeight="800"
          fill="#F5F1E6"
        >P</text>
        <circle cx="74" cy="30" r="9" fill="#FFD640" />
      </svg>
      {withText && (
        <span style={{ fontSize: 'var(--font-size-20)', fontWeight: 'var(--font-weight-semi-bold)' }}>
          Pronote+
        </span>
      )}
    </div>
  )
}
