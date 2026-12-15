// Pruebas del semáforo de anomalías (src/lib/anomalias.js).
// Correr con:  node scripts/probar-anomalias.mjs
import { detectarAnomalias } from '../src/lib/anomalias.js'
import { interanual, interanualSede } from '../src/lib/interanual.js'

let fallas = 0
const check = (nombre, cond, detalle = '') => {
  console.log(`${cond ? '✓' : '✗'} ${nombre}${!cond && detalle ? '  →  ' + detalle : ''}`)
  if (!cond) fallas++
}
const ids = (a) => a.map(x => `${x.nivel}:${x.id}`).sort().join(',')

// Historia: 10 sedes, 4 cortes semanales, cada una suma 2 por semana
const fechas = ['2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04']
const sedes = Array.from({ length: 10 }, (_, i) => ({ cod: String(i + 1), sede: `SEDE ${i + 1}` }))
const historial = fechas.flatMap((f, k) => sedes.map((s, i) => ({ fecha: f, cod_sede: s.cod, total: 10 + i + 2 * k })))
const ultimo = (i) => 10 + i + 6
const normal = sedes.map((s, i) => ({ ...s, total: ultimo(i) + 2 }))
const camp = { inicio: '2026-11-01' }

{
  const a = detectarAnomalias({ nuevas: normal, historial, fecha: '2026-12-11', campana: camp, control: { estado: 'ok' } })
  check('semana normal: sin anomalías', a.length === 0, ids(a))
}
{
  const rep = sedes.map((s, i) => ({ ...s, total: ultimo(i) }))
  const a = detectarAnomalias({ nuevas: rep, historial, fecha: '2026-12-11', campana: camp })
  check('mismo Excel que la semana pasada → rojo', ids(a) === 'rojo:repetido', ids(a))
}
{
  const n = normal.map((s, i) => i === 3 ? { ...s, total: 0 } : s)
  const a = detectarAnomalias({ nuevas: n, historial, fecha: '2026-12-11', campana: camp })
  check('sede que pasa a 0 → rojo', ids(a) === 'rojo:a_cero' && a[0].items.length === 1, ids(a))
}
{
  const n = normal.map((s, i) => i === 9 ? { ...s, total: 5 } : i === 8 ? { ...s, total: ultimo(8) - 1 } : s)
  const a = detectarAnomalias({ nuevas: n, historial, fecha: '2026-12-11', campana: camp })
  check('caída fuerte → rojo (la leve no entra acá)', ids(a) === 'rojo:caida' && a[0].items.length === 1, JSON.stringify(a))
}
{
  const n = normal.map((s, i) => i === 0 ? { ...s, total: ultimo(0) + 40 } : s)
  const a = detectarAnomalias({ nuevas: n, historial, fecha: '2026-12-11', campana: camp })
  check('salto de crecimiento → ámbar', ids(a) === 'ambar:salto', ids(a))
}
{
  const a = detectarAnomalias({ nuevas: normal, historial, fecha: '2027-12-11', campana: camp })
  check('año equivocado (365 días) → rojo', ids(a) === 'rojo:fecha_lejos', ids(a))
  const b = detectarAnomalias({ nuevas: normal, historial, fecha: '2026-12-06', campana: camp })
  check('2 días desde el anterior → ámbar', ids(b) === 'ambar:fecha_ritmo', ids(b))
  const c = detectarAnomalias({ nuevas: normal, historial: [], fecha: '2026-10-20', campana: camp })
  check('antes del inicio de la campaña → rojo', ids(c) === 'rojo:fecha_antes', ids(c))
}
{
  const a = detectarAnomalias({ nuevas: normal, historial, fecha: '2026-12-11', control: { estado: 'difiere', fila: 149, excel: 5252, filas: 5245 } })
  check('TOTALES del Excel no cierra → rojo', ids(a) === 'rojo:totales' && /faltan 7/.test(a[0].detalle), JSON.stringify(a))
}
{
  // Recargar un corte viejo: compara contra lo anterior a esa fecha
  const n = sedes.map((s, i) => ({ ...s, total: 10 + i + 2 }))
  const a = detectarAnomalias({ nuevas: n, historial, fecha: '2026-11-20', campana: camp })
  check('recarga de fecha vieja: compara contra el corte previo, no el último', a.length === 0, ids(a))
}
{
  const a = detectarAnomalias({ nuevas: normal, historial: [], fecha: '2026-12-11', campana: camp })
  check('primer corte de la campaña: nada que comparar', a.length === 0, ids(a))
}

// A-03: títulos sin fecha y varias columnas "Total …"
{
  const columnasTotal = { elegida: { letra: 'C', titulo: 'Total 2025' }, otras: [{ letra: 'D', titulo: 'Total 2026' }] }
  const a = detectarAnomalias({ nuevas: normal, historial, fecha: '2026-12-11', campana: camp, columnasTotal })
  check('varias columnas de total sin fecha → rojo que nombra la tomada y las otras',
    ids(a) === 'rojo:columna_total' && /columna C “Total 2025”/.test(a[0].detalle) && a[0].items.join('|') === 'Se tomó: C “Total 2025”|No se tomó: D “Total 2026”', JSON.stringify(a))
  const b = detectarAnomalias({ nuevas: normal, historial: [], fecha: '2026-12-11', columnasTotal })
  check('columna de total dudosa avisa también en el primer corte', ids(b) === 'rojo:columna_total', ids(b))
  check('sin columnasTotal (columna con fecha) → nada', detectarAnomalias({ nuevas: normal, historial, fecha: '2026-12-11', campana: camp, columnasTotal: null }).length === 0)
}

// A-04: celdas vacías de sedes de la zona
{
  // Sede 4 tenía 19 y viene vacía → un solo rojo "pasó a 0" con la causa; sede 7 vacía con 0 antes → ámbar
  const hist0 = historial.map(r => r.cod_sede === '7' ? { ...r, total: 0 } : r)
  const n = normal.map((s, i) => i === 3 || i === 6 ? { ...s, total: 0 } : s)
  const vacias = [{ cod: '4', sede: 'SEDE 4', fila: 7 }, { cod: '7', sede: 'SEDE 7', fila: 10 }]
  const a = detectarAnomalias({ nuevas: n, historial: hist0, fecha: '2026-12-11', campana: camp, vacias })
  const rojo = a.find(x => x.id === 'a_cero'), amb = a.find(x => x.id === 'vacias')
  check('vacía con inscriptos antes → rojo "pasó a 0" con la celda vacía y la fila (sin duplicar)',
    ids(a) === 'ambar:vacias,rojo:a_cero' && rojo.items.join() === 'SEDE 4 19 → 0 (celda vacía en fila 7)', JSON.stringify(a))
  check('vacía sin inscriptos antes → ámbar con sede y fila', amb.items.join() === 'SEDE 7 · fila 10' && /celda vacía/.test(amb.titulo), JSON.stringify(amb))
  const p = detectarAnomalias({ nuevas: n, historial: [], fecha: '2026-12-11', campana: camp, vacias })
  check('primer corte: toda celda vacía es ámbar', ids(p) === 'ambar:vacias' && p[0].items.length === 2, JSON.stringify(p))
  const z = detectarAnomalias({ nuevas: normal.map((s, i) => i === 3 ? { ...s, total: 0 } : s), historial, fecha: '2026-12-11', campana: camp })
  check('0 escrito (no vacío) sigue igual: rojo sin mención de celda vacía', ids(z) === 'rojo:a_cero' && !/vacía/.test(z[0].items[0]), JSON.stringify(z))
}

// Comparativo interanual
{
  const d = [{ total: 110, anio_anterior: 100 }, { total: 50, anio_anterior: 50 }, { total: 7, anio_anterior: null }]
  const r = interanual(d)
  check('interanual: compara solo sedes con dato', r.actual === 160 && r.anterior === 150 && r.pct === 7 && r.sedes === 2, JSON.stringify(r))
  check('interanual: menos de la mitad con dato → nada', interanual([{ total: 1, anio_anterior: 1 }, { total: 1 }, { total: 1, anio_anterior: '' }]) === null)
  check('interanual sede: año anterior 0 → sin %', interanualSede({ total: 4, anio_anterior: 0 }).pct === null)
  check('interanual sede: sin dato → null', interanualSede({ total: 4, anio_anterior: null }) === null)
}

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo OK')
process.exit(fallas ? 1 : 0)
