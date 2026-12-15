import { useState, useEffect } from 'react'
import { ASSETS_PDF, precargarAssetsPDF } from '../lib/assetsPDF'
import { C, F } from '../lib/theme'
import ModalShell from './ModalShell'
import { hoyIso, estadoSede, nombreCorto, ESTADOS_SEDE, ORDEN_ESTADOS, contarEstados } from '../lib/formato'
import { interanual, interanualSede } from '../lib/interanual'
import { esc } from '../lib/envio'
// Ya viaja en el bundle principal (barra superior y login): no suma peso
import { ISOTIPO_B64 } from '../assets/isotipo'

// Estado de cada sede con la misma regla que el resto de la app (lib/formato)
// (Cumplió ≥100% / Encaminada 50–99% / Rezagada 1–49% / Sin ingresos)
const ORDEN_ESTADO = { cumplio: 0, encaminada: 1, rezagada: 2, cero: 3 }
const TEXTO_ESTADO = Object.fromEntries(Object.entries(ESTADOS_SEDE).map(([k, e]) => [k, e.label]))
const CLASE_TAG = { cumplio: 'tag-ok', encaminada: 'tag-enc', rezagada: 'tag-w', cero: 'tag-bad' }
const TAG_ESTADO = Object.fromEntries(Object.keys(ESTADOS_SEDE).map(k => [k, `<span class="${CLASE_TAG[k]}">${TEXTO_ESTADO[k]}</span>`]))
// Estado de un valor suelto (un corte del historial) contra su objetivo
const estadoDe = (total, objetivo) => estadoSede({ total, pct: objetivo > 0 ? Math.round(total * 100 / objetivo) : 0 })
// "=" (sin cambio) en gris que se lee impreso (5,9:1)
const GRIS_IGUAL = C.inkSoft
const E = ESTADOS_SEDE

function fmtFecha(iso) {
  if (!iso) return ''
  const p = String(iso).slice(0, 10).split('-')
  if (p.length !== 3) return iso
  return `${p[2]}/${p[1]}/${p[0]}`
}

// Texto que va dentro de un string de CSS (pie y encabezado de página):
// todo lo que no sea letra, número o puntuación inocua se escapa como \HEX,
// así un nombre de campaña no puede cerrar el string ni el <style>.
const cssTexto = (s) => String(s ?? '').replace(/[^\p{L}\p{N} ·.,:/()–-]/gu, c => '\\' + c.codePointAt(0).toString(16) + ' ')

// Número con signo: +6 / −3 / =
// (el negativo con signo menos tipográfico, que impreso no se confunde con un guion)
const conSigno = (v) => v > 0 ? '+' + v : v === 0 ? '=' : '−' + Math.abs(v)
const colorVar = (v) => v > 0 ? C.ok : v < 0 ? C.danger : GRIS_IGUAL

// ── Estilos compartidos del documento ──────────────────────────────────────
// Mismo sistema visual que la app ("señalética"): Archivo para texto y
// cifras expandidas, Chivo Mono para datos, navy + filete rojo UCASAL, estado
// en los cuatro colores de la app. Pensado como informe ejecutivo en A4:
// encabezados de tabla que se repiten, filas que no se parten y pie con
// número de página. Se lee también impreso en blanco y negro (los estados
// siempre llevan su nombre, no solo el color).
export function estilosPDF() {
  return `<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Chivo+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    @page{size:A4;margin:14mm 14mm 17mm}
    *{box-sizing:border-box}
    html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:'Archivo',Arial,sans-serif;margin:0;padding:0;color:${C.ink};font-size:10.5px;line-height:1.45}
    @media screen{
      html{background:${C.paper}}
      body{max-width:210mm;margin:24px auto;padding:14mm;background:#fff;box-shadow:0 10px 40px -18px rgba(14,23,51,.45)}
    }
    .mono{font-family:'Chivo Mono',ui-monospace,monospace}
    .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .ctr{text-align:center}
    .fuerte{font-weight:700}
    .suave{color:${C.inkSoft}}

    /* Membrete: banda navy con la marca de la app + filete rojo */
    .membrete{margin-bottom:16px;break-inside:avoid}
    .mb-band{background:${C.ink};color:#fff;display:flex;justify-content:space-between;align-items:center;padding:11px 16px;border-bottom:3px solid ${C.crimson}}
    .lockup{display:flex;align-items:center;gap:10px}
    .lockup img{width:25px;height:auto;display:block}
    .lockup b{display:block;font-weight:800;font-stretch:112%;font-size:14px;letter-spacing:.01em;line-height:1.05}
    .lockup span{font-family:'Chivo Mono',monospace;font-size:8.5px;color:rgba(255,255,255,.66)}
    .mb-org{font-family:'Chivo Mono',monospace;font-size:8.5px;color:rgba(255,255,255,.72);text-align:right;line-height:1.55}
    .mb-title{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding:16px 0 12px;border-bottom:1px solid ${C.rule}}
    .eyebrow{font-size:8.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${C.navy}}
    h1{font-size:25px;font-weight:800;font-stretch:118%;letter-spacing:-.015em;line-height:1.08;margin:4px 0 0}
    .lead{font-size:10.5px;color:${C.inkSoft};margin:5px 0 0}
    .mb-fecha{text-align:right;flex-shrink:0;line-height:1.2}
    .mb-fecha .l{display:block;font-size:8.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${C.inkSoft}}
    .mb-fecha .n{display:block;font-size:19px;font-weight:800;font-stretch:118%;font-variant-numeric:tabular-nums;letter-spacing:-.01em;margin-top:2px}
    .mb-fecha .e{display:block;font-family:'Chivo Mono',monospace;font-size:8.5px;color:${C.inkSoft};margin-top:4px}

    /* Títulos de sección */
    h2.sec,h3{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:12px;font-weight:800;font-stretch:110%;letter-spacing:.005em;margin:20px 0 8px;padding-bottom:5px;border-bottom:1.5px solid ${C.ink};break-after:avoid;page-break-after:avoid}
    h2.sec small,h3 small{font-size:9px;font-weight:500;font-stretch:100%;color:${C.inkSoft};letter-spacing:0}
    .sede-title{border-left:5px solid ${C.navy};padding:4px 0 4px 12px;margin:0 0 14px;break-after:avoid}
    .sede-title h2{font-size:21px;font-weight:800;font-stretch:115%;margin:0;letter-spacing:-.01em;line-height:1.1}
    .sede-title p{font-size:10px;color:${C.inkSoft};margin:3px 0 0}

    /* Resumen ejecutivo: banda de cifras */
    .kpis{display:grid;gap:0;border:1px solid ${C.rule};border-radius:8px;overflow:hidden;break-inside:avoid;margin-bottom:12px}
    .kpi{padding:11px 13px 12px;border-left:1px solid ${C.rule};min-width:0}
    .kpi:first-child{border-left:none}
    .kpi .l{font-size:8px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.inkSoft}}
    .kpi .n{font-size:27px;font-weight:800;font-stretch:125%;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums;margin-top:7px;white-space:nowrap}
    .kpi .n small{font-size:13px;font-weight:700;font-stretch:110%;color:${C.inkSoft};letter-spacing:0;margin-left:2px}
    .kpi .s{font-size:9px;color:${C.inkSoft};margin-top:6px;line-height:1.35}
    .kpi .s b{color:${C.ink};font-variant-numeric:tabular-nums}
    .kpi.hero{background:${C.ink};color:#fff}
    .kpi.hero .l{color:${C.celeste}}
    .kpi.hero .n{font-size:38px}
    .kpi.hero .n small{color:${C.celeste};font-size:19px}
    .kpi.hero .s{color:rgba(255,255,255,.78)}
    .kpi.hero .s b{color:#fff}
    .avance{position:relative;height:5px;border-radius:3px;background:${C.ruleSoft};margin-top:8px}
    .avance i{position:absolute;left:0;top:0;bottom:0;border-radius:3px}
    .avance em{position:absolute;top:-3px;bottom:-3px;width:1.5px;background:${C.ink}}

    /* Sedes por estado: barra apilada + leyenda */
    .dist{break-inside:avoid;margin:4px 0 2px}
    .dist-bar{display:flex;height:10px;border-radius:5px;overflow:hidden;gap:2px}
    .dist-bar i{display:block;height:100%}
    .dist-leg{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:8px}
    .dist-leg div{display:flex;gap:7px;align-items:baseline}
    .dist-leg b{font-size:17px;font-weight:800;font-stretch:120%;font-variant-numeric:tabular-nums;line-height:1}
    .dist-leg span{font-size:9.5px;font-weight:700;line-height:1.2}
    .dist-leg span small{display:block;font-weight:400;color:${C.inkSoft};font-size:8.5px}
    .punto{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:0}
    .regla{break-inside:avoid;margin-top:4px}
    .regla svg{display:block;width:100%;height:auto}

    .alert{border-left:4px solid ${C.warn};background:${C.warnSoft};color:${C.warnInk};padding:8px 12px;font-size:10.5px;margin:0 0 12px;border-radius:0 6px 6px 0;break-inside:avoid}
    .nota{font-size:9px;color:${C.inkSoft};margin:6px 0 0}

    /* Tablas */
    table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:10px}
    thead{display:table-header-group}
    th{text-align:left;font-size:8px;font-weight:700;color:${C.inkSoft};padding:5px 6px;border-bottom:1.5px solid ${C.ink};text-transform:uppercase;letter-spacing:.07em;white-space:nowrap;vertical-align:bottom}
    th.num{text-align:right}
    td{padding:4px 6px;border-bottom:1px solid ${C.ruleSoft};font-variant-numeric:tabular-nums;vertical-align:middle}
    tr{break-inside:avoid;page-break-inside:avoid}
    td.cod{font-family:'Chivo Mono',monospace;font-size:8.5px;color:${C.inkSoft}}
    tr.grupo td{border-top:1.5px solid ${C.rule}}
    tr.tot td{border-top:1.5px solid ${C.ink};border-bottom:none;font-weight:800;padding-top:6px}
    .mini{display:inline-block;position:relative;width:46px;height:4px;border-radius:2px;background:${C.ruleSoft};margin-left:7px;vertical-align:1px}
    .mini i{position:absolute;left:0;top:0;bottom:0;border-radius:2px}
    .mini em{position:absolute;left:66.6%;top:-2px;bottom:-2px;width:1px;background:${C.ink}}
    .tag-ok,.tag-enc,.tag-w,.tag-bad{display:inline-block;padding:1px 7px;border-radius:10px;font-weight:700;font-size:8.5px;white-space:nowrap;line-height:1.45}
    .tag-ok{background:${E.cumplio.chipBg};color:${E.cumplio.chipFg}}
    .tag-enc{background:${E.encaminada.chipBg};color:${E.encaminada.chipFg};box-shadow:inset 0 0 0 1px ${E.encaminada.color}}
    .tag-w{background:${E.rezagada.chipBg};color:${E.rezagada.chipFg};box-shadow:inset 0 0 0 1px ${E.rezagada.color}}
    .tag-bad{background:${E.cero.chipBg};color:${E.cero.chipFg}}

    .grafico{break-inside:avoid}
    .grafico svg{display:block;width:100%;height:auto}
    .salto{page-break-before:always;break-before:page}
    .firma{margin-top:26px;padding-top:12px;border-top:1px solid ${C.rule};break-inside:avoid}
    .firma .recorte{width:390px;max-width:100%;overflow:hidden}
    .firma img{display:block;width:123.3%;margin-left:-23.3%}
    @media print{.no-print{display:none}}
  </style>`
}

// Membrete. Se mantiene la firma vieja (fecha, campaña, título) y se suma
// opts: { eyebrow, lead, rotuloFecha, emision }
export function headerPDF(fecha, campNombre, titulo = 'Informe de cumplimiento', opts = {}) {
  const emision = opts.emision || fmtFecha(hoyIso())
  const rotuloFecha = opts.rotuloFecha || 'Corte'
  const eyebrow = opts.eyebrow ?? [campNombre, 'Zona Buenos Aires'].filter(Boolean).join(' · ')
  const pieIzq = cssTexto(`UCASAL · Gestión comercial · Zona Buenos Aires · Emitido el ${emision}`)
  const cabDer = cssTexto(`${titulo}${fecha ? ' · ' + rotuloFecha + ' ' + fmtFecha(fecha) : ''}`)
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${esc(titulo)}${campNombre ? ' · ' + esc(campNombre) : ''}</title>${estilosPDF()}
  <style>
    @page{
      @bottom-left{content:"${pieIzq}";font-family:'Chivo Mono',monospace;font-size:7pt;color:${C.inkSoft};vertical-align:top;padding-top:4mm}
      @bottom-right{content:"Página " counter(page) " de " counter(pages);font-family:'Chivo Mono',monospace;font-size:7pt;color:${C.inkSoft};vertical-align:top;padding-top:4mm}
      @top-right{content:"${cabDer}";font-family:'Chivo Mono',monospace;font-size:7pt;color:${C.inkSoft};vertical-align:bottom;padding-bottom:3mm}
    }
    @page:first{@top-right{content:none}}
  </style></head><body>
    <header class="membrete">
      <div class="mb-band">
        <div class="lockup"><img src="${ISOTIPO_B64}" alt=""><div><b>UCASAL</b><span>Gestión comercial · Zona Buenos Aires</span></div></div>
        <div class="mb-org">Coordinación Zonal Buenos Aires<br>Dirección Operativa SEAD</div>
      </div>
      <div class="mb-title">
        <div>
          ${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}
          <h1>${esc(titulo)}</h1>
          ${opts.lead ? `<p class="lead">${esc(opts.lead)}</p>` : ''}
        </div>
        ${fecha ? `<div class="mb-fecha"><span class="l">${esc(rotuloFecha)}</span><span class="n">${esc(fmtFecha(fecha))}</span><span class="e">Emitido el ${esc(emision)}</span></div>` : ''}
      </div>
    </header>`
}

// Cierre del documento: firma de Cele (sin el logo de la firma, que ya está
// en el membrete) y la impresión automática. La paginación y la fecha de
// emisión van en el pie de cada hoja (@page, en headerPDF).
export function footerPDF() {
  return `${ASSETS_PDF.firma ? `<div class="firma"><div class="recorte"><img src="${ASSETS_PDF.firma}" alt="Ing. María Celeste Rossi · Coordinadora Zonal Bs. As."></div></div>` : ''}
    <scr` + `ipt>window.onload=function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print();},300);});}</scr` + `ipt>
  </body></html>`
}

// ── Piezas del resumen ejecutivo ───────────────────────────────────────────
// Recuadro de cifra. n ya viene armado (números propios, sin datos de texto)
function kpi({ l, n, unidad = '', s = '', hero = false, color = '', extra = '', chico = false }) {
  const st = [color ? `color:${color}` : '', chico ? 'font-size:18px;padding-top:6px' : ''].filter(Boolean).join(';')
  return `<div class="kpi${hero ? ' hero' : ''}"><div class="l">${l}</div><div class="n"${st ? ` style="${st}"` : ''}>${n}${unidad ? `<small>${unidad}</small>` : ''}</div>${s ? `<div class="s">${s}</div>` : ''}${extra}</div>`
}
function bandaKpis(tiles) {
  const cols = tiles.map((_, i) => i === 0 ? '1.3fr' : '1fr').join(' ')
  return `<div class="kpis" style="grid-template-columns:${cols}">${tiles.join('')}</div>`
}
// Barra de avance inscriptos/objetivo con marca en el 100% (escala hasta 150%)
function barraAvance(total, objetivo) {
  const pct = objetivo > 0 ? total / objetivo : 0
  const ancho = Math.min(100, pct / 1.5 * 100)
  const col = E[estadoDe(total, objetivo)].color
  return `<div class="avance" aria-hidden="true"><i style="width:${ancho.toFixed(1)}%;background:${col}"></i><em style="left:66.6%"></em></div>`
}
// Mini barra de cumplimiento dentro de una celda (marca en el 100%)
function miniBarra(pct, estado) {
  const ancho = Math.max(0, Math.min(100, (Number(pct) || 0) / 1.5))
  return `<span class="mini" aria-hidden="true"><i style="width:${ancho.toFixed(1)}%;background:${E[estado].color}"></i><em></em></span>`
}
// Kpi "vs. año anterior" (solo si hay dato para la mayoría de las sedes)
function kpiInteranual(ia) {
  const n = ia.pct !== null ? (ia.pct > 0 ? '+' + ia.pct : ia.pct < 0 ? '−' + Math.abs(ia.pct) : '0') : conSigno(ia.dif)
  const color = ia.dif > 0 ? C.ok : ia.dif < 0 ? C.danger : ''
  return kpi({
    l: 'Vs. año anterior', n, unidad: ia.pct !== null ? '%' : '', color,
    s: `<b>${ia.actual}</b> inscriptos hoy contra <b>${ia.anterior}</b> a la misma fecha${ia.sedes < ia.total ? ` · ${ia.sedes} de ${ia.total} sedes con dato` : ''}`,
  })
}
// Distribución en los 4 estados
function distribucion(n, total) {
  const bar = ORDEN_ESTADOS.filter(k => n[k] > 0).map(k => `<i style="flex:${n[k]};background:${E[k].color}"></i>`).join('')
  const leg = ORDEN_ESTADOS.map(k => `<div><b style="color:${E[k].texto}">${n[k]}</b><span><span class="punto" style="background:${E[k].color}"></span>${E[k].label}<small>${E[k].sub}</small></span></div>`).join('')
  return `<div class="dist"><div class="dist-bar" role="img" aria-label="Sedes por estado sobre ${total}">${bar}</div><div class="dist-leg">${leg}</div></div>`
}
// "La regla": cada sede es un punto ubicado en su % de cumplimiento (de 0 a
// 150%+), apilados de a 5 puntos porcentuales. Es la misma lectura que el
// tablero de la app, en versión para papel.
function reglaSVG(data, pctZona) {
  if (!data.length) return ''
  const W = 680, PADX = 26, R = 4.2, PASO = 10
  const ancho = W - PADX * 2
  const xDe = (p) => PADX + Math.min(150, Math.max(0, p)) / 150 * ancho
  const pilas = {}
  ;[...data].sort((a, b) => a.pct - b.pct).forEach(d => {
    const bin = Math.round(Math.min(150, Math.max(0, Number(d.pct) || 0)) / 5)
    ;(pilas[bin] = pilas[bin] || []).push(d)
  })
  const maxPila = Math.max(1, ...Object.values(pilas).map(p => p.length))
  const TOP = 14, base = TOP + maxPila * PASO + 4, H = base + 34
  let s = `<rect x="${xDe(100)}" y="${TOP - 6}" width="${xDe(150) - xDe(100)}" height="${base - TOP + 6}" fill="${C.celesteSoft}"/>`
  s += `<rect x="${xDe(0)}" y="${TOP - 6}" width="${xDe(50) - xDe(0)}" height="${base - TOP + 6}" fill="${C.ruleSoft}" opacity=".7"/>`
  Object.entries(pilas).forEach(([bin, sedes]) => {
    const x = xDe(bin * 5)
    sedes.forEach((d, i) => {
      s += `<circle cx="${x.toFixed(1)}" cy="${(base - 6 - i * PASO).toFixed(1)}" r="${R}" fill="${E[estadoSede(d)].color}"><title>${esc(d.sede)} ${esc(d.pct)}%</title></circle>`
    })
  })
  s += `<line x1="${PADX}" y1="${base}" x2="${W - PADX}" y2="${base}" stroke="${C.ink}" stroke-width="1"/>`
  ;[0, 25, 50, 75, 100, 125, 150].forEach(p => {
    const x = xDe(p), mayor = p % 50 === 0
    s += `<line x1="${x}" y1="${base}" x2="${x}" y2="${base + (mayor ? 5 : 3)}" stroke="${C.ink}" stroke-width="1"/>`
    if (mayor) {
      const txt = p === 100 ? '100% objetivo' : p === 150 ? '150%+' : p + '%'
      s += `<text x="${x}" y="${base + 15}" text-anchor="${p === 0 ? 'start' : p === 150 ? 'end' : 'middle'}" font-family="Chivo Mono, monospace" font-size="8" fill="${p === 100 ? C.navy : C.inkSoft}" font-weight="${p === 100 ? 600 : 400}">${txt}</text>`
    }
  })
  s += `<line x1="${xDe(100)}" y1="${TOP - 6}" x2="${xDe(100)}" y2="${base}" stroke="${C.navy}" stroke-width="1" stroke-dasharray="3,3"/>`
  if (pctZona !== null && pctZona !== undefined) {
    const xz = xDe(pctZona)
    s += `<path d="M${xz - 4} ${base + 27} L${xz} ${base + 21} L${xz + 4} ${base + 27} Z" fill="${C.crimson}"/>
      <text x="${xz + 7}" y="${base + 28}" font-family="Archivo, Arial" font-size="8.5" font-weight="800" fill="${C.ink}">zona ${esc(pctZona)}%</text>`
  }
  return `<div class="regla"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumplimiento de cada sede">${s}</svg></div>`
}

// Gráfico de barras de la evolución de una sede, corte a corte
function miniChartPDF(puntos, obj) {
  if (puntos.length < 2) return ''
  const W = 680, H = 125, PADX = 8, BASE = H - 20, TOPE = 18
  const mx = Math.max(obj || 0, ...puntos.map(p => p.v)) || 1
  const paso = (W - PADX * 2) / puntos.length
  const bW = Math.max(10, Math.min(44, paso - 10))
  const alto = (v) => Math.max(2, Math.round(v / mx * (BASE - TOPE)))
  let bars = puntos.map((p, i) => {
    const bH = alto(p.v)
    const x = PADX + i * paso + (paso - bW) / 2
    const isLast = i === puntos.length - 1
    const col = isLast ? C.navy : E[estadoDe(p.v, obj)].color
    return `<rect x="${x.toFixed(1)}" y="${BASE - bH}" width="${bW.toFixed(1)}" height="${bH}" rx="2" fill="${col}"/>
      <text x="${(x + bW / 2).toFixed(1)}" y="${BASE - bH - 4}" text-anchor="middle" font-family="Archivo, Arial" font-size="9" font-weight="700" fill="${C.ink}">${esc(p.v)}</text>
      <text x="${(x + bW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-family="Chivo Mono, monospace" font-size="7.5" fill="${C.inkSoft}">${esc(fmtFecha(p.f).slice(0, 5))}</text>`
  }).join('')
  bars += `<line x1="0" y1="${BASE}" x2="${W}" y2="${BASE}" stroke="${C.rule}" stroke-width="1"/>`
  if (obj > 0) {
    const yObj = BASE - alto(obj)
    bars += `<line x1="0" y1="${yObj}" x2="${W}" y2="${yObj}" stroke="${C.crimson}" stroke-width="1.2" stroke-dasharray="4,3"/>
      <text x="0" y="${yObj - 4}" font-family="Archivo, Arial" font-size="8.5" font-weight="700" fill="${C.crimson}">Objetivo ${esc(obj)}</text>`
  }
  return `<div class="grafico"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de inscriptos por corte">${bars}</svg></div>`
}

// Antes usaba window.open('', '_blank') + document.write, que varios browsers
// bloquean como popup (sobre todo si hay algo async entre el click y el open).
// Un <a> con blob: URL y target="_blank" es navegación normal, no popup — no
// pide permisos y sigue abriendo la vista previa en una pestaña para Ctrl+P.
export function abrirVentanaPDF(html, onToast) {
  try {
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    // Se libera después de que la pestaña nueva tuvo tiempo de cargar el HTML
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    onToast('Informe listo: usá Ctrl+P (o Cmd+P en Mac) y elegí "Guardar como PDF"')
    return true
  } catch (e) {
    onToast('No se pudo generar el informe: ' + e.message)
    return false
  }
}

// ── Generadores de informes ───────────────────────────────────────────────

function generarPDFGeneral(data, campNombre, fecha, onToast) {
  const sorted = [...data].sort((a, b) => {
    const pa = ORDEN_ESTADO[estadoSede(a)]
    const pb = ORDEN_ESTADO[estadoSede(b)]
    return pa !== pb ? pa - pb : a.sede.localeCompare(b.sede)
  })
  // Los grupos salen de estadoSede: toda sede cae en uno (una con
  // inscriptos y 0% es Rezagada, no queda afuera del resumen)
  const n = contarEstados(sorted)
  // Cumplimiento de la zona = total inscriptos / total objetivo (la misma
  // cifra que muestra el tablero). Antes promediaba los % de cada sede y daba
  // otro número que la app.
  const totIns = sorted.reduce((a, d) => a + (Number(d.total) || 0), 0)
  const totObj = sorted.reduce((a, d) => a + (Number(d.objetivo) || 0), 0)
  const promedio = totObj ? Math.round(totIns / totObj * 100) : 0
  const ia = interanual(sorted)

  let estadoPrevio = null
  const rows = sorted.map(d => {
    const est = estadoSede(d)
    const grupo = estadoPrevio !== null && est !== estadoPrevio
    estadoPrevio = est
    const diff = d.var
    const varStr = diff !== null && diff !== undefined ? conSigno(diff) : '—'
    const aa = interanualSede(d)
    return `<tr${grupo ? ' class="grupo"' : ''}><td class="cod">${esc(d.cod_sede)}</td><td>${esc(d.sede)}</td>
      <td class="num">${esc(d.objetivo)}</td>
      <td class="num fuerte">${esc(d.total)}</td>
      <td class="num fuerte" style="color:${colorVar(diff)}">${esc(varStr)}</td>
      <td class="num fuerte">${esc(d.pct)}%${miniBarra(d.pct, est)}</td>
      ${ia ? `<td class="num suave">${aa ? esc(aa.anterior) : '—'}</td>` : ''}
      <td>${TAG_ESTADO[est]}</td></tr>`
  }).join('')

  const dif = totIns - totObj
  const html = headerPDF(fecha, campNombre, 'Estado del corte', {
    eyebrow: [campNombre, 'Informe de cumplimiento'].filter(Boolean).join(' · '),
    lead: `${sorted.length} sedes de la Zona Buenos Aires con su número de este corte`,
  }) +
    `<h2 class="sec">Resumen ejecutivo</h2>` +
    bandaKpis([
      kpi({ hero: true, l: 'Cumplimiento de la zona', n: promedio, unidad: '%', s: `<b>${totIns}</b> de <b>${totObj}</b> inscriptos` }),
      kpi({ l: 'Inscriptos vs. objetivo', n: totIns, unidad: `/ ${totObj}`, s: dif >= 0 ? `Superó el objetivo por <b>${dif}</b>` : `Faltan <b>${-dif}</b> para el objetivo`, extra: barraAvance(totIns, totObj) }),
      kpi({ l: 'Cumplieron', n: n.cumplio, unidad: `de ${sorted.length}`, s: 'sedes llegaron al 100% o más' }),
      ia ? kpiInteranual(ia) : kpi({ l: 'Sin inscriptos', n: n.cero, unidad: n.cero === 1 ? 'sede' : 'sedes', s: 'todavía en cero', color: n.cero ? C.danger : '' }),
    ]) +
    `<h2 class="sec">Sedes por estado <small>${sorted.length} sedes</small></h2>` +
    distribucion(n, sorted.length) +
    `<h2 class="sec">Dónde está cada sede <small>cada punto es una sede, según su cumplimiento</small></h2>` +
    reglaSVG(sorted, promedio) +
    `<h2 class="sec">Detalle por sede <small>agrupadas por estado, de la A a la Z</small></h2>
    <table><thead><tr><th>Cód.</th><th>Sede</th><th class="num">Objetivo</th><th class="num">Inscriptos</th><th class="num">Var.</th><th class="num">Cumplimiento</th>${ia ? '<th class="num">Año ant.</th>' : ''}<th>Estado</th></tr></thead>
    <tbody>${rows}
      <tr class="tot"><td></td><td>Total de la zona</td><td class="num">${totObj}</td><td class="num">${totIns}</td><td></td><td class="num">${promedio}%${miniBarra(promedio, estadoSede({ total: totIns, pct: promedio }))}</td>${ia ? `<td class="num">${ia.anterior}</td>` : ''}<td></td></tr>
    </tbody></table>
    <p class="nota">Var.: diferencia con el corte anterior. Cumplimiento de la zona: total de inscriptos sobre el objetivo total, igual que en la app.${ia ? ' Año ant.: inscriptos a la misma fecha del año pasado.' : ''}</p>` +
    footerPDF(fecha)
  abrirVentanaPDF(html, onToast)
}

function generarPDFSede(d, historial, campNombre, fecha, conHist, onToast) {
  // Suelta, la sede es el título del documento (sin repetirlo abajo)
  const est = E[estadoSede(d)]
  const html = headerPDF(fecha, campNombre, d.sede, {
    eyebrow: [campNombre, 'Ficha de sede'].filter(Boolean).join(' · '),
    lead: `Código ${d.cod_sede} · ${est.label} (${est.sub})`,
  }) + cuerpoSede(d, historial, campNombre, conHist, false) + footerPDF(fecha)
  abrirVentanaPDF(html, onToast)
}

// Contenido de la ficha de una sede (sin membrete ni firma) — se usa suelto
// y también como anexo "una hoja por sede" del informe de cierre.
function cuerpoSede(d, historial, campNombre, conHist, conTitulo = true) {
  const est = estadoSede(d)
  const faltan = Math.max(0, d.objetivo - d.total)
  const noav = d.var === 0
  let varTxt = 'Sin datos de semana anterior'
  if (d.var !== null && d.var !== undefined) {
    varTxt = d.var > 0 ? `+${d.var} vs semana anterior` : d.var < 0 ? `${d.var} vs semana anterior` : 'Sin variación vs semana anterior'
  }
  const aa = interanualSede(d)

  // Historial de esta sede ordenado por fecha
  const fechas = Object.keys(historial).sort()
  const puntos = fechas.map(f => ({ f, v: historial[f][String(d.cod_sede)] })).filter(p => p.v !== undefined)
  const histVals = puntos.map(p => p.v)
  let tendTxt = ''
  if (histVals.length >= 2) {
    const delta = histVals[histVals.length - 1] - histVals[0]
    tendTxt = delta > 0 ? `Tendencia positiva: +${delta} inscriptos desde el inicio` : delta < 0 ? `Tendencia negativa: ${delta} inscriptos desde el inicio` : 'Sin variación desde el inicio'
  }
  const histTabla = puntos.map(p =>
    `<tr><td class="mono">${esc(fmtFecha(p.f))}</td><td class="num fuerte">${esc(p.v)}</td><td>${TAG_ESTADO[estadoDe(p.v, d.objetivo)]}</td></tr>`).join('')

  // La última barra es el corte actual (d.total), como antes
  const puntosGrafico = puntos.length ? [...puntos.slice(0, -1), { f: puntos[puntos.length - 1].f, v: d.total }] : []

  const parts = []
  if (conTitulo) parts.push(`<div class="sede-title"><h2>${esc(d.sede)}</h2><p>Código ${esc(d.cod_sede)}${campNombre ? ' · ' + esc(campNombre) : ''} · ${TAG_ESTADO[est]}</p></div>`)
  const tiles = [
    kpi({ hero: true, l: 'Cumplimiento', n: esc(d.pct), unidad: '%', s: `<b>${esc(d.total)}</b> de <b>${esc(d.objetivo)}</b> inscriptos` }),
    kpi({ l: 'Inscriptos', n: esc(d.total), unidad: `/ ${esc(d.objetivo)}`, extra: barraAvance(Number(d.total) || 0, Number(d.objetivo) || 0) }),
    faltan === 0
      ? kpi({ l: 'Objetivo', n: 'Cumplido', chico: true, color: C.ok, s: 'llegó al 100% o más' })
      : kpi({ l: 'Le faltan', n: faltan, unidad: faltan === 1 ? 'inscripto' : 'inscriptos', color: E[est].texto, s: 'para llegar al objetivo' }),
    kpi({ l: 'Vs. corte anterior', n: d.var === null || d.var === undefined ? '—' : esc(conSigno(d.var)), color: d.var === null || d.var === undefined ? '' : colorVar(d.var), s: d.var === 0 ? 'sin avance esta semana' : 'inscriptos' }),
  ]
  if (aa) tiles.push(kpi({ l: 'Vs. año anterior', n: esc(conSigno(aa.dif)), color: colorVar(aa.dif), s: `<b>${esc(aa.anterior)}</b> a la misma fecha${aa.pct !== null ? ` (${aa.pct > 0 ? '+' : ''}${esc(aa.pct)}%)` : ''}` }))
  parts.push(bandaKpis(tiles))
  if (noav) parts.push(`<div class="alert"><b>Sin avance</b> respecto a la semana anterior.</div>`)
  if (conHist && histVals.length >= 2) {
    parts.push(`<h3>Evolución por corte <small>la última barra es este corte</small></h3>`)
    parts.push(miniChartPDF(puntosGrafico, Number(d.objetivo) || 0))
    if (tendTxt) parts.push(`<p class="nota">${esc(tendTxt)} · ${esc(varTxt)}</p>`)
  }
  if (conHist && histTabla) {
    parts.push('<h3>Detalle por corte</h3>')
    parts.push(`<table><thead><tr><th>Corte</th><th class="num">Inscriptos</th><th>Estado</th></tr></thead><tbody>${histTabla}</tbody></table>`)
  }
  // La variación semanal y la comparación con el año pasado ya están en las
  // cifras de arriba; sin el gráfico, la tendencia va como nota
  if (tendTxt && !(conHist && histVals.length >= 2)) parts.push(`<p class="nota">${esc(tendTxt)}. ${esc(varTxt)}.</p>`)
  return parts.join('')
}

// ── Informe de cierre de campaña ───────────────────────────────────────────
// Resultado final + evolución del total corte a corte + ranking completo +
// destacados. Con porSede, agrega un anexo con la ficha de cada sede en su
// propia hoja (para mandarle a cada una su resultado).
export function generarInformeCierre({ camp, data, historial, porSede = false, onToast = () => {} }) {
  const campNombre = camp?.nombre || ''
  const fecha = data[0]?.fecha || hoyIso()
  const cerrada = camp?.estado === 'cerrada'

  const totIng = data.reduce((a, d) => a + d.total, 0)
  const totObj = data.reduce((a, d) => a + d.objetivo, 0)
  const pctGlobal = totObj ? Math.round(totIng / totObj * 100) : 0
  const nEst = contarEstados(data)
  const cumplieron = nEst.cumplio
  const sinIng = nEst.cero
  const ia = interanual(data)

  // Evolución global por corte
  const porFecha = {}
  historial.forEach(r => {
    if (!porFecha[r.fecha]) porFecha[r.fecha] = { total: 0, obj: 0 }
    porFecha[r.fecha].total += Number(r.total) || 0
    porFecha[r.fecha].obj += Number(r.objetivo) || 0
  })
  const fechas = Object.keys(porFecha).sort()
  const evol = fechas.map(f => ({ fecha: f, total: porFecha[f].total, pct: porFecha[f].obj ? Math.round(porFecha[f].total / porFecha[f].obj * 100) : 0 }))

  let evolSvg = ''
  if (evol.length >= 2) {
    const W = 680, H = 170, mx = Math.max(100, ...evol.map(e => e.pct))
    const BASE = H - 22, TOPE = 22
    const step = (W - 40) / evol.length
    const bW = Math.max(10, Math.min(40, step - 8))
    const yDe = (p) => BASE - Math.round(p / mx * (BASE - TOPE))
    const barras = evol.map((e, i) => {
      const bH = Math.max(2, BASE - yDe(e.pct))
      const x = 20 + i * step + (step - bW) / 2
      const col = E[estadoSede({ total: e.total, pct: e.pct })].color
      return `<rect x="${x.toFixed(1)}" y="${BASE - bH}" width="${bW.toFixed(1)}" height="${bH}" rx="2" fill="${col}"/>
        <text x="${(x + bW / 2).toFixed(1)}" y="${BASE - bH - 4}" text-anchor="middle" font-family="Archivo, Arial" font-size="9" font-weight="800" fill="${C.ink}">${e.pct}%</text>
        <text x="${(x + bW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-family="Chivo Mono, monospace" font-size="7.5" fill="${C.inkSoft}">${esc(fmtFecha(e.fecha).slice(0, 5))}</text>`
    }).join('')
    const y50 = yDe(50), y100 = yDe(100)
    evolSvg = `<div class="grafico"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumplimiento de la zona por corte">
      <line x1="0" y1="${BASE}" x2="${W}" y2="${BASE}" stroke="${C.rule}"/>
      <line x1="20" y1="${y100}" x2="${W - 20}" y2="${y100}" stroke="${C.navy}" stroke-width="1" stroke-dasharray="4,3"/>
      <text x="${W}" y="${y100 + 3}" text-anchor="end" font-family="Chivo Mono, monospace" font-size="8" fill="${C.navy}">100%</text>
      <line x1="20" y1="${y50}" x2="${W - 20}" y2="${y50}" stroke="${C.crimson}" stroke-width="1" stroke-dasharray="4,3" opacity=".7"/>
      <text x="${W}" y="${y50 + 3}" text-anchor="end" font-family="Chivo Mono, monospace" font-size="8" fill="${C.crimson}">50%</text>
      ${barras}</svg></div>`
  }

  // Crecimiento de cada sede desde su primer corte
  const primerTotal = {}
  ;[...historial].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach(r => {
    const cod = String(r.cod_sede)
    if (primerTotal[cod] === undefined) primerTotal[cod] = Number(r.total) || 0
  })
  const crec = (d) => d.total - (primerTotal[String(d.cod_sede)] ?? d.total)
  const corto = nombreCorto

  const ranking = [...data].sort((a, b) => b.pct - a.pct || b.total - a.total)
  let estPrev = null
  const filas = ranking.map((d, i) => {
    const est = estadoSede(d)
    const grupo = estPrev !== null && est !== estPrev
    estPrev = est
    const c = crec(d)
    return `<tr${grupo ? ' class="grupo"' : ''}><td class="num suave">${i + 1}</td><td>${esc(corto(d.sede))}</td>
      <td class="num">${esc(d.objetivo)}</td><td class="num fuerte">${esc(d.total)}</td>
      <td class="num fuerte">${esc(d.pct)}%${miniBarra(d.pct, est)}</td>
      <td class="num" style="color:${c > 0 ? C.ok : GRIS_IGUAL}">${esc(c > 0 ? '+' + c : c === 0 ? '=' : c)}</td><td>${TAG_ESTADO[est]}</td></tr>`
  }).join('')

  const topCrec = [...data].filter(d => crec(d) > 0).sort((a, b) => crec(b) - crec(a)).slice(0, 5)
  const bajo = ranking.filter(d => d.pct < 50)

  const lead = [camp?.inicio ? 'Inicio ' + fmtFecha(camp.inicio) : '', 'Último corte ' + fmtFecha(fecha), camp?.fecha_cierre ? 'Cerrada el ' + fmtFecha(camp.fecha_cierre) : '', `${fechas.length} cortes`].filter(Boolean).join(' · ')
  const parts = []
  parts.push(headerPDF(fecha, campNombre, cerrada ? 'Cierre de campaña' : 'Campaña hasta hoy', {
    eyebrow: [campNombre, cerrada ? 'Informe de cierre' : 'Informe parcial'].filter(Boolean).join(' · '),
    rotuloFecha: 'Último corte', lead,
  }))
  parts.push('<h2 class="sec">Resumen ejecutivo</h2>')
  parts.push(bandaKpis([
    kpi({ hero: true, l: 'Cumplimiento de la zona', n: pctGlobal, unidad: '%', s: `<b>${totIng}</b> de <b>${totObj}</b> inscriptos` }),
    kpi({ l: 'Inscriptos vs. objetivo', n: totIng, unidad: `/ ${totObj}`, s: totIng >= totObj ? `Superó el objetivo por <b>${totIng - totObj}</b>` : `Faltaron <b>${totObj - totIng}</b>`, extra: barraAvance(totIng, totObj) }),
    kpi({ l: 'Cumplieron', n: cumplieron, unidad: `de ${data.length}`, s: 'sedes llegaron al 100% o más' }),
    ia ? kpiInteranual(ia) : kpi({ l: 'Sin inscriptos', n: sinIng, unidad: sinIng === 1 ? 'sede' : 'sedes', s: 'terminaron en cero', color: sinIng ? C.danger : '' }),
  ]))
  parts.push(`<h2 class="sec">Sedes por estado <small>${data.length} sedes</small></h2>`)
  parts.push(distribucion(nEst, data.length))
  if (evolSvg) { parts.push('<h3>Evolución del cumplimiento por corte <small>total de la zona en cada corte</small></h3>'); parts.push(evolSvg) }
  if (topCrec.length) {
    parts.push('<h3>Mayor crecimiento en la campaña</h3><table><thead><tr><th>Sede</th><th class="num">Primer corte</th><th class="num">Final</th><th class="num">Crecimiento</th></tr></thead><tbody>')
    topCrec.forEach(d => parts.push(`<tr><td>${esc(corto(d.sede))}</td><td class="num">${esc(primerTotal[String(d.cod_sede)])}</td><td class="num fuerte">${esc(d.total)}</td><td class="num fuerte" style="color:${C.ok}">+${esc(crec(d))}</td></tr>`))
    parts.push('</tbody></table>')
  }
  if (bajo.length) {
    parts.push(`<div class="alert"><strong>${bajo.length} ${bajo.length === 1 ? 'sede cerró' : 'sedes cerraron'}</strong> por debajo del 50%: ${bajo.map(d => esc(corto(d.sede)) + ' (' + esc(d.pct) + '%)').join(', ')}.</div>`)
  }
  parts.push('<h3>Ranking final</h3>')
  parts.push(`<table><thead><tr><th class="num">#</th><th>Sede</th><th class="num">Objetivo</th><th class="num">Inscriptos</th><th class="num">Cumplimiento</th><th class="num">Crec.</th><th>Estado</th></tr></thead><tbody>${filas}
    <tr class="tot"><td></td><td>Total de la zona</td><td class="num">${totObj}</td><td class="num">${totIng}</td><td class="num">${pctGlobal}%${miniBarra(pctGlobal, estadoSede({ total: totIng, pct: pctGlobal }))}</td><td></td><td></td></tr></tbody></table>`)

  if (porSede) {
    const histAgrupado = {}
    historial.forEach(r => {
      if (!histAgrupado[r.fecha]) histAgrupado[r.fecha] = {}
      histAgrupado[r.fecha][String(r.cod_sede)] = Number(r.total) || 0
    })
    ;[...data].sort((a, b) => a.sede.localeCompare(b.sede)).forEach(d => {
      parts.push('<div class="salto"></div>')
      parts.push(cuerpoSede(d, histAgrupado, campNombre, true))
    })
  }

  parts.push(footerPDF(fecha))
  abrirVentanaPDF(parts.join(''), onToast)
}

function generarPDFComparacion(sedesSeleccionadas, campNombre, fecha, historial, onToast) {
  if (!sedesSeleccionadas.length) { onToast('No se encontraron datos'); return }
  const sedes = [...sedesSeleccionadas].sort((a, b) => b.pct - a.pct)

  const BAR_H = 22, GAP = 9, LBL_W = 170, BAR_MAX = 400
  const SVG_W = LBL_W + BAR_MAX + 110
  const SVG_H = (BAR_H + GAP) * sedes.length + 8
  // Escala hasta 150% (o hasta el mayor), con marcas en 50% y 100%
  const tope = Math.max(150, ...sedes.map(d => Number(d.pct) || 0))
  const xDe = (p) => LBL_W + Math.round(Math.min(p, tope) / tope * BAR_MAX)
  let svgBars = `<rect x="${xDe(100)}" y="0" width="${xDe(tope) - xDe(100)}" height="${SVG_H}" fill="${C.celesteSoft}"/>`
  svgBars += sedes.map((d, i) => {
    const y = 6 + i * (BAR_H + GAP)
    const pct = Number(d.pct) || 0
    const bW = Math.max(2, xDe(pct) - LBL_W)
    const est = E[estadoSede(d)]
    let lbl = nombreCorto(d.sede)
    if (lbl.length > 26) lbl = lbl.slice(0, 25) + '…'
    return `<rect x="${LBL_W}" y="${y}" width="${BAR_MAX}" height="${BAR_H}" rx="3" fill="${C.ruleSoft}" opacity=".6"/>
      <rect x="${LBL_W}" y="${y}" width="${bW}" height="${BAR_H}" rx="3" fill="${est.color}"/>
      <text x="${LBL_W - 8}" y="${y + BAR_H / 2 + 4}" text-anchor="end" font-size="10.5" font-family="Archivo, Arial" font-weight="600" fill="${C.ink}">${esc(lbl)}</text>
      <text x="${LBL_W + BAR_MAX + 12}" y="${y + BAR_H / 2 + 4}" font-size="11" font-family="Archivo, Arial" font-weight="800" fill="${est.texto}">${esc(pct)}%<tspan font-weight="400" fill="${C.inkSoft}" font-size="9.5">  ${esc(d.total)} de ${esc(d.objetivo)}</tspan></text>`
  }).join('')
  ;[[50, C.crimson], [100, C.navy]].forEach(([p, col]) => {
    svgBars += `<line x1="${xDe(p)}" y1="0" x2="${xDe(p)}" y2="${SVG_H}" stroke="${col}" stroke-width="1" stroke-dasharray="3,3" opacity=".8"/>
      <text x="${xDe(p)}" y="${SVG_H + 11}" text-anchor="middle" font-size="8" fill="${col}" font-family="Chivo Mono, monospace">${p}%</text>`
  })
  const svgChart = `<div class="grafico"><svg viewBox="0 0 ${SVG_W} ${SVG_H + 16}" role="img" aria-label="Cumplimiento de las sedes comparadas">${svgBars}</svg></div>`

  const fechasH = Object.keys(historial).sort()
  const filas = sedes.map((d, i) => {
    const est = estadoSede(d)
    const varTxt = d.var === null || d.var === undefined ? '—' : conSigno(d.var)
    const histVals = fechasH.map(f => historial[f][String(d.cod_sede)]).filter(v => v !== undefined)
    let tend = '—'
    if (histVals.length >= 2) {
      const delta = histVals[histVals.length - 1] - histVals[0]
      tend = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '='
    }
    return `<tr>
      <td class="num suave">${i + 1}</td>
      <td>${esc(nombreCorto(d.sede))}</td>
      <td class="num">${esc(d.objetivo)}</td>
      <td class="num fuerte">${esc(d.total)}</td>
      <td class="num fuerte" style="color:${E[est].texto}">${esc(d.pct)}%${miniBarra(d.pct, est)}</td>
      <td class="num" style="color:${d.var === null || d.var === undefined ? GRIS_IGUAL : colorVar(d.var)}">${esc(varTxt)}</td>
      <td class="num">${esc(tend)}</td>
      <td>${TAG_ESTADO[est]}</td>
    </tr>`
  }).join('')

  const parts = []
  parts.push(headerPDF(fecha, campNombre, 'Comparación de sedes', {
    eyebrow: [campNombre, 'Informe de cumplimiento'].filter(Boolean).join(' · '),
    lead: `${sedes.length} ${sedes.length === 1 ? 'sede elegida' : 'sedes elegidas'}, de mayor a menor cumplimiento`,
  }))
  parts.push(`<h2 class="sec">Cumplimiento comparado <small>marcas en 50% y 100% del objetivo</small></h2>`)
  parts.push(svgChart)
  parts.push(`<h2 class="sec">Tabla comparativa</h2>`)
  parts.push('<table><thead><tr><th class="num">#</th><th>Sede</th><th class="num">Objetivo</th><th class="num">Inscriptos</th><th class="num">Cumplimiento</th><th class="num">Var. sem.</th><th class="num">Desde el inicio</th><th>Estado</th></tr></thead><tbody>')
  parts.push(filas)
  parts.push('</tbody></table>')
  parts.push(`<p class="nota">Var. sem.: diferencia con el corte anterior. Desde el inicio: inscriptos sumados desde el primer corte de la campaña.${sedes.length > 1 ? ` Mejor cumplimiento: ${esc(nombreCorto(sedes[0].sede))}.` : ''}</p>`)
  parts.push(footerPDF(fecha))
  abrirVentanaPDF(parts.join(''), onToast)
}

// ── Componente principal ─────────────────────────────────────────────────
export default function InformesPDF({ data, historial, campanas, campanaActiva, sedesSeleccionadas = [] }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (open) precargarAssetsPDF() }, [open])
  const camp0 = campanas?.find(c => c.id === campanaActiva)
  const [tipo, setTipo] = useState(camp0?.estado === 'cerrada' ? 'cierre' : 'general')
  const [cierrePorSede, setCierrePorSede] = useState(false)
  const [sedeElegida, setSedeElegida] = useState('')
  const [conHist, setConHist] = useState(true)
  const [toast, setToast] = useState(null)

  const camp = campanas?.find(c => c.id === campanaActiva)
  const campNombre = camp?.nombre || ''
  const fecha = data[0]?.fecha || hoyIso()

  // Reconstruir historial agrupado por fecha->cod_sede->total
  const historialAgrupado = {}
  historial.forEach(r => {
    if (!historialAgrupado[r.fecha]) historialAgrupado[r.fecha] = {}
    historialAgrupado[r.fecha][String(r.cod_sede)] = Number(r.total) || 0
  })

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(null), 3500) }

  const handleGenerar = () => {
    if (tipo === 'cierre') {
      generarInformeCierre({ camp, data, historial, porSede: cierrePorSede, onToast: showToast })
    } else if (tipo === 'general') {
      generarPDFGeneral(data, campNombre, fecha, showToast)
    } else if (tipo === 'sede') {
      const d = data.find(x => String(x.cod_sede) === String(sedeElegida))
      if (!d) { showToast('Seleccioná una sede'); return }
      generarPDFSede(d, historialAgrupado, campNombre, fecha, conHist, showToast)
    } else if (tipo === 'comparacion') {
      if (sedesSeleccionadas.length < 1) { showToast('Seleccioná al menos una sede para comparar'); return }
      const sedesData = data.filter(d => sedesSeleccionadas.includes(String(d.cod_sede)))
      generarPDFComparacion(sedesData, campNombre, fecha, historialAgrupado, showToast)
    }
  }

  return (
    <>
      {toast && (
        <div style={{
          position: 'fixed', bottom: 'calc(20px + var(--barra-nav-alto, 0px))', right: 20, background: C.ink, color: '#fff', fontFamily: F.body,
          padding: '14px 18px', borderRadius: 12, fontSize: 14, fontWeight: 600, borderLeft: `5px solid ${C.celeste}`,
          zIndex: 9999, maxWidth: 360, lineHeight: 1.45, boxShadow: '0 18px 40px -12px rgba(14,23,51,.55)',
        }}>{toast}</div>
      )}

      {/* "Imprimir / PDF" (antes "Informes"): no confundir con la pestaña
          Informe, que es el informe semanal para la jefa */}
      <button onClick={() => setOpen(true)} className="btn-press" title="Imprimir o guardar en PDF el estado del corte, una sede, la campaña o una comparación" style={{
        height: 38, padding: '0 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 700, fontFamily: F.body,
        background: '#fff', color: C.navy, border: `1px solid ${C.rule}`, cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap',
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /><path d="M17.5 12h.01" />
        </svg>
        Imprimir / PDF
      </button>

      {open && (
        <ModalShell onClose={() => setOpen(false)} title="Imprimir o guardar en PDF" sub="Se abre en una pestaña nueva, listo para imprimir o guardar como PDF" maxWidth={500}>
          <div style={{ overflow: 'auto' }}>
            <div style={{ padding: 20 }}>
              {/* Tipo de informe */}
              <div style={{ fontSize: 12, fontWeight: 600, color: C.inkSoft, marginBottom: 10, fontFamily: F.body }}>¿Qué informe necesitás?</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
                {[
                  ['cierre', camp?.estado === 'cerrada' ? 'Cierre de la campaña' : 'La campaña hasta hoy', 'Resultado, evolución, ranking completo y destacados'],
                  ['general', 'Estado del corte', 'Todas las sedes con su número de este corte, agrupadas por estado'],
                  ['sede', 'Una sede', 'La ficha de una sede con su evolución, para mandársela'],
                  ['comparacion', 'Comparación de sedes', sedesSeleccionadas.length ? `${sedesSeleccionadas.length} sedes elegidas en Historial` : 'Primero elegí las sedes en Historial → Comparar sedes'],
                ].map(([val, label, desc]) => (
                  <label key={val} style={{
                    display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 14px',
                    border: `2px solid ${tipo === val ? C.navy : C.rule}`,
                    borderRadius: 10, cursor: 'pointer', fontFamily: F.body,
                    background: tipo === val ? C.celesteSoft : '#fff',
                  }}>
                    <input type="radio" name="tipo-informe" checked={tipo === val} onChange={() => setTipo(val)} style={{ marginTop: 3, accentColor: C.navy }} />
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: C.ink }}>{label}</div>
                      <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 2 }}>{desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              {/* Selector de sede si aplica */}
              {tipo === 'sede' && (
                <div style={{ marginBottom: 16 }}>
                  <select value={sedeElegida} onChange={e => setSedeElegida(e.target.value)} aria-label="Sede" style={{
                    width: '100%', height: 42, padding: '0 12px', border: `1px solid ${C.rule}`, borderRadius: 8, fontSize: 14, fontFamily: F.body, background: '#fff',
                  }}>
                    <option value="">Elegí la sede…</option>
                    {data.map(d => (
                      <option key={d.cod_sede} value={d.cod_sede}>{d.sede}</option>
                    ))}
                  </select>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, color: C.inkSoft, fontFamily: F.body }}>
                    <input type="checkbox" checked={conHist} onChange={e => setConHist(e.target.checked)} style={{ accentColor: C.navy }} />
                    Con el gráfico y el detalle de cada corte
                  </label>
                </div>
              )}

              {tipo === 'cierre' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, fontSize: 13, color: C.inkSoft, fontFamily: F.body }}>
                  <input type="checkbox" checked={cierrePorSede} onChange={e => setCierrePorSede(e.target.checked)} style={{ accentColor: C.navy }} />
                  Sumar una hoja por sede (la ficha de cada una)
                </label>
              )}

              {tipo === 'comparacion' && sedesSeleccionadas.length === 0 && (
                <div style={{ fontSize: 13, color: '#6B4A00', marginBottom: 16, background: '#FBF3E2', padding: '10px 12px', borderRadius: 8, fontFamily: F.body }}>
                  Para este informe, primero elegí las sedes en Historial → Comparar sedes.
                </div>
              )}

              <button onClick={handleGenerar} className="btn-press" disabled={tipo === 'comparacion' && !sedesSeleccionadas.length} style={{
                width: '100%', height: 46, borderRadius: 10, fontSize: 15, fontWeight: 800,
                background: C.navy, color: '#fff', border: 'none', cursor: 'pointer', fontFamily: F.body,
                opacity: tipo === 'comparacion' && !sedesSeleccionadas.length ? 0.45 : 1,
              }}>
                Abrir el informe para imprimir
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </>
  )
}
