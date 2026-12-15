// Comparativo con el año anterior a la misma fecha (columna "Año Anterior
// Misma Fecha" del Excel nacional, guardada en historial.anio_anterior).
// Solo compara las sedes que tienen el dato, para no mezclar peras con
// manzanas; si menos de la mitad lo tiene, no se muestra nada.
export function interanual(data = []) {
  const con = data.filter(d => d.anio_anterior !== null && d.anio_anterior !== undefined && d.anio_anterior !== '' && !isNaN(Number(d.anio_anterior)))
  if (!data.length || con.length < Math.ceil(data.length / 2)) return null
  const actual = con.reduce((a, d) => a + (Number(d.total) || 0), 0)
  const anterior = con.reduce((a, d) => a + Number(d.anio_anterior), 0)
  return {
    actual, anterior,
    dif: actual - anterior,
    pct: anterior > 0 ? Math.round((actual - anterior) / anterior * 100) : null,
    sedes: con.length, total: data.length,
  }
}

// Para una sede: { anterior, dif, pct } o null
export function interanualSede(d) {
  if (!d || d.anio_anterior === null || d.anio_anterior === undefined || d.anio_anterior === '' || isNaN(Number(d.anio_anterior))) return null
  const anterior = Number(d.anio_anterior), actual = Number(d.total) || 0
  return { anterior, dif: actual - anterior, pct: anterior > 0 ? Math.round((actual - anterior) / anterior * 100) : null }
}
