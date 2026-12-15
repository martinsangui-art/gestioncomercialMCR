import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { C, F, panel, rotulo, cifra } from '../lib/theme'
import { hoyIso, fmtFecha } from '../lib/formato'
import { useIsMobile } from '../hooks/useIsMobile'
import { obtenerBitacora, redactarInforme, obtenerNotasTodas, agregarBitacora, obtenerEstadoInforme, cerrarInformeNube, reabrirInformeNube } from '../hooks/useSheets'
import {
  semanaDe, sumarDias, etiquetaSemana, corteDeLaSemana, tablaComoVamos, armarInforme,
  redaccionBase, huellaNotas, huellaItem, avisosNotas, tituloAnotacion, ddmm, fmtPct, controlarRedaccion, notasDeSedeComoItems, esGeneral,
} from '../lib/informe'
import { estadoDePasos, pasoInicial, normalizarEstado, claveEstadoInforme } from '../lib/informePasos'
import { descargarDocx, htmlInforme } from '../lib/informeDocx'
import ImportarWord from '../components/ImportarWord'
import ModalShell from '../components/ModalShell'
import ConfirmarInline from '../components/informe/ConfirmarInline'
import Stepper from '../components/informe/Stepper'
import VistaPrevia from '../components/informe/VistaPrevia'
import { Boton, Aviso, Icono, h2, linkBtn } from '../components/informe/ui'
import { headerPDF, footerPDF, abrirVentanaPDF } from '../components/InformesPDF'
import { precargarAssetsPDF, ASSETS_PDF } from '../lib/assetsPDF'

// Informe semanal en una sola pantalla, en tres pasos:
//   1. Anotaciones — lo de la semana: pestaña bitacora, notas de las fichas y
//      el Word con notas (ImportarWord), más la observación general.
//   2. Redacción — Gemini pule la redacción; Cele revisa y edita.
//   3. Revisar y descargar — vista previa del documento, Word / PDF y
//      "Cerrar informe" (queda guardado tal cual; la semana siguiente
//      arranca de cero en Anotaciones).
// La pantalla recuerda en qué paso quedó cada semana.

// Campos editables de cada tipo de anotación (en el editor, una viñeta por renglón)
const CAMPOS = {
  reunion: [['motivo', 'Motivo', true], ['resultado', 'Resultado', true]],
  auditoria: [['resultado', 'Resultado', true], ['acciones', 'Acciones de mejora', true]],
  observacion: [['texto', 'Texto', false]],
  semana: [['texto', 'Texto', false]],
}
const ETIQUETA_TIPO = { reunion: 'Reunión', auditoria: 'Auditoría', observacion: 'Observación', semana: 'Toda la semana' }
const COLOR_TIPO = { reunion: C.navy, auditoria: C.warn, observacion: C.celeste, semana: C.celeste }
const tipoDe = (it) => (CAMPOS[it.tipo] ? it.tipo : 'observacion')
const unir = (...xs) => xs.map(x => String(x || '').trim()).filter(Boolean).join('\n')
function entradaGemini(it) {
  const t = tipoDe(it)
  if (t === 'reunion') return { tipo: t, motivo: it.motivo, resultado: unir(it.resultado, it.acciones), acciones: '' }
  if (t === 'auditoria') return { tipo: t, motivo: '', resultado: unir(it.motivo, it.resultado), acciones: it.acciones }
  return { tipo: t, motivo: '', resultado: unir(it.motivo, it.resultado, it.acciones), acciones: '' }
}

// La redacción se guarda como texto (lo que se ve en el editor) y se pasa a
// viñetas recién al armar el informe: así se puede escribir un renglón nuevo.
const aTexto = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : String(v ?? '')]))
// Las viñetas del editor son una por renglón (el ";" se respeta como texto)
const lineas = (s) => String(s || '').split('\n').map(x => x.replace(/^\s*[-–•*·]\s*/, '').trim()).filter(Boolean)

const claveGuardado = (camp, lunes) => `informe-semanal:${camp}:${lunes}`
const CLAVE_MODO_PREVIA = 'informe-semanal-previa'
function leerGuardado(clave) {
  try { return JSON.parse(localStorage.getItem(clave) || 'null') } catch { return null }
}
function guardar(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)) } catch { /* sin almacenamiento: queda en memoria */ }
}

// Orden de las anotaciones (igual que en el informe): auditorías, reuniones,
// observaciones generales, observaciones por sede y de toda la semana.
const ordenar = (items) => [
  ...['auditoria', 'reunion'].flatMap(t => items.filter(it => tipoDe(it) === t)),
  ...items.filter(esGeneral),
  ...['observacion', 'semana'].flatMap(t => items.filter(it => tipoDe(it) === t && !esGeneral(it))),
]

const fechaHora = (iso) => {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function encabezadoAnotacion(it, titulo) {
  if (esGeneral(it)) return 'Sin sede · va primero en Observaciones'
  const cuando = tipoDe(it) === 'semana' ? 'Durante la semana' : ddmm(it.fecha)
  return `${cuando}${it.hora ? ` · ${it.hora} HS` : ''}${titulo ? ` — ${titulo}` : ''}`
}

// ── Paso 2: una anotación editable ─────────────────────────────────────────
function Anotacion({ it, titulo, txt, origen, motivoRevisar, bloqueado, onCambio }) {
  const tipo = tipoDe(it)
  const notaOriginal = [['Motivo', it.motivo], ['Resultado', it.resultado], ['Acciones', it.acciones]].filter(([, v]) => v)
  const etiquetaOrigen = {
    claude: ['Redactado por Gemini', C.navy, C.celesteSoft],
    editado: ['Editado', C.navy, C.ruleSoft],
    notas: ['Tus notas', C.inkSoft, C.ruleSoft],
    faltante: ['Gemini no lo devolvió: quedan tus notas', C.crimson, C.crimsonSoft],
    revisar: ['Revisá contra la nota original', C.crimson, C.crimsonSoft],
  }[origen] || ['Tus notas', C.inkSoft, C.ruleSoft]
  const marcada = origen === 'revisar' || origen === 'faltante'
  return (
    <div data-marcada={marcada || undefined} style={{
      ...panel({ padding: 16 }), borderLeft: `4px solid ${marcada ? C.crimson : COLOR_TIPO[tipo]}`, scrollMarginTop: 90,
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ ...rotulo, color: C.navy }}>{esGeneral(it) ? 'Observación general' : ETIQUETA_TIPO[tipo]}</span>
        <span style={{ fontWeight: 800, fontSize: 15, color: C.ink }}>{encabezadoAnotacion(it, titulo)}</span>
        {it.fuente === 'ficha' && <span style={chip(C.navy, C.celesteSoft)}>De la ficha de la sede</span>}
        <span style={{ ...chip(etiquetaOrigen[1], etiquetaOrigen[2]), marginLeft: 'auto' }}>{etiquetaOrigen[0]}</span>
      </div>
      {origen === 'revisar' && motivoRevisar && (
        <Aviso tono="error" style={{ marginBottom: 10 }}>Ojo: {motivoRevisar}. Compará con la nota original y corregí si hace falta.</Aviso>
      )}
      {CAMPOS[tipo].map(([campo, label, vinetas]) => (
        <label key={campo} style={{ display: 'block', marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.inkSoft, marginBottom: 4 }}>
            {label}{vinetas && <span style={{ fontWeight: 400 }}> · una viñeta por renglón</span>}
          </div>
          <textarea
            value={txt[campo] || ''}
            onChange={e => onCambio(campo, e.target.value)}
            readOnly={bloqueado}
            rows={Math.max(2, Math.min(10, (txt[campo] || '').split('\n').length + 1))}
            style={{
              width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, border: `1px solid ${C.rule}`,
              fontFamily: F.body, fontSize: 14.5, lineHeight: 1.55, color: C.ink, resize: 'vertical',
              background: bloqueado ? C.ruleSoft : '#fff',
            }}
          />
        </label>
      ))}
      {origen !== 'notas' && notaOriginal.length > 0 && (
        <details open={origen === 'revisar'} style={{ fontSize: 12.5, color: C.inkSoft }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 28, display: 'flex', alignItems: 'center' }}>Ver la nota original{it.fila ? ` (fila ${it.fila} de la planilla)` : ''}</summary>
          {notaOriginal.map(([k, v]) => (
            <div key={k} style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}><b>{k}:</b> {v}</div>
          ))}
        </details>
      )}
    </div>
  )
}

// ── Paso 1: una anotación tal como está en la planilla (solo lectura) ─────
function NotaLeida({ it, titulo }) {
  const tipo = tipoDe(it)
  const partes = [['Motivo', it.motivo], ['Resultado', it.resultado], ['Acciones', it.acciones]].filter(([, v]) => String(v || '').trim())
  const soloTexto = partes.length === 1
  return (
    <li style={{
      listStyle: 'none', padding: '12px 14px', borderRadius: 10, background: '#fff', border: `1px solid ${C.rule}`,
      borderLeft: `4px solid ${COLOR_TIPO[tipo]}`, minWidth: 0,
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ ...rotulo, fontSize: 10.5, color: C.navy }}>{esGeneral(it) ? 'General' : ETIQUETA_TIPO[tipo]}</span>
        <span style={{ fontWeight: 800, fontSize: 14, color: C.ink }}>{encabezadoAnotacion(it, titulo)}</span>
        {it.fuente === 'ficha' && <span style={chip(C.navy, C.celesteSoft)}>Ficha</span>}
      </div>
      <div style={{ fontSize: 13.5, color: C.ink, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-line' }}>
        {soloTexto ? partes[0][1] : partes.map(([k, v]) => <span key={k}><b style={{ color: C.inkSoft, fontWeight: 700 }}>{k}:</b> {v}{'\n'}</span>)}
        {!partes.length && <i style={{ color: C.inkSoft }}>Sin texto</i>}
      </div>
    </li>
  )
}

export default function Informe({ data, historial, campanas, campanaActiva, sedes, irABitacora }) {
  const isMobile = useIsMobile()
  const hoy = hoyIso()
  const lunesHoy = semanaDe(hoy).lunes
  const [lunes, setLunes] = useState(lunesHoy)
  const semana = useMemo(() => semanaDe(lunes), [lunes])
  const camp = campanas?.find(c => c.id === campanaActiva)

  // Estado del informe de la semana (paso, descarga, cierre), en este navegador
  const claveEstado = claveEstadoInforme(campanaActiva, semana.lunes)
  const [estado, setEstado] = useState(() => normalizarEstado(leerGuardado(claveEstado)))
  const [paso, setPaso] = useState(() => pasoInicial(leerGuardado(claveEstado), irABitacora))
  const primeraSemana = useRef(true)
  useEffect(() => {
    // Al cambiar de semana (o de campaña) se retoma donde quedó esa semana
    if (primeraSemana.current) { primeraSemana.current = false; return }
    const g = leerGuardado(claveEstado)
    setEstado(normalizarEstado(g)); setPaso(pasoInicial(g, false))
  }, [claveEstado])
  const actualizarEstado = useCallback((cambio) => {
    setEstado(prev => {
      const nuevo = { ...prev, ...cambio }
      guardar(claveEstado, nuevo)
      return nuevo
    })
  }, [claveEstado])
  // Solo se guarda el paso si no es el 1, o si esa semana ya tenía estado guardado
  // (así no se llena el almacenamiento de una entrada por cada semana que se mira con ‹ ›)
  useEffect(() => {
    if (paso === 1 && !leerGuardado(claveEstado)) { setEstado(prev => ({ ...prev, paso })); return }
    actualizarEstado({ paso })
  }, [paso]) // eslint-disable-line
  // El cierre vive en la planilla (hoja informes_cerrados) con una foto del
  // contenido final: así el informe cerrado es el mismo en la compu y en el
  // celular, y no cambia aunque después se editen las notas.
  const [nube, setNube] = useState(null) // null = consultando · { cerrado, contenido } · { error }
  const [guardandoCierre, setGuardandoCierre] = useState(false)
  useEffect(() => {
    let vivo = true
    setNube(null)
    obtenerEstadoInforme(campanaActiva, semana.lunes)
      .then(r => {
        if (!vivo) return
        const n = { cerrado: r?.cerrado || null, contenido: r?.cerrado ? (r.contenido || null) : null }
        setNube(n)
        setEstado(prev => { const nuevo = { ...prev, cerrado: n.cerrado }; guardar(claveEstado, nuevo); return nuevo })
        if (n.cerrado) setPaso(p => (p === 1 && !irABitacora ? 3 : p))
      })
      .catch(() => { if (vivo) setNube({ error: true }) }) // sin conexión: queda lo de este navegador
    return () => { vivo = false }
  }, [campanaActiva, semana.lunes]) // eslint-disable-line
  const cerrado = estado.cerrado
  const cerradoRef = useRef(cerrado)
  cerradoRef.current = cerrado
  // Foto del informe cerrado (si la planilla la tiene): manda sobre lo vivo
  const foto = cerrado && nube?.contenido ? nube.contenido : null
  const fotoRef = useRef(foto)
  fotoRef.current = foto

  const [modoPrevia, setModoPrevia] = useState(() => (leerGuardado(CLAVE_MODO_PREVIA) === 'pdf' ? 'pdf' : 'word'))
  const cambiarModoPrevia = (m) => { setModoPrevia(m); guardar(CLAVE_MODO_PREVIA, m) }

  const [bitacora, setBitacora] = useState(null) // { items, sinFecha }
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(null)
  const [textos, setTextos] = useState({})    // id → { campo: texto }
  const [origen, setOrigen] = useState({})    // id → 'notas' | 'claude' | 'editado' | 'faltante' | 'revisar'
  const [revisar, setRevisar] = useState({})  // id → por qué revisar lo de Gemini
  const [redactando, setRedactando] = useState(false)
  const [progreso, setProgreso] = useState(null)     // 'tanda 2 de 4' mientras Gemini redacta
  const [ocupadoWord, setOcupadoWord] = useState(false) // leyendo o guardando el Word: la pantalla se bloquea
  const [errorGemini, setErrorGemini] = useState(null)
  const [generando, setGenerando] = useState(false)
  const [mensaje, setMensaje] = useState(null)
  const [confirmarCierre, setConfirmarCierre] = useState(false)
  // Confirmación inline pendiente: { tipo, donde, ok }
  const [conf, setConf] = useState(null)
  const cancelarConf = useCallback(() => setConf(null), [])
  const [ranuraWord, setRanuraWord] = useState(null)   // dónde dibujar el panel del Word (paso 1)
  const [soltando, setSoltando] = useState(false)   // arrastrando un Word sobre la tarjeta

  useEffect(() => { precargarAssetsPDF() }, [])

  // Semana que se está mirando ahora: una respuesta que llega tarde (de la
  // planilla o de Gemini) para otra semana se descarta, no pisa esta.
  const vigente = useRef(lunes)
  vigente.current = lunes
  const listaSedesRef = useRef([])
  listaSedesRef.current = sedes?.length ? sedes : data
  const cargar = useCallback(() => {
    const pedida = semana.lunes
    setCargando(true); setError(null); setErrorGemini(null); setBitacora(null)
    // Bitácora + notas de la ficha de cada sede. Si las notas fallan, el
    // informe sale igual con la bitácora (y avisa).
    Promise.all([
      obtenerBitacora(semana.lunes, semana.domingo),
      obtenerNotasTodas().then(n => ({ ok: true, n }), () => ({ ok: false, n: [] })),
    ])
      .then(([b, notas]) => {
        if (vigente.current !== pedida) return
        const deBitacora = b?.items || []
        const deFichas = notasDeSedeComoItems(notas.n, semana.lunes, semana.domingo, listaSedesRef.current, deBitacora)
        setBitacora({ items: [...deBitacora, ...deFichas], sinFecha: b?.sinFecha || [], notasFallaron: !notas.ok })
      })
      .catch(e => { if (vigente.current === pedida) { setBitacora(null); setError(e.message) } })
      .finally(() => { if (vigente.current === pedida) setCargando(false) })
  }, [semana.lunes, semana.domingo])
  useEffect(() => { cargar() }, [cargar])

  const items = foto ? (foto.items || []) : (bitacora?.items || [])
  const huella = useMemo(() => huellaNotas(items), [items])
  const huellaRef = useRef(huella)
  huellaRef.current = huella
  const clave = claveGuardado(campanaActiva, semana.lunes)

  // Al llegar las notas: si hay una redacción guardada de ESTAS mismas notas,
  // se recupera; si no, arranca con las notas tal cual.
  const [redaccionVieja, setRedaccionVieja] = useState(false)
  // Con la foto del informe cerrado, la redacción es la de la foto
  useEffect(() => {
    if (!foto) return
    setTextos(foto.textos || {}); setOrigen(foto.origen || {}); setRevisar(foto.revisar || {}); setRedaccionVieja(false)
  }, [foto])
  useEffect(() => {
    if (!bitacora || fotoRef.current) return
    const g = leerGuardado(clave)
    const base = {}, org = {}
    items.forEach(it => { base[it.id] = aTexto(redaccionBase({ ...it, tipo: tipoDe(it) })); org[it.id] = 'notas' })
    // Se recupera cada anotación cuya nota no cambió desde que se redactó;
    // las que cambiaron (o son nuevas) vuelven a las notas tal cual.
    let cambiaron = 0
    const rev = {}
    if (g?.porItem) {
      items.forEach(it => {
        const guardada = g.porItem[it.id]
        if (!guardada) return
        // Informe cerrado: queda congelado, aunque las notas de la planilla hayan cambiado
        if (guardada.huella !== huellaItem(it) && !cerradoRef.current) { cambiaron++; return }
        base[it.id] = guardada.texto; org[it.id] = guardada.origen || 'editado'
        if (guardada.revisar) rev[it.id] = guardada.revisar
      })
    }
    setRedaccionVieja(cambiaron > 0)
    setTextos(base); setOrigen(org); setRevisar(rev)
  }, [bitacora]) // eslint-disable-line

  useEffect(() => {
    if (!bitacora || !items.length || cerradoRef.current) return // cerrado: no se pisa lo guardado
    const porItem = {}
    items.forEach(it => {
      if (!textos[it.id] || origen[it.id] === 'notas' || !origen[it.id]) return
      porItem[it.id] = { huella: huellaItem(it), texto: textos[it.id], origen: origen[it.id], revisar: revisar[it.id] }
    })
    if (!Object.keys(porItem).length) return // nada propio que guardar
    guardar(clave, { porItem, guardado: new Date().toISOString() })
  }, [textos, origen]) // eslint-disable-line

  const corteVivo = useMemo(() => corteDeLaSemana(historial, semana), [historial, semana])
  const corte = foto && foto.corteFecha !== undefined ? { fecha: foto.corteFecha, deEstaSemana: !!foto.corteDeEstaSemana } : corteVivo
  const ultimoCorte = useMemo(() => (historial || []).reduce((m, r) => (String(r.fecha).slice(0, 10) > m ? String(r.fecha).slice(0, 10) : m), ''), [historial])
  const tabla = useMemo(() => corte.fecha ? tablaComoVamos(data, historial, corte.fecha) : null, [data, historial, corte.fecha])
  const listaSedes = sedes?.length ? sedes : data

  const redaccion = useMemo(() => {
    const r = {}
    Object.entries(textos).forEach(([id, t]) => {
      r[id] = { motivo: lineas(t.motivo), resultado: lineas(t.resultado), acciones: lineas(t.acciones), texto: String(t.texto || '').trim() }
    })
    return r
  }, [textos])

  const informe = useMemo(() => tabla && armarInforme({
    semana, campanaNombre: camp?.nombre, tabla, fechaCorte: corte.fecha, items, redaccion, sedes: listaSedes,
  }), [tabla, semana, camp?.nombre, corte.fecha, items, redaccion, listaSedes])

  const avisos = useMemo(() => avisosNotas(items, foto ? foto.sinFecha : bitacora?.sinFecha), [items, bitacora, foto])
  const cuenta = useMemo(() => {
    const c = { reunion: 0, auditoria: 0, observacion: 0, semana: 0 }
    items.forEach(it => { c[tipoDe(it)]++ })
    return c
  }, [items])
  const ordenados = useMemo(() => ordenar(items), [items])

  const cambiar = (id, campo, valor) => {
    if (cerrado) return
    setTextos(t => ({ ...t, [id]: { ...t[id], [campo]: valor } }))
    setOrigen(o => ({ ...o, [id]: 'editado' }))
  }

  // Gemini redacta en tandas chicas, un pedido por tanda: cada uno entra
  // holgado en el tiempo del navegador y, si una tanda falla, las demás no se
  // pierden (sus anotaciones quedan con las notas tal cual y marcadas).
  const TANDA_REDACCION = 6
  const pedirGemini = () => {
    if (Object.values(origen).some(o => o === 'editado')) setConf({ tipo: 'gemini', donde: 'paso1', ok: conGemini })
    else conGemini()
  }
  const conGemini = async () => {
    const pedida = lunes, huellaPedida = huella
    const entradas = Object.fromEntries(items.map(it => [it.id, entradaGemini(it)]))
    const tandas = []
    for (let i = 0; i < items.length; i += TANDA_REDACCION) tandas.push(items.slice(i, i + TANDA_REDACCION))
    setRedactando(true); setErrorGemini(null)
    const nuevosT = {}, nuevosO = {}, nuevosR = {}
    let fallidas = 0, ultimoError = null
    try {
      for (let k = 0; k < tandas.length; k++) {
        setProgreso(tandas.length > 1 ? `tanda ${k + 1} de ${tandas.length}` : null)
        let r
        try {
          r = await redactarInforme(tandas[k].map(it => ({ id: it.id, sede: tituloAnotacion(it.sede, listaSedes), ...entradas[it.id] })))
        } catch (e) {
          if (e.message === 'SIN_API_KEY' || e.message === 'AUTH_REQUIRED') throw e
          fallidas++; ultimoError = e
          tandas[k].forEach(it => { nuevosO[it.id] = 'faltante' })
          continue
        }
        // Cambió la semana o las notas mientras Gemini redactaba: no se aplica
        if (vigente.current !== pedida || huellaRef.current !== huellaPedida) return
        ;(r?.items || []).forEach(x => {
          const it = items.find(i => i.id === x.id)
          if (!it) return
          if (x.faltante) { nuevosO[x.id] = 'faltante'; return }
          const t = tipoDe(it)
          const salida = t === 'reunion' ? { motivo: x.motivo, resultado: x.resultado }
            : t === 'auditoria' ? { resultado: x.resultado, acciones: x.acciones }
            : { texto: x.texto }
          const problema = controlarRedaccion(entradas[x.id], salida)
          nuevosT[x.id] = aTexto(salida)
          nuevosO[x.id] = problema ? 'revisar' : 'claude'
          if (problema) nuevosR[x.id] = problema
        })
      }
      if (vigente.current !== pedida || huellaRef.current !== huellaPedida) return
      // Lo que Gemini no devolvió vuelve a las notas tal cual (nunca queda una
      // redacción vieja con la marca de "tus notas")
      items.forEach(it => {
        if (nuevosO[it.id] === 'faltante') nuevosT[it.id] = aTexto(redaccionBase({ ...it, tipo: tipoDe(it) }))
      })
      setTextos(prev => ({ ...prev, ...nuevosT }))
      setOrigen(prev => ({ ...prev, ...nuevosO }))
      setRevisar(nuevosR); setRedaccionVieja(false)
      if (fallidas) setErrorGemini(`Gemini no pudo con ${fallidas} de ${tandas.length} tandas (${ultimoError?.message}). Esas anotaciones quedaron con tus notas tal cual y marcadas: podés volver a tocar "Redactar con Gemini" en un rato.`)
    } catch (e) {
      setErrorGemini(e.message === 'SIN_API_KEY'
        ? 'Todavía no está cargada la clave de Gemini en el Apps Script (GEMINI_API_KEY). Mientras tanto podés armar el informe con tus notas tal cual.'
        : `No se pudo redactar con Gemini: ${e.message}`)
    } finally { setRedactando(false); setProgreso(null) }
  }

  const pedirVolverANotas = () => setConf({ tipo: 'notas', donde: 'paso1', ok: volverANotas })
  const volverANotas = () => {
    const base = {}, org = {}
    items.forEach(it => { base[it.id] = aTexto(redaccionBase({ ...it, tipo: tipoDe(it) })); org[it.id] = 'notas' })
    setTextos(base); setOrigen(org); setRevisar({})
    try { localStorage.removeItem(clave) } catch { /* nada */ }
  }

  // Antes de bajar: si hay anotaciones marcadas, avisar (no bloquear)
  const pendientes = Object.values(origen).filter(o => o === 'revisar' || o === 'faltante').length
  const conPendientes = (tipo, ok) => {
    if (pendientes) setConf({ tipo, donde: 'bajar', ok }); else ok()
  }
  const pedirWord = () => conPendientes('word', bajarWord)
  const pedirPDF = () => conPendientes('pdf', abrirPDF)

  const bajarWord = async () => {
    setGenerando(true); setMensaje(null)
    try {
      await descargarDocx(informe)
      actualizarEstado({ descargado: { tipo: 'word', fecha: new Date().toISOString() } })
      setMensaje({ tono: 'ok', texto: 'Word descargado. Si lo retocás, cerralo con Archivo › Guardar como › PDF: ya lleva el logo y la firma.' })
    } catch (e) { setMensaje({ tono: 'error', texto: `No se pudo armar el Word: ${e.message}` }) }
    finally { setGenerando(false) }
  }

  // Sin await antes de abrir: Safari bloquea la pestaña si hay algo asincrónico
  // entre el click y la apertura (el logo y la firma ya se precargaron).
  const abrirPDF = () => {
    if (!ASSETS_PDF.firma) { setMensaje({ tono: 'info', texto: 'Todavía se están cargando el logo y la firma: probá de nuevo en un segundo.' }); precargarAssetsPDF(); return }
    setMensaje(null)
    abrirVentanaPDF(htmlInforme(informe, { headerPDF, footerPDF, fechaCorte: corte.fecha, campNombre: camp?.nombre || '' }), (t) => setMensaje({ tono: 'info', texto: t }))
    actualizarEstado({ descargado: { tipo: 'pdf', fecha: new Date().toISOString() } })
  }

  // Sin la bitácora cargada no se cierra: se guardaría una foto sin anotaciones
  const bitacoraLista = !!foto || (!cargando && !error && !!bitacora && !bitacora.notasFallaron)
  const cerrarInforme = async () => {
    if (guardandoCierre || !bitacoraLista) return
    // Si mientras guarda se cambia de semana, la respuesta no se aplica a la otra
    const pedida = lunes
    const contenido = {
      v: 1, items, textos, origen, revisar,
      corteFecha: corte.fecha, corteDeEstaSemana: corte.deEstaSemana,
      sinFecha: bitacora?.sinFecha || [],
    }
    setGuardandoCierre(true)
    try {
      const r = await cerrarInformeNube(campanaActiva, semana.lunes, JSON.stringify(contenido))
      if (vigente.current !== pedida) return
      setNube({ cerrado: r.cerrado, contenido })
      actualizarEstado({ cerrado: r.cerrado })
      setConfirmarCierre(false)
      setMensaje({ tono: 'ok', texto: lunes === lunesHoy
        ? `Informe cerrado y guardado en la planilla. El lunes ${ddmm(sumarDias(lunes, 7))} arranca uno nuevo, desde Anotaciones.`
        : 'Informe cerrado y guardado en la planilla: lo ves igual desde la compu o el celular, y lo podés volver a bajar cuando quieras.' })
    } catch (e) {
      if (vigente.current !== pedida) return
      setConfirmarCierre(false)
      setMensaje({ tono: 'error', texto: `No se pudo cerrar el informe: ${e.message}. Probá de nuevo en un rato; no se perdió nada.` })
    } finally { setGuardandoCierre(false) }
  }
  const pedirReabrir = (donde) => setConf({ tipo: 'reabrir', donde, ok: reabrir })
  const reabrir = async () => {
    const pedida = lunes
    try {
      await reabrirInformeNube(campanaActiva, semana.lunes)
    } catch (e) {
      if (vigente.current === pedida) setMensaje({ tono: 'error', texto: `No se pudo reabrir: ${e.message}` })
      return
    }
    // La redacción de la foto pasa a ser el punto de partida (también en otro
    // dispositivo). Usa la clave y la foto de la semana reabierta, así que se
    // guarda aunque mientras tanto se haya pasado a otra semana.
    if (foto) {
      const porItem = {}
      ;(foto.items || []).forEach(it => {
        const o = (foto.origen || {})[it.id]
        if (!o || o === 'notas' || !(foto.textos || {})[it.id]) return
        porItem[it.id] = { huella: huellaItem(it), texto: foto.textos[it.id], origen: o, revisar: (foto.revisar || {})[it.id] }
      })
      if (Object.keys(porItem).length) guardar(clave, { porItem, guardado: new Date().toISOString() })
    }
    if (vigente.current !== pedida) return
    setNube({ cerrado: null, contenido: null })
    actualizarEstado({ cerrado: null })
    cargar()
    setMensaje({ tono: 'info', texto: 'Informe reabierto: ya podés editarlo.' })
  }

  const hayGeminiOEdicion = Object.values(origen).some(o => o !== 'notas')
  const ocupado = redactando || ocupadoWord
  const puedeGenerar = !!informe && !cargando && !error && !ocupado

  const pasos = estadoDePasos({ paso, cantidad: items.length, origenes: origen, descargado: estado.descargado, cerrado, sinCorte: !corte.fecha })
  const refArriba = useRef(null)
  const irAPaso = (n) => {
    setPaso(n)
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const top = refArriba.current?.getBoundingClientRect().top
    if (top !== undefined && top < 0) refArriba.current.scrollIntoView({ behavior: reducir ? 'auto' : 'smooth', block: 'start' })
  }
  const irAPrimeraMarcada = () => document.querySelector('[data-marcada]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const pad = isMobile ? 14 : 20

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontFamily: F.body }}>
      {/* Semana + resumen del corte + los tres pasos */}
      <section ref={refArriba} aria-label="Semana del informe" style={{ ...panel({ padding: 0 }), overflow: 'hidden', scrollMarginTop: 80 }}>
        <div style={{ padding: isMobile ? '14px 14px 12px' : '16px 20px', display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 18, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: isMobile ? '1 1 100%' : '0 0 auto' }}>
            <button aria-label="Semana anterior" onClick={() => setLunes(sumarDias(lunes, -7))} disabled={ocupado || guardandoCierre} className="btn-press" style={flecha(isMobile)}>‹</button>
            <div style={{ minWidth: isMobile ? 0 : 270, flex: isMobile ? 1 : '0 0 auto', textAlign: 'center' }}>
              <div style={{ ...rotulo, color: C.navy }}>{lunes === lunesHoy ? 'Esta semana' : 'Semana'}</div>
              <div style={{ fontSize: isMobile ? 16 : 18, fontWeight: 800, fontStretch: '108%', color: C.ink, lineHeight: 1.25 }}>{etiquetaSemana(semana)}</div>
            </div>
            <button aria-label="Semana siguiente" onClick={() => setLunes(sumarDias(lunes, 7))} disabled={lunes >= lunesHoy || ocupado || guardandoCierre} className="btn-press" style={{ ...flecha(isMobile), opacity: lunes >= lunesHoy ? 0.3 : 1 }}>›</button>
          </div>

          {tabla && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: isMobile ? 14 : 22, flexWrap: 'wrap',
              marginLeft: isMobile ? 0 : 'auto', justifyContent: isMobile ? 'center' : 'flex-end', flex: isMobile ? '1 1 100%' : '0 1 auto',
              paddingTop: isMobile ? 10 : 0, borderTop: isMobile ? `1px solid ${C.ruleSoft}` : 'none',
            }}>
              {[['Inscriptos', tabla.totales.total], ['Objetivo', tabla.totales.objetivo], ['Cumplimiento', fmtPct(tabla.totales.pct)]].map(([l, v]) => (
                <div key={l} style={{ textAlign: isMobile ? 'center' : 'right' }}>
                  <div style={cifra(isMobile ? 20 : 24, { color: C.ink })}>{v}</div>
                  <div style={{ ...rotulo, fontSize: 10, marginTop: 3 }}>{l}</div>
                </div>
              ))}
              <div style={{ textAlign: isMobile ? 'center' : 'right', paddingLeft: isMobile ? 0 : 16, borderLeft: isMobile ? 'none' : `1px solid ${C.rule}` }}>
                <div style={{ fontFamily: F.mono, fontSize: 13, fontWeight: 600, color: corte.deEstaSemana ? C.ink : C.warnText }}>{fmtFecha(corte.fecha)}</div>
                <div style={{ ...rotulo, fontSize: 10, marginTop: 3, color: corte.deEstaSemana ? C.inkSoft : C.warnText }}>{corte.deEstaSemana ? 'Corte' : 'Último corte'}</div>
              </div>
            </div>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${C.ruleSoft}`, background: '#FAFBFD', padding: isMobile ? '12px 8px' : '14px 20px' }}>
          <Stepper pasos={pasos} onIr={irAPaso} disabled={ocupadoWord} />
        </div>

        {cerrado && (
          <div role="status" style={{
            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: isMobile ? '10px 14px' : '10px 20px',
            background: C.ink, color: '#fff', fontSize: 13.5, borderTop: `3px solid ${C.crimson}`,
          }}>
            <Icono.candado size={16} />
            <span style={{ flex: '1 1 220px' }}><b>Informe cerrado</b> el {fechaHora(cerrado)}. Queda guardado en la planilla, igual en la compu y en el celular: lo podés volver a bajar.</span>
            <button onClick={() => pedirReabrir('banner')} style={{ ...linkBtn, color: C.celeste, minHeight: isMobile ? 44 : 32 }}>Reabrir</button>
          </div>
        )}
        {conf?.donde === 'banner' && <div style={{ padding: isMobile ? '10px 14px' : '10px 20px' }}>{barraConf()}</div>}
      </section>

      {mensaje && (
        <Aviso tono={mensaje.tono}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ flex: 1 }}>{mensaje.texto}</span>
            <button onClick={() => setMensaje(null)} aria-label="Cerrar aviso" style={{ ...linkBtn, textDecoration: 'none', fontSize: 15, minWidth: 28, minHeight: 28 }}>✕</button>
          </div>
        </Aviso>
      )}

      {/* Entrada solo con opacidad y sin "fill": un transform o una animación
          que queda aplicada encerrarían al modal del Word (quedaría
          posicionado contra este bloque y por debajo de los pasos). */}
      {/* Siempre montado: si se cambia de paso mientras lee el Word, no se pierde ni se traba la pantalla */}
          <ImportarWord semana={semana} sedes={listaSedes} existentes={items} disabled={cargando || redactando || !bitacora || !!cerrado}
            onOcupado={setOcupadoWord}
            onAgregadas={(n, repetido) => { setMensaje({ tono: 'ok', texto: repetido ? `Esas ${n} anotaciones ya se habían guardado: no se duplicaron.` : `Se sumaron ${n} anotaciones de tu Word.` }); cargar() }}
            renderBoton={({ abrir, soltar, leyendo, avance, disabled }) => (paso === 1 && ranuraWord) ? createPortal(
              <div
                onDragOver={e => { if (disabled) return; e.preventDefault(); setSoltando(true) }}
                onDragLeave={() => setSoltando(false)}
                onDrop={e => { e.preventDefault(); setSoltando(false); const f = e.dataTransfer.files?.[0]; if (f) soltar(f) }}
                style={{
                  ...panel({ padding: pad }), display: 'flex', flexDirection: 'column', gap: 10,
                  border: `1px ${soltando ? 'solid' : 'dashed'} ${soltando ? C.navy : '#B9C2D3'}`, background: soltando ? C.celesteSoft : '#fff',
                  transition: 'background .15s ease, border-color .15s ease',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={iconoCaja}><Icono.word size={18} /></span>
                  <h2 style={{ ...h2, fontSize: 16.5 }}>De tus notas en Word</h2>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: C.inkSoft, lineHeight: 1.5 }}>
                  Juntá lo de WhatsApp y tus apuntes en un Word{isMobile ? '' : ' y arrastralo acá'}. Gemini lo ordena y vos confirmás antes de guardar.
                </p>
                <div style={{ marginTop: 'auto' }}>
                  <Boton tono="secundario" onClick={abrir} disabled={disabled} icono={<Icono.subir />} ancho={isMobile}>
                    {leyendo ? `Leyendo el Word${avance ? ` (${avance})` : '…'}` : 'Subir Word con notas'}
                  </Boton>
                </div>
              </div>
            , ranuraWord) : null} />

      <div key={`${paso}-${semana.lunes}`} style={{ display: 'flex', flexDirection: 'column', gap: 16, animation: 'fadeIn .2s ease' }}>
        {paso === 1 && pasoAnotaciones()}
        {paso === 2 && pasoRedaccion()}
        {paso === 3 && pasoRevisar()}
      </div>

      {confirmarCierre && (
        <ModalShell title="Cerrar el informe" sub={etiquetaSemana(semana)} onClose={() => setConfirmarCierre(false)} maxWidth={460}>
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14, fontFamily: F.body, fontSize: 14.5, color: C.ink, lineHeight: 1.55 }}>
            <p style={{ margin: 0 }}>Cerralo cuando ya lo hayas mandado. Al cerrarlo:</p>
            <ul style={{ margin: 0, paddingLeft: 20, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <li>queda guardado tal cual en la planilla (lo ves igual en la compu y en el celular) y ya no se edita por error;</li>
              <li>lo podés volver a bajar en Word o PDF cuando quieras;</li>
              <li>el informe de la semana que viene arranca de cero, en Anotaciones.</li>
            </ul>
            {!estado.descargado && <Aviso>Todavía no lo bajaste en Word ni en PDF esta semana.</Aviso>}
            {pendientes > 0 && <Aviso>Quedan {pendientes} anotaci{pendientes === 1 ? 'ón marcada' : 'ones marcadas'} en rojo para revisar.</Aviso>}
            <p style={{ margin: 0, fontSize: 13, color: C.inkSoft }}>Si te equivocás, lo podés reabrir.</p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 4 }}>
              <Boton tono="secundario" onClick={() => setConfirmarCierre(false)}>Todavía no</Boton>
              <Boton onClick={cerrarInforme} icono={<Icono.candado />} autoFocus disabled={guardandoCierre}>{guardandoCierre ? 'Guardando…' : 'Sí, cerrar informe'}</Boton>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  )

  function barraConf() {
    const textoPend = `Hay ${pendientes} anotaci${pendientes === 1 ? 'ón marcada' : 'ones marcadas'} en rojo para revisar.`
    const m = {
      gemini: { titulo: '¿Redactar de nuevo con Gemini?', texto: 'Se reescriben todas las anotaciones y se pierden los cambios que hiciste acá.', confirmar: 'Sí, redactar', peligro: true },
      notas: { titulo: '¿Volver a tus notas?', texto: 'Se descarta la redacción de Gemini y tus cambios: vuelven tus notas tal cual.', confirmar: 'Sí, volver a mis notas', peligro: true },
      word: { titulo: '¿Descargar el Word igual?', texto: textoPend, confirmar: 'Descargar igual', peligro: false },
      pdf: { titulo: '¿Abrir el PDF igual?', texto: textoPend, confirmar: 'Abrir igual', peligro: false },
      reabrir: { titulo: '¿Reabrir el informe?', texto: 'Vas a poder volver a editarlo y redactarlo. Se vuelve a abrir en la planilla.', confirmar: 'Sí, reabrir', peligro: false },
    }[conf.tipo]
    return (
      <ConfirmarInline key={conf.tipo + conf.donde} {...m} cancelar="Cancelar" onCancelar={cancelarConf}
        onConfirmar={() => { const ok = conf.ok; setConf(null); ok() }} />
    )
  }

  // ── Paso 1 ───────────────────────────────────────────────────────────────
  function pasoAnotaciones() {
    return (
      <>
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1fr) minmax(0,1fr)' }}>
          {/* De la planilla */}
          <div style={{ ...panel({ padding: pad }), display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={iconoCaja}><Icono.planilla size={18} /></span>
              <h2 style={{ ...h2, fontSize: 16.5 }}>De la planilla</h2>
              <button onClick={cargar} disabled={cargando || ocupado} aria-label="Volver a leer la planilla" title="Volver a leer la planilla" className="btn-press" style={{
                marginLeft: 'auto', width: 40, height: 40, borderRadius: 9, border: `1px solid ${C.rule}`, background: '#fff', color: C.navy,
                display: 'grid', placeItems: 'center', cursor: cargando ? 'default' : 'pointer', opacity: cargando || ocupado ? 0.5 : 1,
              }}><Icono.recargar size={17} /></button>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: C.inkSoft, lineHeight: 1.5 }}>
              Se leen solas la pestaña <b style={{ color: C.ink }}>bitacora</b> y las <b style={{ color: C.ink }}>notas que cargás en la ficha de cada sede</b>.
            </p>
            <div aria-live="polite" style={{ fontSize: 13.5, color: C.ink, marginTop: 'auto' }}>
              {cargando ? 'Leyendo la planilla…'
                : error ? <span style={{ color: C.crimson, fontWeight: 700 }}>No se pudo leer</span>
                : <><b style={cifra(18)}>{items.length}</b> {items.length === 1 ? 'anotación' : 'anotaciones'} del {ddmm(semana.lunes)} al {ddmm(semana.domingo)}</>}
            </div>
          </div>

          {/* De un Word: el panel se dibuja acá (ranura); ImportarWord vive arriba, siempre montado */}
          <div ref={setRanuraWord} style={{ display: 'contents' }} />
        </div>

        <section aria-label="Anotaciones de la semana" style={panel({ padding: pad })}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <h2 style={h2}>Lo que anotaste esta semana</h2>
            {items.length > 0 && (
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: C.inkSoft }}>
                {[['auditoria', 'auditorías'], ['reunion', 'reuniones'], ['observacion', 'observaciones'], ['semana', 'de toda la semana']].map(([k, l]) => (
                  <span key={k}><b style={{ color: C.ink }}>{cuenta[k]}</b> {l}</span>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {error && <Aviso tono="error">No se pudieron leer las anotaciones: {error}</Aviso>}
            {avisos.length > 0 && (
              <Aviso>
                <b>Revisá en la planilla:</b>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18, listStyle: 'disc' }}>{avisos.map(a => <li key={a}>{a}</li>)}</ul>
              </Aviso>
            )}
            {bitacora?.notasFallaron && (
              <Aviso>No se pudieron leer las notas de las fichas de las sedes: el informe muestra solo las de la planilla. Tocá ↻ para volver a leer la planilla.</Aviso>
            )}
            {cargando && !bitacora && <Esqueleto />}
            {bitacora && !items.length && !error && (
              <Aviso tono="info">
                No hay anotaciones del {fmtFecha(semana.lunes)} al {fmtFecha(semana.domingo)}. La forma más fácil: juntá tus notas de la semana en un Word y tocá <b>Subir Word con notas</b>.
                <details style={{ marginTop: 6 }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Cargarlas a mano en la planilla</summary>
                  <div style={{ marginTop: 6 }}>
                    En la pestaña <b>bitacora</b>, una fila por actividad: <b>fecha</b>, <b>tipo</b> (Reunión, Auditoría, Observación o Toda la semana), <b>sede</b> (o el tema), <b>hora</b> (reuniones),
                    <b> motivo</b>, <b>resultado</b> y <b>acciones_mejora</b> (auditorías). Pueden ser notas sueltas: Gemini las redacta. Sin anotaciones, el informe sale igual con la tabla y las secciones vacías.
                  </div>
                </details>
              </Aviso>
            )}
          </div>

          {ordenados.length > 0 && (
            <ul style={{ margin: '12px 0 0', padding: 0, display: 'grid', gap: 10, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(340px, 1fr))' }}>
              {ordenados.map(it => <NotaLeida key={it.id} it={it} titulo={tituloAnotacion(it.sede, listaSedes)} />)}
            </ul>
          )}

          {bitacora && (
            <ObservacionGeneral semana={semana} bloqueado={redactando || cargando || !!cerrado}
              onGuardada={() => { setMensaje({ tono: 'ok', texto: 'Observación general agregada al informe.' }); cargar() }} />
          )}
        </section>

        <NavPasos isMobile={isMobile} siguiente={{ label: 'Seguir: Redacción', onClick: () => irAPaso(2) }} />
      </>
    )
  }

  // ── Paso 2 ───────────────────────────────────────────────────────────────
  function pasoRedaccion() {
    return (
      <>
        <section aria-label="Redactar con Gemini" style={{
          ...panel({ padding: pad }), display: 'flex', alignItems: isMobile ? 'stretch' : 'center', gap: 16, flexDirection: isMobile ? 'column' : 'row',
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={h2}>Redacción</h2>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, color: C.inkSoft, lineHeight: 1.5 }}>
              {items.length
                ? <>Gemini pule la redacción de tus <b style={{ color: C.ink }}>{items.length}</b> anotaciones. No agrega datos ni toca los números: si cambia una cifra u hora, la anotación queda marcada en rojo. Después corregí acá lo que quieras.</>
                : 'No hay anotaciones para redactar esta semana. El informe sale igual con la tabla y las secciones vacías.'}
            </p>
            <details style={{ marginTop: 6, fontSize: 12.5, color: C.inkSoft }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700, color: C.navy }}>¿Cómo funciona?</summary>
              <div style={{ marginTop: 6, lineHeight: 1.5 }}>
                En reuniones y auditorías va una viñeta por renglón. Lo que edites queda guardado en este navegador mientras la nota de la planilla no cambie;
                si alguna nota cambia, esa vuelve a tu texto original. «Volver a mis notas» descarta la redacción y deja todo como lo escribiste.
              </div>
            </details>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flexDirection: isMobile ? 'column-reverse' : 'row', flexShrink: 0 }}>
            {hayGeminiOEdicion && <Boton tono="secundario" onClick={pedirVolverANotas} disabled={ocupado || !!cerrado} ancho={isMobile}>Volver a mis notas</Boton>}
            <Boton onClick={pedirGemini} disabled={!items.length || ocupado || cargando || !!cerrado} grande icono={<Icono.chispa size={17} />} ancho={isMobile}>
              {redactando ? `Gemini está redactando${progreso ? ` (${progreso})` : '…'}` : 'Redactar con Gemini'}
            </Boton>
          </div>
        </section>

        {conf?.donde === 'paso1' && barraConf()}
        {errorGemini && <Aviso tono="error">{errorGemini}</Aviso>}
        {redaccionVieja && !cerrado && <Aviso tono="info">Algunas anotaciones cambiaron en la planilla desde la última redacción: esas vuelven a tus notas tal cual (el resto conserva lo que ya estaba). Si querés, volvé a redactar con Gemini.</Aviso>}
        {pendientes > 0 && !redactando && (
          <Aviso tono="error">
            <b>{pendientes} {pendientes === 1 ? 'anotación marcada' : 'anotaciones marcadas'} en rojo</b> para revisar antes de bajar el informe.{' '}
            <button onClick={irAPrimeraMarcada} style={linkBtn}>Ir a la primera</button>
          </Aviso>
        )}
        {cargando && !bitacora && <Esqueleto />}

        {ordenados.length > 0 && (
          <div aria-busy={redactando} style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: redactando ? 0.6 : 1, transition: 'opacity .2s ease' }}>
            {ordenados.map(it => (
              <Anotacion key={it.id} it={it} titulo={tituloAnotacion(it.sede, listaSedes)} bloqueado={redactando || !!cerrado}
                txt={textos[it.id] || {}} origen={origen[it.id]} motivoRevisar={revisar[it.id]} onCambio={(c, v) => cambiar(it.id, c, v)} />
            ))}
          </div>
        )}

        <NavPasos isMobile={isMobile}
          anterior={{ label: 'Anotaciones', onClick: () => irAPaso(1) }}
          siguiente={{ label: 'Seguir: Revisar y descargar', onClick: () => irAPaso(3) }} />
      </>
    )
  }

  // ── Paso 3 ───────────────────────────────────────────────────────────────
  function pasoRevisar() {
    const avisosCorte = []
    if (corte.fecha && !corte.deEstaSemana) avisosCorte.push(['warn', `Esta semana no se cargó ningún corte: el informe usa el último, del ${fmtFecha(corte.fecha)}. Si falta subir el Excel de esta semana, cargalo primero.`])
    if (tabla?.fueraDeLista.length) avisosCorte.push(['warn', `Están en ese corte pero no entre las sedes activas, así que no se suman ni salen en la tabla: ${tabla.fueraDeLista.map(f => `${f.sede} (${f.total})`).join(', ')}.`])
    if (corte.fecha && ultimoCorte && corte.fecha !== ultimoCorte) avisosCorte.push(['info', 'Es una semana anterior: los objetivos son los vigentes hoy en la app.'])
    if (tabla?.faltan.length) avisosCorte.push(['warn', `No están en ese corte (salen con 0): ${tabla.faltan.join(', ')}.`])

    const chequeos = [
      { ok: !!corte.fecha && corte.deEstaSemana, alerta: !corte.fecha || !corte.deEstaSemana, texto: !corte.fecha ? 'Sin corte cargado' : `Tabla del corte del ${ddmm(corte.fecha)}`, ir: null },
      { ok: items.length > 0, alerta: false, texto: items.length ? `${items.length} ${items.length === 1 ? 'anotación' : 'anotaciones'}` : 'Sin anotaciones (secciones vacías)', ir: 1 },
      { ok: pendientes === 0 && hayGeminiOEdicion, alerta: pendientes > 0, texto: pendientes ? `${pendientes} para revisar en Redacción` : hayGeminiOEdicion ? 'Redacción revisada' : 'Con tus notas tal cual', ir: 2 },
    ]

    const acciones = (
      <aside aria-label="Descargar y cerrar" style={{ ...panel({ padding: pad }), display: 'flex', flexDirection: 'column', gap: 14, ...(isMobile ? {} : { position: 'sticky', top: 88 }) }}>
        <div>
          <div style={{ ...rotulo, color: C.navy }}>{cerrado ? 'Informe cerrado' : 'Antes de bajar'}</div>
          <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {chequeos.map(c => (
              <li key={c.texto} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13.5, color: C.ink }}>
                <span aria-hidden="true" style={{
                  width: 20, height: 20, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center',
                  background: c.alerta ? C.warnSoft : c.ok ? C.okSoft : C.ruleSoft, color: c.alerta ? C.warnInk : c.ok ? C.ok : C.inkSoft, fontWeight: 800, fontSize: 12,
                }}>{c.alerta ? '!' : c.ok ? <Icono.tilde size={11} /> : '·'}</span>
                <span style={{ flex: 1 }}>{c.texto}</span>
                {c.ir && <button onClick={() => irAPaso(c.ir)} style={{ ...linkBtn, fontSize: 12.5 }}>Ver</button>}
              </li>
            ))}
          </ul>
        </div>

        {conf?.donde === 'bajar' && barraConf()}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Boton onClick={pedirWord} disabled={!puedeGenerar || generando} grande ancho icono={<Icono.word size={18} />}>{generando ? 'Armando el Word…' : 'Descargar Word'}</Boton>
          <Boton tono="secundario" onClick={pedirPDF} disabled={!puedeGenerar} ancho icono={<Icono.pdf />} title="PDF con lo que está en pantalla, sin pasar por Word">Abrir PDF final</Boton>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: C.inkSoft, lineHeight: 1.45 }}>
            El Word ya lleva el logo y la firma: si lo retocás, cerralo con <b>Archivo › Guardar como › PDF</b>.
          </p>
          {estado.descargado && <div style={{ fontSize: 12.5, color: C.ok, fontWeight: 700 }}>Último: {estado.descargado.tipo === 'pdf' ? 'PDF' : 'Word'} el {fechaHora(estado.descargado.fecha)}</div>}
        </div>

        <div style={{ borderTop: `1px solid ${C.ruleSoft}`, paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {cerrado ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: C.ink }}>
                <Icono.candado /> <span>Cerrado el <b>{fechaHora(cerrado)}</b></span>
              </div>
              <Boton tono="fantasma" onClick={() => pedirReabrir('aside')} ancho>Reabrir informe</Boton>
              {conf?.donde === 'aside' && barraConf()}
            </>
          ) : (
            <>
              <Boton tono="peligro" onClick={() => setConfirmarCierre(true)} disabled={!informe || ocupado || !bitacoraLista} ancho icono={<Icono.candado />}>Cerrar informe</Boton>
              <p style={{ margin: 0, fontSize: 12.5, color: C.inkSoft, lineHeight: 1.45 }}>Cuando ya lo mandaste: queda cerrado y guardado en la planilla, y la semana que viene arranca de cero.</p>
            </>
          )}
        </div>
      </aside>
    )

    return (
      <>
        {!corte.fecha && <Aviso tono="error">No hay ningún corte cargado hasta el viernes {fmtFecha(semana.viernes)} en esta campaña: sin corte no se puede armar el informe.</Aviso>}
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) 320px', alignItems: 'start' }}>
          {isMobile && acciones}
          <section aria-label="Vista previa" style={{ ...panel({ padding: pad }), display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={h2}>Vista previa</h2>
              <span style={{ fontSize: 13, color: C.inkSoft }}>Revisá cómo sale antes de mandarlo</span>
            </div>
            {avisosCorte.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {avisosCorte.map(([t, x]) => <Aviso key={x} tono={t}>{x}</Aviso>)}
              </div>
            )}
            {informe
              ? <VistaPrevia informe={informe} fechaCorte={corte.fecha} campNombre={camp?.nombre || ''} modo={modoPrevia} onModo={cambiarModoPrevia} />
              : cargando ? <Esqueleto /> : null}
          </section>
          {!isMobile && acciones}
        </div>
        <NavPasos isMobile={isMobile} anterior={{ label: 'Redacción', onClick: () => irAPaso(2) }} />
      </>
    )
  }
}

function NavPasos({ anterior, siguiente, isMobile }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexDirection: isMobile ? 'column-reverse' : 'row', paddingBottom: 8 }}>
      {anterior && <Boton tono="fantasma" onClick={anterior.onClick} icono={<Icono.volver />} ancho={isMobile}>{anterior.label}</Boton>}
      {siguiente && (
        <div style={{ marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
          <Boton onClick={siguiente.onClick} grande ancho={isMobile}>{siguiente.label} <Icono.flecha /></Boton>
        </div>
      )}
    </div>
  )
}

function Esqueleto() {
  return (
    <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {[0, 1, 2].map(i => <div key={i} style={{ height: 64, borderRadius: 10, background: C.ruleSoft, opacity: 1 - i * 0.25 }} />)}
    </div>
  )
}

// Panel para escribir una observación general de la semana, sin sede.
// Se guarda en la pestaña bitacora (tipo "Toda la semana", sede vacía) y en
// el informe sale primero dentro de "Observaciones".
function ObservacionGeneral({ semana, bloqueado, onGuardada }) {
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const idLote = useRef(null)
  const guardarla = async () => {
    const t = texto.trim()
    if (!t || guardando) return
    const hoy = hoyIso()
    const fecha = hoy < semana.lunes ? semana.lunes : hoy > semana.domingo ? semana.viernes : hoy
    if (!idLote.current) idLote.current = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random())
    setGuardando(true); setError(null)
    try {
      await agregarBitacora([{ fecha, tipo: 'semana', sede: '', hora: '', motivo: t, resultado: '', acciones: '' }], idLote.current)
      setTexto(''); idLote.current = null
      onGuardada?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px dashed ${C.rule}` }}>
      <label htmlFor="obs-general" style={{ display: 'block', fontWeight: 800, fontSize: 14.5, color: C.ink, marginBottom: 4 }}>Sumar una observación general</label>
      <div style={{ fontSize: 12.5, color: C.inkSoft, marginBottom: 8, lineHeight: 1.45 }}>Para lo que no es de ninguna sede (la zona, el equipo, campañas, temas administrativos). Sale primero en «Observaciones» y Gemini la redacta como el resto.</div>
      <textarea id="obs-general" value={texto} onChange={e => setTexto(e.target.value)} rows={3} disabled={bloqueado || guardando}
        placeholder="Ej.: esta semana se reforzó la difusión en redes de toda la zona…"
        style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 8, border: `1px solid ${C.rule}`, fontFamily: F.body, fontSize: 14.5, lineHeight: 1.5, resize: 'vertical', background: bloqueado ? C.ruleSoft : '#fff' }} />
      {error && <div role="alert" style={{ color: C.crimson, fontSize: 12.5, marginTop: 6 }}>No se pudo guardar: {error}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <Boton tono={texto.trim() ? 'principal' : 'secundario'} onClick={guardarla} disabled={!texto.trim() || bloqueado || guardando}>
          {guardando ? 'Guardando…' : 'Agregar al informe'}
        </Boton>
      </div>
    </div>
  )
}

const chip = (color, fondo) => ({
  fontSize: 11.5, fontWeight: 700, color, background: fondo, borderRadius: 999, padding: '2px 9px', fontFamily: F.body, whiteSpace: 'nowrap',
})
const iconoCaja = {
  width: 34, height: 34, borderRadius: 9, background: C.celesteSoft, color: C.navy, display: 'grid', placeItems: 'center', flexShrink: 0,
}
const flecha = (isMobile) => ({
  width: isMobile ? 44 : 40, height: isMobile ? 44 : 40, borderRadius: 9, border: `1px solid ${C.rule}`, background: '#fff', color: C.navy,
  fontSize: 22, fontWeight: 800, cursor: 'pointer', lineHeight: 1, flexShrink: 0,
})
