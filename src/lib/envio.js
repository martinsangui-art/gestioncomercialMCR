// ════════════════════════════════════════════════════════════════════════
// Lógica pura del envío de mails (sin React ni red)
// ════════════════════════════════════════════════════════════════════════
// El HTML de cada mail, a qué direcciones va, cómo se arma una tanda, el
// cotejo contra log_envios y el agrupado del "Registro de envíos". Funciones
// puras para poder probarlas en Node: ver scripts/probar-envio.mjs.
import { fmtFecha, estadoSede, direccionesDe, hoyIso, ESTADOS_SEDE } from './formato.js'

// Escapa texto que viene de Sheets (editable por varias personas) antes de
// insertarlo en el HTML que se renderiza con dangerouslySetInnerHTML.
export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

// Plantilla por defecto — se usa si todavía no se cargó/guardó una propia
// desde el editor. Texto neutro en número (sirve con "Estimados", "Estimada
// Laura" o "Hola equipo") y despedida según el día del envío ({{despedida}}).
export const DEFAULT_TEMPLATE = `<p>{{saludo}}:</p>
<p style="margin-top:6px">Enviamos el resultado del <strong>cómo vamos</strong> al {{fecha}}</p>
{{tabla}}
<p style="margin-top:8px">Quedamos a disposición por cualquier consulta.</p>
<p style="margin-top:10px">{{despedida}}</p>`

// Textos de la plantilla de antes (diciembre 2026) que se corrigen solos en
// las plantillas guardadas: "Estimados" + "puedas" no concordaba y "Feliz fin
// de semana" salía aunque el mail se mandara un martes. Solo se reemplazan
// esos textos exactos; lo que Cele haya escrito distinto queda como está.
const TEXTOS_VIEJOS = [
  ['Quedamos a disposición para cualquier consulta o duda que puedas tener.', 'Quedamos a disposición por cualquier consulta.'],
  ['Feliz fin de semana.<br>Saludos!', '{{despedida}}'],
]
export function normalizarPlantilla(template) {
  let t = String(template ?? '')
  TEXTOS_VIEJOS.forEach(([viejo, nuevo]) => { t = t.split(viejo).join(nuevo) })
  return t
}

// Asunto del mail a cada sede
export const asuntoMail = (campNom, fecha) => `Cómo vamos — ${campNom} — ${fmtFecha(fecha)}`

// Despedida según el día en que sale el mail (fecha 'yyyy-mm-dd' de Buenos
// Aires): "fin de semana" solo jueves y viernes.
export function despedidaPara(fechaEnvio = hoyIso()) {
  const dia = new Date(String(fechaEnvio).slice(0, 10) + 'T12:00:00Z').getUTCDay() // 0 = domingo
  return dia === 4 || dia === 5 ? '¡Feliz fin de semana!<br>Saludos.' : 'Saludos cordiales.'
}

export function renderTemplate(template, vars) {
  return String(template ?? '').replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '')
}

// La "tabla" del mail: una tarjeta de una sola columna de datos (rótulo a la
// izquierda, número a la derecha) que no se parte en el celular: entra en
// 320 px sin media queries, así funciona igual en Gmail, Outlook y Apple Mail.
// Arriba, la cifra grande con el color del estado y una frase que dice si
// está bien o mal; estilos en línea, sin clases (Gmail las ignora a veces).
export function buildTablaHTML(d, campNombre) {
  const est = ESTADOS_SEDE[estadoSede(d)]
  const faltan = Math.max(0, (Number(d.objetivo) || 0) - (Number(d.total) || 0))
  const frase = estadoSede(d) === 'cumplio' ? '¡Objetivo cumplido!'
    : estadoSede(d) === 'cero' ? 'Todavía sin inscriptos en este corte'
    : `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan} para el objetivo`
  const avance = Math.max(0, Math.min(Number(d.pct) || 0, 100))
  const varTxt = d.var === null || d.var === undefined ? null
    : d.var > 0 ? `+${d.var}` : d.var < 0 ? `${d.var}` : 'sin cambios'
  const rot = 'padding:8px 14px;border-top:1px solid #E9EDF3;color:#5A6480;font-size:13px;line-height:1.35'
  const val = 'padding:8px 14px;border-top:1px solid #E9EDF3;text-align:right;font-weight:bold;font-size:14px;line-height:1.35;white-space:nowrap'
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px;border-collapse:collapse;margin:12px 0;font-family:Arial,Helvetica,sans-serif;color:#0E1733;border:1px solid #DCE1EA">
  <tr><td colspan="2" style="background:#0E1733;border-bottom:3px solid #C8102E;padding:10px 14px;color:#ffffff;font-size:15px;font-weight:bold">${esc(d.sede)} <span style="font-weight:normal;color:#B8C3DC;font-size:12px">· Cód. ${esc(d.cod_sede)}</span></td></tr>
  <tr><td colspan="2" style="padding:14px 14px 0"><span style="font-size:34px;font-weight:bold;line-height:1;color:${est.texto}">${d.pct}%</span><span style="font-size:13px;color:#5A6480">&nbsp; de cumplimiento</span></td></tr>
  <tr><td colspan="2" style="padding:10px 14px 12px"><div style="background:#E9EDF3;height:8px;border-radius:4px;overflow:hidden;font-size:0;line-height:0"><div style="width:${avance}%;height:8px;background:${est.color};border-radius:4px"></div></div><div style="font-size:13px;font-weight:bold;color:${est.texto};margin-top:8px">${frase}</div></td></tr>
  <tr><td style="${rot}">Objetivo ${esc(campNombre)}</td><td style="${val}">${d.objetivo}</td></tr>
  <tr><td style="${rot}">Inscriptos al ${fmtFecha(d.fecha)}</td><td style="${val}">${d.total}</td></tr>${varTxt === null ? '' : `
  <tr><td style="${rot}">Variación vs. corte anterior</td><td style="${val};color:${d.var > 0 ? '#0B7A53' : d.var < 0 ? '#C8102E' : '#5A6480'}">${varTxt}</td></tr>`}
</table>`
}

// Firma de Cele al pie de cada mail a las sedes. Va como imagen alojada en
// la propia web (public/ → GitHub Pages) porque Gmail no muestra imágenes
// embebidas en base64. Si se cambia la imagen, subirla con otro nombre
// (-v2, -v3…): Gmail la guarda en caché por URL.
// v1 (firma vieja, Delegación Bahía Blanca) queda publicada para que los mails
// ya enviados la sigan mostrando.
// El alt es corto: con las imágenes bloqueadas (Outlook por defecto) es lo
// único que se lee en lugar de la firma.
export const FIRMA_URL = 'https://martinsangui-art.github.io/gestioncomercialMCR/firma-cele-v2.jpg'
export const FIRMA_HTML = `<p style="margin-top:18px"><img src="${FIRMA_URL}" width="600" alt="María Celeste Rossi · UCASAL" style="display:block;width:600px;max-width:100%;height:auto;border:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:#0E1733"></p>`

// `hoy` (yyyy-mm-dd) es el día del envío: decide la despedida. Por defecto,
// hoy en Buenos Aires.
export function buildEmailHTML(d, campNombre, template, { hoy } = {}) {
  return renderTemplate(normalizarPlantilla(template || DEFAULT_TEMPLATE), {
    saludo: esc(d.saludo),
    fecha: fmtFecha(d.fecha),
    tabla: buildTablaHTML(d, campNombre),
    despedida: despedidaPara(hoy || hoyIso()),
  }) + '\n' + FIRMA_HTML
}

// Cada dirección de una sede recibe su propio mail (Make no acepta varias
// en "To"). `dirEnviadas` es {cod: ['a@x', ...]} (en minúscula): las que ya
// recibieron este corte.
export function yaRecibieron(d, dirEnviadas = {}) {
  const ya = dirEnviadas[String(d.cod_sede)] || []
  return direccionesDe(d.email).filter(a => ya.includes(a.toLowerCase()))
}

// Al mandar una sede pendiente sale solo a las direcciones que todavía no
// recibieron este corte: si a Morón se le agrega un mail, tocar Morón le
// manda solo al nuevo. Si ya las recibieron todas, es un reenvío (todas).
export function destinosDe(d, dirEnviadas = {}) {
  const todas = direccionesDe(d.email)
  const ya = yaRecibieron(d, dirEnviadas).map(a => a.toLowerCase())
  const faltan = todas.filter(a => !ya.includes(a.toLowerCase()))
  return faltan.length ? faltan : todas
}

// Una sede sin objetivo en la campaña entra al corte con 0% y no recibe el
// mail (un "0 de 0" no le sirve a nadie y confunde).
export const sinObjetivo = (d) => Number(d?.objetivo) === 0

// Plan de una tanda: una entrada por cada sede de la lista, en el mismo orden.
//   'enviar'       → se manda
//   'repetida'     → ya estaba antes en esta tanda: sale una sola vez (el 03/08
//                    Trenque Lauquen salió duplicado)
//   'sin_objetivo' → objetivo 0 en la campaña: no se manda
//   'sin_email'    → no tiene email cargado: se saltea
export function planDeTanda(lista) {
  const vistas = new Set()
  return (lista || []).map(d => {
    const cod = String(d.cod_sede)
    if (vistas.has(cod)) return { d, tipo: 'repetida' }
    vistas.add(cod)
    if (sinObjetivo(d)) return { d, tipo: 'sin_objetivo' }
    if (!String(d.email || '').trim()) return { d, tipo: 'sin_email' }
    return { d, tipo: 'enviar' }
  })
}

// Cotejo contra log_envios: el Set de 'cod|email' (email en minúscula) que
// figuran como 'enviado' para la campaña desde la fecha `desde` (r.fecha es
// el día de ENVÍO). El resumen a Cele ([RESUMEN]) no es el mail de una sede.
// Si la fila dice de qué corte es (fecha_corte, filas nuevas), cuenta solo si
// es `fechaCorte`; las filas viejas, sin esa columna, siguen la regla de antes.
const enviadasDelCorte = (log, { desde, campNom, fechaCorte } = {}) => {
  const delCorte = (r) => {
    const fc = String(r.fecha_corte ?? '').trim()
    return !fechaCorte || !fc || fc.slice(0, 10) === String(fechaCorte).slice(0, 10)
  }
  return (log || [])
    .filter(r => String(r.fecha).slice(0, 10) >= String(desde).slice(0, 10) &&
                 r.estado === 'enviado' &&
                 String(r.sede ?? '') !== '[RESUMEN]' && String(r.cod_sede ?? '') !== '' &&
                 (!campNom || String(r.campana || '').indexOf(campNom) >= 0) &&
                 delCorte(r))
}
export function registradasEnLog(log, filtro = {}) {
  const registradas = new Set()
  enviadasDelCorte(log, filtro)
    .forEach(r => direccionesDe(r.email).forEach(a => registradas.add(String(r.cod_sede) + '|' + a.toLowerCase())))
  return registradas
}

// Mail mandado por fuera de la app (Cele a mano): la fila del log lleva
// via = 'por fuera'. Cuenta como enviado (está en registradasEnLog); esto
// devuelve el Set de cod_sede marcadas así en el corte, para mostrarlo.
export const VIA_POR_FUERA = 'por fuera'
export const esPorFuera = (r) => String(r?.via ?? '').trim() === VIA_POR_FUERA
export function porFueraEnLog(log, filtro = {}) {
  return new Set(enviadasDelCorte(log, filtro).filter(esPorFuera).map(r => String(r.cod_sede)))
}

// "Registro de envíos": una tanda = filas consecutivas (por fecha y hora) con
// menos de 2 minutos entre una y la siguiente. Antes se agrupaba por minuto
// exacto y una tanda que duraba 3 minutos aparecía partida en tres.
// El resumen a Cele ([RESUMEN]) no cuenta como mail de una sede: va aparte.
// `minutos` son los fecha + hh:mm de la tanda, para confirmarla entera
// (confirmar_envio_lote marca un minuto por vez). Lo más nuevo primero.
const MAX_PAUSA_TANDA_MS = 2 * 60 * 1000
const instante = (r) => {
  const [hh = '', mm = '00', ss = '00'] = String(r.hora ?? '').trim().split(':')
  const p = (x) => String(x).padStart(2, '0')
  return /^\d{1,2}$/.test(hh) ? Date.parse(`${String(r.fecha).slice(0, 10)}T${p(hh)}:${p(mm)}:${p(ss)}`) : NaN
}
const esConfirmado = (r) => String(r.confirmado ?? '').toUpperCase() === 'TRUE'
export function agruparRegistro(log) {
  const filas = (log || []).map(r => ({ r, t: instante(r) }))
    .sort((a, b) => (a.t - b.t) || `${a.r.fecha} ${a.r.hora}`.localeCompare(`${b.r.fecha} ${b.r.hora}`))
  const bloques = []
  let actual = null, tPrevio = NaN
  filas.forEach(({ r, t }) => {
    if (!actual || !(t - tPrevio < MAX_PAUSA_TANDA_MS)) {
      actual = { fecha: r.fecha, hora: r.hora, campana: '', items: [], resumenes: [], minutos: [] }
      bloques.push(actual)
    }
    tPrevio = t
    if (String(r.sede ?? '') === '[RESUMEN]') actual.resumenes.push(r)
    else { actual.items.push(r); if (!actual.campana) actual.campana = r.campana }
    const minuto = `${r.fecha}|${String(r.hora ?? '').slice(0, 5)}`
    if (!actual.minutos.includes(minuto)) actual.minutos.push(minuto)
  })
  bloques.forEach(b => {
    if (!b.campana) b.campana = b.resumenes[0]?.campana || ''
    b.confirmado = (b.items.length ? b.items : b.resumenes).every(esConfirmado)
    b.minutos = b.minutos.map(m => { const [fecha, hora] = m.split('|'); return { fecha, hora } })
  })
  return bloques.reverse()
}
