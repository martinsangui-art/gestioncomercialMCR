import { useEffect, useRef } from 'react'
import { C, F } from '../../lib/theme'
import { useIsMobile } from '../../hooks/useIsMobile'

// Confirmación inline (reemplaza a window.confirm): barra ámbar con qué se
// pierde, botón principal y "Cancelar". El foco cae en el botón seguro y
// Escape cancela.
export default function ConfirmarInline({ titulo, texto, confirmar, cancelar = 'Cancelar', onConfirmar, onCancelar, peligro = true, ocupado = false, style }) {
  const isMobile = useIsMobile()
  const ref = useRef(null)
  const btnSeguro = useRef(null)
  useEffect(() => {
    btnSeguro.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [])
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onCancelar() } }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onCancelar])
  const base = { minHeight: 44, padding: '0 16px', borderRadius: 8, fontSize: 14, fontWeight: 800, fontFamily: F.body, cursor: 'pointer', whiteSpace: 'nowrap', flex: isMobile ? '1 1 100%' : '0 0 auto' }
  return (
    <div ref={ref} role="alertdialog" aria-label={titulo} style={{
      padding: '12px 14px', borderLeft: `4px solid ${C.warn}`, background: C.warnSoft, borderRadius: '0 8px 8px 0',
      display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontFamily: F.body, ...style,
    }}>
      <span style={{ flex: '1 1 240px', fontSize: 14, color: C.warnInk, lineHeight: 1.45 }}><b>{titulo}</b> {texto}</span>
      <button ref={btnSeguro} type="button" onClick={onCancelar} className="btn-press" style={{ ...base, background: '#fff', color: C.navy, border: `1px solid ${C.rule}` }}>{cancelar}</button>
      <button type="button" onClick={onConfirmar} disabled={ocupado} className="btn-press" style={{
        ...base, background: peligro ? '#fff' : C.navy, color: peligro ? C.crimson : '#fff', border: `1px solid ${peligro ? C.crimson : C.navy}`, opacity: ocupado ? 0.6 : 1,
      }}>{confirmar}</button>
    </div>
  )
}
