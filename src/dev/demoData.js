// Datos inventados para revisar el diseño en desarrollo (`npm run dev` y
// abrir con ?demo). No se usa en producción: useSheets solo lo consulta
// cuando import.meta.env.DEV es true.
const NOMBRES = ['AVELLANEDA','BALCARCE','BRAGADO','CARLOS TEJEDOR','COLON','CORONEL PRINGLES','DARREGUEIRA','DELEGACIÓN BAHIA BLANCA','DELEGACIÓN SAN MIGUEL','ESCOBAR','GENERAL PACHECO','GENERAL VILLEGAS','GONZALEZ CATÁN','ITUZAINGÓ','JUNIN','LANÚS','LINCOLN','LUJÁN','MAR DEL PLATA - CEM','MARTINEZ','MÁXIMO PAZ','MORÓN','NECOCHEA','OLAVARRIA','OLIVOS','PEDRO LURO','PEHUAJO','PILAR','QUILMES','SALADILLO','SALTO','SAN ANTONIO DE ARECO','SAN NICOLÁS','SAN PEDRO','TRENQUE LAUQUEN','TRES ARROYOS','ZÁRATE']
const FECHAS = ['2026-06-05','2026-06-12','2026-06-19','2026-07-03','2026-07-24','2026-08-03','2026-08-07','2026-08-14','2026-08-21']

function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

const sedes = NOMBRES.map((n, i) => ({ cod_sede: String(40 + i * 5), sede: n, email: n.toLowerCase().replace(/[^a-z]/g, '') + '@ucasal.edu.ar', saludo: 'Estimados', activa: 'TRUE' }))
const r = rnd(7)
const objetivos = sedes.map(s => ({ campana_id: 'C2', cod_sede: s.cod_sede, objetivo: 3 + Math.floor(r() * 25) }))
const finales = objetivos.map((o, i) => i % 11 === 3 ? 0 : Math.round(o.objetivo * (0.2 + r() * 1.9)))

const historial = []
FECHAS.forEach((f, k) => {
  sedes.forEach((s, i) => {
    const obj = objetivos[i].objetivo
    const tot = Math.round(finales[i] * Math.min(1, (k + 1) / FECHAS.length + (i % 4 === 0 ? 0.25 : 0)))
    // Año anterior inventado: entre 70 % y 130 % de lo de este año, y algo para las que van en 0
    const aa = Math.round(Math.max(tot, k + 1) * (0.7 + ((i * 7) % 13) / 20))
    historial.push({ fecha: f, cod_sede: s.cod_sede, sede: s.sede, 'campaña': '2do Ingreso 2026', total: tot, objetivo: obj, pct: obj ? tot / obj : 0, anio_anterior: aa })
  })
})

const campanas = [
  { id: 'C1', nombre: '1er Ingreso 2025-2026', estado: 'cerrada', inicio: '2025-09-01', fin: '2026-03-31' },
  { id: 'C2', nombre: '2do Ingreso 2026', estado: 'activa', inicio: '2026-06-01', fin: '2026-08-31' },
]

function semanaActual() {
  const ultima = FECHAS[FECHAS.length - 1], anterior = FECHAS[FECHAS.length - 2]
  return sedes.map((s, i) => {
    const act = historial.find(h => h.fecha === ultima && h.cod_sede === s.cod_sede)
    const prev = historial.find(h => h.fecha === anterior && h.cod_sede === s.cod_sede)
    const obj = objetivos[i].objetivo
    return { cod_sede: s.cod_sede, sede: s.sede, email: s.email, saludo: s.saludo, objetivo: obj, total: act.total, prev: prev.total, var: act.total - prev.total, pct: Math.round(act.total / obj * 100), fecha: ultima, campana: 'C2', anio_anterior: act.anio_anterior === '' || act.anio_anterior == null ? null : act.anio_anterior }
  })
}

// Envíos simulados de esta pestaña (para que la verificación contra el log
// y la línea de la semana se comporten como en la realidad). Quedan en
// sessionStorage: como el log real, sobreviven a una recarga de la página.
const CLAVE_ENVIOS_DEMO = 'demo_envios'
const enviosDemo = (() => {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_ENVIOS_DEMO)) || [] } catch { return [] }
})()
export function registrarEnvioDemo(p) {
  const d = new Date(), z = n => String(n).padStart(2, '0')
  // Como Apps Script: 'fecha' es el día del ENVÍO, no el del corte
  enviosDemo.unshift({ fecha: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, hora: `${z(d.getHours())}:${z(d.getMinutes())}:00`, campana: p.campana, sede: p.sede, cod_sede: p.cod, email: p.to, estado: 'enviado' })
  try { sessionStorage.setItem(CLAVE_ENVIOS_DEMO, JSON.stringify(enviosDemo)) } catch { /* sin storage: queda en memoria */ }
}
const guardarEnviosDemo = () => { try { sessionStorage.setItem(CLAVE_ENVIOS_DEMO, JSON.stringify(enviosDemo)) } catch { /* en memoria */ } }

// Como marcar_por_fuera / desmarcar_por_fuera de Apps Script
export function marcarPorFueraDemo(d, campana) {
  const dt = new Date(), z = n => String(n).padStart(2, '0')
  const dirs = String(d.email || '').split(/[,;\s]+/).filter(Boolean)
  if (!dirs.length) throw new Error('La sede no tiene email cargado')
  dirs.forEach(to => enviosDemo.unshift({ fecha: `${dt.getFullYear()}-${z(dt.getMonth() + 1)}-${z(dt.getDate())}`, hora: `${z(dt.getHours())}:${z(dt.getMinutes())}:00`,
    campana, sede: d.sede, cod_sede: d.cod_sede, email: to, estado: 'enviado', fecha_corte: d.fecha, via: 'por fuera' }))
  guardarEnviosDemo()
  return { marcadas: dirs, ya_estaban: [] }
}
export function desmarcarPorFueraDemo(d, campana) {
  const antes = enviosDemo.length
  for (let i = enviosDemo.length - 1; i >= 0; i--) {
    const r = enviosDemo[i]
    if (r.via === 'por fuera' && String(r.cod_sede) === String(d.cod_sede) && r.campana === campana && r.fecha_corte === d.fecha) enviosDemo.splice(i, 1)
  }
  guardarEnviosDemo()
  return { borradas: antes - enviosDemo.length }
}

const NOTAS = [
  { fecha: '2026-08-20 11:05', cod_sede: '55', nota: 'Llamé, van a cargar esta semana' },
  { fecha: '2026-08-14 16:40', cod_sede: '110', nota: 'Llamé, no atendieron' },
  // Nota larga a propósito: una sola línea sin cortes no tiene que ensanchar la columna
  { fecha: '2026-08-10 09:30', cod_sede: '165', nota: 'el 26 de junio tambien se le consulto por que no estaba haciendo las publicaciones, y me dijo que no tenia computadora porque se le rompio y la estan arreglando, que la semana que viene retoman todo' },
  { fecha: '2026-08-02 10:15', cod_sede: '55', nota: 'Mandé mail' },
]

export function demoJsonp(action, params) {
  const c = params.campana
  switch (action) {
    case 'campanas': return campanas
    case 'sedes': case 'sedes_todas': return sedes
    case 'objetivos': return c === 'C2' ? objetivos : []
    case 'historial': return c === 'C2' ? historial : []
    case 'informe_estado': return demoInformeEstado(params)
    case 'semana_actual': return c === 'C2' ? semanaActual() : []
    case 'log_envios': return enviosDemo
    case 'ultimo_deshacer': return { id: '1', fecha_hora: '2026-08-21 10:12', accion: 'agregar_semana', descripcion: 'Carga del corte 21/08/2026 · 2do Ingreso 2026' }
    case 'config': return {}
    case 'bitacora': return bitacoraDemo(params.desde, params.hasta)
    case 'notas_sede': return params.cod_sede ? NOTAS.filter(n => n.cod_sede === String(params.cod_sede)) : NOTAS
    default: return []
  }
}

// Anotaciones de ejemplo para el informe semanal (pestaña 'bitacora')
const BITACORA = [
  { dia: 2, tipo: 'reunion', sede: 'MORÓN', hora: '8:30', motivo: 'acciones comerciales y visibilidad de la sede\nferias y expos\nhorario de atencion (mas movimiento 10 a 17)', resultado: 'lineamientos para ferias; se hizo banner y folleteria con datos de la sede\nla responsable decidio mantener el horario por ahora, seguimos mirando' },
  { dia: 2, tipo: 'reunion', sede: 'PILAR', hora: '15:00', motivo: 'resultados flojos ultima campaña; meta ads', resultado: 'retomar planner de publicaciones; pedir piezas de meta ads; trabajar desde meta business' },
  { dia: 0, tipo: 'observacion', sede: 'GONZALEZ CATÁN', hora: '', motivo: '', resultado: 'banner + 2 folletos personalizados, ya en imprenta' },
  { dia: 3, tipo: 'observacion', sede: 'Reunión con Fernando Gamarra', hora: '', motivo: '', resultado: 'estrategia conjunta para las sedes de Federico Stagnito, armar propuesta con fechas' },
  { dia: 1, tipo: 'semana', sede: '', hora: '', motivo: '', resultado: 'seguimiento con las sedes para confirmar Encuentro de Sedes' },
]
function bitacoraDemo(desde) {
  const items = BITACORA.map((b, i) => {
    const d = new Date(desde + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + b.dia)
    return { id: 'f' + (i + 2), fila: i + 2, fecha: d.toISOString().slice(0, 10), tipoOriginal: b.tipo, acciones: '', ...b }
  }).sort((a, b) => a.fecha.localeCompare(b.fecha))
  return { items, sinFecha: [{ id: 'f9', fila: 9, fecha: '', tipo: 'observacion', sede: 'LANÚS', motivo: '', resultado: 'sin fecha' }], hoja: true }
}

export function demoRedactar({ items }) {
  return new Promise(res => setTimeout(() => res({ modelo: 'demo', items: items.map(it => ({
    id: it.id,
    motivo: String(it.motivo || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).map(s => s[0].toUpperCase() + s.slice(1) + '.'),
    resultado: String(it.resultado || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).map(s => 'Se ' + s + '.'),
    acciones: [], texto: String(it.resultado || it.motivo || '') + ' (redactado)',
  })) }), 900))
}

// Lo que devolvería Gemini al leer un Word de notas (para probar la pantalla)
export function demoInterpretar({ desde }) {
  const dia = (n) => { const d = new Date(desde + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
  return new Promise(res => setTimeout(() => res({ filas: [
    { fecha: dia(1), fechaDeducida: true, tipo: 'reunion', sede: 'LANÚS', hora: '10:00', motivo: 'baja de consultas\nredes de la sede', resultado: 'retomar publicaciones 3 veces por semana', acciones: '', cita: 'martes 10hs reunion lanus por baja de consultas...' },
    { fecha: dia(3), fechaDeducida: false, tipo: 'auditoria', sede: 'QUILMES', hora: '', motivo: '', resultado: 'atencion correcta, falta folleteria', acciones: 'reponer folletos', cita: 'auditoria quilmes...' },
    { fecha: '', fechaDeducida: false, tipo: 'observacion', sede: 'Salesforce', hora: '', motivo: '', resultado: 'pedido de usuarios nuevos', acciones: '', cita: 'pedir usuarios salesforce' },
    { fecha: dia(1), fechaDeducida: true, tipo: 'reunion', sede: 'LANÚS', hora: '10:00', motivo: 'baja de consultas\nredes de la sede', resultado: 'retomar publicaciones 3 veces por semana', acciones: '', cita: '(repetida en el Word)' },
    { fecha: dia(0), fechaDeducida: false, tipo: 'observacion', sede: 'GONZALEZ CATÁN', hora: '', motivo: '', resultado: 'banner + 2 folletos personalizados, ya en imprenta', acciones: '', cita: 'gonzalez catan banner' },
  ] }), 900))
}

// Como agregar_semana de Apps Script (solo demo, en memoria): permite probar
// la carga del Excel, el semáforo y el comprobante sin tocar la planilla.
// Con ?demo&falla=<cod> la "planilla" guarda mal esa sede, para ver el
// comprobante en rojo.
export function demoAgregarSemana({ fecha, sedes: lista, reemplazar }) {
  if (FECHAS.includes(fecha) && !reemplazar) throw new Error('Ya existe un corte para esa fecha')
  for (let i = historial.length - 1; i >= 0; i--) if (historial[i].fecha === fecha) historial.splice(i, 1)
  if (!FECHAS.includes(fecha)) { FECHAS.push(fecha); FECHAS.sort() }
  const falla = new URLSearchParams(location.search).get('falla')
  lista.forEach(s => {
    const i = sedes.findIndex(x => x.cod_sede === String(s.cod))
    const obj = i >= 0 ? objetivos[i].objetivo : 0
    const tot = String(s.cod) === falla ? s.total + 3 : s.total
    historial.push({ fecha, cod_sede: String(s.cod), sede: s.sede, 'campaña': '2do Ingreso 2026', total: tot, objetivo: obj, pct: obj ? tot / obj : 0, anio_anterior: s.anio_anterior ?? '' })
  })
  return new Promise(res => setTimeout(() => res({ insertadas: lista.length }), 700))
}

// Informes cerrados (solo demo, en sessionStorage para simular la planilla)
const CLAVE_INFORMES_DEMO = 'demo_informes_cerrados'
const informesDemo = (() => { try { return JSON.parse(sessionStorage.getItem(CLAVE_INFORMES_DEMO)) || {} } catch { return {} } })()
export function demoInforme({ action, campana, lunes, contenido }) {
  const k = campana + '|' + lunes
  if (action === 'cerrar_informe') informesDemo[k] = { cerrado: new Date().toISOString(), contenido: JSON.parse(contenido) }
  else delete informesDemo[k]
  try { sessionStorage.setItem(CLAVE_INFORMES_DEMO, JSON.stringify(informesDemo)) } catch { /* en memoria */ }
  return new Promise(res => setTimeout(() => res({ cerrado: informesDemo[k]?.cerrado || null }), 400))
}
export function demoInformeEstado({ campana, lunes }) {
  return informesDemo[campana + '|' + lunes] || { cerrado: null }
}
