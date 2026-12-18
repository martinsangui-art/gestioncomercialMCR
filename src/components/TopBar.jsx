import { useState, useEffect, useRef } from 'react'
import { ISOTIPO_B64 } from '../assets/isotipo'
import { C, F } from '../lib/theme'
import { useIsMobile } from '../hooks/useIsMobile'

const NAV = [
  { id: 'dashboard', label: 'Cómo vamos' },
  { id: 'sedes',     label: 'Sedes' },
  { id: 'historial', label: 'Historial' },
  { id: 'envio',     label: 'Envío' },
  { id: 'bitacora',  label: 'Bitácora' },
  { id: 'informe',   label: 'Informe' },
]

// Barra inferior del celular: rótulos cortos e íconos simples
const ICONOS = {
  dashboard: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-8" /><path d="M22 20H2" /></>,
  sedes:     <><path d="M3 21h18" /><path d="M5 21V8l7-4 7 4v13" /><path d="M9 21v-6h6v6" /></>,
  historial: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  envio:     <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  bitacora:  <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M9 9h6M9 13h4" /></>,
  informe:   <><path d="M7 3h8l4 4v14H7z" /><path d="M15 3v4h4" /><path d="M10 12h6M10 16h6" /></>,
}
const ROTULO_CORTO = { dashboard: 'Tablero', sedes: 'Sedes', historial: 'Historial', envio: 'Envío', bitacora: 'Bitácora', informe: 'Informe' }

function BarraInferior({ view, onView }) {
  return (
    <nav aria-label="Secciones" className="barra-nav-inferior" style={{
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 50, background: C.ink,
      borderTop: '1px solid rgba(255,255,255,0.12)', display: 'flex',
      height: 'calc(var(--barra-nav-alto, 64px) + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    }}>
      {NAV.map(item => {
        const active = view === item.id
        return (
          <button key={item.id} onClick={() => onView(item.id)} aria-current={active ? 'page' : undefined} aria-label={item.label}
            className="btn-press"
            style={{
              position: 'relative', flex: 1, minWidth: 0, border: 'none', background: 'transparent', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '6px 2px 0',
              fontFamily: F.body, fontSize: 11.5, fontWeight: active ? 800 : 600, letterSpacing: '0.01em',
              color: active ? '#fff' : 'rgba(255,255,255,0.68)', transition: 'color .15s',
            }}>
            <span aria-hidden="true" style={{
              position: 'absolute', top: 0, left: '22%', right: '22%', height: 3, borderRadius: '0 0 3px 3px',
              background: C.crimson, transform: active ? 'scaleX(1)' : 'scaleX(0)', transition: 'transform .2s cubic-bezier(.16,1,.3,1)',
            }} />
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.1 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONOS[item.id]}
            </svg>
            <span style={{ lineHeight: 1 }}>{ROTULO_CORTO[item.id]}</span>
          </button>
        )
      })}
    </nav>
  )
}

// Menú del celular: lo que en el escritorio son botones sueltos en la barra
function MenuCelular({ onBuscar, onNovedades, hayNovedades, onLogout }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)
  const botonRef = useRef(null)
  useEffect(() => {
    if (!abierto) return
    const cerrar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false) }
    const esc = (e) => { if (e.key === 'Escape') { setAbierto(false); botonRef.current?.focus() } }
    document.addEventListener('mousedown', cerrar)
    document.addEventListener('touchstart', cerrar)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('touchstart', cerrar); document.removeEventListener('keydown', esc) }
  }, [abierto])
  const items = [
    onBuscar && { id: 'buscar', texto: 'Buscar una sede', accion: onBuscar, icono: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></> },
    onNovedades && { id: 'nov', texto: 'Novedades de la app', aviso: hayNovedades, accion: onNovedades, icono: <><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></> },
    { id: 'salir', texto: 'Cerrar sesión', accion: onLogout, icono: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></> },
  ].filter(Boolean)
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button ref={botonRef} onClick={() => setAbierto(a => !a)} aria-haspopup="menu" aria-expanded={abierto} aria-label={hayNovedades ? 'Menú (hay novedades)' : 'Menú'} className="btn-press" style={{
        position: 'relative', width: 44, height: 44, borderRadius: 10, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.07)',
        color: '#fff', cursor: 'pointer', display: 'grid', placeItems: 'center',
      }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        {hayNovedades && <span aria-hidden="true" style={{ position: 'absolute', top: 8, right: 8, width: 9, height: 9, borderRadius: 999, background: C.crimson, boxShadow: '0 0 0 2px ' + C.ink }} />}
      </button>
      {abierto && (
        <div role="menu" className="animate-fadeIn" style={{
          position: 'absolute', right: 0, top: 'calc(100% + 8px)', minWidth: 230, zIndex: 60, background: '#fff',
          border: `1px solid ${C.rule}`, borderRadius: 12, padding: 6, boxShadow: '0 16px 40px -12px rgba(14,23,51,0.35)',
        }}>
          {items.map(it => (
            <button key={it.id} role="menuitem" onClick={() => { setAbierto(false); it.accion() }} style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 48, padding: '0 12px', borderRadius: 8,
              border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: F.body, fontSize: 14.5, fontWeight: 600, color: C.ink, textAlign: 'left',
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.navy} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{it.icono}</svg>
              <span style={{ flex: 1 }}>{it.texto}</span>
              {it.aviso && <span style={{ fontSize: 11.5, fontWeight: 800, color: '#fff', background: C.crimson, borderRadius: 999, padding: '2px 8px' }}>nuevas</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Selector de campaña: la campaña es el contexto de toda la app, así que
// vive en la barra y no escondida en una columna lateral.
function SelectorCampana({ campanas, campanaActiva, onCampana, alto = 36 }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)
  const actual = campanas?.find(c => c.id === campanaActiva)

  useEffect(() => {
    if (!abierto) return
    const cerrar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', cerrar)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc) }
  }, [abierto])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setAbierto(a => !a)}
        aria-haspopup="listbox" aria-expanded={abierto} aria-label={`Campaña: ${actual?.nombre || 'elegir'}`}
        className="btn-press"
        style={{
          display: 'flex', alignItems: 'center', gap: 9, height: alto, padding: '0 12px 0 11px',
          background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: 8, color: '#fff', cursor: 'pointer', fontFamily: F.body, fontSize: 13.5, fontWeight: 600,
          maxWidth: alto > 36 ? 'min(62vw, 260px)' : 260,
        }}
      >
        <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: actual?.estado === 'activa' ? '#35C28A' : 'rgba(255,255,255,0.35)' }} />
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{actual?.nombre || 'Campaña'}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0, opacity: 0.6, transform: abierto ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
          <path d="M1.5 3.5 L5 7 L8.5 3.5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {abierto && (
        <div role="listbox" className="animate-fadeIn" style={{
          position: 'absolute', right: 0, top: 'calc(100% + 6px)', minWidth: 240, zIndex: 60,
          background: '#fff', border: `1px solid ${C.rule}`, borderRadius: 10, padding: 5,
          boxShadow: '0 16px 40px -12px rgba(14,23,51,0.35)',
        }}>
          {campanas.map(c => {
            const sel = c.id === campanaActiva
            return (
              <button key={c.id} role="option" aria-selected={sel}
                onClick={() => { onCampana(c.id); setAbierto(false) }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                  padding: '9px 10px', borderRadius: 7, border: 'none', cursor: 'pointer',
                  background: sel ? C.celesteSoft : 'transparent', fontFamily: F.body,
                }}
                onMouseEnter={e => { if (!sel) e.currentTarget.style.background = C.ruleSoft }}
                onMouseLeave={e => { if (!sel) e.currentTarget.style.background = 'transparent' }}
              >
                <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: c.estado === 'activa' ? C.ok : C.rule }} />
                <span style={{ flex: 1, fontSize: 13.5, fontWeight: sel ? 700 : 500, color: C.ink }}>{c.nombre}</span>
                <span style={{ fontFamily: F.mono, fontSize: 10.5, color: C.inkSoft }}>{c.estado === 'activa' ? 'activa' : 'cerrada'}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function TopBar({ view, onView, campanaActiva, campanas, onCampana, onLogout, onBuscar, recargando, hayNovedades, onNovedades }) {
  const isMobile = useIsMobile()
  const nav = (
    <nav aria-label="Secciones" className="topbar-nav" style={{ display: 'flex', alignItems: 'stretch', height: '100%', gap: 2, flex: 1, minWidth: 0, overflowX: 'auto' }}>
      {NAV.map(item => {
        const active = view === item.id
        return (
          <button key={item.id} onClick={() => onView(item.id)} aria-current={active ? 'page' : undefined}
            style={{
              position: 'relative', padding: '0 14px', border: 'none', background: 'transparent', cursor: 'pointer',
              fontFamily: F.body, fontSize: 14, fontWeight: active ? 700 : 500, whiteSpace: 'nowrap',
              color: active ? '#fff' : 'rgba(255,255,255,0.6)', transition: 'color .15s',
            }}
            onMouseEnter={e => { if (!active) e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { if (!active) e.currentTarget.style.color = 'rgba(255,255,255,0.6)' }}
          >
            {item.label}
            <span style={{
              position: 'absolute', left: 14, right: 14, bottom: 0, height: 3, borderRadius: '3px 3px 0 0',
              background: C.celeste, transform: active ? 'scaleX(1)' : 'scaleX(0)', transition: 'transform .2s cubic-bezier(.16,1,.3,1)',
            }} />
          </button>
        )
      })}
    </nav>
  )
  return (
    <>
    <header style={{
      position: 'sticky', top: 0, zIndex: 50, background: C.ink,
      borderBottom: `3px solid ${C.crimson}`,
    }}>
      <div style={{
        maxWidth: 1320, margin: '0 auto', padding: isMobile ? '0 14px' : '0 24px', height: isMobile ? 56 : 60,
        display: 'flex', alignItems: 'center', gap: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <img src={ISOTIPO_B64} alt="" style={{ width: 28, height: 'auto', display: 'block' }} />
          <div style={{ lineHeight: 1.05 }} className="hide-mobile">
            <div style={{ fontFamily: F.display, fontStretch: '112%', fontWeight: 800, fontSize: 15, color: '#fff', letterSpacing: '0.01em' }}>UCASAL</div>
            <div style={{ fontFamily: F.mono, fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>Gestión comercial · Bs. As.</div>
          </div>
        </div>

        {isMobile ? <div style={{ flex: 1 }} /> : nav}

        {isMobile ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {campanas?.length > 0 && <SelectorCampana campanas={campanas} campanaActiva={campanaActiva} onCampana={onCampana} alto={44} />}
            <MenuCelular onBuscar={onBuscar} onNovedades={onNovedades} hayNovedades={hayNovedades} onLogout={onLogout} />
          </div>
        ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {onBuscar && (
            <button onClick={onBuscar} className="btn-press" aria-label="Buscar una sede (Ctrl+K)" title="Buscar una sede (Ctrl+K)" style={{
              height: 36, padding: isMobile ? 0 : '0 10px 0 12px', width: isMobile ? 36 : 'auto', borderRadius: 8, cursor: 'pointer',
              background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.8)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontFamily: F.body, fontSize: 13.5,
            }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
              {!isMobile && <>Buscar sede<kbd style={{ fontFamily: F.mono, fontSize: 10.5, color: 'rgba(255,255,255,0.55)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 4, padding: '1px 5px' }}>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></>}
            </button>
          )}
          {onNovedades && (
            <button onClick={onNovedades} title="Novedades de la app" aria-label={hayNovedades ? 'Novedades de la app (hay nuevas)' : 'Novedades de la app'} className="btn-press" style={{
              position: 'relative', width: 36, height: 36, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent',
              color: 'rgba(255,255,255,0.75)', cursor: 'pointer', display: 'grid', placeItems: 'center',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
              </svg>
              {hayNovedades && <span aria-hidden="true" style={{ position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: 999, background: C.crimson, boxShadow: '0 0 0 2px ' + C.ink }} />}
            </button>
          )}
          {campanas?.length > 0 && <SelectorCampana campanas={campanas} campanaActiva={campanaActiva} onCampana={onCampana} />}
          <button onClick={onLogout} title="Cerrar sesión" aria-label="Cerrar sesión" className="btn-press" style={{
            width: 36, height: 36, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent',
            color: 'rgba(255,255,255,0.65)', cursor: 'pointer', display: 'grid', placeItems: 'center',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" />
            </svg>
          </button>
        </div>
        )}
      </div>
      {/* Recargando datos: una franja celeste que recorre el borde inferior */}
      {recargando && <div className="barra-recarga" role="progressbar" aria-label="Actualizando datos" />}
    </header>
    {isMobile && <BarraInferior view={view} onView={onView} />}
    </>
  )
}
