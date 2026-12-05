import ModalShell from './ModalShell'
import { C, F } from '../lib/theme'
import { fmtFecha } from '../lib/formato'

// Cartel de novedades: sale solo al entrar si hay algo que este dispositivo
// no vio, y se puede volver a abrir desde el botón «Novedades» de la barra.
export default function Novedades({ lista, todas, onCerrar, onIr }) {
  return (
    <ModalShell onClose={onCerrar} title={todas ? 'Novedades de la app' : 'Hay novedades en la app'}
      sub={todas ? 'Todo lo que se fue agregando' : 'Lo nuevo desde la última vez que entraste'} maxWidth={560}>
      <div style={{ overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {lista.map(n => (
          <article key={n.id} style={{ border: `1px solid ${C.rule}`, borderRadius: 10, padding: '14px 16px', background: '#fff' }}>
            <div style={{ fontFamily: F.mono, fontSize: 11, color: C.inkSoft }}>{fmtFecha(n.fecha)}</div>
            <h3 style={{ margin: '2px 0 8px', fontFamily: F.display, fontSize: 16, fontWeight: 800, color: C.ink }}>{n.titulo}</h3>
            <ul style={{ margin: 0, paddingLeft: 18, listStyle: 'disc', fontSize: 13.5, lineHeight: 1.55, color: C.ink, fontFamily: F.body }}>
              {n.detalle.map((d, i) => <li key={i} style={{ marginBottom: 3 }}>{d}</li>)}
            </ul>
            {n.ir && (
              <button onClick={() => onIr(n.ir.view)} className="btn-press" style={{
                marginTop: 10, padding: '7px 14px', borderRadius: 8, border: `1px solid ${C.navy}`, background: '#fff',
                color: C.navy, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: F.body,
              }}>{n.ir.texto} →</button>
            )}
          </article>
        ))}
      </div>
      <div style={{ padding: '12px 22px 18px', display: 'flex', justifyContent: 'flex-end', borderTop: `1px solid ${C.rule}`, flexShrink: 0 }}>
        <button onClick={onCerrar} className="btn-press" style={{
          padding: '10px 20px', borderRadius: 8, border: 'none', background: C.navy, color: '#fff',
          fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: F.body,
        }}>Entendido</button>
      </div>
    </ModalShell>
  )
}
