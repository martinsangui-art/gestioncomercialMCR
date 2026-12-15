// ════════════════════════════════════════════════════════════════════════
// Semáforo de anomalías de la carga del corte
// ════════════════════════════════════════════════════════════════════════
// Compara el Excel nuevo contra la historia de la campaña y separa lo que hay
// que mirar sí o sí (rojo: se confirma uno por uno) de lo raro pero posible
// (ámbar). Función pura: se prueba en scripts/probar-anomalias.mjs.
//
// Entrada:
//   nuevas    [{ cod, sede, total }]          (cod normalizado, sin ceros)
//   historial [{ fecha, cod_sede, total }]    (todas las filas de la campaña)
//   fecha     'yyyy-mm-dd' del corte nuevo
//   campana   { inicio?, fin? }                (opcional)
//   control   resultado de verificarCorte().controlTotales (opcional)
//   columnasTotal  meta.columnasTotal del lector: { elegida, otras: [{letra, titulo}] }
//             (títulos sin fecha y varias columnas "Total …") (opcional)
//   vacias    meta.celdasVacias del lector: [{ cod, sede, fila }] (opcional)
// Salida: [{ id, nivel: 'rojo'|'ambar', titulo, detalle, items: [texto] }]

const iso = (f) => String(f ?? '').slice(0, 10)
const cod = (c) => String(parseInt(c, 10))
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 86400000)
const mediana = (xs) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function detectarAnomalias({ nuevas = [], historial = [], fecha, campana = null, control = null, columnasTotal = null, vacias = [], nombre = (s) => s.sede }) {
  const out = []
  const f = iso(fecha)

  // 0. Sin fecha en los títulos y varias columnas "Total …": se tomó la
  //    primera y la doble lectura no lo puede detectar (lee la misma columna)
  if (columnasTotal?.otras?.length) {
    const col = (x) => `${x.letra} “${x.titulo}”`
    out.push({
      id: 'columna_total', nivel: 'rojo',
      titulo: `Revisá que la columna ${columnasTotal.elegida.letra} sea la del corte`,
      detalle: `Los títulos no traen la fecha y hay ${columnasTotal.otras.length + 1} columnas de total. Se tomaron los inscriptos de la columna ${col(columnasTotal.elegida)}. Si el corte es otra, corregí el Excel (dejá solo esa columna o ponele la fecha en el título) y volvé a subirlo.`,
      items: [`Se tomó: ${col(columnasTotal.elegida)}`, ...columnasTotal.otras.map(x => `No se tomó: ${col(x)}`)],
    })
  }

  // Celdas vacías por sede (una sede con modalidades puede tener varias)
  const vacPorCod = new Map()
  for (const v of vacias) { const c = cod(v.cod); vacPorCod.set(c, [...(vacPorCod.get(c) || []), v.fila]) }
  const filasTxt = (fs) => `${fs.length === 1 ? 'fila' : 'filas'} ${fs.join(', ')}`
  const yaEnCero = new Set()
  // Vacías que no explican un "pasó a 0": ámbar (vacío no es lo mismo que 0)
  const cerrar = () => {
    const resto = [...vacPorCod].filter(([c]) => !yaEnCero.has(c))
    if (resto.length) {
      const porCod = new Map(nuevas.map(n => [cod(n.cod), n]))
      const v1 = (c) => vacias.find(v => cod(v.cod) === c)
      out.push({
        id: 'vacias', nivel: 'ambar',
        titulo: resto.length === 1 ? '1 sede tiene la celda vacía y se guarda con 0' : `${resto.length} sedes tienen la celda vacía y se guardan con 0`,
        detalle: 'Vacío no es lo mismo que 0: puede ser una sede sin datos o una fila a medio completar. Si de verdad no tiene inscriptos, seguí.',
        items: resto.map(([c, fs]) => `${nombre(porCod.get(c) || v1(c))} · ${filasTxt(fs)}`),
      })
    }
    return out
  }

  // Serie por sede, solo cortes ANTERIORES al nuevo (si se recarga una fecha
  // vieja, se compara contra lo que había antes de esa fecha)
  const porFecha = new Map()
  for (const r of historial) {
    const fr = iso(r.fecha)
    if (!fr || (f && fr >= f)) continue
    if (!porFecha.has(fr)) porFecha.set(fr, new Map())
    porFecha.get(fr).set(cod(r.cod_sede), Number(r.total) || 0)
  }
  const fechas = [...porFecha.keys()].sort()
  const fAnt = fechas[fechas.length - 1] || null
  const ant = fAnt ? porFecha.get(fAnt) : new Map()

  // 1. Control contra la fila TOTALES del Excel
  if (control?.estado === 'difiere') {
    const d = control.excel - control.filas
    out.push({
      id: 'totales', nivel: 'rojo',
      titulo: `La fila TOTALES del Excel no coincide con la suma de sus sedes`,
      detalle: `El Excel dice ${control.excel} en la fila ${control.fila}, pero sus filas de sede suman ${control.filas} (${d > 0 ? 'faltan' : 'sobran'} ${Math.abs(d)}). O el Excel viene con la fórmula del total mal armada, o hay filas que no se leyeron. Revisá el archivo antes de seguir.`,
      items: [],
    })
  } else if (control?.estado === 'no_verificable') {
    out.push({ id: 'totales', nivel: 'ambar', titulo: 'No se pudo comparar contra la fila TOTALES', detalle: 'Hay filas de otras sedes con valores que no son números.', items: [] })
  }

  // 2. Fecha del corte
  if (f && campana?.inicio && f < iso(campana.inicio)) {
    out.push({ id: 'fecha_antes', nivel: 'rojo', titulo: 'La fecha del corte es anterior al inicio de la campaña', detalle: `El corte es del ${f.split('-').reverse().join('/')} y la campaña empezó el ${iso(campana.inicio).split('-').reverse().join('/')}. ¿Es el Excel de esta campaña?`, items: [] })
  }
  if (f && fAnt) {
    const dd = dias(fAnt, f)
    if (dd > 60) out.push({ id: 'fecha_lejos', nivel: 'rojo', titulo: `Pasaron ${dd} días desde el corte anterior`, detalle: 'Puede ser un error en el año de la fecha. Revisala.', items: [] })
    else if (dd > 0 && (dd < 5 || dd > 9)) out.push({ id: 'fecha_ritmo', nivel: 'ambar', titulo: `Pasaron ${dd} días desde el corte anterior`, detalle: 'Los cortes suelen ser semanales.', items: [] })
  }

  if (!fAnt || !nuevas.length) return cerrar()

  // 3. ¿Es el Excel de la semana pasada?
  const comunes = nuevas.filter(n => ant.has(cod(n.cod)))
  const iguales = comunes.filter(n => ant.get(cod(n.cod)) === n.total)
  const totalAnt = comunes.reduce((a, n) => a + ant.get(cod(n.cod)), 0)
  if (comunes.length >= 5 && totalAnt > 0 && iguales.length / comunes.length >= 0.8) {
    out.push({
      id: 'repetido', nivel: 'rojo',
      titulo: `Parece el mismo Excel del corte anterior`,
      detalle: `${iguales.length} de ${comunes.length} sedes tienen exactamente los mismos números que el ${fAnt.split('-').reverse().join('/')}. Fijate que sea el archivo de esta semana.`,
      items: [],
    })
  }

  // 4. Sede por sede contra el corte anterior y su propio ritmo
  const aCero = [], caidaFuerte = [], salto = []
  const codsCero = [], codsCaida = [] // para que el resto de la pantalla no repita estas sedes
  for (const n of nuevas) {
    const c = cod(n.cod)
    if (!ant.has(c)) continue
    const p = ant.get(c)
    const d = n.total - p
    if (p > 0 && n.total === 0) {
      const fv = vacPorCod.get(c)
      if (fv) yaEnCero.add(c)
      aCero.push(`${nombre(n)} ${p} → 0${fv ? ` (celda vacía en ${filasTxt(fv)})` : ''}`); codsCero.push(c)
    }
    else if (d < 0 && (-d >= 3 && -d / p >= 0.3)) { caidaFuerte.push(`${nombre(n)} ${p} → ${n.total} (${d})`); codsCaida.push(c) }
    if (d > 0) {
      // Avances semanales previos de la sede
      const deltas = []
      for (let i = 1; i < fechas.length; i++) {
        const a = porFecha.get(fechas[i - 1]).get(c), b = porFecha.get(fechas[i]).get(c)
        if (a !== undefined && b !== undefined && b >= a) deltas.push(b - a)
      }
      const ref = Math.max(mediana(deltas), 2)
      if (deltas.length >= 2 && d >= 10 && d > ref * 4) salto.push(`${nombre(n)} +${d} (suele sumar ~${Math.round(ref)})`)
    }
  }
  if (aCero.length) out.push({ id: 'a_cero', nivel: 'rojo', titulo: aCero.length === 1 ? '1 sede pasó a 0 inscriptos' : `${aCero.length} sedes pasaron a 0 inscriptos`, detalle: 'Un acumulado no vuelve a cero: casi siempre es una celda vacía o una fila corrida.', items: aCero, cods: codsCero })
  if (caidaFuerte.length) out.push({ id: 'caida', nivel: 'rojo', titulo: caidaFuerte.length === 1 ? '1 sede bajó fuerte' : `${caidaFuerte.length} sedes bajaron fuerte`, detalle: 'Bajaron 30 % o más respecto del corte anterior.', items: caidaFuerte, cods: codsCaida })
  if (salto.length) out.push({ id: 'salto', nivel: 'ambar', titulo: salto.length === 1 ? '1 sede creció mucho más que de costumbre' : `${salto.length} sedes crecieron mucho más que de costumbre`, detalle: 'Puede ser real (una acción puntual) o un número cambiado de fila.', items: salto })

  return cerrar()
}
