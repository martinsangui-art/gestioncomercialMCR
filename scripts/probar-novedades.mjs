// Controles de la lista de novedades (src/lib/novedades.js)
import { NOVEDADES, novedadesPendientes } from '../src/lib/novedades.js'
let fallas = 0
const ok = (c, m) => { if (c) console.log('✓', m); else { fallas++; console.log('✗', m) } }
const VISTAS = ['dashboard', 'sedes', 'historial', 'envio', 'bitacora', 'informe']
const ids = NOVEDADES.map(n => n.id)
ok(new Set(ids).size === ids.length, 'novedades: ids únicos')
ok(NOVEDADES.every(n => /^\d{4}-\d{2}-\d{2}$/.test(n.fecha) && n.titulo && n.detalle?.length), 'novedades: fecha, título y detalle en todas')
ok(NOVEDADES.every((n, i) => i === 0 || NOVEDADES[i - 1].fecha >= n.fecha), 'novedades: la más nueva primero')
ok(NOVEDADES.every(n => !n.ir || VISTAS.includes(n.ir.view)), 'novedades: «Probarlo» lleva a una pestaña que existe')
const lista = [{ id: 'b', fecha: '2026-12-01' }, { id: 'a', fecha: '2026-10-01' }]
ok(novedadesPendientes('2026-12-04', lista, null).map(n => n.id).join() === 'b', 'novedades: primera vez solo muestra el último mes')
ok(novedadesPendientes('2026-12-04', lista, ['b']).map(n => n.id).join() === 'a', 'novedades: después muestra lo que no vio')
ok(novedadesPendientes('2026-12-04', lista, ['a', 'b']).length === 0, 'novedades: si vio todo, no sale el cartel')
if (fallas) { console.log(fallas + ' fallaron'); process.exit(1) } else console.log('Todo OK')
