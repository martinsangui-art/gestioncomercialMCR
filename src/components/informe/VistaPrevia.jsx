import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { C, F } from '../../lib/theme'
import { fmtPct, encabezadoObservacion } from '../../lib/informe'
import {
  FUENTE, COLOR, PAGINA, ANCHOS, TAM, CELDA, VINETA, BORDE, ESPACIO, IMG, TEXTO, hoyDdMmAaaa, plano,
} from '../../lib/informeEstilo'
import { htmlInforme } from '../../lib/informeDocx'
import { headerPDF, footerPDF } from '../InformesPDF'
import { ASSETS_PDF, precargarAssetsPDF } from '../../lib/assetsPDF'

// Vista previa del informe tal como sale, en una hoja A4 escalada al ancho
// disponible. Dos versiones:
// · Word: réplica en HTML de lo que arma generarDocx (mismas tablas, anchos,
//   colores, tipografía, logo arriba y firma al pie). La paginación final la
//   hace Word.
// · PDF: el mismo HTML que se abre para imprimir (htmlInforme), sin el
//   print automático.

const A4 = 794 // 210 mm a 96 dpi

function useAncho(ref) {
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    setW(ref.current.getBoundingClientRect().width)
    return () => ro.disconnect()
  }, [ref])
  return w
}

export default function VistaPrevia({ informe, fechaCorte, campNombre, modo, onModo }) {
  const marco = useRef(null)
  const ancho = useAncho(marco)
  const [alto, setAlto] = useState(1123)
  const [, setAssets] = useState(!!ASSETS_PDF.logo)
  useEffect(() => { if (!ASSETS_PDF.logo || !ASSETS_PDF.firma) precargarAssetsPDF()?.then(() => setAssets(true)) }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div role="tablist" aria-label="Versión de la vista previa" style={{ display: 'inline-flex', background: C.ruleSoft, borderRadius: 10, padding: 3 }}>
          {[['word', 'Word'], ['pdf', 'PDF']].map(([v, l]) => (
            <button key={v} role="tab" aria-selected={modo === v} onClick={() => onModo(v)} className="btn-press" style={{
              minHeight: 38, minWidth: 74, padding: '0 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: F.body,
              fontSize: 13.5, fontWeight: 800, background: modo === v ? C.ink : 'transparent', color: modo === v ? '#fff' : C.inkSoft,
            }}>{l}</button>
          ))}
        </div>
        <span style={{ fontSize: 12.5, color: C.inkSoft, lineHeight: 1.4, flex: '1 1 200px' }}>
          {modo === 'word'
            ? 'Así sale el Word. Las hojas las corta Word al abrirlo.'
            : 'Así sale el PDF final, con encabezado de la app y firma.'}
        </span>
      </div>

      <div ref={marco} style={{ background: '#D5DAE3', borderRadius: 12, padding: 0, overflow: 'hidden', minWidth: 0 }}>
        <div style={{ padding: ancho < 500 ? 10 : 22 }}>
          <HojaEscalada escala={ancho ? (ancho - (ancho < 500 ? 20 : 44)) / A4 : 0} alto={alto}>
            {modo === 'word'
              ? <HojaWord inf={informe} onAlto={setAlto} />
              : <HojaPDF inf={informe} fechaCorte={fechaCorte} campNombre={campNombre} alto={alto} onAlto={setAlto} />}
          </HojaEscalada>
        </div>
      </div>
    </div>
  )
}

function HojaEscalada({ escala, alto, children }) {
  const e = Math.max(0.2, Math.min(1, escala || 0.5))
  return (
    <div style={{ width: A4 * e, height: alto * e, margin: '0 auto', position: 'relative' }}>
      <div style={{
        width: A4, transform: `scale(${e})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0,
        background: '#fff', boxShadow: '0 1px 2px rgba(14,23,51,.18), 0 18px 40px -18px rgba(14,23,51,.45)',
      }}>
        {children}
      </div>
    </div>
  )
}

// ── Word: réplica fiel de generarDocx ──────────────────────────────────────
// Todo sale de lib/informeEstilo.js (el mismo módulo que usa el .docx):
// tipografía, tamaños, colores, filetes, anchos, márgenes y textos. Las
// medidas del .docx van en twips (1/20 pt) y half-points; acá, a px y pt.
const px = (tw) => tw / 15 // twips → px (96 dpi)
const pt = (hp) => `${hp / 2}pt` // half-points → pt
const fil = (eighths, color) => `${eighths / 8}pt solid #${color}`
const COL = (k) => `#${COLOR[k]}`
const LH = 1.15 // interlineado sencillo de Arial en Word

const sinBorde = 'none'
function celdaEstilo({ fill, compacta, va = 'middle', align, arriba, abajo = fil(BORDE.filete, COLOR.filete), size = TAM.celda, bold, color, italic }) {
  return {
    background: fill, padding: `${px(compacta ? CELDA.arribaCompacta : CELDA.arriba)}px ${px(CELDA.der)}px ${px(compacta ? CELDA.abajoCompacta : CELDA.abajo)}px ${px(CELDA.izq)}px`,
    verticalAlign: va, textAlign: align || 'left', fontSize: pt(size), fontWeight: bold ? 700 : 400, color: color || COL('tinta'),
    fontStyle: italic ? 'italic' : 'normal', borderTop: arriba || sinBorde, borderBottom: abajo, borderLeft: sinBorde, borderRight: sinBorde,
  }
}
const Tabla = ({ anchos, children }) => (
  <table style={{ width: px(anchos.reduce((a, b) => a + b, 0)), borderCollapse: 'collapse', tableLayout: 'fixed' }}>
    <colgroup>{anchos.map((a, i) => <col key={i} style={{ width: px(a) }} />)}</colgroup>
    {children}
  </table>
)
const Vineta = ({ children, size = TAM.vineta, estilo }) => (
  <li style={{ position: 'relative', listStyle: 'none', paddingLeft: px(VINETA.izquierda), marginBottom: px(VINETA.despues), fontSize: pt(size), ...estilo }}>
    <span style={{ position: 'absolute', left: px(VINETA.izquierda - VINETA.colgante) }}>•</span>{children}
  </li>
)
const listaVinetas = (xs, size) => <ul style={{ margin: 0, padding: 0 }}>{xs.map((x, j) => <Vineta key={j} size={size}>{x}</Vineta>)}</ul>
const Subtitulo = ({ children }) => (
  <div style={{
    fontWeight: 700, fontSize: pt(TAM.subtitulo), margin: `${px(ESPACIO.subtituloAntes)}px 0 ${px(ESPACIO.subtituloDespues)}px`,
    paddingBottom: `${ESPACIO.subtituloBorde}pt`, borderBottom: fil(BORDE.fuerte, COLOR.tinta),
  }}>{children}</div>
)

function HojaWord({ inf, onAlto }) {
  const ref = useRef(null)
  const [alto, setAlto] = useState(PAGINA.alto / 15)
  useLayoutEffect(() => {
    if (!ref.current) return
    const medir = () => { setAlto(ref.current.offsetHeight); onAlto(ref.current.offsetHeight) }
    const ro = new ResizeObserver(medir)
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [onAlto])
  const t = inf.tabla.totales
  const W1 = ANCHOS.sedes
  const alta = PAGINA.alto / 15
  const paginas = Math.max(1, Math.ceil((alto - 8) / alta)) // aproximado: las hojas las corta Word

  const encSedes = (txt, i, align) => (
    <th key={i} style={celdaEstilo({ fill: COL('amarillo'), align, bold: true, size: TAM.encabezadoTabla, abajo: fil(BORDE.fuerte, COLOR.tinta) })}>{txt}</th>
  )
  const tot = (txt, align = 'right', i) => (
    <td key={i} style={celdaEstilo({ fill: COL('amarillo'), align, bold: true, arriba: fil(BORDE.fuerte, COLOR.tinta), abajo: sinBorde })}>{txt}</td>
  )
  const tabla3 = (anchos, titulos, filas, vacio) => (
    <Tabla anchos={anchos}>
      <thead><tr>{titulos.map(x => (
        <th key={x} style={celdaEstilo({ fill: COL('celeste'), bold: true, size: TAM.encabezadoTabla, abajo: fil(BORDE.fuerte, COLOR.tinta) })}>{x}</th>
      ))}</tr></thead>
      <tbody>
        {filas.length
          ? filas.map(([s, a, b], i) => (
            <tr key={i}>
              <td style={celdaEstilo({ va: 'top', bold: true })}>{s}</td>
              <td style={celdaEstilo({ va: 'top' })}>{listaVinetas(a)}</td>
              <td style={celdaEstilo({ va: 'top' })}>{listaVinetas(b)}</td>
            </tr>
          ))
          : <tr><td colSpan={3} style={celdaEstilo({ italic: true, color: COL('gris') })}>{vacio}</td></tr>}
      </tbody>
    </Tabla>
  )
  const hoja = {
    position: 'relative', boxSizing: 'border-box', minHeight: alta, fontFamily: `${FUENTE}, "Liberation Sans", Helvetica, sans-serif`,
    fontSize: pt(TAM.base), lineHeight: LH, color: COL('tinta'),
    padding: `${px(PAGINA.arriba)}px ${px(PAGINA.derecha)}px ${px(PAGINA.abajo)}px ${px(PAGINA.izquierda)}px`,
  }
  const lateral = { position: 'absolute', left: px(PAGINA.izquierda), right: px(PAGINA.derecha), display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: pt(TAM.chico), color: COL('gris') }
  return (
    <div ref={ref} style={hoja} lang="es">
      {/* Encabezado de página: logo a la izquierda, texto a la derecha, filete rojo */}
      <div style={{ ...lateral, top: px(PAGINA.encabezado), paddingBottom: `${ESPACIO.encabezadoBorde}pt`, borderBottom: fil(BORDE.encabezado, COLOR.rojo) }}>
        {ASSETS_PDF.logo
          ? <img src={ASSETS_PDF.logo} alt="UCASAL" style={{ width: IMG.logo.ancho, height: IMG.logo.alto, display: 'block' }} />
          : <div style={{ height: IMG.logo.alto, fontWeight: 800, fontSize: 20, color: C.crimson }}>UCASAL</div>}
        <span>{TEXTO.encabezado}</span>
      </div>

      <div style={{ fontWeight: 700, fontSize: pt(TAM.titulo), color: COL('navy'), margin: `${px(ESPACIO.tituloAntes)}px 0 ${px(ESPACIO.tituloDespues)}px` }}>{inf.titulo}</div>
      <div style={{ fontWeight: 700, fontSize: pt(TAM.periodo), marginBottom: px(ESPACIO.periodoDespues) }}>{inf.periodo}</div>
      <div style={{ fontSize: pt(TAM.corte), color: COL('gris'), marginBottom: px(ESPACIO.corteDespues), minHeight: `${LH}em` }}>{TEXTO.corte(inf.columnaCorte)}</div>

      <Subtitulo>{TEXTO.sedes}</Subtitulo>
      <Tabla anchos={W1}>
        <thead><tr>
          {encSedes(TEXTO.colsSedes[0], 0)}{encSedes(TEXTO.colsSedes[1], 1)}
          {encSedes(inf.columnaObjetivo, 2, 'right')}{encSedes(TEXTO.colPct, 3, 'right')}{encSedes(inf.columnaCorte, 4, 'right')}
        </tr></thead>
        <tbody>
          {inf.tabla.filas.map(f => (
            <tr key={f.cod}>
              <td style={celdaEstilo({ compacta: true, size: TAM.codigo, color: COL('gris') })}>{f.cod}</td>
              <td style={celdaEstilo({ compacta: true })}>{f.sede}</td>
              <td style={celdaEstilo({ compacta: true, bold: true, align: 'right' })}>{f.objetivo}</td>
              <td style={celdaEstilo({ compacta: true, align: 'right' })}>{fmtPct(f.pct)}</td>
              <td style={celdaEstilo({ compacta: true, align: 'right' })}>{f.total}</td>
            </tr>
          ))}
          <tr>{tot('', 'right', 0)}{tot(TEXTO.colTotal, 'left', 1)}{tot(t.objetivo, 'right', 2)}{tot(fmtPct(t.pct), 'right', 3)}{tot(t.total, 'right', 4)}</tr>
        </tbody>
      </Tabla>

      <Subtitulo>{TEXTO.auditorias}</Subtitulo>
      {tabla3(ANCHOS.auditorias, TEXTO.colsAuditorias, inf.auditorias.map(a => [a.sede, a.resultado, a.acciones]), TEXTO.vacioAuditorias)}
      <Subtitulo>{TEXTO.reuniones}</Subtitulo>
      {tabla3(ANCHOS.reuniones, TEXTO.colsReuniones, inf.reuniones.map(r => [r.sede, r.motivo, r.resultado]), TEXTO.vacioReuniones)}
      <Subtitulo>{TEXTO.observaciones}</Subtitulo>
      {inf.observaciones.length
        ? <ul style={{ margin: 0, padding: 0 }}>{inf.observaciones.map(o => (
            <Vineta key={o.id} size={TAM.base} estilo={{ marginBottom: px(VINETA.despuesObs), textAlign: 'justify' }}><b>{encabezadoObservacion(o)}</b> {plano(o.texto)}</Vineta>
          ))}</ul>
        : <div style={{ fontStyle: 'italic', color: COL('gris') }}>{TEXTO.vacioObservaciones}</div>}
      {ASSETS_PDF.firma && <img src={ASSETS_PDF.firma} alt="Firma" style={{ width: IMG.firma.ancho, height: IMG.firma.alto, display: 'block', marginTop: px(ESPACIO.firmaAntes) }} />}

      {/* Pie de página (acá una sola vez, al final de la hoja) */}
      <div style={{ ...lateral, bottom: px(PAGINA.pie), alignItems: 'baseline' }}>
        <span>{TEXTO.pie(inf.periodo, hoyDdMmAaaa())}</span>
        <span>Página 1 de {paginas}</span>
      </div>
    </div>
  )
}

// ── PDF: el HTML real, en un iframe sin scripts ────────────────────────────
function HojaPDF({ inf, fechaCorte, campNombre, alto, onAlto }) {
  const ref = useRef(null)
  const html = useMemo(() => {
    const sinPrint = (f) => footerPDF(f).replace(/<script[\s\S]*?<\/script>/gi, '')
    return htmlInforme(inf, { headerPDF, footerPDF: sinPrint, fechaCorte, campNombre })
      .replace('</head>', '<style>html,body{overflow:hidden}body{padding:16mm 15mm;width:210mm;min-height:297mm}</style></head>')
  }, [inf, fechaCorte, campNombre])
  const medir = () => {
    try {
      const d = ref.current?.contentDocument
      if (d?.body) onAlto(Math.max(1123, d.body.offsetHeight))
    } catch { /* sin acceso: queda el alto de una hoja */ }
  }
  useEffect(() => { const t = setTimeout(medir, 400); return () => clearTimeout(t) }) // eslint-disable-line
  return (
    <iframe ref={ref} title="Vista previa del PDF" srcDoc={html} sandbox="allow-same-origin" onLoad={medir}
      style={{ width: A4, height: alto, border: 'none', display: 'block' }} />
  )
}
