import { useState, useEffect } from 'react'
import { C, F } from '../lib/theme'
import { useIsMobile } from '../hooks/useIsMobile'
import { onAuthExpired } from '../hooks/useSheets'
import { fmtFecha, fmtCorto, hoyIso, nombreCorto } from '../lib/formato'

// Alternativa al Excel: escribir a mano el total de cada sede. Vive en el
// panel de carga del Excel. Mismos cuidados que con el Excel: números enteros,
// fecha no futura, bajas confirmadas una por una, reemplazo explícito y
// relectura de la planilla después de guardar.

export const BORRADOR_KEY = 'ucasal_borrador_semana'
export const hayBorradorManual = () => { try { return !!sessionStorage.getItem(BORRADOR_KEY) } catch { return false } }

const btnPri = { height: 44, padding: '0 18px', borderRadius: 10, fontSize: 14, fontWeight: 800, fontFamily: F.body, background: C.navy, color: '#fff', border: 'none', cursor: 'pointer' }
const btnSec = { height: 44, padding: '0 16px', borderRadius: 10, fontSize: 14, fontWeight: 600, fontFamily: F.body, background: '#fff', color: C.ink, border: `1px solid ${C.rule}`, cursor: 'pointer' }

export default function CargaManual({ data, campanaActiva, guardarSemana, onGuardado, onSucio }) {
  const isMobile = useIsMobile()
  const [mostrarNueva, setMostrarNueva] = useState(false)
  // Fecha local (toISOString da la fecha UTC: a la noche en Argentina ya es "mañana")
  const [nuevaFecha, setNuevaFecha] = useState(hoyIso)
  const [valores, setValores] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState(null)
  const [modoReemplazarSemana, setModoReemplazarSemana] = useState(false)
  const [confirmoBajas, setConfirmoBajas] = useState(false) // "revisé las que bajan"
  const [falloRelectura, setFalloRelectura] = useState(null) // la planilla guardó algo distinto

  // Restaurar el borrador si quedó guardado de una sesión que expiró a mitad
  // de la carga manual (ver el useEffect de abajo).
  useEffect(() => {
    let raw = null
    try { raw = sessionStorage.getItem(BORRADOR_KEY) } catch { /* sin storage */ }
    if (!raw) return
    sessionStorage.removeItem(BORRADOR_KEY)
    try {
      const borrador = JSON.parse(raw)
      if (borrador?.campanaActiva === campanaActiva) {
        setNuevaFecha(borrador.nuevaFecha)
        setValores(borrador.valores || {})
        setMostrarNueva(true)
      }
    } catch { /* borrador corrupto — se descarta */ }
  }, []) // eslint-disable-line

  // Si la sesión expira con el formulario abierto, se guarda lo ya cargado
  // para no perder el trabajo al volver a entrar.
  useEffect(() => {
    return onAuthExpired(() => {
      if (mostrarNueva) {
        sessionStorage.setItem(BORRADOR_KEY, JSON.stringify({ campanaActiva, nuevaFecha, valores }))
      }
    })
  }, [mostrarNueva, campanaActiva, nuevaFecha, valores])

  // ── Carga a mano: los mismos cuidados que con el Excel ─────────────────
  const fechaUltimo = data[0]?.fecha ? String(data[0].fecha).slice(0, 10) : null
  const cargaManual = (() => {
    const filas = data.map(d => {
      const crudo = String(valores[d.cod_sede] ?? d.total).trim()
      const valido = /^\d+$/.test(crudo)
      const total = valido ? Number(crudo) : null
      return { d, valido, total, dif: valido ? total - (Number(d.total) || 0) : null }
    })
    const invalidas = filas.filter(f => !f.valido)
    const cambian = filas.filter(f => f.valido && f.dif !== 0)
    // Como en el Excel: que bajen es normal si se carga un corte anterior al último
    const anterior = !!(nuevaFecha && fechaUltimo && nuevaFecha < fechaUltimo)
    const bajan = anterior ? [] : cambian.filter(f => f.dif < 0)
    const bloqueos = []
    if (invalidas.length) bloqueos.push(`${invalidas.length === 1 ? 'Este valor no es' : 'Estos valores no son'} un número entero (0 o más): ${invalidas.map(f => nombreCorto(f.d.sede)).join(', ')}`)
    if (nuevaFecha && nuevaFecha > hoyIso()) bloqueos.push(`La fecha del corte (${fmtFecha(nuevaFecha)}) es posterior a hoy: un corte no puede ser del futuro.`)
    if (!invalidas.length && !cambian.length) bloqueos.push(`No cambió ningún número respecto del corte del ${fmtCorto(fechaUltimo)}`)
    return { filas, cambian, bajan, bloqueos }
  })()
  // Avisa al panel de arriba si hay números tipeados sin guardar (para no descartarlos sin preguntar)
  const sucio = mostrarNueva && (cargaManual.cambian.length > 0 || cargaManual.filas.some(f => !f.valido))
  useEffect(() => { onSucio?.(sucio) }, [sucio]) // eslint-disable-line
  useEffect(() => () => onSucio?.(false), []) // eslint-disable-line
  const puedeGuardarManual = !!nuevaFecha && !guardando && !falloRelectura &&
    !cargaManual.bloqueos.length && (!cargaManual.bajan.length || confirmoBajas)

  const handleGuardar = async (reemplazar = false) => {
    if (!puedeGuardarManual) return
    setGuardando(true)
    setErrorGuardar(null)
    try {
      const sedes = cargaManual.filas.map(f => ({ cod: f.d.cod_sede, sede: f.d.sede, total: f.total }))
      const res = await guardarSemana(nuevaFecha, sedes, reemplazar)
      if (res?.verificacion && !res.verificacion.ok) {
        // Se guardó, pero lo que quedó en la planilla no es lo que se mandó
        setFalloRelectura({ fecha: nuevaFecha, diferencias: res.verificacion.diferencias })
        setModoReemplazarSemana(false)
      } else {
        const fecha = nuevaFecha
        setMostrarNueva(false); setValores({}); setModoReemplazarSemana(false); setConfirmoBajas(false)
        onGuardado?.(`Corte del ${fmtCorto(fecha)} ${reemplazar ? 'reemplazado' : 'guardado'} a mano y verificado contra la planilla: ${sedes.length} sedes.`)
      }
    } catch (e) {
      // Si el error es "ya existe", ofrecer reemplazar (misma lógica que con el Excel)
      if (e.message && e.message.includes('Ya existe')) {
        setModoReemplazarSemana(true)
      } else {
        setErrorGuardar(e.message)
      }
    }
    setGuardando(false)
  }

  const cerrar = () => { setMostrarNueva(false); setErrorGuardar(null); setModoReemplazarSemana(false); setFalloRelectura(null); setConfirmoBajas(false) }
  const alto = isMobile ? 44 : 36

  return (
    <div style={{ borderTop: `1px solid ${C.ruleSoft}`, fontFamily: F.body }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', flexWrap: 'wrap', minHeight: 48 }}>
        <span style={{ fontSize: 13.5, color: C.inkSoft }}>¿No tenés el Excel?</span>
        {data.length > 0 ? (
          <button onClick={() => (mostrarNueva ? cerrar() : setMostrarNueva(true))} aria-expanded={mostrarNueva} aria-controls="carga-manual-panel"
            className="btn-press"
            style={{ background: 'none', border: 'none', padding: isMobile ? '12px 4px' : '6px 4px', cursor: 'pointer', fontFamily: F.body, fontSize: 13.5, fontWeight: 700, color: C.navy, textDecoration: 'underline', textUnderlineOffset: 3 }}>
            {mostrarNueva ? 'Cerrar la carga a mano' : 'Cargalo a mano'}
          </button>
        ) : (
          <span style={{ fontSize: 13.5, color: C.inkSoft }}>Para el primer corte de la campaña hace falta el Excel: la carga a mano parte de los números del último corte.</span>
        )}
      </div>

      {mostrarNueva && data.length > 0 && (
        <div id="carga-manual-panel" className="animate-fadeIn" style={{ padding: '6px 20px 20px' }}>
          <div style={{ fontSize: 13, color: C.inkSoft, marginBottom: 14, lineHeight: 1.5 }}>
            Escribís el total de cada sede y se guarda como un corte más, con las mismas verificaciones que el Excel.
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
            <label htmlFor="fecha-manual" style={{ fontSize: 13.5, fontWeight: 700, color: C.ink }}>Fecha del corte</label>
            <input id="fecha-manual" type="date" value={nuevaFecha} max={hoyIso()} onChange={e => { setNuevaFecha(e.target.value); setConfirmoBajas(false) }}
              style={{ height: 44, padding: '0 10px', border: `1px solid ${C.rule}`, borderRadius: 8, fontSize: 14, fontFamily: F.body }} />
            <button onClick={() => { const p = {}; data.forEach(d => { p[d.cod_sede] = d.total }); setValores(p); setConfirmoBajas(false) }} style={{ ...btnSec, fontSize: 13 }}>
              Partir de los números del último corte
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 8, marginBottom: 16, maxHeight: 380, overflowY: 'auto' }}>
            {data.map(d => (
              <label key={d.cod_sede} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: '#FAFBFD', border: `1px solid ${C.ruleSoft}`, borderRadius: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.ink }}>
                  {nombreCorto(d.sede)}
                </span>
                <input type="number" min="0" step="1" inputMode="numeric" aria-label={`Total de ${d.sede}`}
                  value={valores[d.cod_sede] ?? d.total}
                  onChange={e => { setValores(prev => ({ ...prev, [d.cod_sede]: e.target.value })); setConfirmoBajas(false) }}
                  style={{ width: 76, height: alto, padding: '0 8px', border: `1px solid ${C.rule}`, borderRadius: 6, fontSize: 14, fontWeight: 700, textAlign: 'right', fontFamily: F.mono }} />
              </label>
            ))}
          </div>
          {!falloRelectura && cargaManual.bloqueos.length > 0 && (
            <div role="alert" style={{ marginBottom: 12, borderLeft: `4px solid ${C.crimson}`, background: '#FDF1F3', borderRadius: '0 8px 8px 0', padding: '10px 14px', fontSize: 13, color: '#8E0C22', lineHeight: 1.5 }}>
              {cargaManual.bloqueos.map(b => <div key={b}>No se puede guardar: {b.charAt(0).toLowerCase() + b.slice(1)}</div>)}
            </div>
          )}
          {!falloRelectura && !cargaManual.bloqueos.length && (
            <div style={{ marginBottom: 12, fontSize: 13.5, color: C.ink, lineHeight: 1.5 }}>
              Cambian <strong>{cargaManual.cambian.length}</strong> {cargaManual.cambian.length === 1 ? 'sede' : 'sedes'}
              {cargaManual.bajan.length > 0 && <>; {cargaManual.bajan.length === 1 ? 'baja 1' : `bajan ${cargaManual.bajan.length}`}: <strong style={{ color: '#6B4A00' }}>{cargaManual.bajan.map(f => `${nombreCorto(f.d.sede)} ${f.d.total} → ${f.total}`).join(', ')}</strong></>}.
            </div>
          )}
          {!falloRelectura && !cargaManual.bloqueos.length && cargaManual.bajan.length > 0 && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: C.ink, background: '#FBF3E2', border: `1px solid ${C.warn}55`, borderRadius: 10, padding: '12px 14px', cursor: 'pointer', marginBottom: 12 }}>
              <input type="checkbox" checked={confirmoBajas} onChange={e => setConfirmoBajas(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }} />
              <span>Los inscriptos se acumulan, así que una baja suele ser un error de tipeo. Revisé {cargaManual.bajan.length === 1 ? 'la que baja' : 'las que bajan'} y está bien: quiero guardar igual.</span>
            </label>
          )}
          {modoReemplazarSemana ? (
            <div style={{ borderLeft: `4px solid ${C.warn}`, background: '#FBF3E2', borderRadius: '0 10px 10px 0', padding: '12px 16px', fontSize: 13.5, color: '#6B4A00' }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>Ya hay un corte del {fmtFecha(nuevaFecha).slice(0, 5)} cargado</div>
              <div style={{ marginBottom: 12 }}>Si seguís, estos números lo reemplazan. Si te equivocás, se vuelve atrás con “Deshacer la última carga” en Cómo vamos.</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => handleGuardar(true)} disabled={!puedeGuardarManual} className="btn-press" style={{ ...btnPri, background: C.warnText, opacity: puedeGuardarManual ? 1 : 0.6 }}>
                  {guardando ? 'Reemplazando…' : 'Reemplazar el corte'}
                </button>
                <button onClick={() => setModoReemplazarSemana(false)} disabled={guardando} style={btnSec}>Cancelar</button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => handleGuardar(false)} disabled={!puedeGuardarManual} className="btn-press" style={{ ...btnPri, opacity: puedeGuardarManual ? 1 : 0.6 }}>
                {guardando ? 'Guardando…' : `Guardar el corte del ${fmtFecha(nuevaFecha).slice(0, 5)}`}
              </button>
              <button onClick={cerrar} style={btnSec}>Cancelar</button>
            </div>
          )}
          {errorGuardar && (
            <div role="alert" style={{ marginTop: 12, borderLeft: `4px solid ${C.crimson}`, background: '#FDF1F3', borderRadius: '0 8px 8px 0', padding: '10px 14px', fontSize: 13, color: '#8E0C22' }}>
              {errorGuardar}
            </div>
          )}
          {falloRelectura && (
            <div role="alert" style={{ marginTop: 12, borderLeft: `4px solid ${C.crimson}`, background: '#FDF1F3', borderRadius: '0 8px 8px 0', padding: '10px 14px', fontSize: 13, color: '#8E0C22', lineHeight: 1.5 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>Atención: el corte del {fmtCorto(falloRelectura.fecha)} se guardó, pero la planilla no quedó igual a lo que se mandó</div>
              <div>No lo mandes a las sedes. Deshacé la carga (“Deshacer la última carga” en Cómo vamos) y volvé a cargarlo; si se repite, avisale a Martín.</div>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{falloRelectura.diferencias.map(x => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
