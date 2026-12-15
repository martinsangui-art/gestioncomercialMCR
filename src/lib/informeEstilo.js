// Estilo compartido del Word del informe semanal. Lo usan el generador del
// .docx (informeDocx.js) y la réplica en HTML de la vista previa
// (components/informe/VistaPrevia.jsx): si se cambia algo acá, cambian los dos.
// Unidades como en el .docx: tamaños de letra en half-points (20 = 10 pt),
// medidas en twips (1440 = 1 pulgada), bordes en octavos de punto.

import { C } from './theme.js'

// Arial en vez de Calibri: está en todas las PC (la jefa no tiene Archivo
// instalada) y es la grotesca más cercana a la tipografía de la app y del PDF
export const FUENTE = 'Arial'

export const hex = (c) => c.replace('#', '')
export const COLOR = {
  amarillo: hex(C.resaltado), // encabezado y total de la tabla, como el modelo (suavizado)
  celeste: hex(C.celesteSoft), // encabezados de auditorías y reuniones
  tinta: hex(C.ink),
  gris: hex(C.inkSoft),
  filete: hex(C.rule),
  rojo: hex(C.crimson),
  navy: hex(C.navy),
}

export const ANCHO = 10092 // ancho útil A4 con márgenes de 1,6 cm (twips)
export const PAGINA = { ancho: 11906, alto: 16838, arriba: 1300, derecha: 907, abajo: 1100, izquierda: 907, encabezado: 454, pie: 454 }

// Anchos de columna (twips)
export const ANCHOS = {
  sedes: [900, 5150, 1400, 1250, 1000],
  auditorias: [2100, 3900, 4092],
  reuniones: [1800, 3300, 4992],
}

// Tamaños de letra (half-points)
export const TAM = {
  base: 20, vineta: 18, celda: 18, codigo: 16, encabezadoTabla: 16, subtitulo: 21,
  titulo: 16, periodo: 36, corte: 18, chico: 15,
}

// Celdas y listas (twips)
export const CELDA = { izq: 100, der: 100, arriba: 60, abajo: 60, arribaCompacta: 20, abajoCompacta: 20 }
export const VINETA = { izquierda: 300, colgante: 220, despues: 40, despuesObs: 100 }
// Bordes (octavos de punto)
export const BORDE = { filete: 4, fuerte: 10, encabezado: 18 }
// Espacios de párrafo (twips)
export const ESPACIO = {
  tituloAntes: 120, tituloDespues: 40, periodoDespues: 40, corteDespues: 80,
  subtituloAntes: 320, subtituloDespues: 140, subtituloBorde: 3, encabezadoBorde: 4, firmaAntes: 480,
}
export const IMG = { logo: { ancho: 130, alto: 33 }, firma: { ancho: 470, alto: 96 } } // px

export const TEXTO = {
  encabezado: 'Coordinación Zonal Buenos Aires · Dirección Operativa SEAD',
  creador: 'Coordinación Zonal Buenos Aires · UCASAL',
  sedes: 'CÓMO VAMOS POR SEDE:', auditorias: 'AUDITORÍAS COMERCIALES:', reuniones: 'REUNIONES:', observaciones: 'OBSERVACIONES:',
  colsSedes: ['Cod', 'Sede'], colTotal: 'TOTAL', colPct: '% Objetivo',
  colsAuditorias: ['SEDE', 'RESULTADO', 'ACCIONES DE MEJORA'],
  colsReuniones: ['SEDE', 'MOTIVO', 'RESULTADO'],
  vacioAuditorias: 'Sin auditorías esta semana.',
  vacioReuniones: 'Sin reuniones esta semana.',
  vacioObservaciones: 'Sin observaciones esta semana.',
  corte: (columnaCorte) => (columnaCorte ? `Números al corte del ${columnaCorte}` : ''),
  pie: (periodo, emision) => `Informe semanal · ${periodo} · Emitido el ${emision}`,
}

export const hoyDdMmAaaa = () => {
  const d = new Date(), z = (n) => String(n).padStart(2, '0')
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}`
}

// Un salto de línea dentro de una observación va como espacio (Word lo
// ignoraría igual) — así el Word y el PDF muestran lo mismo.
export const plano = (s) => String(s || '').replace(/\s*\n+\s*/g, ' ').trim()
