// Informe semanal → Word (.docx) y → PDF (vista para imprimir).
// El Word sigue la estructura del modelo de la jefa y ya lleva el logo y la
// firma: Cele lo retoca si quiere y lo guarda como PDF desde Word. El PDF
// directo sale de lo que está en la app, sin pasar por Word.

import { fmtPct, encabezadoObservacion, nombreArchivo } from './informe.js'
import { C } from './theme.js'
import { estadoSede, ESTADOS_SEDE, ORDEN_ESTADOS } from './formato.js'
import {
  FUENTE, COLOR, ANCHO, PAGINA, ANCHOS, TAM, CELDA, VINETA, BORDE, ESPACIO, IMG, TEXTO, hoyDdMmAaaa, plano,
} from './informeEstilo.js'

const AMARILLO = COLOR.amarillo, CELESTE = COLOR.celeste
const TINTA = COLOR.tinta, GRIS = COLOR.gris, FILETE = COLOR.filete, ROJO = COLOR.rojo

const b64aBytes = (dataUrl) => {
  const b64 = String(dataUrl).split(',')[1] || ''
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function generarDocx(inf) {
  const [d, { LOGO_B64 }, { FIRMA_B64 }] = await Promise.all([
    import('docx'), import('../assets/logo.js'), import('../assets/firma.js'),
  ])
  const {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType,
    ImageRun, Header, Footer, ShadingType, LevelFormat, VerticalAlign, TableLayoutType, BorderStyle,
    PageNumber, Tab, TabStopType,
  } = d

  const run = (text, o = {}) => new TextRun({ text, font: FUENTE, size: o.size || TAM.base, bold: o.bold, color: o.color || TINTA, ...o })
  const par = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], spacing: { after: 0 }, ...o })
  const vineta = (text, size = TAM.vineta) => new Paragraph({ numbering: { reference: 'vinetas', level: 0 }, spacing: { after: VINETA.despues }, children: [run(text, { size })] })
  const sinBorde = { style: BorderStyle.NONE, size: 0, color: 'auto' }
  const linea = (size = BORDE.filete, color = FILETE) => ({ style: BorderStyle.SINGLE, size, color })
  const celda = (children, o = {}) => new TableCell({
    children: children.length ? children : [par(run(''))],
    width: { size: o.w, type: WidthType.DXA },
    columnSpan: o.span,
    verticalAlign: o.va || VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    margins: { top: o.compacta ? CELDA.arribaCompacta : CELDA.arriba, bottom: o.compacta ? CELDA.abajoCompacta : CELDA.abajo, left: CELDA.izq, right: CELDA.der },
    borders: o.borders,
  })
  // Tablas como en el PDF: solo filetes horizontales finos, sin grilla
  const tabla = (anchos, filas) => new Table({
    width: { size: anchos.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: anchos, layout: TableLayoutType.FIXED, rows: filas,
    borders: { top: sinBorde, left: sinBorde, right: sinBorde, insideVertical: sinBorde, bottom: linea(), insideHorizontal: linea() },
  })
  const bordeEncabezado = { bottom: linea(BORDE.fuerte, TINTA) }
  const bordeTotal = { top: linea(BORDE.fuerte, TINTA), bottom: sinBorde }
  // Título de sección: el texto del modelo, con el filete del PDF debajo
  const subtitulo = (t) => par(run(t, { bold: true, size: TAM.subtitulo }), {
    spacing: { before: ESPACIO.subtituloAntes, after: ESPACIO.subtituloDespues }, keepNext: true,
    border: { bottom: { style: BorderStyle.SINGLE, size: BORDE.fuerte, color: TINTA, space: ESPACIO.subtituloBorde } },
  })

  // 1. Cómo vamos por sede
  const W1 = ANCHOS.sedes
  const DER = AlignmentType.RIGHT
  const enc = (t, i, al = AlignmentType.LEFT) => celda([par(run(t, { bold: true, size: TAM.encabezadoTabla }), { alignment: al })], { w: W1[i], fill: AMARILLO, borders: bordeEncabezado })
  const filaTabla = (f) => new TableRow({ cantSplit: true, children: [
    celda([par(run(f.cod, { size: TAM.codigo, color: GRIS }))], { w: W1[0], compacta: true }),
    celda([par(run(f.sede, { size: TAM.celda }))], { w: W1[1], compacta: true }),
    celda([par(run(String(f.objetivo), { bold: true, size: TAM.celda }), { alignment: DER })], { w: W1[2], compacta: true }),
    celda([par(run(fmtPct(f.pct), { size: TAM.celda }), { alignment: DER })], { w: W1[3], compacta: true }),
    celda([par(run(String(f.total), { size: TAM.celda }), { alignment: DER })], { w: W1[4], compacta: true }),
  ] })
  const t = inf.tabla.totales
  const tot = (txt, i, al = DER) => celda([par(run(txt, { bold: true, size: TAM.celda }), { alignment: al })], { w: W1[i], fill: AMARILLO, borders: bordeTotal })
  const tablaSedes = tabla(W1, [
    new TableRow({ tableHeader: true, cantSplit: true, children: [
      enc(TEXTO.colsSedes[0], 0), enc(TEXTO.colsSedes[1], 1), enc(inf.columnaObjetivo, 2, DER), enc(TEXTO.colPct, 3, DER), enc(inf.columnaCorte, 4, DER),
    ] }),
    ...inf.tabla.filas.map(filaTabla),
    new TableRow({ cantSplit: true, children: [
      tot('', 0), tot(TEXTO.colTotal, 1, AlignmentType.LEFT), tot(String(t.objetivo), 2), tot(fmtPct(t.pct), 3), tot(String(t.total), 4),
    ] }),
  ])

  // 2 y 3. Auditorías y reuniones: tablas de 3 columnas con viñetas
  const tabla3 = (anchos, titulos, filas, vacio) => tabla(anchos, [
    new TableRow({ tableHeader: true, cantSplit: true, children: titulos.map((x, i) =>
      celda([par(run(x, { bold: true, size: TAM.encabezadoTabla }))], { w: anchos[i], fill: CELESTE, borders: bordeEncabezado })) }),
    ...(filas.length
      ? filas.map(([sede, a, b]) => new TableRow({ cantSplit: true, children: [
          celda([par(run(sede, { bold: true, size: TAM.celda }))], { w: anchos[0], va: VerticalAlign.TOP }),
          celda(a.map(x => vineta(x)), { w: anchos[1], va: VerticalAlign.TOP }),
          celda(b.map(x => vineta(x)), { w: anchos[2], va: VerticalAlign.TOP }),
        ] }))
      // Sin filas: una leyenda en vez de una fila vacía
      : [new TableRow({ children: [celda([par(run(vacio, { italics: true, size: TAM.celda, color: GRIS }))], { w: anchos.reduce((a, b) => a + b, 0), span: 3 })] })]),
  ])
  const tablaAuditorias = tabla3(ANCHOS.auditorias, TEXTO.colsAuditorias,
    inf.auditorias.map(a => [a.sede, a.resultado, a.acciones]), TEXTO.vacioAuditorias)
  const tablaReuniones = tabla3(ANCHOS.reuniones, TEXTO.colsReuniones,
    inf.reuniones.map(r => [r.sede, r.motivo, r.resultado]), TEXTO.vacioReuniones)

  // 4. Observaciones
  const observaciones = inf.observaciones.length
    ? inf.observaciones.map(o => new Paragraph({
        numbering: { reference: 'vinetas', level: 0 }, spacing: { after: VINETA.despuesObs }, alignment: AlignmentType.JUSTIFIED,
        children: [run(encabezadoObservacion(o) + ' ', { bold: true }), run(plano(o.texto))],
      }))
    : [par(run(TEXTO.vacioObservaciones, { italics: true, color: GRIS }))]

  const chico = (text, o = {}) => new TextRun({ text, font: FUENTE, size: TAM.chico, color: GRIS, ...o })
  const doc = new Document({
    creator: TEXTO.creador,
    title: `Informe semanal Zona Buenos Aires · ${inf.periodo}`,
    styles: { default: { document: { run: { font: FUENTE, size: TAM.base, color: TINTA } } } },
    numbering: { config: [{ reference: 'vinetas', levels: [{
      level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: VINETA.izquierda, hanging: VINETA.colgante } } },
    }] }] },
    sections: [{
      properties: { page: { size: { width: PAGINA.ancho, height: PAGINA.alto }, margin: { top: PAGINA.arriba, right: PAGINA.derecha, bottom: PAGINA.abajo, left: PAGINA.izquierda, header: PAGINA.encabezado, footer: PAGINA.pie } } },
      headers: { default: new Header({ children: [new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: ANCHO }],
        border: { bottom: { style: BorderStyle.SINGLE, size: BORDE.encabezado, color: ROJO, space: ESPACIO.encabezadoBorde } },
        children: [
          new ImageRun({ type: 'jpg', data: b64aBytes(LOGO_B64), transformation: { width: IMG.logo.ancho, height: IMG.logo.alto } }),
          new TextRun({ font: FUENTE, size: TAM.chico, color: GRIS, children: [new Tab(), TEXTO.encabezado] }),
        ],
      })] }) },
      footers: { default: new Footer({ children: [new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: ANCHO }],
        children: [
          chico(TEXTO.pie(inf.periodo, hoyDdMmAaaa())),
          new TextRun({ font: FUENTE, size: TAM.chico, color: GRIS, children: [new Tab(), 'Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] }),
        ],
      })] }) },
      children: [
        par(run(inf.titulo, { bold: true, size: TAM.titulo, color: COLOR.navy }), { spacing: { before: ESPACIO.tituloAntes, after: ESPACIO.tituloDespues } }),
        par(run(inf.periodo, { bold: true, size: TAM.periodo }), { spacing: { after: ESPACIO.periodoDespues } }),
        par(run(TEXTO.corte(inf.columnaCorte), { size: TAM.corte, color: GRIS }), { spacing: { after: ESPACIO.corteDespues } }),
        subtitulo(TEXTO.sedes),
        tablaSedes,
        subtitulo(TEXTO.auditorias),
        tablaAuditorias,
        subtitulo(TEXTO.reuniones),
        tablaReuniones,
        subtitulo(TEXTO.observaciones),
        ...observaciones,
        new Paragraph({ spacing: { before: ESPACIO.firmaAntes }, keepLines: true, children: [
          new ImageRun({ type: 'png', data: b64aBytes(FIRMA_B64), transformation: { width: IMG.firma.ancho, height: IMG.firma.alto } }),
        ] }),
      ],
    }],
  })
  return Packer.toBlob(doc)
}

export async function descargarDocx(inf) {
  const blob = await generarDocx(inf)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo(inf) + '.docx'
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

// ── PDF: misma estructura, con el encabezado y la firma de los informes de la app
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const lista = (xs) => xs.length ? `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''

// Resumen de arriba del PDF: las mismas cifras de la tabla (fila TOTAL) y
// cuántas sedes hay en cada estado, con la regla de la app
function resumenSemana(inf) {
  const t = inf.tabla.totales
  const n = { cumplio: 0, encaminada: 0, rezagada: 0, cero: 0 }
  inf.tabla.filas.forEach(f => { n[estadoSede({ total: f.total, pct: f.pct ?? 0 })]++ })
  const dif = t.total - t.objetivo
  const dist = ORDEN_ESTADOS.map(k => `<div><b style="color:${ESTADOS_SEDE[k].texto}">${n[k]}</b><span><span class="punto" style="background:${ESTADOS_SEDE[k].color}"></span>${ESTADOS_SEDE[k].label}<small>${ESTADOS_SEDE[k].sub}</small></span></div>`).join('')
  const barra = ORDEN_ESTADOS.filter(k => n[k] > 0).map(k => `<i style="flex:${n[k]};background:${ESTADOS_SEDE[k].color}"></i>`).join('')
  return `<div class="kpis" style="grid-template-columns:1.3fr 1fr 1fr">
      <div class="kpi hero"><div class="l">Cumplimiento de la zona</div><div class="n">${esc(fmtPct(t.pct).replace('%', ''))}<small>%</small></div><div class="s"><b>${esc(t.total)}</b> de <b>${esc(t.objetivo)}</b> inscriptos</div></div>
      <div class="kpi"><div class="l">Inscriptos vs. objetivo</div><div class="n">${esc(t.total)}<small>/ ${esc(t.objetivo)}</small></div><div class="s">${dif >= 0 ? `Superó el objetivo por <b>${dif}</b>` : `Faltan <b>${-dif}</b> para el objetivo`}</div></div>
      <div class="kpi"><div class="l">Cumplieron</div><div class="n">${n.cumplio}<small>de ${inf.tabla.filas.length}</small></div><div class="s">sedes llegaron al 100% o más</div></div>
    </div>
    <div class="dist" style="margin-bottom:6px"><div class="dist-bar">${barra}</div><div class="dist-leg">${dist}</div></div>`
}

export function htmlInforme(inf, { headerPDF, footerPDF, fechaCorte, campNombre }) {
  const t = inf.tabla.totales
  const filas = inf.tabla.filas.map(f => `<tr><td class="cod">${esc(f.cod)}</td><td>${esc(f.sede)}</td><td class="num fuerte">${esc(f.objetivo)}</td><td class="num">${esc(fmtPct(f.pct))}</td><td class="num">${esc(f.total)}</td></tr>`).join('')
  const tabla3 = (titulos, filas3, vacio) => `<table class="t3"><thead><tr>${titulos.map((x, i) => `<th style="width:${i === 0 ? 22 : 39}%">${esc(x)}</th>`).join('')}</tr></thead><tbody>${
    filas3.length ? filas3.map(([s, a, b]) => `<tr><td class="fuerte">${esc(s)}</td><td>${lista(a)}</td><td>${lista(b)}</td></tr>`).join('')
      : `<tr><td colspan="3" class="vacio">${esc(vacio)}</td></tr>`}</tbody></table>`
  const obs = inf.observaciones.length
    ? `<ul class="obs">${inf.observaciones.map(o => `<li><b>${esc(encabezadoObservacion(o))}</b> ${esc(plano(o.texto))}</li>`).join('')}</ul>`
    : `<p class="vacio">${esc(TEXTO.vacioObservaciones)}</p>`
  // El título es la semana; la fecha de la derecha es la del corte del que
  // salen los números (puede ser de una semana anterior si no hubo corte)
  return headerPDF(fechaCorte, campNombre, inf.periodo, {
    eyebrow: 'Informe semanal · Zona Buenos Aires', rotuloFecha: 'Números al corte del',
    lead: campNombre ? `Campaña ${campNombre}` : '',
  }) + `
    <style>
      .tsedes thead th{background:${C.resaltado};color:${C.ink};border-bottom-color:${C.ink}}
      .tsedes td{padding:2.5px 6px}
      .tsedes tr.tot td{background:${C.resaltado}}
      .t3 thead th{background:${C.celesteSoft};color:${C.ink}}
      .t3 td{vertical-align:top;padding:6px}
      .t3 ul,.obs{margin:0;padding-left:15px}
      .t3 li{margin-bottom:3px}
      .obs li{margin-bottom:7px;text-align:justify}
      .obs li b{font-weight:700}
      .vacio{color:${C.inkSoft};font-style:italic}
    </style>
    <h2 class="sec">Resumen</h2>
    ${resumenSemana(inf)}
    <h2 class="sec">Cómo vamos por sede</h2>
    <table class="tsedes"><thead><tr><th>Cod</th><th>Sede</th><th class="num">${esc(inf.columnaObjetivo)}</th><th class="num">% Objetivo</th><th class="num">${esc(inf.columnaCorte)}</th></tr></thead>
      <tbody>${filas}<tr class="tot"><td></td><td>TOTAL</td><td class="num">${esc(t.objetivo)}</td><td class="num">${esc(fmtPct(t.pct))}</td><td class="num">${esc(t.total)}</td></tr></tbody></table>
    <h2 class="sec">Auditorías comerciales</h2>
    ${tabla3(['Sede', 'Resultado', 'Acciones de mejora'], inf.auditorias.map(a => [a.sede, a.resultado, a.acciones]), TEXTO.vacioAuditorias)}
    <h2 class="sec">Reuniones</h2>
    ${tabla3(['Sede', 'Motivo', 'Resultado'], inf.reuniones.map(r => [r.sede, r.motivo, r.resultado]), TEXTO.vacioReuniones)}
    <h2 class="sec">Observaciones</h2>
    ${obs}
  ` + footerPDF(fechaCorte)
}
