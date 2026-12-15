// Orden y filtro de la tabla de Sedes. Lógica pura (sin React), probada en
// scripts/probar-sedes.mjs.
import { estadoSede, nombreCorto } from './formato.js'

// Columnas por las que se puede ordenar. `primero`: hacia dónde ordena el
// primer clic (los números, de mayor a menor; el nombre, de la A a la Z).
export const CAMPOS_ORDEN = {
  sede:          { label: 'Sede',          primero: 'asc' },
  pct:           { label: 'Cumplimiento',  primero: 'desc' },
  total:         { label: 'Inscriptos',    primero: 'desc' },
  objetivo:      { label: 'Objetivo',      primero: 'desc' },
  var:           { label: 'Avance del corte', primero: 'desc' },
  anio_anterior: { label: 'Año anterior',  primero: 'desc' },
}

export const ORDEN_INICIAL = { campo: 'pct', dir: 'desc' }

const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Número o null (vacío, '', null, undefined y texto no numérico = sin dato)
function num(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function valor(d, campo) {
  if (campo === 'sede') return normalizar(nombreCorto(d.sede))
  return num(d[campo])
}

const porNombre = (a, b) => normalizar(nombreCorto(a.sede)).localeCompare(normalizar(nombreCorto(b.sede)), 'es')

// Devuelve una copia ordenada. Las sedes sin el dato van siempre al final,
// sea cual sea la dirección; los empates se desempatan por inscriptos y
// después por nombre, así el orden es estable entre cortes.
export function ordenarSedes(data, orden = ORDEN_INICIAL) {
  const { campo, dir } = CAMPOS_ORDEN[orden?.campo] ? orden : ORDEN_INICIAL
  const signo = dir === 'asc' ? 1 : -1
  return [...(data || [])].sort((a, b) => {
    const va = valor(a, campo), vb = valor(b, campo)
    if (va === null && vb !== null) return 1
    if (vb === null && va !== null) return -1
    if (va !== null && vb !== null && va !== vb) {
      return campo === 'sede' ? signo * va.localeCompare(vb, 'es') : signo * (va - vb)
    }
    if (campo !== 'total') {
      const ta = num(a.total) ?? -1, tb = num(b.total) ?? -1
      if (ta !== tb) return tb - ta
    }
    return porNombre(a, b)
  })
}

// Clic en un encabezado: si ya ordenaba por esa columna, invierte; si no,
// arranca en la dirección natural de la columna.
export function siguienteOrden(actual, campo) {
  if (!CAMPOS_ORDEN[campo]) return actual || ORDEN_INICIAL
  if (actual?.campo === campo) return { campo, dir: actual.dir === 'asc' ? 'desc' : 'asc' }
  return { campo, dir: CAMPOS_ORDEN[campo].primero }
}

// Filtro por estado ('' = todas, 'noav' = no sumó en este corte, o uno de
// los 4 estados) y búsqueda por nombre sin importar tildes ni mayúsculas
export function filtrarSedes(data, { estado = '', busqueda = '' } = {}) {
  const q = normalizar(busqueda)
  return (data || []).filter(d => {
    if (estado === 'noav') { if (d.var !== 0) return false }
    else if (estado && estadoSede(d) !== estado) return false
    if (q && !normalizar(d.sede).includes(q) && !normalizar(d.cod_sede).includes(q)) return false
    return true
  })
}

// ¿Alguna sede trae el dato del año anterior? (para mostrar o no la columna)
export function hayAnioAnterior(data) {
  return (data || []).some(d => num(d.anio_anterior) !== null)
}
