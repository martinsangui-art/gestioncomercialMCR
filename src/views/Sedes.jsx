import { useState, useMemo, useEffect } from 'react'
import { obtenerSedesTodas, agregarSede, editarSede, setSedeActiva, obtenerObjetivos, setObjetivo } from '../hooks/useSheets'
import { C, F } from '../lib/theme'
import ModalShell from '../components/ModalShell'
import { estadoSede, ESTADOS } from '../components/FichaSede'
import { direccionesDe, EMAIL_RE, ORDEN_ESTADOS, nombreCorto, contarEstados } from '../lib/formato'
import { ordenarSedes, filtrarSedes, siguienteOrden, hayAnioAnterior, CAMPOS_ORDEN, ORDEN_INICIAL } from '../lib/ordenSedes'
import { interanualSede } from '../lib/interanual'

// Alto de la barra superior fija: el encabezado de la tabla se pega debajo
const ALTO_BARRA = 63
import { useIsMobile } from '../hooks/useIsMobile'

// Grupos de la tabla: misma regla de estado que el resto de la app
// (Cumplió / Encaminada / Rezagada / Sin ingresos)
const getEstado = estadoSede
const E = ESTADOS

// "Sin avance" en ámbar solo si todavía no llegó al objetivo; si ya cumplió,
// que no sume no es una alerta y va en gris
function ChipSinAvance({ d, style }) {
  const cumplio = d.pct >= 100
  return <span title={cumplio ? 'No sumó en este corte, pero ya cumplió el objetivo' : 'No sumó inscriptos en este corte'} style={{
    fontSize: 11.5, fontWeight: 600, color: cumplio ? C.inkSoft : C.warnInk, background: cumplio ? C.ruleSoft : C.warnSoft,
    padding: '2px 8px', borderRadius: 20, whiteSpace: 'nowrap', ...style,
  }}>Sin avance</span>
}

// La barra de cumplimiento, en la misma escala que la regla del tablero:
// hasta 150%, con marcas en el 50% y en el 100%. Una sede al 200% no se ve
// igual que una al 100%: la barra llega al tope y lleva un corte.
const ESCALA = 150
function BarraCumplimiento({ d, alto = 8 }) {
  const color = E[getEstado(d)].color
  const ancho = Math.min(d.pct, ESCALA) / ESCALA * 100
  return (
    <span aria-hidden="true" style={{ position: 'relative', display: 'block', height: alto, background: C.ruleSoft, borderRadius: alto / 2, flex: 1, minWidth: 0 }}>
      <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.max(ancho, d.total > 0 ? 2 : 0)}%`, background: color, borderRadius: alto / 2, transition: 'width .6s cubic-bezier(.16,1,.3,1)' }} />
      {d.pct > ESCALA && <span style={{ position: 'absolute', right: -1, top: -2, bottom: -2, width: 4, background: C.paperRaised, borderLeft: `2px solid ${color}` }} />}
      <span style={{ position: 'absolute', left: `${50 / ESCALA * 100}%`, top: -3, bottom: -3, width: 1, background: C.inkSoft, opacity: 0.4 }} />
      <span style={{ position: 'absolute', left: `${100 / ESCALA * 100}%`, top: -3, bottom: -3, width: 2, background: C.navy, opacity: 0.6 }} />
    </span>
  )
}

const varTexto = (v) => v === null || v === undefined ? '—' : v > 0 ? `+${v}` : String(v)
const varColor = (v) => v > 0 ? C.ok : v < 0 ? C.danger : C.inkSoft

function SedeRow({ d, onAbrir, conAnterior }) {
  const e = E[getEstado(d)]
  const noav = d.var !== null && d.var === 0
  const aa = conAnterior ? interanualSede(d) : null
  const num = { padding: '10px 12px', textAlign: 'right', fontFamily: F.mono, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  return (
    <tr style={{ borderTop: `1px solid ${C.ruleSoft}`, cursor: 'pointer', transition: 'background .12s' }} onClick={() => onAbrir(d)}
      onMouseEnter={ev => { ev.currentTarget.style.background = '#F2F5FA' }}
      onMouseLeave={ev => { ev.currentTarget.style.background = 'transparent' }}>
      <td style={{ padding: '10px 12px 10px 20px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span title={e.label} style={{ width: 9, height: 9, borderRadius: '50%', background: e.color, flexShrink: 0 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {/* El nombre es el botón: así la fila se abre con el teclado y el lector la anuncia bien */}
              <button onClick={ev => { ev.stopPropagation(); onAbrir(d) }} title={d.sede} aria-label={`${nombreCorto(d.sede)}, ${e.label}, ${d.pct}%. Abrir la ficha`} style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: F.body, textAlign: 'left',
                fontWeight: 700, fontSize: 13.5, color: C.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
              }}>{nombreCorto(d.sede)}</button>
              {noav && <ChipSinAvance d={d} style={{ flexShrink: 0 }} />}
            </div>
            <div style={{ fontSize: 12, color: C.inkSoft, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <span style={{ fontFamily: F.mono, fontSize: 11 }}>{d.cod_sede}</span> · {d.email || 'sin email'}
            </div>
          </div>
        </div>
      </td>
      <td style={{ ...num, fontWeight: 700, color: C.ink }}>{d.total}</td>
      <td style={{ ...num, color: C.inkSoft }}>{d.objetivo}</td>
      <td style={{ ...num, color: C.inkSoft }}>{Math.max(0, d.objetivo - d.total) || '—'}</td>
      <td style={{ ...num, fontWeight: 600, color: varColor(d.var) }}>{varTexto(d.var)}</td>
      {conAnterior && (
        <td style={{ ...num, color: C.inkSoft }} title={aa ? `Año anterior a esta fecha: ${aa.anterior} · ${aa.dif >= 0 ? '+' : ''}${aa.dif}` : 'Sin el dato del año anterior'}>
          {aa ? <>{aa.anterior}{aa.pct !== null && <span style={{ fontSize: 11, marginLeft: 6, color: aa.dif >= 0 ? C.ok : C.danger }}>{aa.dif >= 0 ? '+' : ''}{aa.pct}%</span>}</> : '—'}
        </td>
      )}
      <td style={{ padding: '10px 20px 10px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BarraCumplimiento d={d} />
          <span style={{ fontFamily: F.mono, fontVariantNumeric: 'tabular-nums', fontSize: 13, fontWeight: 700, color: C.ink, width: 46, textAlign: 'right' }}>{d.pct}%</span>
        </div>
      </td>
    </tr>
  )
}

// En el celu, cada sede es una fila compacta tipo lista: estado, nombre y %
// arriba; la barra y los números chicos abajo. La fila entera abre la ficha.
function SedeCard({ d, onAbrir, conAnterior }) {
  const e = E[getEstado(d)]
  const noav = d.var !== null && d.var === 0
  const aa = conAnterior ? interanualSede(d) : null
  return (
    <button onClick={() => onAbrir(d)} className="fila-lista" aria-label={`${nombreCorto(d.sede)}, ${e.label}, ${d.pct}%. Abrir la ficha`} style={{
      display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none',
      borderTop: `1px solid ${C.ruleSoft}`, padding: '11px 16px', minHeight: 56, cursor: 'pointer', fontFamily: F.body, color: C.ink,
    }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: e.color, flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nombreCorto(d.sede)}</span>
        {noav && <ChipSinAvance d={d} style={{ flexShrink: 0 }} />}
        <span style={{ fontFamily: F.mono, fontVariantNumeric: 'tabular-nums', fontSize: 14, fontWeight: 700, width: 46, textAlign: 'right' }}>{d.pct}%</span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 7, paddingLeft: 19 }}>
        <span style={{ fontSize: 12.5, color: C.inkSoft, whiteSpace: 'nowrap' }}>
          <strong style={{ color: C.ink, fontFamily: F.mono }}>{d.total}</strong> de <span style={{ fontFamily: F.mono }}>{d.objetivo}</span>
          {d.var !== null && d.var !== 0 && <span style={{ color: varColor(d.var), fontWeight: 600, fontFamily: F.mono }}> · {varTexto(d.var)}</span>}
          {aa && <span> · año ant. <span style={{ fontFamily: F.mono }}>{aa.anterior}</span></span>}
        </span>
        <BarraCumplimiento d={d} alto={6} />
      </span>
    </button>
  )
}

function isActiva(s) {
  const v = s.activa
  if (v === undefined || v === null || v === '') return true
  const str = String(v).trim().toUpperCase()
  return !(str === 'FALSE' || str === 'FALSO' || str === '0' || str === 'NO')
}

const inputStyle = { width: '100%', height: 34, padding: '0 10px', border: `1px solid ${C.rule}`, borderRadius: 7, fontSize: 13, fontFamily: F.body, background: '#fff', minWidth: 0 }

// Normaliza el campo de email de una sede: acepta 1 o varios destinatarios
// separados por coma, punto y coma, o espacios/saltos de línea (formatos
// comunes al pegar o tipear rápido). Devuelve siempre "a@x.com, b@y.com" —
// el formato que Gmail y el webhook de Make interpretan como múltiples
// destinatarios sin romper el envío. Si algún token no es un email válido,
// devuelve error en vez de guardar algo que rompa el escenario de Make.
function normalizarEmails(raw) {
  const tokens = raw.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean)
  if (tokens.length === 0) return { error: 'El email no puede estar vacío' }
  const invalidos = tokens.filter(t => !EMAIL_RE.test(t))
  if (invalidos.length > 0) {
    return { error: `No parece${invalidos.length > 1 ? 'n' : ''} email${invalidos.length > 1 ? 's' : ''} válido${invalidos.length > 1 ? 's' : ''}: ${invalidos.join(', ')}` }
  }
  return { value: tokens.join(', ') }
}

const linkBtn = (color = C.navy) => ({ fontSize: 13, fontWeight: 700, color, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F.body, padding: '4px 2px' })

// Los mails de una sede, uno por renglón, con "+ Agregar otro mail" para
// sumar una dirección sin tocar la que ya está (antes era un solo campo y
// había que saber escribir "a, b"). Cada dirección recibe su propio mail.
function EmailsEditor({ value, onChange, grande = false }) {
  const lista = value.length ? value : ['']
  const cambiar = (i, v) => onChange(lista.map((x, j) => (j === i ? v : x)))
  const quitar = (i) => onChange(lista.filter((_, j) => j !== i))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {lista.map((em, i) => (
        <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <input aria-label={`Email ${i + 1}`} type="email" inputMode="email" autoCapitalize="off" autoCorrect="off"
            placeholder="nombre@ucasal.edu.ar" value={em} onChange={e => cambiar(i, e.target.value)}
            autoFocus={i > 0 && !em} style={grande ? { ...inputStyle, height: 40, fontSize: 16 } : inputStyle} />
          {lista.length > 1 && (
            <button type="button" onClick={() => quitar(i)} title="Quitar este mail" aria-label={`Quitar ${em || 'este mail'}`}
              style={{ ...linkBtn(C.crimson), fontSize: 15, padding: '0 4px', flexShrink: 0 }}>✕</button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...lista, ''])} style={{ ...linkBtn(), alignSelf: 'flex-start', fontSize: grande ? 14 : 12.5, padding: grande ? '6px 2px' : '4px 2px' }}>
        + Agregar otro mail
      </button>
    </div>
  )
}

function FilaSedeEditable({ s, objetivo, campanaActiva, onGuardado, compacto = false }) {
  const [editando, setEditando] = useState(false)
  const [form, setForm] = useState({ sede: s.sede || '', emails: direccionesDe(s.email), saludo: s.saludo || '', objetivo: objetivo ?? '' })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const activa = isActiva(s)

  const guardar = async () => {
    const emailCheck = normalizarEmails(form.emails.map(x => x.trim()).filter(Boolean).join(', '))
    if (emailCheck.error) { setError(emailCheck.error); return }
    const obj = form.objetivo === '' ? null : Number(form.objetivo)
    if (obj !== null && !(obj >= 0)) { setError('El objetivo tiene que ser un número'); return }
    setGuardando(true); setError(null)
    try {
      await editarSede({ cod_sede: s.cod_sede, sede: form.sede, email: emailCheck.value, saludo: form.saludo })
      if (campanaActiva && obj !== null && obj !== Number(objetivo)) await setObjetivo(campanaActiva.id, s.cod_sede, obj)
      setEditando(false)
      onGuardado()
    } catch (e) { setError(e.message) }
    setGuardando(false)
  }

  const toggleActiva = async () => {
    setGuardando(true); setError(null)
    try {
      await setSedeActiva(s.cod_sede, !activa)
      onGuardado()
    } catch (e) { setError(e.message) }
    setGuardando(false)
  }

  const switchActiva = (
    <button onClick={toggleActiva} disabled={guardando || editando} role="switch" aria-checked={activa}
      aria-label={`${s.sede}: ${activa ? 'activa' : 'inactiva'}`} title={activa ? 'Desactivar (deja de aparecer y de recibir mails)' : 'Activar'}
      style={{ width: 38, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer', position: 'relative', background: activa ? C.ok : C.rule, transition: 'background .15s', opacity: editando ? 0.5 : 1, flexShrink: 0 }}>
      <span style={{ position: 'absolute', top: 3, left: activa ? 19 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  )

  // En el celu, una ficha por sede en vez de una fila de tabla de 720 px:
  // al editar, cada campo va en su renglón con su rótulo y "Guardar" queda a
  // la vista (antes había que deslizar la tabla de costado para encontrarlo).
  if (compacto) {
    const rot = { display: 'block', fontSize: 12, fontWeight: 600, color: C.inkSoft, marginBottom: 4 }
    const btnBase = { height: 40, borderRadius: 8, fontSize: 14, fontWeight: 700, fontFamily: F.body, cursor: 'pointer', flex: 1 }
    return (
      <div style={{ borderBottom: `1px solid ${C.ruleSoft}`, padding: '12px 8px', fontFamily: F.body, background: editando ? C.celesteSoft : 'transparent' }}>
        {editando ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: C.ink }}>{s.sede} <span style={{ fontFamily: F.mono, fontSize: 11, fontWeight: 400, color: C.inkSoft }}>{s.cod_sede}</span></div>
            <label><span style={rot}>Nombre</span>
              <input value={form.sede} onChange={e => setForm(f => ({ ...f, sede: e.target.value }))} style={{ ...inputStyle, height: 40, fontSize: 16 }} />
            </label>
            <div><span style={rot}>Mails que reciben el envío</span>
              <EmailsEditor value={form.emails} onChange={emails => setForm(f => ({ ...f, emails }))} grande />
            </div>
            <label><span style={rot}>Saludo del mail</span>
              <input value={form.saludo} onChange={e => setForm(f => ({ ...f, saludo: e.target.value }))} style={{ ...inputStyle, height: 40, fontSize: 16 }} />
            </label>
            {campanaActiva && (
              <label><span style={rot}>Objetivo en {campanaActiva.nombre}</span>
                <input type="number" min="0" inputMode="numeric" value={form.objetivo} onChange={e => setForm(f => ({ ...f, objetivo: e.target.value }))} style={{ ...inputStyle, height: 40, fontSize: 16, width: 120, fontFamily: F.mono }} />
              </label>
            )}
            {error && <div role="alert" style={{ color: C.crimson, fontSize: 13 }}>{error}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => { setEditando(false); setError(null) }} disabled={guardando} style={{ ...btnBase, background: '#fff', color: C.ink, border: `1px solid ${C.rule}` }}>Cancelar</button>
              <button onClick={guardar} disabled={guardando} style={{ ...btnBase, background: C.navy, color: '#fff', border: 'none', opacity: guardando ? 0.6 : 1 }}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: activa ? C.ink : C.inkSoft }}>{s.sede} <span style={{ fontFamily: F.mono, fontSize: 11, fontWeight: 400, color: C.inkSoft }}>{s.cod_sede}</span></div>
              <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 3, overflowWrap: 'anywhere' }}>
                {direccionesDe(s.email).length ? direccionesDe(s.email).map(a => <div key={a}>{a}</div>) : <span style={{ color: C.crimson }}>Falta email</span>}
              </div>
              <div style={{ fontSize: 12.5, color: C.inkSoft, marginTop: 3 }}>
                {s.saludo || 'Sin saludo'}{campanaActiva ? <> · objetivo <strong style={{ color: objetivo ? C.ink : C.crimson, fontFamily: F.mono }}>{objetivo || 'falta'}</strong></> : null}
              </div>
              {error && <div role="alert" style={{ color: C.crimson, fontSize: 12.5, marginTop: 4 }}>{error}</div>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
              {switchActiva}
              <button onClick={() => setEditando(true)} style={{ ...linkBtn(), fontSize: 14 }}>Editar</button>
            </div>
          </div>
        )}
      </div>
    )
  }

  const td = { padding: '9px 10px', verticalAlign: 'middle' }
  return (
    <tr style={{ borderBottom: `1px solid ${C.ruleSoft}`, fontFamily: F.body, background: editando ? C.celesteSoft : 'transparent' }}>
      {editando ? (
        <>
          <td style={td}><input aria-label="Nombre" value={form.sede} onChange={e => setForm(f => ({ ...f, sede: e.target.value }))} style={inputStyle} /></td>
          <td style={td}><EmailsEditor value={form.emails} onChange={emails => setForm(f => ({ ...f, emails }))} /></td>
          <td style={td}><input aria-label="Saludo" value={form.saludo} onChange={e => setForm(f => ({ ...f, saludo: e.target.value }))} style={inputStyle} /></td>
          <td style={td}>{campanaActiva
            ? <input aria-label="Objetivo" type="number" min="0" value={form.objetivo} onChange={e => setForm(f => ({ ...f, objetivo: e.target.value }))} style={{ ...inputStyle, width: 72, textAlign: 'right', fontFamily: F.mono }} />
            : <span style={{ color: C.inkSoft }}>—</span>}</td>
        </>
      ) : (
        <>
          <td style={td}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: activa ? C.ink : C.inkSoft }}>{s.sede}</div>
            <div style={{ fontFamily: F.mono, fontSize: 11, color: C.inkSoft }}>{s.cod_sede}</div>
          </td>
          <td style={{ ...td, fontSize: 12.5, color: C.inkSoft, wordBreak: 'break-word' }}>
            {direccionesDe(s.email).length
              ? direccionesDe(s.email).map(a => <div key={a}>{a}</div>)
              : <span style={{ color: C.crimson }}>Falta email</span>}
          </td>
          <td style={{ ...td, fontSize: 12.5, color: C.inkSoft }}>{s.saludo}</td>
          <td style={{ ...td, textAlign: 'right', fontFamily: F.mono, fontWeight: 700, color: objetivo ? C.ink : C.crimson }}>
            {objetivo || (activa ? <span title="Sin objetivo, la sede entra al corte con 0% y no recibe el mail">falta</span> : '—')}
          </td>
        </>
      )}
      <td style={{ ...td, textAlign: 'center' }}>{switchActiva}</td>
      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
        {editando ? (
          <>
            <button onClick={guardar} disabled={guardando} style={linkBtn(C.ok)}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            <button onClick={() => { setEditando(false); setError(null) }} disabled={guardando} style={{ ...linkBtn(C.inkSoft), fontWeight: 500, marginLeft: 8 }}>Cancelar</button>
          </>
        ) : (
          <button onClick={() => setEditando(true)} style={linkBtn()}>Editar</button>
        )}
        {error && <div role="alert" style={{ color: C.crimson, fontSize: 11.5, marginTop: 2, whiteSpace: 'normal', maxWidth: 180, marginLeft: 'auto' }}>{error}</div>}
      </td>
    </tr>
  )
}

// Sedes y objetivos: datos de contacto (para los mails), activar/desactivar
// y el objetivo de cada sede en la campaña activa — todo sin tocar la planilla.
function GestionSedesModal({ onClose, onChanged, campanaActiva }) {
  const compacto = useIsMobile()
  // En el celu el formulario de alta ocupaba media pantalla y achicaba la lista
  const [mostrarSumar, setMostrarSumar] = useState(!compacto)
  const [sedes, setSedes] = useState([])
  const [objetivos, setObjetivos] = useState({})
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  const [nueva, setNueva] = useState({ cod_sede: '', sede: '', email: '', saludo: 'Estimados', objetivo: '' })
  const [agregando, setAgregando] = useState(false)
  const [errorNueva, setErrorNueva] = useState(null)

  const cargar = () => {
    setCargando(true)
    Promise.all([
      obtenerSedesTodas(),
      campanaActiva ? obtenerObjetivos(campanaActiva.id).catch(() => []) : Promise.resolve([]),
    ])
      .then(([data, objs]) => {
        setSedes(data.sort((a, b) => (isActiva(b) - isActiva(a)) || String(a.sede).localeCompare(String(b.sede))))
        const m = {}; objs.forEach(o => { m[String(o.cod_sede)] = Number(o.objetivo) || 0 }); setObjetivos(m)
      })
      .catch(e => setError(e.message))
      .finally(() => setCargando(false))
  }

  useEffect(() => { cargar() }, []) // eslint-disable-line

  const handleGuardado = () => { cargar(); onChanged() }

  const handleAgregar = async () => {
    if (!nueva.cod_sede.trim() || !nueva.sede.trim()) {
      setErrorNueva('El código y el nombre son obligatorios'); return
    }
    const emailCheck = normalizarEmails(nueva.email || '')
    if (nueva.email.trim() && emailCheck.error) {
      setErrorNueva(emailCheck.error); return
    }
    if (campanaActiva && !(Number(nueva.objetivo) > 0)) {
      setErrorNueva(`Poné el objetivo de ${campanaActiva.nombre}: sin objetivo, la sede entra al corte con 0% y no recibe el mail`); return
    }
    setAgregando(true); setErrorNueva(null)
    try {
      await agregarSede({ ...nueva, cod_sede: nueva.cod_sede.trim(), sede: nueva.sede.trim(), email: emailCheck.value ?? '', campana_id: campanaActiva?.id, objetivo: Number(nueva.objetivo) || 0 })
      setNueva({ cod_sede: '', sede: '', email: '', saludo: 'Estimados', objetivo: '' })
      handleGuardado()
    } catch (e) { setErrorNueva(e.message) }
    setAgregando(false)
  }

  const activas = sedes.filter(isActiva)
  const sinObjetivo = campanaActiva ? activas.filter(s => !objetivos[String(s.cod_sede)]).length : 0
  const th = { padding: '10px 10px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: C.inkSoft, background: '#fff', position: 'sticky', top: 0, zIndex: 1, borderBottom: `1px solid ${C.rule}` }

  return (
    <ModalShell onClose={onClose} title="Sedes y objetivos"
      sub={campanaActiva ? `Contacto de cada sede y su objetivo en ${campanaActiva.nombre}` : 'Contacto de cada sede'} maxWidth={920}>
      <div style={{ flex: 1, overflow: 'auto', padding: '0 12px' }}>
        {cargando ? (
          <div style={{ padding: 32, color: C.inkSoft, fontFamily: F.body }}>Cargando sedes…</div>
        ) : error ? (
          <div role="alert" style={{ padding: 20, color: C.crimson, fontSize: 13.5, fontFamily: F.body }}>{error}</div>
        ) : (
          <>
            {sinObjetivo > 0 && (
              <div style={{ margin: '14px 8px 4px', padding: '10px 14px', borderRadius: 8, background: '#FBF0D9', color: '#6B4A00', fontSize: 13, fontFamily: F.body }}>
                <strong>{sinObjetivo} {sinObjetivo === 1 ? 'sede activa no tiene' : 'sedes activas no tienen'} objetivo</strong> en {campanaActiva.nombre}: {sinObjetivo === 1 ? 'entra al corte con 0% y no recibe el mail' : 'entran al corte con 0% y no reciben el mail'} hasta que se lo cargues con “Editar”.
              </div>
            )}
            {compacto ? (
              <div>
                {sedes.map(s => (
                  <FilaSedeEditable key={s.cod_sede + ':' + (objetivos[String(s.cod_sede)] ?? '')} s={s} compacto
                    objetivo={objetivos[String(s.cod_sede)]} campanaActiva={campanaActiva} onGuardado={handleGuardado} />
                ))}
              </div>
            ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={th}>Sede</th><th style={th}>Email para los mails</th><th style={th}>Saludo</th>
                  <th style={{ ...th, textAlign: 'right' }}>Objetivo</th><th style={{ ...th, textAlign: 'center' }}>Activa</th><th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {sedes.map(s => (
                  <FilaSedeEditable key={s.cod_sede + ':' + (objetivos[String(s.cod_sede)] ?? '')} s={s}
                    objetivo={objetivos[String(s.cod_sede)]} campanaActiva={campanaActiva} onGuardado={handleGuardado} />
                ))}
              </tbody>
            </table>
            )}
          </>
        )}
      </div>

      <div style={{ padding: '16px 20px', borderTop: `1px solid ${C.rule}`, flexShrink: 0, background: '#FAFBFD', fontFamily: F.body }}>
        {!mostrarSumar ? (
          <button onClick={() => setMostrarSumar(true)} style={{ ...linkBtn(), fontSize: 14 }}>+ Sumar una sede</button>
        ) : (<>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, marginBottom: 10 }}>Sumar una sede</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(70px,90px) minmax(120px,1.4fr) minmax(140px,1.6fr) minmax(90px,1fr) minmax(70px,90px) auto', gap: 8, alignItems: 'center' }} className="grid-sumar-sede">
          <input aria-label="Código de la sede" placeholder="Código" value={nueva.cod_sede} onChange={e => setNueva(n => ({ ...n, cod_sede: e.target.value }))} style={{ ...inputStyle, fontFamily: F.mono }} />
          <input aria-label="Nombre de la sede" placeholder="Nombre" value={nueva.sede} onChange={e => setNueva(n => ({ ...n, sede: e.target.value }))} style={inputStyle} />
          <input aria-label="Email" placeholder="Email (varios, separados por coma)" value={nueva.email} onChange={e => setNueva(n => ({ ...n, email: e.target.value }))} style={inputStyle} />
          <input aria-label="Saludo del mail" placeholder="Saludo" value={nueva.saludo} onChange={e => setNueva(n => ({ ...n, saludo: e.target.value }))} style={inputStyle} />
          <input aria-label="Objetivo" placeholder="Objetivo" type="number" min="0" value={nueva.objetivo} onChange={e => setNueva(n => ({ ...n, objetivo: e.target.value }))} disabled={!campanaActiva} style={{ ...inputStyle, textAlign: 'right', fontFamily: F.mono }} />
          <button onClick={handleAgregar} disabled={agregando} className="btn-press" style={{
            height: 34, padding: '0 16px', borderRadius: 7, fontSize: 13.5, fontWeight: 700, fontFamily: F.body,
            background: C.navy, color: '#fff', border: 'none', cursor: 'pointer', opacity: agregando ? 0.6 : 1, whiteSpace: 'nowrap',
          }}>
            {agregando ? 'Sumando…' : 'Sumar sede'}
          </button>
        </div>
        {errorNueva && <div role="alert" style={{ color: C.crimson, fontSize: 12.5, marginTop: 8 }}>{errorNueva}</div>}
        </>)}
      </div>
    </ModalShell>
  )
}

// Encabezado ordenable: un clic ordena, el segundo invierte
function Encabezado({ campo, orden, onOrden, align = 'right', children, style }) {
  const activo = orden.campo === campo
  const flecha = activo ? (orden.dir === 'asc' ? '↑' : '↓') : '↕'
  return (
    <th scope="col" aria-sort={activo ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ ...thBase, textAlign: align, ...style }}>
      <button onClick={() => onOrden(campo)} className="orden-col" style={{
        display: 'inline-flex', alignItems: 'center', gap: 5, flexDirection: align === 'right' ? 'row-reverse' : 'row',
        background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontFamily: F.body,
        fontSize: 12, fontWeight: activo ? 800 : 600, color: activo ? C.ink : C.inkSoft, whiteSpace: 'nowrap',
      }}>
        <span aria-hidden="true" style={{ fontFamily: F.mono, fontSize: 11, color: activo ? C.navy : C.rule, width: 8, textAlign: 'center' }}>{flecha}</span>
        {children}
      </button>
    </th>
  )
}

const thBase = {
  padding: '8px 12px', fontSize: 12, fontWeight: 600, color: C.inkSoft, background: C.paperRaised,
  position: 'sticky', top: ALTO_BARRA, zIndex: 2, boxShadow: `inset 0 -1px 0 ${C.rule}`,
}

export default function Sedes({ data, campanas, campanaActiva, onSedesChanged, onAbrirSede }) {
  const isMobile = useIsMobile()
  const [filtro, setFiltro] = useState('')
  const [busq, setBusq] = useState('')
  const [orden, setOrden] = useState(ORDEN_INICIAL)
  const [mostrarGestion, setMostrarGestion] = useState(false)
  const conAnterior = useMemo(() => hayAnioAnterior(data), [data])

  const filas = useMemo(
    () => ordenarSedes(filtrarSedes(data, { estado: filtro, busqueda: busq }), orden),
    [data, filtro, busq, orden],
  )
  const onOrden = (campo) => setOrden(o => siguienteOrden(o, campo))

  const cuenta = {
    '': data.length,
    ...contarEstados(data),
    noav: data.filter(d => d.var === 0).length,
  }
  const FILTROS = [['', 'Todas'], ...ORDEN_ESTADOS.map(k => [k, ESTADOS[k].label]), ['noav', 'Sin avance']]

  // Ordenado por cumplimiento, la tabla se parte con un separador por estado
  // (Cumplió, Encaminada…): se lee como antes, pero con las columnas alineadas
  const separar = orden.campo === 'pct' && !filtro
  const cuerpo = []
  let previo = null
  filas.forEach(d => {
    const est = getEstado(d)
    if (separar && est !== previo) {
      const n = filas.filter(x => getEstado(x) === est).length
      cuerpo.push({ tipo: 'grupo', est, n })
      previo = est
    }
    cuerpo.push({ tipo: 'sede', d })
  })

  const nCols = conAnterior ? 7 : 6

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontFamily: F.body }}>

      {/* Búsqueda, filtros por estado y orden */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: isMobile ? '100%' : undefined }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={C.inkSoft} strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: 12, top: isMobile ? 14 : 12 }} aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
          </svg>
          <input type="search" value={busq} onChange={e => setBusq(e.target.value)} placeholder="Buscar sede" aria-label="Buscar sede"
            style={{ height: isMobile ? 44 : 40, padding: '0 12px 0 34px', border: `1px solid ${C.rule}`, borderRadius: 10, fontSize: isMobile ? 16 : 14, width: isMobile ? '100%' : 220, fontFamily: F.body, background: '#fff' }} />
        </div>
        <div role="group" aria-label="Filtrar por estado" style={{ display: 'flex', gap: 4, background: '#fff', border: `1px solid ${C.rule}`, borderRadius: 10, padding: 3, flexWrap: 'wrap', width: isMobile ? '100%' : undefined }}>
          {FILTROS.map(([k, l]) => {
            const sel = filtro === k
            const est = ESTADOS[k]
            return (
              <button key={k} onClick={() => setFiltro(k)} aria-pressed={sel} style={{
                height: isMobile ? 40 : 32, padding: '0 11px', borderRadius: 7, border: 'none', cursor: 'pointer', fontFamily: F.body,
                fontSize: 13, fontWeight: sel ? 700 : 500, background: sel ? C.ink : 'transparent', color: sel ? '#fff' : C.ink,
                display: 'flex', alignItems: 'center', gap: 6, flexGrow: isMobile ? 1 : 0, justifyContent: 'center',
              }}>
                {est && <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: sel ? est.luz : est.color }} />}
                {l}<span style={{ fontFamily: F.mono, fontSize: 11, opacity: sel ? 0.8 : 0.7 }}>{cuenta[k]}</span>
              </button>
            )
          })}
        </div>
        {!isMobile && <div style={{ flex: 1 }} />}
        {isMobile && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 100%', minWidth: 0, fontSize: 13, color: C.inkSoft }}>
            Ordenar
            <select value={orden.campo} onChange={e => setOrden({ campo: e.target.value, dir: CAMPOS_ORDEN[e.target.value].primero })} style={{
              flex: 1, minWidth: 0, height: 44, padding: '0 10px', border: `1px solid ${C.rule}`, borderRadius: 10, fontSize: 16, fontFamily: F.body, background: '#fff', color: C.ink,
            }}>
              {Object.entries(CAMPOS_ORDEN).filter(([k]) => k !== 'anio_anterior' || conAnterior).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </select>
            <button onClick={() => setOrden(o => ({ ...o, dir: o.dir === 'asc' ? 'desc' : 'asc' }))}
              aria-label={orden.dir === 'asc' ? 'Orden ascendente; tocá para invertir' : 'Orden descendente; tocá para invertir'} style={{
                width: 44, height: 44, borderRadius: 10, border: `1px solid ${C.rule}`, background: '#fff', color: C.navy, fontSize: 16, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
              }}>{orden.dir === 'asc' ? '↑' : '↓'}</button>
          </label>
        )}
        <button onClick={() => setMostrarGestion(true)} className="btn-press" style={{
          height: isMobile ? 44 : 40, padding: '0 16px', borderRadius: 10, fontSize: 13.5, fontWeight: 700, fontFamily: F.body,
          background: '#fff', color: C.navy, border: `1px solid ${C.rule}`, cursor: 'pointer', ...(isMobile ? { width: '100%' } : {}),
        }}>
          Sedes y objetivos
        </button>
      </div>

      {mostrarGestion && (
        <GestionSedesModal
          onClose={() => setMostrarGestion(false)}
          onChanged={() => onSedesChanged?.()}
          campanaActiva={campanas?.find(c => c.estado === 'activa')}
        />
      )}

      {/* Una sola tabla, columnas alineadas, ordenable */}
      {filas.length > 0 && (
        <div style={{ background: C.paperRaised, border: `1px solid ${C.rule}`, borderRadius: 12, overflow: 'clip' }}>
          {isMobile ? (
            cuerpo.map((f, i) => f.tipo === 'grupo'
              ? <SeparadorGrupo key={'g' + f.est} est={f.est} n={f.n} primero={i === 0} />
              : <SedeCard key={f.d.cod_sede} d={f.d} onAbrir={onAbrirSede} conAnterior={conAnterior} />)
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 13 }}>
              <caption style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                Sedes del corte. Tocá un encabezado para ordenar.
              </caption>
              <colgroup>
                <col />
                <col style={{ width: 104 }} />
                <col style={{ width: 96 }} />
                <col style={{ width: 76 }} />
                <col style={{ width: 132 }} />
                {conAnterior && <col style={{ width: 128 }} />}
                <col style={{ width: '27%' }} />
              </colgroup>
              <thead>
                <tr>
                  <Encabezado campo="sede" orden={orden} onOrden={onOrden} align="left" style={{ paddingLeft: 20 }}>Sede</Encabezado>
                  <Encabezado campo="total" orden={orden} onOrden={onOrden}>Inscriptos</Encabezado>
                  <Encabezado campo="objetivo" orden={orden} onOrden={onOrden}>Objetivo</Encabezado>
                  <th scope="col" style={{ ...thBase, textAlign: 'right' }}>Faltan</th>
                  <Encabezado campo="var" orden={orden} onOrden={onOrden}>Avance del corte</Encabezado>
                  {conAnterior && <Encabezado campo="anio_anterior" orden={orden} onOrden={onOrden}>Año anterior</Encabezado>}
                  <Encabezado campo="pct" orden={orden} onOrden={onOrden} align="left" style={{ paddingLeft: 16, paddingRight: 20 }}>Cumplimiento</Encabezado>
                </tr>
              </thead>
              <tbody>
                {cuerpo.map(f => f.tipo === 'grupo' ? (
                  <tr key={'g' + f.est}>
                    <td colSpan={nCols} style={{ padding: 0 }}><SeparadorGrupo est={f.est} n={f.n} /></td>
                  </tr>
                ) : <SedeRow key={f.d.cod_sede} d={f.d} onAbrir={onAbrirSede} conAnterior={conAnterior} />)}
              </tbody>
            </table>
          )}
        </div>
      )}

      {!filas.length && (
        <div style={{ textAlign: 'center', padding: '48px 16px', color: C.inkSoft, fontSize: 14, background: C.paperRaised, border: `1px solid ${C.rule}`, borderRadius: 12 }}>
          Ninguna sede coincide con la búsqueda y el filtro.{' '}
          <button onClick={() => { setFiltro(''); setBusq('') }} style={{ ...linkBtn(), fontSize: 14, textDecoration: 'underline', textUnderlineOffset: 3 }}>Ver todas</button>
        </div>
      )}

      {filas.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 12, color: C.inkSoft, padding: '0 4px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span aria-hidden="true" style={{ position: 'relative', width: 30, height: 8, background: C.rule, borderRadius: 4, display: 'inline-block' }}>
              <span style={{ position: 'absolute', left: '33.3%', top: -2, bottom: -2, width: 1, background: C.inkSoft, opacity: 0.5 }} />
              <span style={{ position: 'absolute', left: '66.6%', top: -2, bottom: -2, width: 2, background: C.navy, opacity: 0.6 }} />
            </span>
            la barra llega hasta 150%, con marcas en el 50% y en el 100% del objetivo
          </span>
          <span>Avance del corte: inscriptos que sumó desde el corte anterior.</span>
        </div>
      )}
    </div>
  )
}

function SeparadorGrupo({ est, n, primero }) {
  const e = E[est]
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '9px 20px 7px', background: C.paper,
      borderTop: primero ? 'none' : `1px solid ${C.rule}`, fontFamily: F.body,
    }}>
      <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: e.color }} />
      <span style={{ fontSize: 12.5, fontWeight: 800, color: C.ink, letterSpacing: '0.01em' }}>{e.label}</span>
      <span style={{ fontSize: 12, color: C.inkSoft }}>{e.sub}</span>
      <span style={{ fontFamily: F.mono, fontSize: 12, color: C.inkSoft, marginLeft: 'auto' }}>{n}</span>
    </div>
  )
}
