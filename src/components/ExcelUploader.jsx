import { useState, useRef, useMemo, useEffect } from 'react'
import { C, F } from '../lib/theme'
import { fmtCorto, hoyIso as hoyLocal, nombreCorto } from '../lib/formato'
import { cargarXLSX } from '../lib/xlsxLoader'
import { parseCorte, normCod } from '../lib/parserCorte'
import { obtenerObjetivos } from '../hooks/useSheets'
import { verificarCorte } from '../lib/verificarCorte'
import { detectarAnomalias } from '../lib/anomalias'
import { armarComprobante, guardarComprobante } from './ComprobanteCorte'
import CargaManual, { hayBorradorManual } from './CargaManual'

// El lector del Excel vive en lib/parserCorte.js (función pura, con pruebas
// en scripts/probar-parser.mjs). Acepta el Excel recortado de siempre o el
// NACIONAL completo: se queda solo con las sedes registradas en la app.

// Invierte día y mes de una fecha ISO (yyyy-mm-dd) — usado para ofrecer la
// interpretación alternativa cuando la fecha del corte es ambigua.
function invertirDiaMes(fechaISO) {
  const [yyyy, mo, d] = fechaISO.split('-')
  return `${yyyy}-${d}-${mo}`
}

const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']

// Fecha ISO en palabras (ej. "3 de agosto de 2026") para que al elegir entre
// las dos interpretaciones ambiguas no haya que leer un ISO crudo y adivinar.
function fechaEnPalabras(fechaISO) {
  const [yyyy, mo, d] = fechaISO.split('-').map(Number)
  return `${d} de ${MESES[mo - 1]} de ${yyyy}`
}

function IconoPlanilla() {
  return (
    <span style={{ width: 40, height: 40, borderRadius: 10, background: C.celesteSoft, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.navy} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M10 3v18" />
      </svg>
    </span>
  )
}

// Aviso de la vista previa. `tono` define el color: bloquea (rojo), revisar
// (ámbar) o info (celeste). Siempre dice qué pasa si se sigue.
function AvisoCarga({ tono, titulo, children, chips }) {
  const t = {
    bloquea: { borde: C.crimson, fondo: '#FDF1F3', texto: '#8E0C22' },
    revisar: { borde: C.warn, fondo: '#FBF3E2', texto: '#6B4A00' },
    info:    { borde: C.celeste, fondo: C.celesteSoft, texto: C.navy },
  }[tono]
  return (
    <div role={tono === 'bloquea' ? 'alert' : undefined} style={{ borderLeft: `4px solid ${t.borde}`, background: t.fondo, borderRadius: '0 10px 10px 0', padding: '12px 16px', fontSize: 13.5, color: t.texto, lineHeight: 1.5 }}>
      <div style={{ fontWeight: 800, marginBottom: children ? 4 : 0 }}>{titulo}</div>
      {children}
      {chips?.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {(chips.length > MAX_CHIPS ? chips.slice(0, MAX_CHIPS - 1) : chips).map((c, i) => (
            <span key={i} style={{ fontSize: 12, background: '#fff', border: `1px solid ${t.borde}55`, color: t.texto, padding: '3px 9px', borderRadius: 20, fontWeight: 600 }}>{c}</span>
          ))}
          {chips.length > MAX_CHIPS && (
            <span style={{ fontSize: 12, color: t.texto, padding: '3px 4px', fontWeight: 700 }}>y {chips.length - MAX_CHIPS + 1} más</span>
          )}
        </div>
      )}
    </div>
  )
}

const MAX_CHIPS = 14

const btnPrimario = { height: 44, padding: '0 20px', borderRadius: 10, border: 'none', cursor: 'pointer', background: C.navy, color: '#fff', fontSize: 14.5, fontWeight: 800, fontFamily: F.body }
const btnSecundario = { height: 44, padding: '0 16px', borderRadius: 10, border: `1px solid ${C.rule}`, cursor: 'pointer', background: '#fff', color: C.ink, fontSize: 14, fontWeight: 600, fontFamily: F.body }

export default function ExcelUploader({ data, historial = [], onUpload, onGuardado, onComprobante, campanas, campanaActiva, sedesConocidas = [], abierto, onAbierto, onGuardarManual }) {
  const [dragging, setDragging] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  // null = automático: plegado si la campaña ya tiene cortes. Si el padre
  // pasa `abierto`/`onAbierto`, el botón para abrirlo vive afuera y plegado
  // no se muestra nada.
  const controlado = abierto !== undefined
  const [minLocal, setMinLocal] = useState(null)
  const minimized = controlado ? (abierto === null ? null : !abierto) : minLocal
  const setMinimized = (v) => controlado ? onAbierto(!v) : setMinLocal(v)
  const [preview, setPreview] = useState(null) // { sedes, meta, fileName }
  const [confirmando, setConfirmando] = useState(false)
  const [modoReemplazar, setModoReemplazar] = useState(false) // el servidor avisó que ya existe
  const [fechaElegida, setFechaElegida] = useState(null) // cuando era ambigua o no venía en el Excel
  const [confirmoAvisos, setConfirmoAvisos] = useState(false) // "revisé y quiero guardar igual"
  const [falloRelectura, setFalloRelectura] = useState(null) // la planilla guardó algo distinto a lo mandado
  const [rojosOk, setRojosOk] = useState(() => new Set()) // anomalías rojas confirmadas una por una
  const inputRef = useRef(null)
  const [manualSucio, setManualSucio] = useState(false) // hay números tipeados a mano sin guardar
  const [descartarManual, setDescartarManual] = useState(null) // null | { file? }: pedido que descartaría lo tipeado

  const camp = campanas?.find(c => c.id === campanaActiva)
  const tieneData = data.length > 0
  const fechaActual = data[0]?.fecha ? String(data[0].fecha).slice(0, 10) : null
  const fechasCargadas = useMemo(() => new Set(historial.map(r => String(r.fecha).slice(0, 10))), [historial])

  // Un borrador de carga a mano que quedó guardado (sesión vencida): se abre el panel para retomarlo
  useEffect(() => { if (hayBorradorManual() && onGuardarManual) setMinimized(false) }, []) // eslint-disable-line

  const isMinimized = minimized || (tieneData && minimized !== false)

  const handleFile = async (file) => {
    if (!file) return
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      setError('Ese archivo no es un Excel. Tiene que terminar en .xlsx o .xls.')
      return
    }
    setLoading(true)
    setError(null)
    setModoReemplazar(false)
    setFechaElegida(null)
    setConfirmoAvisos(false)
    setFalloRelectura(null)
    setRojosOk(new Set())
    // Los objetivos de la campaña, para avisar qué sedes entran sin objetivo
    // (null = no se pudieron leer)
    const pedidoObjetivos = obtenerObjetivos(campanaActiva)
      .then(objs => new Map(objs.map(o => [normCod(o.cod_sede), Number(o.objetivo) || 0])))
      .catch(() => null)
    try {
      const [buffer, XLSX] = await Promise.all([file.arrayBuffer(), cargarXLSX()])
      // Las sedes de la red son las registradas en la app: con eso el lector
      // separa lo propio del resto del país (si el Excel es el nacional).
      const codigosRed = sedesConocidas.map(s => String(s.cod_sede))
      const resultado = parseCorte(buffer, XLSX, { codigosRed })
      const { sedes, meta } = resultado
      // Doble lectura: las mismas celdas releídas por otro camino. Si no da
      // exactamente igual, el corte no se puede guardar.
      let verificacion
      try { verificacion = verificarCorte(buffer, XLSX, resultado, codigosRed) }
      catch (ev) { verificacion = { ok: false, problemas: ['La verificación falló: ' + ev.message] } }
      const objetivos = await pedidoObjetivos
      // Sin fecha en el Excel no se prellena con hoy: Cele la tiene que elegir
      setPreview({ sedes, meta, fileName: file.name, verificacion, objetivos })
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  // Todo lo que Cele necesita chequear antes de guardar, comparado contra el
  // último corte cargado
  const chequeo = useMemo(() => {
    if (!preview) return null
    // Códigos normalizados de los dos lados ("087" y 87 son la misma sede)
    const anterior = {}
    data.forEach(d => { anterior[normCod(d.cod_sede)] = d.total })
    // Nombre: el registrado en la app (el del Excel nacional viene con código
    // y provincia pegados, "87-JUNIN - BS AS")
    const nombreApp = new Map(sedesConocidas.map(s => [normCod(s.cod_sede), s.sede]))
    const filas = preview.sedes.map(s => {
      const cod = normCod(s.cod)
      const prev = anterior[cod]
      const conocida = nombreApp.has(cod)
      return { ...s, cod, sede: nombreApp.get(cod) || s.sede, prev, conocida, dif: prev !== undefined ? s.total - prev : null }
    })
    // Sedes que se van a guardar sin objetivo en la campaña: entran con 0 y 0%
    const sinObjetivo = preview.objetivos ? filas.filter(f => f.conocida && !(preview.objetivos.get(normCod(f.cod)) > 0)) : []
    const enArchivo = new Set(filas.map(f => f.cod))
    // Sedes del tablero que no vienen en el Excel: en este corte no tendrían dato
    const referencia = tieneData ? data.map(d => ({ cod: normCod(d.cod_sede), sede: d.sede })) : sedesConocidas.map(s => ({ cod: normCod(s.cod_sede), sede: s.sede }))
    const faltantes = referencia.filter(r => !enArchivo.has(r.cod))
    const bajaron = filas.filter(f => f.conocida && f.dif !== null && f.dif < 0)
    const validas = filas.filter(f => f.conocida)
    const totalNuevo = validas.reduce((a, f) => a + f.total, 0)
    const totalPrevMismas = validas.reduce((a, f) => a + (f.prev ?? 0), 0)
    const orden = (f) => (!f.conocida ? 0 : f.dif !== null && f.dif < 0 ? 1 : 2)
    filas.sort((a, b) => orden(a) - orden(b) || nombreCorto(a.sede).localeCompare(nombreCorto(b.sede)))
    return { filas, faltantes, bajaron, validas, sinObjetivo, totalNuevo, difTotal: tieneData ? totalNuevo - totalPrevMismas : null }
  }, [preview, data, sedesConocidas, tieneData])

  const fechaFinalEstado = preview ? (fechaElegida || (!preview.meta.fechaAmbigua ? preview.meta.fechaCorte : null)) : null
  const fechaFinal = fechaFinalEstado
  const yaExiste = !!fechaFinal && fechasCargadas.has(fechaFinal)
  const reemplaza = yaExiste || modoReemplazar

  // Semáforo: anomalías del Excel nuevo contra la historia de la campaña
  const anomaliasPara = (fecha) => (!preview || !chequeo) ? [] : detectarAnomalias({
    nuevas: chequeo.validas.map(f => ({ cod: f.cod, sede: f.sede, total: f.total })),
    historial, fecha, campana: camp, control: preview.verificacion?.controlTotales,
    columnasTotal: preview.meta.columnasTotal, vacias: preview.meta.celdasVacias,
    nombre: (x) => nombreCorto(x.sede),
  })

  // ── Reglas de guardado ───────────────────────────────────────────────────
  // Bloqueos: no hay forma de guardar (hay que corregir el Excel o la fecha).
  // Confirmaciones: situaciones que pueden ser legítimas pero casi siempre son
  // un error; se guarda solo si Cele lo confirma explícitamente.
  const reglas = (fecha) => {
    if (!preview || !chequeo) return { bloqueos: [], confirmar: [] }
    const m = preview.meta
    const bloqueos = []
    if (!preview.verificacion?.ok) bloqueos.push({ titulo: 'La doble lectura del Excel no coincide', detalle: preview.verificacion?.problemas || [] })
    if (m.filasInvalidas?.length) bloqueos.push({ titulo: `${m.filasInvalidas.length === 1 ? '1 sede tiene' : `${m.filasInvalidas.length} sedes tienen`} un valor que no es un número entero`, detalle: m.filasInvalidas.map(f => `${f.cod} · ${nombreCorto(f.sede)} · fila ${f.fila}: “${f.valor}”`) })
    if (fecha && fecha > hoyLocal()) bloqueos.push({ titulo: `La fecha del corte (${fechaEnPalabras(fecha)}) es posterior a hoy`, detalle: ['Revisá la fecha: un corte no puede ser del futuro.'] })
    if (!chequeo.validas.length) bloqueos.push({ titulo: 'No hay sedes para guardar', detalle: [] })
    const confirmar = []
    if (chequeo.faltantes.length) confirmar.push(`faltan ${chequeo.faltantes.length} ${chequeo.faltantes.length === 1 ? 'sede' : 'sedes'}`)
    const anterior = fecha && fechaActual && fecha < fechaActual
    // Las que ya están en rojo (pasó a 0, bajó fuerte) no se repiten como "bajaron"
    const enRojoR = new Set(anomaliasPara(fecha).filter(x => x.nivel === 'rojo').flatMap(x => x.cods || []))
    const bajaronR = chequeo.bajaron.filter(f => !enRojoR.has(String(parseInt(f.cod, 10))))
    if (bajaronR.length && !anterior) confirmar.push(`${bajaronR.length} ${bajaronR.length === 1 ? 'sede bajó' : 'sedes bajaron'}`)
    if (anterior && !fechasCargadas.has(fecha)) confirmar.push('es un corte anterior al último')
    // Reemplazar un corte ya cargado nunca va con un solo clic
    if (fecha && fechasCargadas.has(fecha)) confirmar.push(`ya hay un corte del ${fmtCorto(fecha)}: se reemplaza`)
    if (chequeo.sinObjetivo.length) confirmar.push(`${chequeo.sinObjetivo.length} sin objetivo`)
    if (m.otraColumnaTotal) confirmar.push('hay otra columna de total')
    if (!preview.objetivos) confirmar.push('no se pudieron leer los objetivos')
    const anomalias = anomaliasPara(fecha)
    anomalias.filter(a => a.nivel === 'ambar').forEach(a => confirmar.push(a.titulo.charAt(0).toLowerCase() + a.titulo.slice(1)))
    // Las rojas no van en la casilla general: cada una se confirma por separado
    const rojosPendientes = anomalias.filter(a => a.nivel === 'rojo' && !rojosOk.has(a.id))
    return { bloqueos, confirmar, anomalias, rojosPendientes }
  }

  const confirmarCarga = async (fechaOverride) => {
    const fechaFinal = fechaOverride || fechaFinalEstado
    if (!preview || !fechaFinal) return
    const { bloqueos, confirmar, rojosPendientes } = reglas(fechaFinal)
    if (bloqueos.length || rojosPendientes.length || (confirmar.length && !confirmoAvisos)) return
    setConfirmando(true)
    setError(null)
    try {
      const reemplazar = reemplaza || fechasCargadas.has(fechaFinal)
      const res = await onUpload(preview.sedes, preview.fileName, reemplazar, fechaFinal)
      // Comprobante: Excel → planilla releída, sede por sede
      const comp = armarComprobante({
        fecha: fechaFinal, archivo: preview.fileName, campana: camp?.nombre,
        verificacionExcel: preview.verificacion, filas: chequeo.validas,
        objetivosApp: preview.objetivos, releida: res?.verificacion,
      })
      guardarComprobante(comp)
      onComprobante?.(comp)
      if (res?.verificacion && !res.verificacion.ok) {
        // Se guardó, pero lo que quedó en la planilla no es lo que se mandó
        setFalloRelectura({ fecha: fechaFinal, diferencias: res.verificacion.diferencias })
        setConfirmando(false)
        return
      }
      onGuardado?.(`Corte del ${fmtCorto(fechaFinal)} ${reemplazar ? 'reemplazado' : 'guardado'} y verificado contra la planilla: ${chequeo.validas.length} sedes, ${chequeo.totalNuevo} inscriptos.`)
      setPreview(null)
      setModoReemplazar(false)
      setMinimized(true)
    } catch (e) {
      if (e.message && e.message.includes('Ya existe')) {
        setModoReemplazar(true)
        setError(null)
      } else {
        setError(e.message)
      }
    }
    setConfirmando(false)
  }

  // Con la carga a mano a medio hacer, soltar/elegir un Excel o cancelar la descartaría: se pregunta antes
  const pedirArchivo = (file) => {
    if (!file) return
    if (manualSucio) { setDescartarManual({ file }); if (inputRef.current) inputRef.current.value = ''; return }
    handleFile(file)
  }
  const pedirCancelar = () => { if (manualSucio) setDescartarManual({}); else setMinimized(true) }
  const seguirManual = () => setDescartarManual(null)
  const descartarYSeguir = () => {
    const d = descartarManual
    setDescartarManual(null); setManualSucio(false)
    if (d?.file) handleFile(d.file); else setMinimized(true)
  }
  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    pedirArchivo(e.dataTransfer.files[0])
  }

  const cancelarPreview = () => { setRojosOk(new Set()); setPreview(null); setModoReemplazar(false); setError(null); setFalloRelectura(null); setConfirmoAvisos(false); if (inputRef.current) inputRef.current.value = '' }

  const marco = { background: '#fff', border: `1px solid ${C.rule}`, borderRadius: 14, overflow: 'hidden', marginBottom: 18, fontFamily: F.body }

  // ── Vista previa: todo lo que hay que mirar antes de guardar ─────────────
  if (preview && chequeo) {
    const m = preview.meta
    const ambiguaSinElegir = m.fechaCorte && m.fechaAmbigua && !fechaElegida
    const { bloqueos, confirmar, anomalias, rojosPendientes } = reglas(fechaFinal)
    const puedeGuardar = !!fechaFinal && !bloqueos.length && !rojosPendientes.length && (!confirmar.length || confirmoAvisos) && !confirmando && !falloRelectura
    const rojas = anomalias.filter(a => a.nivel === 'rojo')
    const ambar = anomalias.filter(a => a.nivel === 'ambar')
    const enRojo = new Set(rojas.flatMap(a => a.cods || []))
    const bajaronAmbar = chequeo.bajaron.filter(f => !enRojo.has(String(parseInt(f.cod, 10))))
    // El contador ámbar cuenta TODOS los avisos ámbar de la pantalla, no solo los del semáforo
    const ambarTotal = ambar.length + [
      !m.fechaCorte, reemplaza, chequeo.faltantes.length > 0, !m.esNacional && m.sinMatch?.length > 0,
      !!m.otraColumnaTotal, chequeo.sinObjetivo.length > 0, !preview.objetivos, bajaronAmbar.length > 0,
    ].filter(Boolean).length
    const ctl = preview.verificacion?.controlTotales
    const anteriorAlUltimo = fechaFinal && fechaActual && fechaFinal < fechaActual

    return (
      <section aria-label="Revisar el Excel antes de guardarlo" className="animate-fadeUp" style={marco}>
        <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${C.ruleSoft}` }}>
          <IconoPlanilla />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, fontStretch: '105%' }}>Revisá el corte antes de guardarlo</div>
            <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {preview.fileName}{preview.meta.esNacional ? ` · Excel nacional: se tomaron las ${chequeo.validas.length} sedes de tu zona` : ''}
            </div>
          </div>
          <button onClick={cancelarPreview} disabled={confirmando} style={{ ...btnSecundario, height: 38 }}>Cancelar</button>
        </div>

        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Los tres datos que definen el corte */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div style={{ borderLeft: `4px solid ${fechaFinal ? C.navy : C.crimson}`, padding: '2px 0 2px 12px' }}>
              <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600 }}>Fecha del corte</div>
              {fechaFinal
                ? <div style={{ fontSize: 19, fontWeight: 800, color: C.ink, marginTop: 3 }}>{fechaEnPalabras(fechaFinal)}</div>
                : <div style={{ fontSize: 15, fontWeight: 800, color: C.crimson, marginTop: 3 }}>Elegila abajo</div>}
            </div>
            <div style={{ borderLeft: `4px solid ${chequeo.faltantes.length ? C.warn : C.ok}`, padding: '2px 0 2px 12px' }}>
              <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600 }}>Sedes</div>
              <div style={{ fontSize: 19, fontWeight: 800, color: C.ink, marginTop: 3 }}>
                {chequeo.validas.length}{tieneData ? <span style={{ color: C.inkSoft, fontWeight: 600 }}> de {data.length}</span> : ''}
              </div>
            </div>
            <div style={{ borderLeft: `4px solid ${C.navy}`, padding: '2px 0 2px 12px' }}>
              <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600 }}>Inscriptos</div>
              <div style={{ fontSize: 19, fontWeight: 800, color: C.ink, marginTop: 3 }}>
                {chequeo.totalNuevo}
                {chequeo.difTotal !== null && (
                  <span style={{ fontSize: 13.5, fontWeight: 700, marginLeft: 8, color: chequeo.difTotal > 0 ? C.ok : chequeo.difTotal < 0 ? C.crimson : C.inkSoft }}>
                    {chequeo.difTotal > 0 ? '+' : ''}{chequeo.difTotal} vs {fmtCorto(fechaActual)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Lo que se leyó, para que se pueda controlar contra el Excel */}
          <div style={{ fontSize: 12.5, color: C.inkSoft, lineHeight: 1.5 }}>
            Leído de la hoja “{m.hoja}”, columna <strong style={{ fontFamily: F.mono, color: C.ink }}>{m.letraColumna}</strong> ({m.columnaTotal}), títulos en la fila {m.filaTitulos}.
            {preview.verificacion?.ok && <> <span style={{ color: C.ok, fontWeight: 700 }}>Doble lectura OK</span>: {preview.verificacion.sedes} sedes y {preview.verificacion.total} inscriptos coinciden por los dos caminos.</>}
            {ctl?.estado === 'ok' && <> <span style={{ color: C.ok, fontWeight: 700 }}>Control contra el Excel OK</span>: la fila TOTALES (fila {ctl.fila}) dice {ctl.excel.toLocaleString('es-AR')} y la suma de todas sus sedes da lo mismo.</>}
          </div>

          {/* Semáforo: lo que hay que mirar sí o sí, arriba de todo */}
          {fechaFinal && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} aria-label="Semáforo de la carga">
              {[[rojas.length, C.crimson, '#FDF1F3', '#8E0C22', 'para mirar sí o sí'], [ambarTotal, C.warn, '#FBF3E2', '#6B4A00', 'para revisar'], [null, C.ok, '#E9F6F0', '#0B5E41', 'todo lo demás, normal']].map(([n, borde, fondo, texto, rot]) => (
                <span key={rot} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', borderRadius: 20, background: fondo, color: texto, fontSize: 13, fontWeight: 700, border: `1px solid ${borde}44` }}>
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: borde }} />
                  {n === null ? '' : `${n} `}{rot}
                </span>
              ))}
            </div>
          )}
          {rojas.map(a => (
            <AvisoCarga key={a.id} tono="bloquea" titulo={a.titulo} chips={a.items}>
              {a.detalle}
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontWeight: 700, cursor: 'pointer' }}>
                <input type="checkbox" checked={rojosOk.has(a.id)} style={{ width: 20, height: 20 }}
                  onChange={e => setRojosOk(prev => { const n = new Set(prev); e.target.checked ? n.add(a.id) : n.delete(a.id); return n })} />
                Lo revisé en el Excel y está bien
              </label>
            </AvisoCarga>
          ))}
          {ambar.map(a => (
            <AvisoCarga key={a.id} tono="revisar" titulo={a.titulo} chips={a.items}>{a.detalle}</AvisoCarga>
          ))}

          {falloRelectura && (
            <AvisoCarga tono="bloquea" titulo={`Atención: el corte del ${fmtCorto(falloRelectura.fecha)} se guardó, pero la planilla no quedó igual a lo que se mandó`}
              chips={falloRelectura.diferencias}>
              No lo mandes a las sedes. Deshacé la carga (“Deshacer la última carga” en la línea de la semana) y volvé a subir el Excel; si se repite, avisale a Martín.
            </AvisoCarga>
          )}
          {bloqueos.map(b => (
            <AvisoCarga key={b.titulo} tono="bloquea" titulo={`No se puede guardar: ${b.titulo.charAt(0).toLowerCase()}${b.titulo.slice(1)}`} chips={b.detalle}>
              Corregí el Excel y volvé a subirlo.
            </AvisoCarga>
          ))}

          {/* Avisos, de lo que bloquea a lo informativo */}
          {ambiguaSinElegir && (
            <AvisoCarga tono="bloquea" titulo="¿Qué fecha es el corte?">
              El Excel dice “{m.columnaTotal}”, que se puede leer de dos formas. Tocá la correcta y el corte se guarda con esa fecha:
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                {[m.fechaCorte, invertirDiaMes(m.fechaCorte)].map(op => (
                  <button key={op} disabled={confirmando} onClick={() => { setFechaElegida(op); const r = reglas(op); if (!r.bloqueos.length && !r.rojosPendientes.length && (!r.confirmar.length || confirmoAvisos)) confirmarCarga(op) }} style={{ ...btnSecundario, height: 38, borderColor: C.crimson, color: '#8E0C22', fontWeight: 800 }}>
                    {reglas(op).bloqueos.length || reglas(op).rojosPendientes.length || (reglas(op).confirmar.length && !confirmoAvisos) ? `Es el ${fechaEnPalabras(op)}` : `Guardar como ${fechaEnPalabras(op)}`}
                  </button>
                ))}
              </div>
            </AvisoCarga>
          )}
          {!m.fechaCorte && (
            <AvisoCarga tono="revisar" titulo="El Excel no trae la fecha del corte">
              Elegí de qué fecha es:
              <input type="date" value={fechaElegida || ''} onChange={e => setFechaElegida(e.target.value)} aria-label="Fecha del corte"
                style={{ display: 'block', marginTop: 8, height: 38, padding: '0 10px', borderRadius: 8, border: `1px solid ${C.rule}`, fontFamily: F.body, fontSize: 14 }} />
            </AvisoCarga>
          )}
          {reemplaza && (
            <AvisoCarga tono="revisar" titulo={`Ya hay un corte del ${fmtCorto(fechaFinal)} cargado`}>
              Si seguís, este Excel lo reemplaza. Si te equivocás, se vuelve atrás con “Deshacer la última carga”.
            </AvisoCarga>
          )}
          {chequeo.faltantes.length > 0 && (
            <AvisoCarga tono="revisar" titulo={`${chequeo.faltantes.length === 1 ? 'Falta 1 sede' : `Faltan ${chequeo.faltantes.length} sedes`} en este Excel`}
              chips={chequeo.faltantes.map(f => nombreCorto(f.sede))}>
              {chequeo.faltantes.length === 1 ? 'No va a tener dato' : 'No van a tener dato'} en este corte y {chequeo.faltantes.length === 1 ? 'desaparece' : 'desaparecen'} del tablero hasta el próximo. ¿Es el Excel completo?
            </AvisoCarga>
          )}
          {/* Con el Excel nacional, lo que no es de la zona no se muestra: a
              Cele solo le importa lo que se tomó. Con el Excel recortado, en
              cambio, una fila sin match es casi seguro una sede propia con el
              código mal, y ahí sí se avisa. */}
          {!m.esNacional && m.sinMatch?.length > 0 && (
            <AvisoCarga tono="revisar"
              titulo={`${m.sinMatch.length === 1 ? '1 fila no corresponde' : `${m.sinMatch.length} filas no corresponden`} a ninguna sede registrada`}
              chips={m.sinMatch.map(s => `${s.cod} · ${nombreCorto(s.sede) || 'sin nombre'}${s.total ? ` (${s.total})` : ''}`)}>
              No se guardan. Si {m.sinMatch.length === 1 ? 'es una sede' : 'son sedes'} de tu red, sumala{m.sinMatch.length === 1 ? '' : 's'} primero en Sedes → Sedes y objetivos y volvé a subir el Excel.
            </AvisoCarga>
          )}
          {m.sumadas?.length > 0 && (
            <AvisoCarga tono="info" titulo={`El Excel viene desglosado: se sumaron las filas de ${m.sumadas.length} sedes`}>
              Cada sede aparece varias veces (por carrera o modalidad) y se toma la suma. Revisá en la tabla que los totales tengan sentido.
            </AvisoCarga>
          )}
          {m.otraColumnaTotal && (
            <AvisoCarga tono="revisar" titulo={`También hay una columna “${m.otraColumnaTotal}”: se tomó la del ${m.columnaTotal}`}>
              Si el corte es esa otra columna, corregí el Excel y volvé a subirlo.
            </AvisoCarga>
          )}
          {chequeo.sinObjetivo.length > 0 && (
            <AvisoCarga tono="revisar" titulo={`${chequeo.sinObjetivo.length === 1 ? '1 sede no tiene' : `${chequeo.sinObjetivo.length} sedes no tienen`} objetivo en ${camp?.nombre}: ${chequeo.sinObjetivo.length === 1 ? 'entra' : 'entran'} con objetivo 0 y 0%`}
              chips={chequeo.sinObjetivo.map(f => nombreCorto(f.sede))}>
              {chequeo.sinObjetivo.length === 1 ? 'No recibe' : 'No reciben'} el mail hasta que le cargues el objetivo en Sedes → Sedes y objetivos.
            </AvisoCarga>
          )}
          {!preview.objetivos && (
            <AvisoCarga tono="revisar" titulo={`No se pudieron leer los objetivos de ${camp?.nombre}`}>
              No se puede avisar si alguna sede entra sin objetivo: revisalo en Sedes → Sedes y objetivos.
            </AvisoCarga>
          )}
          {bajaronAmbar.length > 0 && (
            <AvisoCarga tono="revisar" titulo={`${bajaronAmbar.length === 1 ? '1 sede tiene' : `${bajaronAmbar.length} sedes tienen`} menos inscriptos que en el corte del ${fmtCorto(fechaActual)}`}
              chips={bajaronAmbar.map(f => `${nombreCorto(f.sede)} ${f.prev} → ${f.total}`)}>
              {anteriorAlUltimo ? 'Es normal si estás cargando un corte anterior al último.' : 'Los inscriptos se acumulan, así que suele ser un error del Excel. Revisalo antes de guardar.'}
            </AvisoCarga>
          )}
          {!m.detectadoPorFecha && m.fechaCorte === null && !m.columnasTotal && (
            <AvisoCarga tono="info" titulo={`Se toman los totales de la columna “${m.columnaTotal}”`}>Verificá que sea la columna correcta.</AvisoCarga>
          )}

          {/* Todas las filas: primero las que conviene mirar */}
          <div style={{ border: `1px solid ${C.rule}`, borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ maxHeight: 300, overflowY: 'auto', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                <thead>
                  <tr>
                    {['Sede', tieneData ? `Corte ${fmtCorto(fechaActual)}` : null, 'Este Excel', tieneData ? 'Diferencia' : null].filter(Boolean).map((h, i) => (
                      <th key={h} style={{ position: 'sticky', top: 0, background: '#FAFBFD', padding: '9px 14px', textAlign: i === 0 ? 'left' : 'right', fontSize: 12, fontWeight: 600, color: C.inkSoft, borderBottom: `1px solid ${C.rule}` }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chequeo.filas.map(f => (
                    <tr key={f.cod} style={{ borderTop: `1px solid ${C.ruleSoft}`, background: !f.conocida ? '#FDF1F3' : f.dif !== null && f.dif < 0 ? '#FBF3E2' : 'transparent' }}>
                      <td style={{ padding: '8px 14px' }}>
                        <span style={{ fontWeight: 600, color: C.ink }}>{nombreCorto(f.sede) || f.cod}</span>
                        {/* Código y fila del Excel abajo del nombre: con la fila, Cele
                            controla cada número contra el Excel sin filtrar nada */}
                        <span title="Código de sede y fila del Excel de donde sale el número" style={{ display: 'block', fontFamily: F.mono, fontSize: 11, color: C.inkSoft, marginTop: 1 }}>
                          {f.cod}{f.filas?.length > 0 ? ` · fila ${f.filas.join('+')}` : ''}
                        </span>
                        {!f.conocida && <span style={{ fontSize: 11.5, color: '#8E0C22', fontWeight: 700, marginLeft: 8 }}>no se guarda</span>}
                      </td>
                      {tieneData && <td style={{ padding: '8px 14px', textAlign: 'right', fontFamily: F.mono, color: C.inkSoft }}>{f.prev ?? '—'}</td>}
                      <td style={{ padding: '8px 14px', textAlign: 'right', fontFamily: F.mono, fontWeight: 700, color: C.ink }}>{f.total}</td>
                      {tieneData && (
                        <td style={{ padding: '8px 14px', textAlign: 'right', fontFamily: F.mono, fontWeight: 700, color: f.dif > 0 ? C.ok : f.dif < 0 ? C.crimson : C.inkSoft }}>
                          {f.dif === null ? '—' : f.dif > 0 ? `+${f.dif}` : f.dif === 0 ? '=' : f.dif}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {error && <AvisoCarga tono="bloquea" titulo="No se pudo guardar">{error}</AvisoCarga>}

          {confirmar.length > 0 && !bloqueos.length && !falloRelectura && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: C.ink, background: '#FBF3E2', border: `1px solid ${C.warn}55`, borderRadius: 10, padding: '12px 14px', cursor: 'pointer' }}>
              <input type="checkbox" checked={confirmoAvisos} onChange={e => setConfirmoAvisos(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }} />
              <span>Revisé los avisos de arriba ({confirmar.join(', ')}) y el Excel está bien: quiero guardar igual.</span>
            </label>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={() => confirmarCarga()} disabled={!puedeGuardar} className="btn-press" style={{
              ...btnPrimario, background: reemplaza ? C.warnText : C.navy,
              opacity: puedeGuardar ? 1 : 0.45, cursor: puedeGuardar ? 'pointer' : 'not-allowed',
            }}>
              {confirmando ? 'Guardando y verificando…'
                : falloRelectura ? 'Guardado con diferencias'
                : bloqueos.length ? 'No se puede guardar'
                : !fechaFinal ? 'Elegí la fecha para guardar'
                : rojosPendientes.length ? (rojosPendientes.length === 1 ? 'Confirmá el aviso en rojo' : `Confirmá los ${rojosPendientes.length} avisos en rojo`)
                : confirmar.length && !confirmoAvisos ? 'Confirmá los avisos para guardar'
                : reemplaza ? `Reemplazar el corte del ${fmtCorto(fechaFinal)}`
                : `Guardar el corte del ${fmtCorto(fechaFinal)}`}
            </button>
            <button onClick={cancelarPreview} disabled={confirmando} style={btnSecundario}>Cancelar</button>
            {chequeo.validas.length > 0 && fechaFinal && (
              <span style={{ fontSize: 13, color: C.inkSoft }}>Se guardan {chequeo.validas.length} sedes en {camp?.nombre}.</span>
            )}
          </div>
        </div>
      </section>
    )
  }

  // Plegado: con el padre controlando, el botón vive en la línea de la semana
  if (isMinimized && controlado) return null
  if (isMinimized) {
    return (
      <div style={{ ...marco, padding: '12px 14px 12px 18px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <IconoPlanilla />
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.ink }}>Carga semanal</div>
          <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 2 }}>
            Último corte cargado: <strong style={{ color: C.ink }}>{fmtCorto(fechaActual) || '—'}</strong> · {data.length} sedes
          </div>
        </div>
        <button onClick={() => { if (inputRef.current) inputRef.current.value = ''; setMinimized(false) }} className="btn-press" style={{ ...btnPrimario, height: 38 }}>
          Cargar Excel del corte
        </button>
      </div>
    )
  }

  // Abierto: zona para soltar el archivo
  return (
    <section aria-label="Cargar el Excel del corte" className="animate-fadeUp" style={marco}>
      <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: `1px solid ${C.ruleSoft}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <IconoPlanilla />
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.ink, fontStretch: '105%' }}>Cargar el Excel del corte</div>
            <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 2 }}>
              {camp ? camp.nombre : 'Elegí la campaña primero'} · antes de guardar vas a ver una revisión completa
            </div>
          </div>
        </div>
        {tieneData && (
          <button onClick={pedirCancelar} style={{ ...btnSecundario, height: 38 }}>Cancelar</button>
        )}
      </div>

      {descartarManual && (
        <div role="alertdialog" aria-label="Descartar lo cargado a mano" style={{
          margin: '12px 16px 0', padding: '12px 14px', borderLeft: `4px solid ${C.warn}`, background: C.warnSoft, borderRadius: '0 8px 8px 0',
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        }}>
          <span style={{ flex: '1 1 260px', fontSize: 14, color: C.warnInk, lineHeight: 1.45 }}>
            <b>Tenés números cargados a mano sin guardar.</b> {descartarManual.file ? 'Si seguís con el Excel' : 'Si cancelás'}, se pierden.
          </span>
          <button onClick={seguirManual} autoFocus style={{ ...btnSecundario, height: 44 }}>Seguir con la carga a mano</button>
          <button onClick={descartarYSeguir} style={{ ...btnSecundario, height: 44, color: C.crimson, borderColor: C.crimson }}>
            {descartarManual.file ? 'Descartar y usar el Excel' : 'Descartar y cancelar'}
          </button>
        </div>
      )}

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
        role="button" tabIndex={0} aria-label="Elegir el Excel del corte"
        style={{
          margin: 16, border: `2px dashed ${dragging ? C.navy : loading ? C.celeste : '#C9D0DC'}`,
          borderRadius: 12, padding: '34px 20px', textAlign: 'center',
          cursor: loading ? 'wait' : 'pointer', background: dragging ? C.celesteSoft : '#F6F8FB', transition: 'all 0.2s',
        }}
      >
        <input ref={inputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={e => pedirArchivo(e.target.files[0])} />
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={dragging ? C.navy : C.inkSoft} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
            style={{ animation: loading ? 'pulse-ring 1s ease infinite' : 'none' }} aria-hidden="true">
            <path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
          </svg>
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.ink, marginBottom: 4 }}>
          {loading ? 'Leyendo el Excel…' : dragging ? 'Soltalo acá' : 'Arrastrá el Excel acá o tocá para elegirlo'}
        </div>
        <div style={{ fontSize: 12.5, color: C.inkSoft }}>
          Sirve el Excel nacional tal como llega, con todas las sedes del país: la app se queda sola con las de tu zona. La fecha y la columna de totales se detectan solas.
        </div>
      </div>

      {error && (
        <div style={{ margin: '0 16px 16px' }}>
          <AvisoCarga tono="bloquea" titulo="No se pudo leer el Excel">{error}</AvisoCarga>
        </div>
      )}

      {onGuardarManual && (
        <CargaManual data={data} campanaActiva={campanaActiva} guardarSemana={onGuardarManual} onSucio={setManualSucio}
          onGuardado={(txt) => { onGuardado?.(txt); setMinimized(true) }} />
      )}
    </section>
  )
}
