// ════════════════════════════════════════════════════════════════════════
// PDF del informe semanal — formato CLÁSICO (el de antes del rediseño de dic 2026)
// ════════════════════════════════════════════════════════════════════════
// Cele prefiere el informe semanal como estaba: este módulo conserva el
// encabezado, el pie, los estilos y la apertura del PDF tal cual eran en el
// PR #18. Los PDF del corte (InformesPDF.jsx) siguen con el diseño nuevo.
import { ASSETS_PDF } from './assetsPDF'
import { esc } from './envio'

function fmtFecha(iso) {
  if (!iso) return ''
  const p = String(iso).slice(0, 10).split('-')
  if (p.length !== 3) return iso
  return `${p[2]}/${p[1]}/${p[0]}`
}

// ── Estilos compartidos del documento ──────────────────────────────────────
// Mismo sistema visual que la app ("señalética"): Archivo para texto y
// cifras expandidas, Chivo Mono para datos, navy + rojo UCASAL, estado en
// verde/ámbar/rojo. Pensado para imprimir en A4 en blanco y negro también.
export function estilosPDF() {
  return `<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Chivo+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    @page{size:A4;margin:16mm 15mm}
    *{box-sizing:border-box}
    body{font-family:'Archivo',Arial,sans-serif;margin:0;padding:0;color:#0E1733;font-size:11.5px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .header{display:flex;align-items:stretch;margin-bottom:22px;border-bottom:3px solid #C8102E}
    .header .marca{background:#0E1733;color:#fff;padding:14px 18px;display:flex;align-items:center;gap:12px}
    .header .marca img{height:34px;background:#fff;padding:3px;border-radius:4px}
    .header .marca b{font-weight:800;font-stretch:112%;font-size:15px;display:block;letter-spacing:.01em}
    .header .marca span{font-family:'Chivo Mono',monospace;font-size:9px;opacity:.6}
    .header-txt{padding:12px 18px;flex:1}
    .header-txt h1{font-size:19px;font-weight:800;font-stretch:110%;margin:0;letter-spacing:-.01em}
    .header-txt p{font-size:10px;color:#5A6480;margin:3px 0 0}
    .fecha-badge{padding:12px 18px;text-align:right;display:flex;flex-direction:column;justify-content:center}
    .fecha-badge .n{font-family:'Chivo Mono',monospace;font-size:14px;font-weight:600}
    .fecha-badge .l{font-size:9px;color:#5A6480;text-transform:uppercase;letter-spacing:.08em}
    .sede-title{border-left:6px solid #1B2A6B;padding:6px 0 6px 14px;margin-bottom:16px}
    .sede-title h2{font-size:22px;font-weight:800;font-stretch:110%;margin:0;letter-spacing:-.01em}
    .sede-title p{font-size:10.5px;color:#5A6480;margin:2px 0 0}
    .kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:18px}
    .kpi{border:1px solid #DCE1EA;border-left:5px solid #DCE1EA;border-radius:6px;padding:10px 12px}
    .kpi.ok{border-left-color:#0B7A53}.kpi.enc{border-left-color:#38A776}.kpi.warn{border-left-color:#C98A0B}.kpi.bad{border-left-color:#C8102E}.kpi.bl{border-left-color:#1B2A6B}
    .kpi .n{font-size:26px;font-weight:800;font-stretch:125%;letter-spacing:-.02em;line-height:1.05;font-variant-numeric:tabular-nums}
    .kpi .l{font-size:9.5px;color:#5A6480;text-transform:uppercase;letter-spacing:.06em;margin-top:3px}
    h3{font-size:12.5px;font-weight:800;font-stretch:105%;margin:18px 0 8px;padding-bottom:5px;border-bottom:1px solid #DCE1EA}
    .alert{border-left:4px solid #C98A0B;background:#FBF0D9;padding:8px 12px;font-size:11px;margin-bottom:12px;border-radius:0 6px 6px 0}
    table{width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:12px}
    th{text-align:left;font-size:9.5px;font-weight:600;color:#5A6480;padding:6px 8px;border-bottom:2px solid #0E1733;text-transform:uppercase;letter-spacing:.05em}
    td{padding:5px 8px;border-bottom:1px solid #E9EDF3;font-variant-numeric:tabular-nums}
    tr{page-break-inside:avoid}
    .tag-ok,.tag-enc,.tag-w,.tag-bad{display:inline-block;padding:1px 8px;border-radius:10px;font-weight:700;font-size:9.5px;color:#fff;white-space:nowrap}
    .tag-ok{background:#0B7A53}.tag-enc{background:#E3F4EC;color:#0B6B49;box-shadow:inset 0 0 0 1px #38A776}.tag-w{background:#FBF0D9;color:#6B4A00;box-shadow:inset 0 0 0 1px #C98A0B}.tag-bad{background:#C8102E}
    .salto{page-break-before:always;break-before:page}
    .footer{margin-top:28px}
    @media print{.no-print{display:none}}
  </style>`
}

export function headerPDF(fecha, campNombre, titulo = 'Informe de cumplimiento') {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${esc(titulo)} · ${esc(campNombre)}</title>${estilosPDF()}</head><body>
    <div class="header">
      <div class="marca">${ASSETS_PDF.logo ? `<img src="${ASSETS_PDF.logo}" alt="UCASAL">` : '<strong>UCASAL</strong>'}<span>Gestión comercial<br>Zona Buenos Aires</span></div>
      <div class="header-txt">
        <h1>${esc(titulo)}</h1>
        <p>${campNombre ? esc(campNombre) + ' · ' : ''}Coordinación Zonal Buenos Aires · Dirección Operativa SEAD</p>
      </div>
      <div class="fecha-badge"><div class="n">${fmtFecha(fecha)}</div><div class="l">Corte</div></div>
    </div>`
}

export function footerPDF(fecha) {
  return `<div class="footer" style="margin-top:32px;border-top:3px solid #C8102E;padding-top:14px">
      <img src="${ASSETS_PDF.firma}" alt="Firma Ing. Maria Celeste Rossi" style="max-width:480px;width:100%;display:block;margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;font-family:'Chivo Mono',monospace;font-size:8.5px;color:#5A6480;margin-top:6px">
        <span>Sistema de seguimiento UCASAL · Zona Buenos Aires</span>
        <span>Corte del ${fmtFecha(fecha)}</span>
      </div>
    </div>
    <scr` + `ipt>window.onload=function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print();},300);});}</scr` + `ipt>
  </body></html>`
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
