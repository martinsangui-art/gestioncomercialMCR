// ════════════════════════════════════════════════════════════════════════
// NOVEDADES — lo que ve Cele en el cartel "Novedades" al entrar a la app.
//
// REGLA: cada función nueva o cambio que Cele vaya a notar suma una entrada
// ARRIBA de esta lista (la más nueva primero), con un id único que no se
// cambia nunca. Escribir para Cele, no para programadores: qué cambió, dónde
// está y cómo se usa. `ir` (opcional) es la pestaña a la que lleva "Probarlo":
// dashboard · sedes · historial · envio · bitacora · informe.
// ════════════════════════════════════════════════════════════════════════
export const NOVEDADES = [
  {
    id: '2026-12-02-observacion-general',
    fecha: '2026-12-02',
    titulo: 'Observaciones generales, sin sede',
    detalle: [
      'En Bitácora, al final, hay un cuadro «Observación general de la semana» para lo que no es de ninguna sede (la zona, el equipo, campañas).',
      'Escribís el texto y tocás «Agregar al informe». En el informe sale primero dentro de «Observaciones», como «Generales:».',
    ],
    ir: { view: 'bitacora', texto: 'Ir a Bitácora' },
  },
  {
    id: '2026-11-24-notas-ficha-informe',
    fecha: '2026-11-24',
    titulo: 'Las notas de cada sede entran solas al informe',
    detalle: [
      'Lo que anotás en la ficha de una sede aparece en la Bitácora de esa semana como observación de esa sede, marcado «De la ficha de la sede».',
      'No hace falta copiarlo al Word. Si lo escribiste en los dos lados, no sale repetido.',
    ],
    ir: { view: 'bitacora', texto: 'Ver la Bitácora' },
  },
  {
    id: '2026-11-24-pestana-bitacora',
    fecha: '2026-11-24',
    titulo: 'Nueva pestaña «Bitácora»',
    detalle: [
      'Arriba, entre Envío e Informe: ahí están las auditorías, reuniones y observaciones de la semana.',
      'Desde ahí subís el Word con tus notas, redactás con Gemini y bajás el Word o el PDF final.',
    ],
    ir: { view: 'bitacora', texto: 'Abrir Bitácora' },
  },
  {
    id: '2026-11-24-seguridad',
    fecha: '2026-11-24',
    titulo: 'Más seguridad',
    detalle: [
      'La contraseña cambió: si la app te la pide, usá la nueva que te pasó Martín.',
      'Si perdés el celu o la compu, en la planilla está el menú «Cómo vamos → Cerrar todas las sesiones».',
    ],
  },
  {
    id: '2026-11-23-informe-semanal',
    fecha: '2026-11-23',
    titulo: 'Informe semanal armado por la app',
    detalle: [
      'Con la tabla de «Cómo vamos por sede» y tus anotaciones de la semana, la app arma el informe con la estructura de siempre.',
      '«Subir Word con notas»: juntás tus notas (también las de WhatsApp) en un Word y Gemini las ordena; vos confirmás antes de guardar.',
      '«Redactar con Gemini» pule el texto sin tocar números. Después «Descargar Word» para retocar y «PDF final» con logo.',
    ],
    ir: { view: 'informe', texto: 'Ver el informe' },
  },
  {
    id: '2026-11-23-recordar-dispositivo',
    fecha: '2026-11-23',
    titulo: 'Contraseña una sola vez por dispositivo',
    detalle: [
      'Al entrar, tildá «Recordar en este dispositivo» y no te la vuelve a pedir en esa compu o celu por un año.',
    ],
  },
]

const CLAVE = 'ucasal_novedades_vistas'
const DIAS_PRIMERA_VEZ = 30 // primera vez en un dispositivo: solo lo del último mes

function leerVistas() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) || 'null')
    return Array.isArray(v) ? v : null
  } catch { return null }
}

// Novedades que este dispositivo todavía no vio (la más nueva primero)
export function novedadesPendientes(hoyIsoStr, lista = NOVEDADES, vistas = leerVistas()) {
  if (vistas) return lista.filter(n => !vistas.includes(n.id))
  const desde = new Date(Date.parse(hoyIsoStr + 'T00:00:00Z') - DIAS_PRIMERA_VEZ * 864e5).toISOString().slice(0, 10)
  return lista.filter(n => n.fecha >= desde)
}

export function marcarVistas(ids) {
  try {
    const v = new Set(leerVistas() || [])
    ids.forEach(id => v.add(id))
    localStorage.setItem(CLAVE, JSON.stringify([...v]))
  } catch { /* sin almacenamiento: el cartel vuelve a salir, no pasa nada */ }
}
