// Informe semanal en 3 pasos: Anotaciones → Redacción → Revisar y descargar.
// Lógica pura (sin React) para saber en qué estado está cada paso, dónde
// arranca la pantalla y cómo se guarda lo que Cele ya hizo esa semana.

export const PASOS = [
  { n: 1, titulo: 'Anotaciones', corto: 'Anotaciones' },
  { n: 2, titulo: 'Redacción', corto: 'Redacción' },
  { n: 3, titulo: 'Revisar y descargar', corto: 'Revisar' },
]

const ddmm = (iso) => { const p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? `${p[2]}/${p[1]}` : '' }
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

// Estado guardado del informe de una semana (por campaña): paso en el que
// quedó, última descarga y cierre.
export const claveEstadoInforme = (camp, lunes) => `informe-semanal-estado:${camp}:${lunes}`

export function normalizarEstado(e) {
  const paso = [1, 2, 3].includes(e?.paso) ? e.paso : null
  const descargado = e?.descargado && e.descargado.fecha ? { tipo: e.descargado.tipo === 'pdf' ? 'pdf' : 'word', fecha: String(e.descargado.fecha) } : null
  const cerrado = e?.cerrado ? String(e.cerrado) : null
  return { paso, descargado, cerrado }
}

// Dónde arranca la pantalla: la pestaña "Bitácora" (irABitacora) siempre
// abre en Anotaciones; si no, donde quedó la última vez; un informe cerrado
// abre en Revisar (para volver a bajarlo).
export function pasoInicial(guardado, irABitacora) {
  if (irABitacora) return 1
  const e = normalizarEstado(guardado)
  if (e.cerrado) return 3
  return e.paso || 1
}

// origenes: id → 'notas' | 'claude' | 'editado' | 'faltante' | 'revisar'
export function estadoDePasos({ paso, cantidad = 0, origenes = {}, descargado = null, cerrado = null, sinCorte = false }) {
  const vals = Object.values(origenes)
  const pendientes = vals.filter(o => o === 'revisar' || o === 'faltante').length
  const conGemini = vals.some(o => o === 'claude' || o === 'revisar')
  const editado = vals.some(o => o === 'editado')
  const terminado = !!(descargado || cerrado)

  const listo = {
    1: cantidad > 0 || terminado,
    2: (cantidad > 0 && pendientes === 0 && (conGemini || editado)) || (terminado && pendientes === 0),
    3: terminado,
  }
  const detalle = {
    1: cantidad > 0 ? plural(cantidad, 'anotación', 'anotaciones') : 'Todavía sin anotaciones',
    2: pendientes ? `${plural(pendientes, 'marcada', 'marcadas')} para revisar`
      : conGemini ? 'Redactado con Gemini'
      : editado ? 'Editado a mano'
      : cantidad > 0 ? 'Tus notas tal cual' : 'Nada para redactar',
    3: cerrado ? `Cerrado el ${ddmm(cerrado)}`
      : descargado ? `${descargado.tipo === 'pdf' ? 'PDF' : 'Word'} bajado el ${ddmm(descargado.fecha)}`
      : sinCorte ? 'Falta un corte cargado' : 'Vista previa y descarga',
  }
  const alerta = { 1: false, 2: pendientes > 0, 3: sinCorte && !terminado }

  return PASOS.map(p => ({
    ...p,
    estado: p.n === paso ? 'actual' : listo[p.n] ? 'hecho' : 'pendiente',
    listo: listo[p.n],
    alerta: alerta[p.n],
    detalle: detalle[p.n],
  }))
}
