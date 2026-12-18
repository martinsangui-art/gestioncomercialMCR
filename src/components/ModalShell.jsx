import { useEffect, useRef, useId } from 'react'
import { C, F, useClosingTransition } from '../lib/theme'
import { useIsMobile } from '../hooks/useIsMobile'

// Modales abiertos, en orden (el último es el de arriba)
const pilaModales = []

const FOCALIZABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
const focalizablesDe = (raiz) => raiz ? [...raiz.querySelectorAll(FOCALIZABLES)].filter(visible) : []

// Modal con encabezado navy + filete dorado, usado por los paneles de gestión.
export default function ModalShell({ children, onClose, title, sub, maxWidth = 480, cerrable = true, confirmarCierre }) {
  const [closing, requestCloseAnimado] = useClosingTransition(onClose)
  // En el celular la ✕ mide 44 px (dedo)
  const lado = useIsMobile() ? 44 : 32
  // Mientras se guarda algo el modal no se puede cerrar (ni con ✕ ni con Escape).
  // confirmarCierre (opcional) pregunta ANTES de la animación de salida: si se
  // preguntara en onClose, al cancelar el modal quedaría invisible y tapando todo.
  const requestClose = () => { if (!closing && cerrable && (!confirmarCierre || confirmarCierre())) requestCloseAnimado() }
  // Escape cierra (cada modal decide si en ese momento se puede cerrar: los
  // que están guardando pasan un onClose que no hace nada)
  // Solo el modal de más arriba responde; y si otra capa (ej. el buscador)
  // ya usó el Escape, no se cierra también este.
  const cerrarRef = useRef(requestClose)
  cerrarRef.current = requestClose
  const idTitulo = useId()
  const panelRef = useRef(null)
  const cuerpoRef = useRef(null)
  useEffect(() => {
    const yo = {}
    pilaModales.push(yo)
    // Quien abrió el modal: al cerrarse, el foco vuelve ahí
    const opener = document.activeElement
    const panel = panelRef.current
    // Foco inicial: el primer control del contenido (si el contenido ya tomó el foco con autoFocus, se respeta);
    // si no hay controles, la ✕ de cerrar
    if (panel && !panel.contains(document.activeElement)) {
      const primero = focalizablesDe(cuerpoRef.current)[0] || focalizablesDe(panel)[0] || panel
      primero.focus({ preventScroll: true })
    }
    const teclado = (e) => {
      if (e.defaultPrevented || pilaModales[pilaModales.length - 1] !== yo) return
      if (e.key === 'Escape') { cerrarRef.current(); return }
      if (e.key !== 'Tab' || !panel) return
      // Foco atrapado: Tab y Shift+Tab dan la vuelta dentro del modal
      const lista = focalizablesDe(panel)
      if (!lista.length) { e.preventDefault(); panel.focus(); return }
      const primero = lista[0], ultimo = lista[lista.length - 1]
      const actual = document.activeElement
      if (!panel.contains(actual)) { e.preventDefault(); (e.shiftKey ? ultimo : primero).focus() }
      else if (e.shiftKey && (actual === primero || actual === panel)) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && actual === ultimo) { e.preventDefault(); primero.focus() }
    }
    document.addEventListener('keydown', teclado)
    return () => {
      document.removeEventListener('keydown', teclado)
      const i = pilaModales.indexOf(yo)
      if (i >= 0) pilaModales.splice(i, 1)
      if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === 'function') opener.focus({ preventScroll: true })
    }
  }, []) // eslint-disable-line
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={idTitulo} onClick={e => e.stopPropagation()} className={`modal-overlay ${closing ? 'modal-closing' : ''}`} style={{ position: 'fixed', inset: 0, background: 'rgba(14,23,51,.55)', zIndex: 9500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div ref={panelRef} tabIndex={-1} className={`modal-panel ${closing ? 'modal-closing' : ''}`} style={{ outline: 'none', background: C.paperRaised, borderRadius: 14, width: '100%', maxWidth, overflow: 'hidden', boxShadow: '0 30px 80px -20px rgba(14,23,51,.55)', display: 'flex', flexDirection: 'column', maxHeight: '86vh', textAlign: 'left', cursor: 'default' }}>
        <div style={{ background: C.ink, padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexShrink: 0, borderBottom: `3px solid ${C.crimson}` }}>
          <div>
            <div id={idTitulo} style={{ fontFamily: F.display, color: '#fff', fontWeight: 800, fontStretch: '108%', fontSize: 18 }}>{title}</div>
            {sub && <div style={{ color: 'rgba(255,255,255,.6)', fontSize: 12.5, marginTop: 3, fontFamily: F.body }}>{sub}</div>}
          </div>
          <button onClick={requestClose} disabled={!cerrable} aria-label="Cerrar" className="btn-press" style={{ background: 'rgba(255,255,255,.1)', border: 'none', color: '#fff', width: lado, height: lado, borderRadius: 8, cursor: 'pointer', fontSize: lado > 32 ? 16 : 14, flexShrink: 0 }}>✕</button>
        </div>
        <div ref={cuerpoRef} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>{children}</div>
      </div>
    </div>
  )
}
