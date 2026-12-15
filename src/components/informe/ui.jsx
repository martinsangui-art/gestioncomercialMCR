import { C, F } from '../../lib/theme'
import { useIsMobile } from '../../hooks/useIsMobile'

// Piezas chicas compartidas por los tres pasos del informe semanal.

// Un solo primario (navy); secundario con borde; peligro con borde rojo
// (acciones que cierran algo); fantasma para acciones de texto.
export function Boton({ children, onClick, tono = 'principal', disabled, title, ancho, grande, icono, type = 'button', ...resto }) {
  const isMobile = useIsMobile()
  const estilos = {
    principal: { background: C.navy, color: '#fff', border: `1px solid ${C.navy}`, boxShadow: disabled ? 'none' : `0 6px 16px -10px ${C.navy}` },
    secundario: { background: '#fff', color: C.navy, border: `1px solid ${C.rule}` },
    peligro: { background: '#fff', color: C.crimson, border: `1px solid ${C.crimson}` },
    fantasma: { background: 'transparent', color: C.navy, border: '1px solid transparent' },
  }[tono]
  const alto = grande || isMobile ? 46 : 40
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title} className="btn-press" {...resto} style={{
      height: alto, padding: `0 ${grande ? 20 : 16}px`, borderRadius: 9, fontSize: grande ? 15 : 14, fontWeight: 800, fontFamily: F.body,
      cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
      ...(ancho ? { width: '100%' } : {}), ...estilos,
    }}>{icono}{children}</button>
  )
}

export function Aviso({ tono = 'warn', children, style }) {
  const col = tono === 'error' ? C.crimson : tono === 'info' ? C.navy : tono === 'ok' ? C.ok : C.warn
  const fondo = tono === 'error' ? C.crimsonSoft : tono === 'info' ? C.celesteSoft : tono === 'ok' ? C.okSoft : C.warnSoft
  return (
    <div role={tono === 'error' ? 'alert' : 'status'} style={{
      borderLeft: `4px solid ${col}`, background: fondo, padding: '10px 14px', borderRadius: '0 8px 8px 0',
      fontSize: 13.5, lineHeight: 1.5, color: C.ink, fontFamily: F.body, ...style,
    }}>{children}</div>
  )
}

// Íconos de trazo, del mismo grosor que los de la barra
const svg = (d, extra = {}) => ({ size = 16, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...extra} {...p}>{d}</svg>
)
export const Icono = {
  flecha: svg(<path d="M5 12h14M13 6l6 6-6 6" />),
  volver: svg(<path d="M19 12H5M11 6l-6 6 6 6" />),
  tilde: svg(<path d="M5 12l5 5 9-10" />, { strokeWidth: 3 }),
  chispa: svg(<><path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>),
  word: svg(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M8.5 12.5l1.2 5 1.8-4 1.8 4 1.2-5" /></>),
  pdf: svg(<><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>),
  subir: svg(<><path d="M12 16V4M6 10l6-6 6 6" /><path d="M4 20h16" /></>),
  recargar: svg(<><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>),
  candado: svg(<><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>),
  lapiz: svg(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>),
  planilla: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" /></>),
  ojo: svg(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
}

export const h2 = { margin: 0, fontFamily: F.display, fontSize: 19, fontWeight: 800, fontStretch: '108%', color: C.ink, letterSpacing: '-0.005em' }
export const linkBtn = {
  background: 'none', border: 'none', padding: 0, color: C.navy, fontWeight: 700, fontSize: 13, cursor: 'pointer',
  textDecoration: 'underline', textUnderlineOffset: 3, fontFamily: F.body,
}
