import { useState, useRef, useEffect } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { obtenerLogEnvios, onAuthExpired, obtenerConfig, guardarConfig, confirmarEnvioLote } from '../hooks/useSheets'
import { C, F, panel, cifra } from '../lib/theme'
import ModalShell from '../components/ModalShell'
import Casillero from '../components/Casillero'
import { fmtFecha, fmtCorto, hoyIso, nombreCorto, estadoSede, ESTADOS_SEDE } from '../lib/formato'
// HTML del mail, destinos, armado de la tanda, cotejo y agrupado del registro:
// funciones puras en lib/envio.js (probadas en scripts/probar-envio.mjs)
import {
  esc, DEFAULT_TEMPLATE, buildEmailHTML, agruparRegistro, sinObjetivo, esPorFuera, normalizarPlantilla,
  destinosDe as destinosSegun, yaRecibieron as yaRecibieronSegun,
} from '../lib/envio'

const BORRADOR_KEY = 'ucasal_borrador_semana'

const getEstado = estadoSede
function estadoColor(est) {
  return ESTADOS_SEDE[est].color
}

// Convierte **texto** a <strong>texto</strong> — la única marca que alguien
// sin HTML necesita para resaltar algo en el mail — y su inversa, para poder
// mostrar de nuevo una plantilla guardada como texto editable.
const mdBoldToHtml = (s) => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
const htmlStrongToMd = (s) => s.replace(/<strong>([\s\S]*?)<\/strong>/g, '**$1**')

const CAMPOS_PLANTILLA_DEFAULT = {
  intro: 'Enviamos el resultado del **cómo vamos** al {{fecha}}',
  cierre: 'Quedamos a disposición por cualquier consulta.',
  // {{despedida}}: «¡Feliz fin de semana!» si el mail sale jueves o viernes,
  // «Saludos cordiales.» los otros días
  despedida: '{{despedida}}',
}

// Arma el HTML final a partir de 3 campos de texto plano — quien edita el
// mail no necesita ver nunca una etiqueta HTML ni los placeholders
// {{saludo}}/{{tabla}}, que son siempre automáticos.
function buildTemplateFromFields({ intro, cierre, despedida }) {
  const introHtml = mdBoldToHtml(esc(intro))
  const cierreHtml = mdBoldToHtml(esc(cierre))
  const despedidaHtml = mdBoldToHtml(esc(despedida)).replace(/\n/g, '<br>')
  return `<p>{{saludo}}:</p>
<p style="margin-top:6px">${introHtml}</p>
{{tabla}}
<p style="margin-top:8px">${cierreHtml}</p>
<p style="margin-top:10px">${despedidaHtml}</p>`
}

// Intenta separar una plantilla HTML guardada en los 3 campos del editor
// simple. Si no calza con esa forma (alguien la customizó a mano con otra
// estructura en modo avanzado), devuelve null y el editor abre en avanzado
// para no pisar nada.
function parseTemplateToFields(template) {
  const re = /^<p>\{\{saludo\}\}:<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>\s*\{\{tabla\}\}\s*<p[^>]*>([\s\S]*?)<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>\s*$/
  const m = String(template ?? '').trim().match(re)
  if (!m) return null
  return {
    intro: htmlStrongToMd(m[1]).trim(),
    cierre: htmlStrongToMd(m[2]).trim(),
    despedida: htmlStrongToMd(m[3]).replace(/<br\s*\/?>/gi, '\n').trim(),
  }
}

const campoLabelStyle = { display: 'block', fontSize: 10, fontWeight: 600, color: C.inkSoft, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6, fontFamily: F.body }
const campoFieldStyle = { width: '100%', padding: '10px 12px', border: `1px solid ${C.rule}`, borderRadius: 8, fontSize: 13, fontFamily: F.body, lineHeight: 1.5, resize: 'vertical' }
const linkBtnStyle = { fontSize: 11, color: C.inkSoft, fontFamily: F.body, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 0 }

// Editor de la plantilla del email. Por defecto, 3 campos de texto plano sin
// ninguna etiqueta HTML a la vista — el saludo y la tabla de resultados se
// arman solos. Si la plantilla guardada ya tenía HTML propio que no calza
// con esa forma (editado antes a mano en modo avanzado), abre directo en
// avanzado para no pisar nada.
function EditorPlantillaModal({ template, sedeEjemplo, campNombre, onClose, onGuardado }) {
  const camposIniciales = parseTemplateToFields(normalizarPlantilla(template))
  const [modo, setModo] = useState(camposIniciales ? 'simple' : 'avanzado')
  const [campos, setCampos] = useState(camposIniciales || CAMPOS_PLANTILLA_DEFAULT)
  const [texto, setTexto] = useState(normalizarPlantilla(template))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const textoFinal = modo === 'simple' ? buildTemplateFromFields(campos) : texto

  const handleGuardar = async () => {
    setGuardando(true); setError(null)
    try {
      await guardarConfig({ EMAIL_TEMPLATE: textoFinal })
      onGuardado(textoFinal)
      onClose()
    } catch (e) { setError(e.message) }
    setGuardando(false)
  }

  const handleRestaurar = () => {
    setCampos(CAMPOS_PLANTILLA_DEFAULT)
    setTexto(DEFAULT_TEMPLATE)
  }

  const irAAvanzado = () => { setTexto(textoFinal); setError(null); setModo('avanzado') }
  const irASimple = () => {
    const parsed = parseTemplateToFields(texto)
    if (parsed) { setCampos(parsed); setError(null); setModo('simple') }
    else setError('Este HTML tiene una estructura personalizada — no se puede pasar al editor simple sin perder cambios. Podés seguir en modo avanzado.')
  }

  const preview = sedeEjemplo ? buildEmailHTML(sedeEjemplo, campNombre, textoFinal) : ''

  return (
    <ModalShell onClose={onClose} cerrable={!guardando} maxWidth={940}
      title="Texto del mail semanal"
      sub={modo === 'simple'
        ? 'El saludo y la tabla con los números de cada sede se arman solos: acá se edita el resto del mensaje'
        : <>Marcadores: <code>{'{{saludo}}'}</code> <code>{'{{fecha}}'}</code> <code>{'{{tabla}}'}</code> <code>{'{{despedida}}'}</code></>}>
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', gap: 0 }}>
          <div style={{ flex: 1, padding: '16px 20px', borderRight: `1px solid ${C.rule}`, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {modo === 'simple' ? (
              <>
                <div>
                  <label style={campoLabelStyle}>
                    Introducción <span style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0 }}>· podés usar {'{{fecha}}'} y **negrita**</span>
                  </label>
                  <textarea value={campos.intro} onChange={e => setCampos(c => ({ ...c, intro: e.target.value }))} rows={3} style={campoFieldStyle} />
                </div>
                <div>
                  <label style={campoLabelStyle}>Mensaje de cierre</label>
                  <textarea value={campos.cierre} onChange={e => setCampos(c => ({ ...c, cierre: e.target.value }))} rows={2} style={campoFieldStyle} />
                </div>
                <div>
                  <label style={campoLabelStyle}>
                    Despedida <span style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0 }}>· {'{{despedida}}'} pone «¡Feliz fin de semana!» si sale jueves o viernes y «Saludos cordiales.» los otros días</span>
                  </label>
                  <textarea value={campos.despedida} onChange={e => setCampos(c => ({ ...c, despedida: e.target.value }))} rows={2} style={campoFieldStyle} />
                </div>
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <button onClick={handleRestaurar} style={linkBtnStyle}>Restaurar textos predeterminados</button>
                  <button onClick={irAAvanzado} style={linkBtnStyle}>Editar el HTML directamente (avanzado) →</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 10, fontWeight: 600, color: C.inkSoft, textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: F.body }}>HTML de la plantilla</div>
                <textarea value={texto} onChange={e => setTexto(e.target.value)} spellCheck={false} style={{
                  flex: 1, minHeight: 320, padding: 12, border: `1px solid ${C.rule}`, borderRadius: 8,
                  fontSize: 12, fontFamily: F.mono, lineHeight: 1.6, resize: 'vertical',
                }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <button onClick={handleRestaurar} style={linkBtnStyle}>Restaurar plantilla predeterminada</button>
                  <button onClick={irASimple} style={linkBtnStyle}>← Volver al editor simple</button>
                </div>
              </>
            )}
          </div>
          <div style={{ flex: 1, padding: '16px 20px', background: C.paper }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: C.inkSoft, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8, fontFamily: F.body }}>
              Vista previa {sedeEjemplo ? `· ${sedeEjemplo.sede}` : ''}
            </div>
            {sedeEjemplo ? (
              <VistaMail html={preview} style={{ border: `1px solid ${C.rule}`, borderRadius: 8 }} />
            ) : (
              <div style={{ fontSize: 12, color: C.inkSoft }}>No hay datos de sedes todavía para previsualizar.</div>
            )}
          </div>
        </div>

        <div style={{ padding: '14px 20px', borderTop: `1px solid ${C.rule}`, display: 'flex', gap: 8, justifyContent: 'flex-end', flexShrink: 0 }}>
          {error && <div role="alert" style={{ color: C.crimson, fontSize: 13, marginRight: 'auto', alignSelf: 'center', maxWidth: 380 }}>{error}</div>}
          <button onClick={onClose} disabled={guardando} className="btn-press" style={btnSec}>Cancelar</button>
          <button onClick={handleGuardar} disabled={guardando} className="btn-press" style={{ ...btnPri, opacity: guardando ? 0.6 : 1 }}>
            {guardando ? 'Guardando…' : 'Guardar el texto'}
          </button>
        </div>
    </ModalShell>
  )
}

// Ayuda breve: se abre al pasar el mouse, con el teclado o tocándola
function TooltipHelp({ text }) {
  const [show, setShow] = useState(false)
  const id = useRef('ayuda-' + Math.random().toString(36).slice(2)).current
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <button type="button" aria-describedby={show ? id : undefined} aria-label="Ayuda"
        onFocus={() => setShow(true)} onBlur={() => setShow(false)} onClick={() => setShow(v => !v)}
        style={{
          fontSize: 11.5, color: C.inkSoft, cursor: 'help', border: `1px solid ${C.rule}`, background: '#fff',
          borderRadius: '50%', width: 20, height: 20, padding: 0, fontWeight: 700, fontFamily: F.body,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        }}>?</button>
      {show && (
        <span role="tooltip" id={id} style={{
          position: 'absolute', top: 'calc(100% + 8px)', left: -10,
          background: C.ink, color: '#fff', fontSize: 12.5, fontFamily: F.body, fontWeight: 400,
          padding: '8px 12px', borderRadius: 8, zIndex: 99, width: 270, textAlign: 'left', lineHeight: 1.5,
          boxShadow: '0 10px 28px -10px rgba(0,0,0,.5)',
        }}>{text}</span>
      )}
    </span>
  )
}

// Botón redondo dentro de un chip de "Enviadas" (↻ reenviar, ✕ sacar marca):
// se ve de 20 px, pero en el celular el área que se toca es de 44 px
const botonChip = (isMobile) => ({
  border: 'none', background: 'transparent', color: '#0B6B49', padding: 0, flexShrink: 0,
  width: isMobile ? 44 : 20, height: isMobile ? 44 : 20, margin: isMobile ? '-12px -12px -12px -10px' : 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
})
const circuloChip = {
  width: 20, height: 20, borderRadius: '50%', background: 'rgba(15,138,95,0.16)', fontSize: 11, lineHeight: 1,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

const btnPri = { height: 40, padding: '0 18px', borderRadius: 8, fontSize: 14, fontWeight: 800, fontFamily: F.body, background: C.navy, color: '#fff', border: 'none', cursor: 'pointer' }
const btnSec = { height: 40, padding: '0 16px', borderRadius: 8, fontSize: 14, fontWeight: 600, fontFamily: F.body, background: '#fff', color: C.ink, border: `1px solid ${C.rule}`, cursor: 'pointer' }

// Modal preview de email por sede
function PreviewModal({ sede, destinos = [], yaRecibieron = [], campNombre, template, onClose, onSend, onPorFuera, bloqueado = false }) {
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState(null)
  const htmlBase = buildEmailHTML(sede, campNombre, template)

  // El envío puede fallar de verdad: si falla, el modal queda abierto con el
  // error en vez de cerrarse como si hubiera salido todo bien.
  const handleSend = async () => {
    setEnviando(true)
    setErrorEnvio(null)
    try {
      await onSend(sede)
    } catch (e) {
      setErrorEnvio(e?.message || 'No se pudo enviar')
      setEnviando(false)
      return
    }
    setEnviando(false)
    onClose()
  }

  return (
    <ModalShell onClose={onClose} cerrable={!enviando} maxWidth={640} title={`Mail para ${sede.sede}`} sub={destinos.length ? `Para: ${destinos.join(', ')}${yaRecibieron.length ? ` (ya lo recibió ${yaRecibieron.join(', ')})` : ''}` : 'Para: sin email cargado'}>
      <div style={{ flex: 1, overflow: 'auto', padding: '18px 20px', fontFamily: F.body }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: C.inkSoft, marginBottom: 8 }}>Así le llega</div>
        <VistaMail html={htmlBase} style={{ border: `1px solid ${C.rule}`, borderRadius: 10, boxShadow: '0 1px 0 rgba(14,23,51,.04)' }} />
      </div>
      <div style={{ padding: '14px 20px', borderTop: `1px solid ${C.rule}`, display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
        {errorEnvio && <div role="alert" style={{ marginRight: 'auto', fontSize: 13, color: C.danger }}>No salió: {errorEnvio}</div>}
        <button onClick={onClose} disabled={enviando} className="btn-press" style={btnSec}>Cerrar</button>
        {onPorFuera && (
          <button onClick={() => onPorFuera(sede)} disabled={enviando || bloqueado || !sede.email}
            title="Cele ya le mandó el mail por fuera de la app: marcarla como enviada sin mandar nada"
            className="btn-press" style={{ ...btnSec, borderStyle: 'dashed', color: C.inkSoft, opacity: (enviando || bloqueado || !sede.email) ? 0.6 : 1 }}>
            Ya se mandó por fuera
          </button>
        )}
        <button onClick={handleSend} disabled={enviando || bloqueado || !sede.email || sinObjetivo(sede)} className="btn-press" style={{ ...btnPri, opacity: (enviando || bloqueado || !sede.email || sinObjetivo(sede)) ? 0.6 : 1 }}>
          {enviando ? 'Enviando…' : destinos.length > 1 ? `Enviar los ${destinos.length} mails` : yaRecibieron.length ? `Enviar a ${destinos[0]}` : 'Enviar solo este mail'}
        </button>
      </div>
    </ModalShell>
  )
}

function ConfirmModal({ title, sub, items, footNote, onClose, onConfirm, confirmLabel }) {
  return (
    <ModalShell onClose={onClose} maxWidth={520} title={title} sub={sub}>
      <div style={{ padding: 20, fontFamily: F.body, overflow: 'auto' }}>
        <div style={{ maxHeight: 240, overflowY: 'auto', marginBottom: 12, border: `1px solid ${C.rule}`, borderRadius: 10 }}>
          {items.map((d, i) => (
            <div key={d.cod_sede} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 14px', borderTop: i ? `1px solid ${C.ruleSoft}` : 'none', fontSize: 13.5 }}>
              <span style={{ fontWeight: 600, color: C.ink }}>{d.sede}</span>
              <span style={{ color: d.email && !d.nota ? C.inkSoft : C.crimson, fontSize: 12.5, textAlign: 'right' }}>{d.nota || d.email || 'sin email: no se envía'}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 13, color: C.inkSoft, marginBottom: 16, lineHeight: 1.5 }}>{footNote}</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onClose} className="btn-press" style={btnSec}>Cancelar</button>
          <button onClick={onConfirm} className="btn-press" style={btnPri}>{confirmLabel}</button>
        </div>
      </div>
    </ModalShell>
  )
}

export default function Envio({ data, copied, dirEnviadas = {}, envio, lanzarTanda, enviarSede, addLogEnvio, campanas, campanaActiva, guardarSemana, siglas = {}, porFuera = new Set(), marcarPorFuera, desmarcarPorFuera }) {
  const [seleccion, setSeleccion] = useState({})
  // La tanda en curso (progreso, registro y candado) vive en useSheets: si
  // Cele cambia de sección y vuelve, la ve igual y no puede lanzar otra.
  const { enviando, ocupado, progreso, log, sedeEnCurso } = envio
  const [modalConfirm, setModalConfirm] = useState(false)
  const [modalConfirmReenvio, setModalConfirmReenvio] = useState(false)
  const [previewSede, setPreviewSede] = useState(null)
  const [mostrarNueva, setMostrarNueva] = useState(false)
  // Fecha local (toISOString da la fecha UTC: a la noche en Argentina ya es "mañana")
  const [nuevaFecha, setNuevaFecha] = useState(hoyIso)
  const [valores, setValores] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState(null)
  const [modoReemplazarSemana, setModoReemplazarSemana] = useState(false)
  const [confirmoBajas, setConfirmoBajas] = useState(false) // "revisé las que bajan"
  const [falloRelectura, setFalloRelectura] = useState(null) // la planilla guardó algo distinto
  const [logEnvios, setLogEnvios] = useState([])
  const [cargandoLog, setCargandoLog] = useState(false)
  const [errorLog, setErrorLog] = useState(null)
  const [mostrarLog, setMostrarLog] = useState(false)
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE)
  const [mostrarEditorPlantilla, setMostrarEditorPlantilla] = useState(false)
  const [confirmando, setConfirmando] = useState({})
  const [marcarFuera, setMarcarFuera] = useState(null) // sede a marcar como enviada por fuera
  const [quitarFuera, setQuitarFuera] = useState(null) // sede a la que se le saca esa marca
  const logRef = useRef(null)
  // En el celular los botones de cada fila miden 44 px de alto (dedo)
  const isMobile = useIsMobile()
  const alto = isMobile ? 44 : 30

  // Cargar la plantilla de email guardada (si nunca se editó, usa la de siempre)
  useEffect(() => {
    obtenerConfig()
      .then(cfg => { if (cfg?.EMAIL_TEMPLATE) setTemplate(normalizarPlantilla(cfg.EMAIL_TEMPLATE)) })
      .catch(() => {}) // si falla, se sigue usando DEFAULT_TEMPLATE
  }, [])

  // Restaurar el borrador de "Registrar nueva semana" si quedó guardado de
  // una sesión que expiró a mitad de la carga manual (ver useEffect de abajo).
  useEffect(() => {
    const raw = sessionStorage.getItem(BORRADOR_KEY)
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

  // Si la sesión expira mientras el formulario de "Nueva semana" está abierto,
  // guardamos lo que Cele ya tenía cargado para no perder el trabajo al re-loguearse.
  useEffect(() => {
    return onAuthExpired(() => {
      if (mostrarNueva) {
        sessionStorage.setItem(BORRADOR_KEY, JSON.stringify({ campanaActiva, nuevaFecha, valores }))
      }
    })
  }, [mostrarNueva, campanaActiva, nuevaFecha, valores])

  const camp = campanas?.find(c => c.id === campanaActiva)
  const cerrada = camp?.estado === 'cerrada'
  const pendientes = data.filter(d => !copied[d.cod_sede])
  const enviadas   = data.filter(d => copied[d.cod_sede])
  // "Reenviar todos" no incluye las que Cele mandó por fuera de la app
  const reenviables = enviadas.filter(d => !porFuera.has(String(d.cod_sede)))
  const seleccionadas = Object.keys(seleccion).filter(c => seleccion[c])
  const aEnviar = seleccionadas.length > 0
    ? data.filter(d => seleccionadas.includes(String(d.cod_sede)) && !copied[d.cod_sede])
    : pendientes

  // Cada dirección de una sede recibe su propio mail (Make no acepta varias
  // en "To"). Al mandar una sede pendiente sale solo a las direcciones que
  // todavía no recibieron este corte: si a Morón se le agrega un mail, tocar
  // Morón le manda solo al nuevo. Si ya las recibieron todas, es un reenvío.
  const yaRecibieron = (d) => yaRecibieronSegun(d, dirEnviadas)
  const destinosDe = (d) => destinosSegun(d, dirEnviadas)
  const mailsDe = (lista) => lista.filter(d => !sinObjetivo(d)).reduce((n, d) => n + destinosDe(d).length, 0)

  // El registro de la tanda baja solo a medida que se llena
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [log.length])

  const toggleSel = (cod) => setSeleccion(prev => ({ ...prev, [cod]: !prev[cod] }))
  const selAll = () => { const n = {}; pendientes.forEach(d => { n[d.cod_sede] = true }); setSeleccion(n) }
  const deselAll = () => setSeleccion({})

  // Envío suelto (vista previa): pasa por el mismo candado que la tanda
  const enviarUno = (d) => enviarSede(d, { template, campNom: camp?.nombre || '' })

  // Reenvío individual de una sede ya marcada como enviada — no toca la
  // selección, solo un indicador puntual en ese chip y una línea en el registro.
  const confirmarPorFuera = async (d) => {
    setMarcarFuera(null)
    try { await marcarPorFuera(d, camp?.nombre || '') }
    catch (e) { addLogEnvio(`✗ No se pudo marcar ${d.sede}: ${e?.message || 'error'}`, 'error') }
  }
  const quitarPorFuera = async (d) => {
    setQuitarFuera(null)
    try { await desmarcarPorFuera(d, camp?.nombre || '') }
    catch (e) { addLogEnvio(`✗ No se pudo desmarcar ${d.sede}: ${e?.message || 'error'}`, 'error') }
  }

  const reenviarUno = async (d) => {
    try {
      await enviarSede(d, { template, campNom: camp?.nombre || '', esReenvio: true })
      addLogEnvio(`✓ ${d.sede} (reenviado)`, 'ok')
    } catch {
      addLogEnvio(`✗ Error al reenviar ${d.sede}`, 'error')
    }
  }

  // La tanda corre en useSheets (sobrevive al cambio de sección)
  const enviarTodos = () => lanzarTanda(aEnviar, { template, campNom: camp?.nombre || '' }).then(() => setSeleccion({}))
  const reenviarTodos = () => lanzarTanda(reenviables, { esReenvio: true, template, campNom: camp?.nombre || '' })

  // ── Carga a mano: los mismos cuidados que con el Excel ─────────────────
  // Antes un valor vacío o con decimales se guardaba como 0 sin aviso.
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
        setMostrarNueva(false); setValores({}); setModoReemplazarSemana(false); setConfirmoBajas(false)
      }
    } catch (e) {
      // Si el error es "ya existe", ofrecer reemplazar (misma lógica que ExcelUploader)
      if (e.message && e.message.includes('Ya existe')) {
        setModoReemplazarSemana(true)
      } else {
        setErrorGuardar(e.message)
      }
    }
    setGuardando(false)
  }

  const toggleLog = async () => {
    const next = !mostrarLog
    setMostrarLog(next)
    if (next) {
      setCargandoLog(true)
      setErrorLog(null)
      try {
        const datos = await obtenerLogEnvios(300)
        setLogEnvios(datos)
      } catch (e) {
        // Antes el error se tragaba y se veía "Todavía no hay envíos", que
        // es justo lo contrario de lo que pasó.
        setErrorLog(e?.message === 'AUTH_REQUIRED' ? 'La sesión venció: volvé a entrar.' : 'No se pudo leer el registro. Probá de nuevo en un rato.')
      }
      setCargandoLog(false)
    }
  }

  // Agrupar el log en tandas (ver agruparRegistro en lib/envio.js)
  const logAgrupado = agruparRegistro(logEnvios)

  const handleConfirmarLote = async (g) => {
    const key = `${g.fecha} ${g.hora}`
    setConfirmando(prev => ({ ...prev, [key]: true }))
    try {
      // Una tanda puede abarcar varios minutos: se confirma cada uno
      for (const m of g.minutos) await confirmarEnvioLote(m.fecha, m.hora)
      const datos = await obtenerLogEnvios(300)
      setLogEnvios(datos)
    } catch { /* silencioso — se puede reintentar */ }
    setConfirmando(prev => ({ ...prev, [key]: false }))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontFamily: F.body }}>

      {previewSede && (
        <PreviewModal
          sede={previewSede}
          destinos={destinosDe(previewSede)}
          yaRecibieron={copied[previewSede.cod_sede] ? [] : yaRecibieron(previewSede)}
          campNombre={camp?.nombre || ''}
          template={template}
          onClose={() => setPreviewSede(null)}
          onSend={enviarUno}
          onPorFuera={copied[previewSede.cod_sede] ? null : (d) => { setPreviewSede(null); setMarcarFuera(d) }}
          bloqueado={ocupado}
        />
      )}

      {mostrarEditorPlantilla && (
        <EditorPlantillaModal
          template={template}
          sedeEjemplo={data[0]}
          campNombre={camp?.nombre || ''}
          onClose={() => setMostrarEditorPlantilla(false)}
          onGuardado={setTemplate}
        />
      )}

      {/* Casilleros: uno por sede, se llenan a medida que sale cada mail */}
      <div style={{ ...panel({ padding: '18px 22px' }), display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ ...cifra(40), color: C.ink }}>{enviadas.length}</span>
          <span style={{ fontSize: 15, color: C.inkSoft }}>de <strong style={{ color: C.ink, fontFamily: F.mono }}>{data.length}</strong> mails enviados</span>
        </div>
        {/* El tablero de envío: una placa por sede (con su sigla y siempre en
            el mismo lugar, en orden alfabético) que se enciende cuando sale
            su mail. Luz roja: la sede no tiene email cargado. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flex: 1, minWidth: 260 }}>
          {[...data].sort((a, b) => nombreCorto(a.sede).localeCompare(nombreCorto(b.sede))).map(d => {
            const ok = !!copied[d.cod_sede]
            const sinEmail = !String(d.email || '').trim()
            const sinObj = sinObjetivo(d)
            return (
              <Casillero key={d.cod_sede} compacto
                sigla={siglas[String(d.cod_sede)]} estado="cumplio" encendido={ok} alerta={!ok && (sinEmail || sinObj)}
                etiqueta={`${nombreCorto(d.sede)}: ${ok ? 'mail enviado' : sinObj ? 'sin objetivo: no se envía' : sinEmail ? 'sin email cargado' : 'sin enviar'}`}
              />
            )
          })}
        </div>
        {pendientes.length === 0 && data.length > 0 && (
          <span style={{ fontSize: 13.5, fontWeight: 700, color: C.ok }}>Corte enviado completo</span>
        )}
      </div>

      {/* Panel de envío */}
      {!cerrada && (
        <div style={{ background: C.paperRaised, border: `1px solid ${C.rule}`, borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ background: C.ink, padding: '16px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontFamily: F.display, color: '#fff', fontWeight: 800, fontStretch: '108%', fontSize: 19 }}>Mails del corte {data[0]?.fecha ? fmtFecha(data[0].fecha).slice(0, 5) : ''}</div>
              <div style={{ color: 'rgba(255,255,255,.68)', fontSize: 13, marginTop: 3, fontFamily: F.body }}>
                Salen desde mcrossi@ucasal.edu.ar · {seleccionadas.length > 0 ? `${aEnviar.length} seleccionadas` : `${pendientes.length} sin enviar`}
              </div>
            </div>
            <div className="envio-acciones" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {!enviando && (
                <button onClick={() => setMostrarEditorPlantilla(true)} className="btn-press" style={{
                  height: 40, padding: '0 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, fontFamily: F.body,
                  background: 'rgba(255,255,255,.1)', color: '#fff', border: '1px solid rgba(255,255,255,.28)', cursor: 'pointer',
                }}>
                  Editar el texto del mail
                </button>
              )}
              {pendientes.length > 0 && !enviando && (
                <button onClick={() => setModalConfirm(true)} disabled={ocupado} className="btn-press" style={{ height: 44, padding: '0 20px', borderRadius: 10, fontSize: 15, fontWeight: 800, fontFamily: F.body, background: C.celeste, color: C.ink, border: 'none', cursor: ocupado ? 'not-allowed' : 'pointer', opacity: ocupado ? 0.5 : 1 }}>
                  {mailsDe(aEnviar) === 1 ? 'Enviar 1 mail' : `Enviar ${mailsDe(aEnviar)} mails`}
                </button>
              )}
              {enviando && <div role="status" style={{ color: '#fff', fontSize: 14, fontWeight: 700 }}>Enviando… <span style={{ fontFamily: F.mono }}>{progreso}%</span></div>}
            </div>
          </div>

          {progreso > 0 && (
            <div style={{ height: 3, background: C.ruleSoft }}>
              <div style={{ width: `${progreso}%`, height: '100%', background: C.celeste, transition: 'width 0.3s' }} />
            </div>
          )}

          {log.length > 0 && (
            <div style={{ padding: '12px 24px', borderBottom: `1px solid ${C.ruleSoft}` }}>
              <div ref={logRef} style={{ background: C.ink, borderRadius: 8, padding: '12px 16px', height: 180, overflowY: 'auto', fontFamily: F.mono, fontSize: 12 }}>
                {log.map((l, i) => (
                  <div key={i} style={{ color: l.tipo === 'ok' ? '#7fc9a0' : l.tipo === 'error' ? '#e8828a' : 'rgba(255,255,255,.5)', lineHeight: 1.8 }}>
                    <span style={{ color: 'rgba(255,255,255,.35)', marginRight: 8 }}>{l.ts}</span>{l.msg}
                  </div>
                ))}
              </div>
            </div>
          )}

          {pendientes.length > 0 && (
            <div style={{ padding: '16px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px 10px', marginBottom: 12, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, whiteSpace: 'nowrap' }}>
                  Pendientes <span style={{ fontFamily: F.mono, fontWeight: 500, color: C.inkSoft, fontSize: 12.5 }}>{pendientes.length}</span>
                </div>
                <TooltipHelp text="Si no tildás ninguna, se envían todas las pendientes. Tildá algunas para mandar solo esas. “Ver” muestra cómo le llega el mail a esa sede." />
                <div style={{ flex: 1 }} />
                <span style={{ display: 'flex', gap: 10 }}>
                  <button onClick={selAll} style={{ fontSize: 13, color: C.navy, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, fontFamily: F.body, whiteSpace: 'nowrap', padding: '4px 0' }}>Seleccionar todas</button>
                  <button onClick={deselAll} style={{ fontSize: 13, color: C.inkSoft, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F.body, whiteSpace: 'nowrap', padding: '4px 0' }}>Limpiar selección</button>
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflowY: 'auto', border: `1px solid ${C.rule}`, borderRadius: 10 }}>
                {pendientes.map(d => {
                  const sel = seleccion[d.cod_sede]
                  const pct = d.pct
                  const color = estadoColor(getEstado(d))
                  return (
                    <div key={d.cod_sede} style={{
                      display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px',
                      background: sel ? C.celesteSoft : '#fff',
                      borderBottom: `1px solid ${C.ruleSoft}`,
                      transition: 'background 0.15s',
                    }}>
                      <div role="checkbox" aria-checked={!!sel} tabIndex={0} aria-label={`Seleccionar ${d.sede}`}
                        onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleSel(d.cod_sede) } }}
                        onClick={() => toggleSel(d.cod_sede)} style={{
                        // en el celu el área que se toca es de 44 px aunque la casilla se vea de 18
                        width: isMobile ? 44 : 18, height: isMobile ? 44 : 18, margin: isMobile ? '-13px -8px -13px -13px' : 0,
                        flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <span style={{
                          width: 18, height: 18, borderRadius: 5, boxSizing: 'border-box',
                          border: `2px solid ${sel ? C.navy : C.rule}`, background: sel ? C.navy : '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {sel && <span style={{ color: '#fff', fontSize: 10, lineHeight: 1 }}>✓</span>}
                        </span>
                      </div>
                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontWeight: 700, fontSize: 13.5, color: C.ink, fontFamily: F.body }}>{d.sede}</span>
                        {sinObjetivo(d) && (
                          <span style={{ fontSize: 12, color: C.crimson, fontWeight: 700, fontFamily: F.body }}>Sin objetivo: no se envía</span>
                        )}
                        {yaRecibieron(d).length > 0 && (
                          <span style={{ fontSize: 12, color: C.inkSoft, fontFamily: F.body, overflowWrap: 'anywhere' }}>
                            Falta <strong style={{ color: C.navy }}>{destinosDe(d).join(', ')}</strong> · ya salió a {yaRecibieron(d).join(', ')}
                          </span>
                        )}
                      </span>
                      <span className="hide-mobile" style={{ fontSize: 12.5, color: d.email ? C.inkSoft : C.crimson, fontWeight: d.email ? 400 : 700 }}>{d.email || 'Falta el email'}</span>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.ink, minWidth: 44, textAlign: 'right', fontFamily: F.mono, display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />{pct}%
                      </span>
                      <button
                        onClick={() => setPreviewSede(d)}
                        style={{
                          height: alto, minWidth: isMobile ? 56 : undefined, padding: '0 12px', borderRadius: 7, fontSize: isMobile ? 13.5 : 12.5, fontWeight: 700, fontFamily: F.body,
                          border: `1px solid ${C.rule}`, background: '#fff', color: C.navy,
                          cursor: 'pointer', flexShrink: 0, transition: 'all 0.15s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = C.ink; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = C.ink }}
                        onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.color = C.navy; e.currentTarget.style.borderColor = C.rule }}
                      >
                        Ver
                      </button>
                      <button
                        onClick={() => setMarcarFuera(d)} disabled={ocupado || !d.email} className="hide-mobile"
                        title="Cele ya le mandó el mail por fuera de la app: marcarla como enviada sin mandar nada"
                        aria-label={`Marcar ${d.sede} como enviada por fuera de la app`}
                        style={{
                          height: alto, padding: '0 10px', borderRadius: 7, fontSize: 12, fontWeight: 600, fontFamily: F.body,
                          border: `1px dashed ${C.rule}`, background: '#fff', color: C.inkSoft,
                          cursor: ocupado || !d.email ? 'not-allowed' : 'pointer', flexShrink: 0, opacity: ocupado || !d.email ? 0.5 : 1,
                        }}
                      >
                        Enviado por fuera
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {enviadas.length > 0 && (
            <div style={{ padding: '12px 24px', borderTop: `1px solid ${C.ruleSoft}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.ink }}>
                  Enviadas <span style={{ fontFamily: F.mono, fontWeight: 500, color: C.inkSoft, fontSize: 12.5 }}>{enviadas.length}</span>
                </div>
                <TooltipHelp text="Para cuando un envío falló en el medio (por ejemplo, si el servicio de mails estaba caído) y hay que mandarlos de nuevo. El ↻ de cada sede reenvía solo ese." />
                <div style={{ flex: 1 }} />
                {!enviando && reenviables.length > 0 && (
                  <button onClick={() => setModalConfirmReenvio(true)} disabled={ocupado} style={{ ...btnSec, height: 34, fontSize: 13, cursor: ocupado ? 'not-allowed' : 'pointer', opacity: ocupado ? 0.5 : 1 }}>
                    Reenviar todos ({reenviables.length})
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobile ? '12px 8px' : 6 }}>
                {enviadas.map(d => {
                  // La que salió por fuera de la app se ve "en hueco": borde
                  // punteado y fondo claro, para distinguirla en el conjunto.
                  const fuera = porFuera.has(String(d.cod_sede))
                  return (
                  <span key={d.cod_sede} title={fuera ? 'Enviado por fuera de la app' : undefined} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontFamily: F.body,
                    background: fuera ? '#F6FBF8' : '#E3F4EC', color: '#0B6B49', borderRadius: 20,
                    border: fuera ? '1.5px dashed #6DBB95' : '1.5px solid transparent',
                    padding: '3px 5px 3px 11px', fontWeight: 600,
                  }}>
                    ✓ {d.sede}
                    {fuera ? (<>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: '#0B6B49', background: '#E3F4EC', borderRadius: 10, padding: '1px 7px', textTransform: 'uppercase', letterSpacing: '.04em' }}>por fuera</span>
                    <button
                      onClick={() => setQuitarFuera(d)} disabled={ocupado}
                      title="Sacar la marca de enviado por fuera" aria-label={`Sacar la marca de enviado por fuera a ${d.sede}`}
                      style={{ ...botonChip(isMobile), cursor: ocupado ? 'not-allowed' : 'pointer' }}
                    ><span style={circuloChip}>✕</span></button>
                    </>) : (
                    <button
                      onClick={() => reenviarUno(d)}
                      disabled={ocupado}
                      title="Reenviar este mail" aria-label={`Reenviar el mail a ${d.sede}`}
                      style={{
                        ...botonChip(isMobile),
                        cursor: sedeEnCurso === String(d.cod_sede) ? 'wait' : ocupado ? 'not-allowed' : 'pointer',
                        opacity: ocupado && sedeEnCurso !== String(d.cod_sede) ? 0.45 : 1,
                      }}
                    >
                      <span style={circuloChip}>{sedeEnCurso === String(d.cod_sede) ? '…' : '↻'}</span>
                    </button>
                    )}
                  </span>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Cargar un corte a mano (alternativa al Excel) */}
      {!cerrada && (
        <div style={{ ...panel(), overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 22px', borderBottom: mostrarNueva ? `1px solid ${C.rule}` : 'none', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontFamily: F.display, fontSize: 16, fontWeight: 800, fontStretch: '105%', color: C.ink }}>Cargar un corte a mano</div>
              <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 2 }}>Si no tenés el Excel: escribís el total de cada sede y se guarda como un corte más.</div>
            </div>
            {data.length > 0 ? (
              <button onClick={() => { setMostrarNueva(v => !v); setErrorGuardar(null); setModoReemplazarSemana(false); setFalloRelectura(null); setConfirmoBajas(false) }} className="btn-press"
                style={mostrarNueva ? btnSec : { ...btnSec, color: C.navy, fontWeight: 700 }}>
                {mostrarNueva ? 'Cerrar' : 'Cargar a mano'}
              </button>
            ) : (
              <span style={{ fontSize: 13, color: C.inkSoft }}>Para el primer corte de la campaña usá el Excel</span>
            )}
          </div>

          {mostrarNueva && data.length > 0 && (
            <div className="animate-fadeIn" style={{ padding: '18px 22px' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
                <label htmlFor="fecha-manual" style={{ fontSize: 13.5, fontWeight: 700, color: C.ink }}>Fecha del corte</label>
                <input id="fecha-manual" type="date" value={nuevaFecha} max={hoyIso()} onChange={e => { setNuevaFecha(e.target.value); setConfirmoBajas(false) }}
                  style={{ height: 38, padding: '0 10px', border: `1px solid ${C.rule}`, borderRadius: 8, fontSize: 14, fontFamily: F.body }} />
                <button onClick={() => { const p = {}; data.forEach(d => { p[d.cod_sede] = d.total }); setValores(p); setConfirmoBajas(false) }} style={{ ...btnSec, height: 38, fontSize: 13 }}>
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
                      style={{ width: 70, height: 32, padding: '0 8px', border: `1px solid ${C.rule}`, borderRadius: 6, fontSize: 14, fontWeight: 700, textAlign: 'right', fontFamily: F.mono }} />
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
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => handleGuardar(true)} disabled={!puedeGuardarManual} className="btn-press" style={{ ...btnPri, background: C.warnText, opacity: puedeGuardarManual ? 1 : 0.6 }}>
                      {guardando ? 'Reemplazando…' : 'Reemplazar el corte'}
                    </button>
                    <button onClick={() => setModoReemplazarSemana(false)} disabled={guardando} style={btnSec}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => handleGuardar(false)} disabled={!puedeGuardarManual} className="btn-press" style={{ ...btnPri, opacity: puedeGuardarManual ? 1 : 0.6 }}>
                    {guardando ? 'Guardando…' : `Guardar el corte del ${fmtFecha(nuevaFecha).slice(0, 5)}`}
                  </button>
                  <button onClick={() => { setMostrarNueva(false); setErrorGuardar(null); setFalloRelectura(null); setConfirmoBajas(false) }} style={btnSec}>Cancelar</button>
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
      )}

      {/* Registro de envíos (queda guardado en la planilla) */}
      <div style={{ ...panel(), overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 22px', borderBottom: mostrarLog ? `1px solid ${C.rule}` : 'none', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontFamily: F.display, fontSize: 16, fontWeight: 800, fontStretch: '105%', color: C.ink }}>Registro de envíos</div>
            <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 2 }}>Cada tanda de mails: cuándo salió, a quién y si se confirmó que llegó.</div>
          </div>
          <button onClick={toggleLog} className="btn-press" style={mostrarLog ? btnSec : { ...btnSec, color: C.navy, fontWeight: 700 }}>
            {mostrarLog ? 'Cerrar' : 'Ver el registro'}
          </button>
        </div>

        {mostrarLog && (
          <div className="animate-fadeIn" style={{ padding: '16px 22px' }}>
            {cargandoLog ? (
              <div style={{ padding: '20px 0', color: C.inkSoft, fontSize: 13.5 }}>Cargando el registro…</div>
            ) : errorLog ? (
              <div role="alert" style={{ padding: '20px 0', color: C.crimson, fontSize: 13.5 }}>{errorLog}</div>
            ) : logAgrupado.length === 0 ? (
              <div style={{ padding: '20px 0', color: C.inkSoft, fontSize: 13.5 }}>Todavía no hay envíos registrados.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 460, overflowY: 'auto' }}>
                {logAgrupado.map((g, i) => {
                  const ok = g.items.filter(it => it.estado === 'enviado').length
                  const err = g.items.filter(it => it.estado !== 'enviado').length
                  const resumenOk = g.resumenes.every(it => it.estado === 'enviado')
                  const key = `${g.fecha} ${g.hora}`
                  return (
                    <div key={i} style={{ border: `1px solid ${C.rule}`, borderRadius: 10, overflow: 'hidden', flexShrink: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: '#FAFBFD', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: 800, color: C.ink }}>{fmtFecha(g.fecha)}</span>
                        <span style={{ fontFamily: F.mono, fontSize: 12.5, color: C.inkSoft }}>{g.hora?.slice(0, 5)} hs</span>
                        {g.campana && <span style={{ fontSize: 12, color: C.inkSoft }}>· {g.campana}</span>}
                        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13, color: C.ok, fontWeight: 700 }}>{ok} enviados</span>
                          {err > 0 && <span style={{ fontSize: 13, color: C.crimson, fontWeight: 700 }}>{err} con error</span>}
                          {g.resumenes.length > 0 && (
                            <span style={{ fontSize: 12.5, color: C.inkSoft }}>resumen a Cele <strong style={{ color: resumenOk ? C.ok : C.crimson }}>{resumenOk ? '✓' : '✗'}</strong></span>
                          )}
                          {g.confirmado ? (
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: C.navy, background: C.celesteSoft, padding: '4px 10px', borderRadius: 20 }}>✓ Llegada confirmada</span>
                          ) : (
                            <button onClick={() => handleConfirmarLote(g)} disabled={confirmando[key]}
                              title="Marcalo solo si viste que los mails llegaron (en Gmail o porque una sede avisó)"
                              style={{ fontSize: 12.5, fontWeight: 700, color: '#6B4A00', background: '#FBF3E2', fontFamily: F.body, border: 'none', borderRadius: 20, padding: '5px 12px', cursor: 'pointer' }}>
                              {confirmando[key] ? 'Guardando…' : 'Confirmar que llegaron'}
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ padding: '10px 14px', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {g.items.map((it, j) => (
                          <span key={j} style={{
                            fontSize: 12, padding: '3px 9px', fontWeight: 600, borderRadius: 20,
                            background: it.estado === 'enviado' ? '#E3F4EC' : '#FBE7EA',
                            color: it.estado === 'enviado' ? '#0B6B49' : '#8E0C22',
                          }}>
                            {it.estado === 'enviado' ? '✓' : '✗'} {it.sede}{esPorFuera(it) ? ' · por fuera' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal confirmación masiva */}
      {modalConfirm && (
        <ConfirmModal
          title={mailsDe(aEnviar) === 1 ? '¿Enviar 1 mail?' : `¿Enviar ${mailsDe(aEnviar)} mails?`}
          sub="Salen desde mcrossi@ucasal.edu.ar, uno por dirección"
          items={aEnviar.map(d => ({ ...d, email: destinosDe(d).join(', '), nota: sinObjetivo(d) ? 'sin objetivo: no se envía' : null }))}
          footNote={'Cada sede recibe su propio mail con sus números. Para ver cómo le llega a una en particular, cancelá y tocá “Ver” en esa sede.'}
          onClose={() => setModalConfirm(false)}
          onConfirm={() => { setModalConfirm(false); enviarTodos() }}
          confirmLabel={mailsDe(aEnviar) === 1 ? 'Enviar el mail' : `Enviar los ${mailsDe(aEnviar)} mails`}
        />
      )}

      {/* Modal confirmación de reenvío masivo */}
      {marcarFuera && (
        <ConfirmModal
          title={`¿Marcar ${marcarFuera.sede} como enviada?`}
          sub="No se manda ningún mail desde la app"
          items={[marcarFuera]}
          footNote="Para cuando Cele ya le mandó el corte por fuera de la app. Queda en el registro como “por fuera”, deja de figurar pendiente y el envío automático no se lo repite. Se puede deshacer con la ✕ en Enviadas."
          onClose={() => setMarcarFuera(null)}
          onConfirm={() => confirmarPorFuera(marcarFuera)}
          confirmLabel="Marcar como enviada"
        />
      )}

      {quitarFuera && (
        <ConfirmModal
          title={`¿Sacar la marca a ${quitarFuera.sede}?`}
          sub="No se manda ningún mail desde la app"
          items={[quitarFuera]}
          footNote="Se borra del registro solo la marca de “enviado por fuera” de este corte. La sede vuelve a quedar pendiente."
          onClose={() => setQuitarFuera(null)}
          onConfirm={() => quitarPorFuera(quitarFuera)}
          confirmLabel="Sacar la marca"
        />
      )}

      {modalConfirmReenvio && (
        <ConfirmModal
          title={`¿Reenviar ${reenviables.length} mails?`}
          sub="A sedes que ya figuran como enviadas (no a las mandadas por fuera)"
          items={reenviables}
          footNote="Usalo solo si el envío anterior no llegó de verdad (por ejemplo, si el servicio de mails estaba caído): las sedes que sí lo recibieron lo van a recibir de nuevo."
          onClose={() => setModalConfirmReenvio(false)}
          onConfirm={() => { setModalConfirmReenvio(false); reenviarTodos() }}
          confirmLabel={`Reenviar los ${reenviables.length} mails`}
        />
      )}
    </div>
  )
}

// Vista previa del mail en un iframe sandbox sin allow-scripts: la
// plantilla es HTML editable y, si alguien metiera un <script> o un onerror,
// acá no corre ni puede leer la sesión de la app.
function VistaMail({ html, style }) {
  const [alto, setAlto] = useState(320)
  const doc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{margin:0;padding:16px;font-family:Arial,sans-serif;font-size:13px;line-height:1.7;color:#222;background:#fff}</style></head><body>${html}</body></html>`
  return (
    <iframe title="Vista previa del mail" sandbox="allow-same-origin" srcDoc={doc}
      onLoad={e => { try { setAlto(Math.min(900, e.target.contentDocument.body.scrollHeight + 4)) } catch { /* sin acceso */ } }}
      style={{ width: '100%', height: alto, display: 'block', background: '#fff', ...style }} />
  )
}
