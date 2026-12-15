// Pruebas del orden y filtro de la tabla de Sedes (src/lib/ordenSedes.js).
// Correr con:  node scripts/probar-sedes.mjs
import { ordenarSedes, siguienteOrden, filtrarSedes, hayAnioAnterior, ORDEN_INICIAL } from '../src/lib/ordenSedes.js'

let fallas = 0
const check = (nombre, cond, detalle = '') => {
  console.log(`${cond ? '✓' : '✗'} ${nombre}${!cond && detalle ? '  →  ' + detalle : ''}`)
  if (!cond) fallas++
}
const nombres = (a) => a.map(d => d.sede).join(',')

const data = [
  { cod_sede: '10', sede: 'ZÁRATE - BS AS', total: 0, objetivo: 13, pct: 0, var: 0, anio_anterior: 5 },
  { cod_sede: '20', sede: 'Balcarce', total: 52, objetivo: 26, pct: 200, var: 6, anio_anterior: '' },
  { cod_sede: '30', sede: 'ÁVELLANEDA', total: 2, objetivo: 3, pct: 67, var: 0, anio_anterior: 4 },
  { cod_sede: '40', sede: 'Morón', total: 22, objetivo: 23, pct: 96, var: 2, anio_anterior: null },
  { cod_sede: '50', sede: 'Itu', total: 3, objetivo: 9, pct: 33, var: null, anio_anterior: 10 },
  { cod_sede: '60', sede: 'Colón', total: 26, objetivo: 26, pct: 100, var: 0, anio_anterior: 30 },
]

check('orden inicial: % de mayor a menor', nombres(ordenarSedes(data)) === 'Balcarce,Colón,Morón,ÁVELLANEDA,Itu,ZÁRATE - BS AS', nombres(ordenarSedes(data)))
check('% ascendente', nombres(ordenarSedes(data, { campo: 'pct', dir: 'asc' })).startsWith('ZÁRATE'))
check('nombre A→Z ignora tildes y sufijo', nombres(ordenarSedes(data, { campo: 'sede', dir: 'asc' })) === 'ÁVELLANEDA,Balcarce,Colón,Itu,Morón,ZÁRATE - BS AS', nombres(ordenarSedes(data, { campo: 'sede', dir: 'asc' })))
check('nombre Z→A', ordenarSedes(data, { campo: 'sede', dir: 'desc' })[0].sede === 'ZÁRATE - BS AS')
check('inscriptos desc', ordenarSedes(data, { campo: 'total', dir: 'desc' }).map(d => d.total).join() === '52,26,22,3,2,0')
check('objetivo: empate 26/26 se desempata por inscriptos', nombres(ordenarSedes(data, { campo: 'objetivo', dir: 'desc' }).slice(0, 2)) === 'Balcarce,Colón')
{
  const a = ordenarSedes(data, { campo: 'var', dir: 'desc' })
  check('avance del corte desc, sin dato al final', a[0].sede === 'Balcarce' && a[a.length - 1].sede === 'Itu', nombres(a))
  const b = ordenarSedes(data, { campo: 'var', dir: 'asc' })
  check('avance del corte asc, sin dato igual al final', b[b.length - 1].sede === 'Itu', nombres(b))
}
{
  const a = ordenarSedes(data, { campo: 'anio_anterior', dir: 'desc' })
  check('año anterior: vacío y null al final', nombres(a.slice(-2)).split(',').sort().join() === 'Balcarce,Morón' && a[0].sede === 'Colón', nombres(a))
}
check('no muta el arreglo original', data[0].sede === 'ZÁRATE - BS AS')
check('campo desconocido → orden inicial', nombres(ordenarSedes(data, { campo: 'xx', dir: 'asc' })) === nombres(ordenarSedes(data)))
check('lista vacía o null', ordenarSedes(null).length === 0)

check('siguienteOrden: misma columna invierte', JSON.stringify(siguienteOrden({ campo: 'pct', dir: 'desc' }, 'pct')) === '{"campo":"pct","dir":"asc"}')
check('siguienteOrden: nombre arranca A→Z', siguienteOrden(ORDEN_INICIAL, 'sede').dir === 'asc')
check('siguienteOrden: número arranca de mayor a menor', siguienteOrden({ campo: 'sede', dir: 'asc' }, 'total').dir === 'desc')

check('filtro cumplió', nombres(filtrarSedes(data, { estado: 'cumplio' })) === 'Balcarce,Colón')
check('filtro encaminada', nombres(filtrarSedes(data, { estado: 'encaminada' })) === 'ÁVELLANEDA,Morón')
check('filtro rezagada', nombres(filtrarSedes(data, { estado: 'rezagada' })) === 'Itu')
check('filtro sin ingresos', nombres(filtrarSedes(data, { estado: 'cero' })) === 'ZÁRATE - BS AS')
check('filtro sin avance (var 0, no null)', nombres(filtrarSedes(data, { estado: 'noav' })) === 'ZÁRATE - BS AS,ÁVELLANEDA,Colón')
check('búsqueda sin tildes ni mayúsculas', nombres(filtrarSedes(data, { busqueda: 'zarate' })) === 'ZÁRATE - BS AS')
check('búsqueda por código', nombres(filtrarSedes(data, { busqueda: '40' })) === 'Morón')
check('búsqueda + estado', filtrarSedes(data, { estado: 'cumplio', busqueda: 'mor' }).length === 0)

check('hayAnioAnterior sí', hayAnioAnterior(data) === true)
check('hayAnioAnterior no', hayAnioAnterior([{ anio_anterior: '' }, { anio_anterior: null }, {}]) === false)

if (fallas) { console.error(`\n${fallas} prueba(s) fallaron`); process.exit(1) }
console.log('\nOrden de sedes: todo OK')
