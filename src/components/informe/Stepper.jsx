import { C, F } from '../../lib/theme'
import { useIsMobile } from '../../hooks/useIsMobile'

// Los tres pasos del informe como la "línea" de la semana del tablero:
// estaciones unidas por un tramo que se pinta a medida que se avanza.
// Cada estación es un botón: se puede saltar a cualquier paso.
export default function Stepper({ pasos, onIr, disabled }) {
  const isMobile = useIsMobile()
  return (
    <nav aria-label="Pasos del informe">
      <style>{`
        .paso-informe:hover:not(:disabled) .paso-titulo { text-decoration: underline; text-underline-offset: 3px; }
        .paso-informe:focus-visible { outline: none; box-shadow: 0 0 0 2px #fff, 0 0 0 4px ${C.navy}; }
      `}</style>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {pasos.map((p, i) => {
          const ultima = i === pasos.length - 1
          const actual = p.estado === 'actual'
          const hecho = p.estado === 'hecho' || (actual && p.listo)
          const anillo = p.alerta ? C.warn : actual ? C.celeste : hecho ? C.navy : C.rule
          const tramoHecho = p.listo
          return (
            <li key={p.n} style={{ position: 'relative', minWidth: 0 }}>
              {!ultima && (
                <span aria-hidden="true" style={{
                  position: 'absolute', left: isMobile ? 'calc(50% + 17px)' : 46, right: isMobile ? 'calc(-50% + 17px)' : 6,
                  top: isMobile ? 17 : 19, height: 6, borderRadius: 3, background: tramoHecho ? C.navy : C.ruleSoft,
                  transition: 'background .3s ease',
                }} />
              )}
              <button data-paso={p.n} onClick={() => onIr(p.n)} disabled={disabled} aria-current={actual ? 'step' : undefined}
                aria-label={`Paso ${p.n}: ${p.titulo}. ${actual ? 'Estás acá' : hecho ? 'Hecho' : 'Pendiente'}. ${p.detalle}`}
                className="paso-informe" style={{
                  position: 'relative', zIndex: 1, background: 'none', border: 'none', padding: isMobile ? '1px 2px 4px' : '1px 12px 4px 4px',
                  margin: isMobile ? 0 : '0 0 0 -4px', borderRadius: 10, cursor: disabled ? 'default' : 'pointer', fontFamily: F.body,
                  display: 'flex', flexDirection: 'column', alignItems: isMobile ? 'center' : 'flex-start', gap: isMobile ? 6 : 8,
                  textAlign: isMobile ? 'center' : 'left', width: isMobile ? '100%' : 'auto', maxWidth: '100%', minHeight: 44,
                }}>
                <span aria-hidden="true" style={{
                  flexShrink: 0, width: isMobile ? 32 : 36, height: isMobile ? 32 : 36, borderRadius: '50%',
                  background: hecho ? C.navy : actual ? C.ink : '#fff',
                  border: `4px solid ${anillo}`, boxShadow: actual ? `0 0 0 4px ${C.celesteSoft}` : 'none',
                  display: 'grid', placeItems: 'center', color: hecho || actual ? '#fff' : C.inkSoft,
                  fontFamily: F.display, fontWeight: 800, fontStretch: '115%', fontSize: 14, transition: 'background .25s ease, border-color .25s ease',
                }}>
                  {hecho
                    ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
                    : p.n}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="paso-titulo" style={{ display: 'block', fontSize: isMobile ? 13 : 15, fontWeight: 800, fontStretch: '105%', color: p.estado === 'pendiente' ? C.inkSoft : C.ink, lineHeight: 1.2 }}>
                    {isMobile ? p.corto : p.titulo}
                  </span>
                  <span style={{
                    display: 'block', fontSize: isMobile ? 11.5 : 12.5, marginTop: 2, lineHeight: 1.3,
                    color: p.alerta ? C.warnText : C.inkSoft, fontWeight: p.alerta ? 700 : 400,
                  }}>{p.detalle}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
