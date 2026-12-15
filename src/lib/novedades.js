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
    id: '2026-12-15-anio-anterior',
    fecha: '2026-12-15',
    titulo: 'Comparación con el año pasado',
    detalle: [
      'El Excel trae cuántos inscriptos había el año pasado a la misma fecha. Desde ahora la app lo guarda en cada carga.',
      'En el tablero, abajo del cumplimiento de la zona, ves el total del año pasado y la diferencia en %. En la ficha de cada sede, lo mismo para esa sede.',
      'Aparece a partir del próximo Excel que cargues.',
    ],
  },
  {
    id: '2026-12-15-comprobante-del-corte',
    fecha: '2026-12-15',
    titulo: 'Comprobante del corte: ya no hace falta controlar a mano',
    detalle: [
      'Después de guardar el Excel se abre el comprobante. Ahí ves sede por sede el número del Excel y el que quedó guardado (releído de la planilla), cada uno con su tilde verde y la fila del Excel de donde salió.',
      'Además, la app compara contra la fila TOTALES del propio Excel. Si la suma de todas las sedes no da el total del archivo, te avisa antes de guardar.',
      'Antes de guardar ves un semáforo: en rojo, lo que tenés que mirar sí o sí (por ejemplo, una sede que pasó a 0 o un Excel igual al de la semana pasada), y cada aviso en rojo se confirma por separado.',
      'Si todo coincide, el comprobante termina con «Todo coincide» y un botón para ir directo a mandar los mails. Lo podés volver a ver desde la línea de la semana con «Ver el comprobante».',
    ],
    id: '2026-12-15-estados-y-mail',
    fecha: '2026-12-15',
    titulo: 'Cuatro estados para cada sede y un mail más claro',
    detalle: [
      'Antes «En objetivo» quería decir «50% o más». Ahora cada sede está en uno de cuatro estados: Cumplió (100% o más, verde), Encaminada (50% a 99%, verde claro), Rezagada (menos del 50%, ámbar) y Sin ingresos (rojo). Los vas a ver en el tablero, en Sedes (también para filtrar), en la ficha, en los PDF y en el Excel de resultados.',
      'El mail a las sedes trae una tarjeta con el % grande, una barra de avance y una frase («¡Objetivo cumplido!» o «Faltan 4 para el objetivo»). En el celular ya no se corta.',
      'La despedida va según el día: «¡Feliz fin de semana!» si lo mandás jueves o viernes, «Saludos cordiales.» los otros días. Si tu texto guardado tenía la despedida y el cierre de siempre, se actualizan solos; lo que escribiste distinto queda igual.',
      'El botón «Informes» ahora se llama «Imprimir / PDF», para no confundirlo con la pestaña Informe.',
    ],
    ir: { view: 'envio', texto: 'Ver el mail en Envío' },
  },
  {
    id: '2026-12-15-auditoria-ajustes',
    fecha: '2026-12-15',
    titulo: 'Ajustes de seguridad y exactitud',
    detalle: [
      'Si cargás un Excel con la fecha de un corte que ya está guardado, ahora la app te pide confirmar antes de reemplazarlo.',
      'El PDF «Estado del corte» muestra el cumplimiento de la zona con la misma cifra que el tablero.',
      'Las tildes de «enviada» ya no se mezclan si cambiás de campaña mientras carga.',
    ],
  },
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
