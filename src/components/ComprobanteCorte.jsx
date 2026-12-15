import { useEffect, useMemo, useRef, useState } from 'react'
import ModalShell from './ModalShell'
import { C, F } from '../lib/theme'
import { nombreCorto } from '../lib/formato'
import { useCountUp } from '../hooks/useCountUp'
import { useIsMobile } from '../hooks/useIsMobile'

// ════════════════════════════════════════════════════════════════════════
// Comprobante del corte
// ════════════════════════════════════════════════════════════════════════
// Se abre solo después de guardar un Excel. Muestra, sede por sede, el número
// que salió del Excel y el que quedó en la planilla RELEÍDA después de grabar,
// y lo tilda en verde si coinciden.
//
// Importante: la animación no "simula" un control. Todos los resultados ya
// están calculados antes de empezar (doble lectura del Excel, fila TOTALES,
// relectura de la planilla, objetivos); la animación solo los muestra de a
// uno para que se puedan seguir con la vista. Si una sede no coincide, la
// animación se frena ahí, en rojo.
//
// El último comprobante queda guardado en este navegador para volver a verlo
// desde la línea de la semana.

const CLAVE = 'comovamos_ultimo_comprobante'

export function guardarComprobante(comp) {
  try { localStorage.setItem(CLAVE, JSON.stringify(comp)) } catch { /* sin almacenamiento: no pasa nada */ }
}
export function leerUltimoComprobante() {
  try { const s = localStorage.getItem(CLAVE); return s ? JSON.parse(s) : null } catch { return null }
}

// Arma el comprobante con lo que se mandó y lo que devolvió la relectura
export function armarComprobante({ fecha, archivo, campana, verificacionExcel, filas, objetivosApp, releida }) {
  const porSedeGuardado = releida?.porSede || {}
  const filasComp = filas.map(f => {
    const g = porSedeGuardado[f.cod]
    const objApp = objetivosApp ? (objetivosApp.get(f.cod) ?? 0) : null
    return {
      cod: f.cod, sede: f.sede,
      excel: f.total,
      guardado: g ? g.total : null,
      objApp, objGuardado: g ? g.objetivo : null,
      filaExcel: verificacionExcel?.filasPorSede?.[f.cod] || f.filas || [],
    }
  })
  return {
    fecha, archivo, campana,
    hoja: verificacionExcel?.hoja, columna: verificacionExcel?.columna,
    hora: new Date().toISOString(),
    dobleLecturaOk: !!verificacionExcel?.ok,
    controlTotales: verificacionExcel?.controlTotales || null,
    releidaOk: !!releida?.ok,
    releidaError: releida?.porSede ? null : (releida?.diferencias?.[0] || 'No se pudo releer la planilla'),
    filas: filasComp,
  }
}

const filaOk = (f) => f.guardado === f.excel && (f.objApp === null || f.objGuardado === f.objApp)
const fmtN = (n) => (n ?? '—').toLocaleString('es-AR')
const FECHA_LARGA = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  return `${d} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1]} de ${y}`
}

function Tilde({ ok, visible, size = 22 }) {
  const col = ok ? C.ok : C.crimson
  return (
    <span aria-hidden="true" style={{ width: size, height: size, flexShrink: 0, display: 'grid', placeItems: 'center' }}>
      {visible ? (
        <svg width={size} height={size} viewBox="0 0 24 24" className="tilde-pop">
          <circle cx="12" cy="12" r="11" fill={ok ? '#E3F4EC' : '#FDE8EC'} stroke={col} strokeWidth="1.5" />
          {ok
            ? <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke={col} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="tilde-trazo" />
            : <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke={col} strokeWidth="2.4" strokeLinecap="round" className="tilde-trazo" />}
        </svg>
      ) : (
        <span style={{ width: size - 8, height: size - 8, borderRadius: '50%', border: `1.5px dashed ${C.rule}` }} />
      )}
    </span>
  )
}

function Numero({ valor, activo, color = C.ink, peso = 700 }) {
  const v = useCountUp(activo && typeof valor === 'number' ? valor : 0, 420)
  return <span style={{ fontFamily: F.mono, fontWeight: peso, color, fontVariantNumeric: 'tabular-nums' }}>{activo ? (typeof valor === 'number' ? fmtN(v) : '—') : '···'}</span>
}

function FilaSede({ f, estado, refFila, cols, chico }) {
  // estado: 'espera' | 'verificando' | 'listo'
  const ok = filaOk(f)
  const listo = estado === 'listo'
  return (
    <div ref={refFila} role="row" style={{
      display: 'grid', gridTemplateColumns: cols, alignItems: 'center', gap: chico ? 6 : 10,
      padding: '7px 14px', borderTop: `1px solid ${C.ruleSoft}`,
      background: listo && !ok ? '#FDF1F3' : estado === 'verificando' ? C.celesteSoft : 'transparent',
      opacity: estado === 'espera' ? 0.45 : 1, transition: 'background .25s ease, opacity .25s ease',
    }}>
      <Tilde ok={ok} visible={listo} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 650, color: C.ink, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nombreCorto(f.sede) || f.cod}</div>
        <div style={{ fontFamily: F.mono, fontSize: 11, color: C.inkSoft }}>
          {chico ? '' : `${f.cod} · `}{f.filaExcel?.length ? `fila ${f.filaExcel.join('+')}${chico ? '' : ' del Excel'}` : (chico ? f.cod : '')}
          {listo && f.objApp !== null && (f.objGuardado === f.objApp
            ? ` · obj ${f.objApp} ✓`
            : <span style={{ color: '#8E0C22', fontWeight: 700 }}> · objetivo: app {f.objApp}, planilla {f.objGuardado ?? '—'}</span>)}
        </div>
      </div>
      <div style={{ textAlign: 'right', fontSize: 14 }}><Numero valor={f.excel} activo={estado !== 'espera'} /></div>
      <div aria-hidden="true" style={{ color: C.inkSoft, fontSize: 12, textAlign: 'center' }}>→</div>
      <div style={{ textAlign: 'right', fontSize: 14 }}><Numero valor={f.guardado} activo={listo} color={listo && f.guardado !== f.excel ? C.crimson : C.ink} peso={800} /></div>
    </div>
  )
}

function Chequeo({ ok, visible, children }) {
  return (
    <li style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, color: visible ? C.ink : C.inkSoft, lineHeight: 1.45, opacity: visible ? 1 : 0.5, transition: 'opacity .25s' }}>
      <Tilde ok={ok} visible={visible} size={20} />
      <span>{children}</span>
    </li>
  )
}

export default function ComprobanteCorte({ comp, onClose, onIrEnvio, repeticion = false }) {
  const chico = useIsMobile()
  const cols = chico ? '22px minmax(0,1fr) 40px 10px 40px' : '26px minmax(0,1fr) 64px 14px 64px'
  const reducido = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const filas = comp.filas
  const nFilas = filas.length
  const primeraMala = filas.findIndex(f => !filaOk(f))
  const ct = comp.controlTotales
  const totalesOk = !ct || ct.estado !== 'difiere'
  const chequeos = useMemo(() => [
    { ok: comp.dobleLecturaOk, texto: <>Doble lectura del Excel: las mismas celdas leídas por dos caminos distintos dan lo mismo{comp.hoja ? <> (hoja “{comp.hoja}”, columna <b style={{ fontFamily: F.mono }}>{comp.columna}</b>)</> : ''}.</> },
    ct && ct.estado === 'ok'
      ? { ok: true, texto: <>Control contra el propio Excel: la fila TOTALES (fila {ct.fila}) dice <b>{fmtN(ct.excel)}</b> y la suma de todas sus sedes da <b>{fmtN(ct.filas)}</b>. No se salteó ni se duplicó ninguna fila.</> }
      : ct && ct.estado === 'difiere'
        ? { ok: false, texto: <>La fila TOTALES del Excel (fila {ct.fila}) dice {fmtN(ct.excel)} y sus sedes suman {fmtN(ct.filas)}. Lo confirmaste a mano antes de guardar.</> }
        : null,
    { ok: comp.releidaOk, texto: comp.releidaOk
      ? <>Planilla releída después de guardar: las {nFilas} sedes quedaron con el mismo número que el Excel.</>
      : <>{comp.releidaError || 'La planilla releída no coincide con lo que se mandó.'}</> },
    filas.some(f => f.objApp !== null)
      ? { ok: filas.every(f => f.objApp === null || f.objGuardado === f.objApp), texto: <>Objetivos: cada sede quedó con el objetivo cargado en la app (no el del Excel).</> }
      : null,
  ].filter(Boolean), [comp]) // eslint-disable-line react-hooks/exhaustive-deps
  const todoOk = filas.every(filaOk) && chequeos.every(c => c.ok) && totalesOk

  // Ritmo: ~2,5 s para todas las sedes, nunca menos de 45 ms por sede
  const paso = Math.max(45, Math.min(110, Math.round(2500 / Math.max(nFilas, 1))))
  const finFilas = primeraMala >= 0 ? primeraMala + 1 : nFilas
  const [i, setI] = useState(reducido || repeticion ? nFilas + chequeos.length + 1 : 0)
  const [frenado, setFrenado] = useState(false)
  const refs = useRef([])
  const refSello = useRef(null)
  const scroller = useRef(null)

  useEffect(() => {
    if (i >= nFilas + chequeos.length + 1 || frenado) return
    // Se frena en la primera sede que no coincide (después sigue con un clic)
    if (i === finFilas && primeraMala >= 0 && !frenado) { setFrenado(true); return }
    const t = setTimeout(() => setI(x => x + 1), i < nFilas ? paso : 380)
    return () => clearTimeout(t)
  }, [i, frenado]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = refs.current[Math.min(i, nFilas - 1)]
    if (el && scroller.current && i < nFilas) {
      const box = scroller.current
      // La lista es position:relative: offsetTop ya es relativo a ella
      const top = el.offsetTop
      box.scrollTop = Math.max(0, top - box.clientHeight / 2)
    }
  }, [i, nFilas])

  // Al terminar, el sello queda a la vista aunque el modal tenga scroll
  const terminadoYa = i >= nFilas + chequeos.length + 1
  useEffect(() => {
    if (terminadoYa && refSello.current) refSello.current.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'nearest' })
  }, [terminadoYa]) // eslint-disable-line react-hooks/exhaustive-deps

  const verificadas = Math.min(i, nFilas)
  const totalExcel = filas.reduce((a, f) => a + f.excel, 0)
  const totalGuard = filas.reduce((a, f) => a + (f.guardado || 0), 0)
  const terminado = i >= nFilas + chequeos.length + 1
  const okHasta = filas.slice(0, verificadas).filter(filaOk).length
  const totExcelAnim = useCountUp(i > 0 ? totalExcel : 0, Math.min(2600, nFilas * paso))
  const totGuardAnim = useCountUp(i >= nFilas ? totalGuard : 0, 600)
  const hora = new Date(comp.hora).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

  return (
    <ModalShell title={`Comprobante del corte · ${FECHA_LARGA(comp.fecha)}`} sub={`${comp.archivo || 'Excel'} · ${comp.campana || ''} · guardado a las ${hora}`} maxWidth={620} onClose={onClose}>
      <div style={{ overflowY: 'auto', fontFamily: F.body }}>
        {/* Las dos cifras grandes: lo que dice el Excel y lo que quedó guardado */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12, padding: '18px 22px 14px' }}>
          <div>
            <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600 }}>En el Excel</div>
            <div style={{ fontSize: 32, fontWeight: 800, fontStretch: '125%', color: C.ink, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{fmtN(totExcelAnim)}</div>
            <div style={{ fontSize: 12, color: C.inkSoft }}>inscriptos · {nFilas} sedes</div>
          </div>
          <div aria-hidden="true" style={{ fontSize: 22, color: terminado ? (todoOk ? C.ok : C.crimson) : C.rule, fontWeight: 800, transition: 'color .3s' }}>{terminado ? (todoOk ? '=' : '≠') : '→'}</div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600 }}>En la planilla (releída)</div>
            <div style={{ fontSize: 32, fontWeight: 800, fontStretch: '125%', color: i >= nFilas ? (totalGuard === totalExcel ? C.ok : C.crimson) : C.rule, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1, transition: 'color .3s' }}>{i >= nFilas ? fmtN(totGuardAnim) : '···'}</div>
            <div style={{ fontSize: 12, color: C.inkSoft }}>{verificadas < nFilas ? `verificando ${verificadas} de ${nFilas}…` : `${okHasta} de ${nFilas} sedes coinciden`}</div>
          </div>
        </div>
        <div aria-hidden="true" style={{ height: 4, background: C.ruleSoft, margin: '0 22px', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${(verificadas / Math.max(nFilas, 1)) * 100}%`, background: primeraMala >= 0 && verificadas > primeraMala ? C.crimson : C.ok, transition: `width ${paso}ms linear` }} />
        </div>

        {/* Sede por sede */}
        <div style={{ margin: '14px 22px 0', border: `1px solid ${C.rule}`, borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: cols, gap: chico ? 6 : 10, padding: '8px 14px', background: '#FAFBFD', fontSize: 11.5, fontWeight: 600, color: C.inkSoft }}>
            <span /><span>{chico ? 'Sede' : 'Sede · fila del Excel'}</span><span style={{ textAlign: 'right' }}>Excel</span><span /><span style={{ textAlign: 'right' }}>Planilla</span>
          </div>
          <div ref={scroller} role="table" aria-label="Sedes verificadas" style={{ maxHeight: 250, overflowY: 'auto', position: 'relative' }}>
            {filas.map((f, k) => (
              <FilaSede key={f.cod} f={f} cols={cols} chico={chico} refFila={el => { refs.current[k] = el }}
                estado={k < verificadas ? 'listo' : k === verificadas && !terminado ? 'verificando' : 'espera'} />
            ))}
          </div>
        </div>

        {frenado && i === finFilas && (
          <div role="alert" style={{ margin: '12px 22px 0', borderLeft: `4px solid ${C.crimson}`, background: '#FDF1F3', padding: '10px 14px', borderRadius: '0 10px 10px 0', fontSize: 13.5, color: '#8E0C22' }}>
            <b>{nombreCorto(filas[primeraMala].sede)}</b> no quedó igual que en el Excel. No mandes los mails todavía.
            <button onClick={() => { setFrenado(false); setI(x => x + 1) }} style={{ marginLeft: 10, height: 30, padding: '0 12px', borderRadius: 8, border: `1px solid ${C.crimson}`, background: '#fff', color: '#8E0C22', fontWeight: 700, cursor: 'pointer', fontFamily: F.body }}>Seguir revisando</button>
          </div>
        )}

        {/* Los controles, uno por uno */}
        <ul style={{ listStyle: 'none', margin: 0, padding: '16px 22px 4px', display: 'flex', flexDirection: 'column', gap: 9 }}>
          {chequeos.map((c, k) => <Chequeo key={k} ok={c.ok} visible={i > nFilas + k}>{c.texto}</Chequeo>)}
        </ul>

        {/* Sello final */}
        <div ref={refSello} aria-live="polite" style={{ padding: '14px 22px 20px', minHeight: 92, scrollMarginBottom: 80 }}>
          {terminado && (
            <div className="sello-in" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: 12, background: todoOk ? '#E9F6F0' : '#FDF1F3', border: `1.5px solid ${todoOk ? C.ok : C.crimson}` }}>
              <Tilde ok={todoOk} visible size={40} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 16, color: todoOk ? '#0B5E41' : '#8E0C22', fontStretch: '108%' }}>
                  {todoOk ? 'Todo coincide. Los datos son exactamente los del Excel.' : 'Hay diferencias: no mandes los mails todavía.'}
                </div>
                <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 2 }}>
                  {todoOk ? 'Podés mandar los mails sin controlar a mano.' : 'Deshacé la carga desde la línea de la semana y volvé a subir el Excel. Si se repite, avisale a Martín.'}
                </div>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', padding: '0 22px 20px', flexWrap: 'wrap' }}>
          {terminado && !reducido && <button onClick={() => { setFrenado(false); setI(0) }} style={btn(false)}>Ver de nuevo</button>}
          {!terminado && <button onClick={() => { setFrenado(false); setI(nFilas + chequeos.length + 1) }} style={btn(false)}>Saltear animación</button>}
          {terminado && todoOk && onIrEnvio && <button onClick={() => { onClose(); onIrEnvio() }} style={btn(true)}>Ir a mandar los mails</button>}
          <button onClick={onClose} style={btn(!(terminado && todoOk && onIrEnvio))}>Listo</button>
        </div>
      </div>
    </ModalShell>
  )
}

const btn = (primario) => ({
  height: 44, padding: '0 18px', borderRadius: 10, cursor: 'pointer', fontFamily: F.body, fontSize: 14.5, fontWeight: primario ? 800 : 600,
  border: primario ? 'none' : `1px solid ${C.rule}`, background: primario ? C.navy : '#fff', color: primario ? '#fff' : C.ink,
})
