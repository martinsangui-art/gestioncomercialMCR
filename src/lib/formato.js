// Formatos y reglas que usa toda la app (fechas, nombres de sede, estado).

// 'yyyy-mm-dd' → 'dd/mm/aaaa'
export function fmtFecha(iso) {
  if (!iso) return ''
  const p = String(iso).slice(0, 10).split('-')
  if (p.length !== 3) return String(iso)
  return `${p[2]}/${p[1]}/${p[0]}`
}

// 'yyyy-mm-dd' → 'dd/mm'
export function fmtCorto(iso) {
  const p = String(iso || '').slice(0, 10).split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}` : ''
}

// Fecha de hoy en Buenos Aires, sin depender del huso de la máquina
// (toISOString da la fecha UTC: a la noche en Argentina ya es "mañana"; y una
// compu con otro huso daba otro día que el de log_envios)
const FMT_HOY_BA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
})
export function hoyIso() {
  const p = {}
  FMT_HOY_BA.formatToParts(new Date()).forEach(x => { p[x.type] = x.value })
  return `${p.year}-${p.month}-${p.day}`
}

// Una dirección de mail bien formada (una sola). La usan Sedes, al guardar, y
// el envío, que no manda a una dirección que no la cumpla.
export const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

// Las direcciones del campo email de una sede ("a@x, b@y" → ['a@x', 'b@y']).
// Una sede puede tener más de un mail: cada dirección recibe su propio mail.
export function direccionesDe(email) {
  return String(email || '').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean)
}

export function diasEntre(desdeIso, hastaIso) {
  return Math.round((new Date(hastaIso + 'T12:00:00') - new Date(desdeIso + 'T12:00:00')) / 86400000)
}

// Nombre de la sede sin el sufijo de la provincia ("SAN NICOLÁS- BUENOS AIRES",
// "X - BS AS", etc.)
// y sin el código adelante que trae el Excel nacional ("87-JUNIN - BS AS" → "JUNIN")
export const nombreCorto = (n) => String(n || '')
  .replace(/^\s*\d{1,4}\s*-\s*/, '')
  .replace(/\s*-\s*(BUENOS AIRES|BS\.?\s*AS\.?)\b.*$/i, '')
  .trim()

// ── Siglas de sede ──────────────────────────────────────────────────────────
// Tres letras por sede, como las de un cartel de terminal o aeropuerto
// (MDP = Mar del Plata), para reconocer cada casillero a simple vista. Se
// arman solas a partir del nombre y nunca se repiten.
const PALABRAS_VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y'])

function nombreParaSigla(n) {
  return nombreCorto(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/^DELEGACION\s+/, '').replace(/\s*-\s*CEM\s*$/, '')
    .replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
}

function siglasPosibles(nombre) {
  const todas = nombreParaSigla(nombre).split(' ').filter(Boolean)
  const w = todas.filter(p => !PALABRAS_VACIAS.has(p))
  if (!w.length) return []
  const c = []
  if (w.length === 1) {
    const p = w[0]
    c.push(p.slice(0, 3))                                         // LUJ(án)
    const cons = p.slice(1).replace(/[AEIOU]/g, '')
    if (cons.length >= 2) c.push(p[0] + cons.slice(0, 2))        // SLT (Salto)
    c.push(p[0] + p.slice(-2))
    c.push(p.slice(0, 2) + p.slice(-1))
  } else if (w.length === 2 && todas.length === 2) {
    c.push(w[0][0] + w[1].slice(0, 2))                           // CTE (Carlos Tejedor)
    c.push(w[0].slice(0, 2) + w[1][0])
    c.push(w[0][0] + w[1][0] + w[1].slice(-1))
  } else if (w.length === 2) {
    c.push(todas.map(p => p[0]).join('').slice(0, 3))            // MDP (Mar del Plata)
    c.push(w[0][0] + w[1].slice(0, 2))
  } else {
    c.push(w.map(p => p[0]).join('').slice(0, 3))                // SAA (San Antonio de Areco)
    c.push(todas.map(p => p[0]).join('').slice(0, 3))
    c.push(w[0][0] + w[1][0] + w[w.length - 1][0])
  }
  return c.filter(x => x.length === 3)
}

// { cod_sede: 'LUJ', ... } — se reparten en orden de código, así una sede
// conserva su sigla de un corte a otro
export function siglasSedes(lista) {
  const usadas = new Set(), res = {}
  ;[...(lista || [])]
    .sort((a, b) => (Number(a.cod_sede) - Number(b.cod_sede)) || String(a.cod_sede).localeCompare(String(b.cod_sede)))
    .forEach(s => {
      let sigla = siglasPosibles(s.sede).find(c => !usadas.has(c))
      if (!sigla) {
        const base = (nombreParaSigla(s.sede).replace(/ /g, '') + 'XX').slice(0, 2)
        for (let i = 2; i < 10 && !sigla; i++) if (!usadas.has(base + i)) sigla = base + i
        if (!sigla) sigla = String(s.cod_sede).slice(0, 3)
      }
      usadas.add(sigla)
      res[String(s.cod_sede)] = sigla
    })
  return res
}

// ── Estado de una sede según su corte: la misma regla en toda la app ───────
// (pantallas, PDF, Excel y mail). Cuatro estados para que "verde" no mezcle
// a una sede al 50% con una que ya pasó el objetivo:
//   cumplio     ≥ 100%            verde pleno
//   encaminada  50% a 99%         verde claro
//   rezagada    con inscriptos, bajo el 50%   ámbar
//   cero        sin inscriptos    rojo
export function estadoSede(d) {
  if (Number(d.total) === 0) return 'cero'
  if (d.pct >= 100) return 'cumplio'
  if (d.pct >= 50) return 'encaminada'
  return 'rezagada'
}

export const ORDEN_ESTADOS = ['cumplio', 'encaminada', 'rezagada', 'cero']

// Textos y colores de cada estado. Acá no se importa theme.js (este archivo
// lo usa también el mail, que se prueba en Node).
//   color   relleno de barras, puntos y luces sobre blanco
//   texto   el estado escrito sobre blanco (contraste AA)
//   chipFg/chipBg  etiqueta de estado (contraste AA)
//   luz     sobre el navy del tablero y las placas
export const ESTADOS_SEDE = {
  cumplio:    { label: 'Cumplió',      sub: '100% o más',      color: '#0B7A53', texto: '#0B7A53', chipFg: '#FFFFFF', chipBg: '#0B7A53', luz: '#3DD598' },
  encaminada: { label: 'Encaminada',   sub: 'entre 50% y 99%', color: '#38A776', texto: '#0B6B49', chipFg: '#0B6B49', chipBg: '#E3F4EC', luz: '#A6E9C6' },
  rezagada:   { label: 'Rezagada',     sub: 'entre 1% y 49%',  color: '#C98A0B', texto: '#8A5D00', chipFg: '#6B4A00', chipBg: '#FBF0D9', luz: '#F5B83D' },
  cero:       { label: 'Sin ingresos', sub: 'todavía en cero', color: '#C8102E', texto: '#C8102E', chipFg: '#FFFFFF', chipBg: '#C8102E', luz: '#FF6B7D' },
}

// { cumplio: n, encaminada: n, rezagada: n, cero: n }
export function contarEstados(data) {
  const c = { cumplio: 0, encaminada: 0, rezagada: 0, cero: 0 }
  ;(data || []).forEach(d => { c[estadoSede(d)]++ })
  return c
}
