// ═══════════════════════════════════════════════════════════════════════
// UCASAL — Cómo Vamos · API + utilidades
// Pegá TODO este archivo en Apps Script y hacé Deploy como Web App
// ═══════════════════════════════════════════════════════════════════════

var SS = SpreadsheetApp.getActiveSpreadsheet();

// ── Autenticación ──────────────────────────────────────────────────────────
// Los secretos viven en PropertiesService (fuera del código fuente, no se
// sube a GitHub) en vez de hardcodeados — el repo es público.
var AUTH_PASSWORD_SALT = PropertiesService.getScriptProperties().getProperty('AUTH_PASSWORD_SALT');
var AUTH_PASSWORD_HASH = PropertiesService.getScriptProperties().getProperty('AUTH_PASSWORD_HASH');
var AUTH_SECRET = PropertiesService.getScriptProperties().getProperty('AUTH_SECRET');
var SESSION_HOURS = 4; // sesión común (sin "recordar")
// "Recordar este dispositivo": la contraseña se pide una vez por compu/celu y
// la sesión dura un año. Para cerrar TODAS las sesiones (p. ej. si se pierde
// un celu): menú "Cómo vamos → Cerrar todas las sesiones" de la planilla.
var SESSION_HOURS_RECORDAR = 24 * 365;

function sha256(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return raw.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

// Token: base64(expiry.gen) + '.' + HMAC-SHA256(expiry.gen, AUTH_SECRET).
// "gen" es TOKEN_GEN (Propiedades del script): al cambiar la contraseña o usar
// "Cerrar todas las sesiones" desde el menú de la planilla se incrementa y
// todos los tokens emitidos antes dejan de valer.
function hex_(bytes) {
  return bytes.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}
function tokenGen_() {
  return PropertiesService.getScriptProperties().getProperty('TOKEN_GEN') || '1';
}
function firmar_(texto) {
  return hex_(Utilities.computeHmacSha256Signature(texto, AUTH_SECRET, Utilities.Charset.UTF_8));
}
function generarToken(horas) {
  var expiry = Date.now() + (horas || SESSION_HOURS) * 60 * 60 * 1000;
  var carga = String(expiry) + '.' + tokenGen_();
  return Utilities.base64EncodeWebSafe(carga) + '.' + firmar_(carga);
}

// Valida que el token no esté vencido, manipulado ni revocado
function validarToken(token) {
  // Sin secreto configurado cualquiera podría armar un token válido
  if (!AUTH_SECRET) return false;
  if (!token || typeof token !== 'string' || token.length > 400) return false;
  var partes = token.split('.');
  if (partes.length !== 2) return false;
  var carga;
  try { carga = Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString(); }
  catch(e) { return false; }
  var c = carga.split('.');
  if (c.length !== 2) return false;
  if (firmar_(carga) !== partes[1]) return false; // token manipulado
  if (c[1] !== tokenGen_()) return false;         // sesión revocada
  var expiry = Number(c[0]);
  if (isNaN(expiry) || Date.now() > expiry) return false; // vencido
  return true;
}

// Tope de 10 intentos fallidos cada 15 minutos (se cuentan en CacheService);
// un login correcto borra la cuenta.
var LOGIN_MAX_FALLOS = 10;
var LOGIN_VENTANA_SEG = 900;

function login(password, recordar) {
  if (!password) throw new Error('Falta la contraseña');
  // El lock hace que el contador de fallos no se pueda saltear mandando
  // muchos intentos en paralelo.
  var lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  var cache = CacheService.getScriptCache();
  var fallo = false;
  try {
    var fallos = Number(cache.get('login_fallos')) || 0;
    if (fallos >= LOGIN_MAX_FALLOS) throw new Error('Demasiados intentos. Probá de nuevo en 15 minutos.');
    var hash = sha256(String(password) + AUTH_PASSWORD_SALT);
    if (hash !== AUTH_PASSWORD_HASH) {
      cache.put('login_fallos', String(fallos + 1), LOGIN_VENTANA_SEG);
      fallo = true;
    } else {
      cache.remove('login_fallos');
    }
  } finally {
    lock.releaseLock();
  }
  if (fallo) {
    Utilities.sleep(800); // frena la fuerza bruta (fuera del lock)
    throw new Error('Contraseña incorrecta');
  }
  var horas = recordar ? SESSION_HOURS_RECORDAR : SESSION_HOURS;
  return { token: generarToken(horas), expiraEnHoras: horas };
}

// Apps Script no soporta addHeader — se usa JSONP para GET, texto plano para POST
function ok(data) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, data: data }))
    .setMimeType(ContentService.MimeType.JSON);
}

function err(msg) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: false, error: msg }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ════════════════════════════════════════════════════════════════════════
// doGet — Router de lectura
// Parámetros: ?action=...
//   campanas            → todas las campañas
//   sedes               → todas las sedes con email y saludo
//   objetivos&campana=C2 → objetivos filtrados por campaña
//   historial&campana=C2 → historial filtrado (todas las fechas)
//   semana_actual&campana=C2 → solo la semana más reciente
//   semanas&campana=C2  → lista de fechas disponibles
//   bitacora&desde=AAAA-MM-DD&hasta=AAAA-MM-DD → anotaciones de Cele en ese rango
// ════════════════════════════════════════════════════════════════════════
// Lecturas: las usa doPost (el front actual, nada viaja en la URL) y doGet
// (compatibilidad). Devuelve null si la acción no es de lectura.
function leer_(action, p) {
  var campana = p.campana || null;
  if (action === 'campanas')      return okData(getCampanas());
  if (action === 'sedes')         return okData(getSedes());
  if (action === 'sedes_todas')   return okData(getSedesTodas());
  if (action === 'objetivos')     return okData(getObjetivos(campana));
  if (action === 'historial')     return okData(getHistorial(campana));
  if (action === 'semana_actual') return okData(getSemanaActual(campana));
  if (action === 'semanas')       return okData(getSemanas(campana));
  if (action === 'log_envios')    return okData(getLogEnvios(Number(p.limite) || 200));
  if (action === 'config')        return okData(getConfig());
  if (action === 'ultimo_deshacer') return okData(getUltimoDeshacer());
  if (action === 'backup')        return okData(getBackup());
  if (action === 'notas_sede')    return okData(getNotasSede(p.cod_sede));
  if (action === 'bitacora')      return okData(getBitacora(p.desde, p.hasta));
  if (action === 'informe_estado') return okData(getInformeEstado(p.campana, p.lunes));
  return null;
}

// El nombre de la función JSONP se valida: sin esto, ?callback=<código> haría
// que la respuesta ejecute JavaScript arbitrario.
function callbackValido_(cb) {
  return cb && /^[A-Za-z_$][\w$]{0,80}$/.test(cb) ? cb : null;
}

function doGet(e) {
  var callback = null;
  try {
    var p = (e && e.parameter) || {};
    callback = callbackValido_(p.callback);
    var result;
    // El login ya no va por GET: la contraseña quedaba en la URL (historial,
    // logs). El front lo hace por POST.
    if (!validarToken(p.token)) result = { ok: false, error: 'AUTH_REQUIRED' };
    else result = leer_(p.action, p) || { ok: false, error: 'action no reconocida' };
    return responder_(result, callback);
  } catch(ex) {
    return responder_({ ok: false, error: ex.message }, callback);
  }
}

function responder_(result, callback) {
  var json = JSON.stringify(result);
  if (callback) {
    return ContentService
      .createTextOutput(callback + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function okData(data) { return { ok: true, data: data }; }

// ════════════════════════════════════════════════════════════════════════
// doPost — Router de escritura
// Body JSON: { action, ...params }
//   agregar_semana   → agrega una semana nueva al historial
//     { campana_id, campana_nombre, fecha, sedes: [{cod, sede, total}] }
//   eliminar_corte   → borra del historial las filas de una fecha exacta
//     (uso puntual para corregir cortes cargados con fecha corrupta)
//     { fecha, campana_nombre }
//   cerrar_campana   → cierra la campaña activa y/o abre la siguiente
//     { campana_id?, nueva?: { nombre, fin, objetivos: [{cod_sede, objetivo}] } }
//   deshacer         → revierte la última operación registrada en 'deshacer'
//     { id }  (el id que devolvió ultimo_deshacer, para no deshacer otra cosa)
//   set_objetivo     → crea o actualiza el objetivo de una sede en una campaña
//     { campana_id, cod_sede, objetivo }
//   restaurar_backup → reemplaza campanas/objetivos/historial por los de un backup
//     { hojas: { campanas: [[header...], [fila...]], objetivos: [...], historial: [...] } }
//   enviar_email     → mismo envío que por GET (con las mismas validaciones)
//     { to, subject, html, sede, cod, fecha, campana, idempotente?, reenvio? }
//   resumen_cele     → resumen de una tanda a Cele, como por GET
//     { campana, fecha, items: [{ sede, email, estado }] }
//   marcar_por_fuera → registra que el mail de una sede salió por fuera de la
//     app (lo mandó Cele a mano): cuenta como enviado para ese corte
//     { cod, campana, fecha }   (fecha = la del corte)
//   desmarcar_por_fuera → saca esa marca (las filas 'por fuera' de ese corte)
//     { cod, campana, fecha }
//   redactar_informe → Claude pule el texto de las anotaciones de la bitácora
//     { items: [{ id, tipo, sede, motivo, resultado, acciones }] }
// ════════════════════════════════════════════════════════════════════════
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var action = body.action;

    // Login: única acción sin token. Va por POST para que la contraseña no
    // quede en ninguna URL.
    if (action === 'login') return ok(login(body.password, body.recordar === '1' || body.recordar === true));

    if (!validarToken(body.token)) return err('AUTH_REQUIRED');

    var lectura = leer_(action, body);
    if (lectura) return ok(lectura.data);

    // Todo texto que termina en la planilla pasa por acá: un valor que empieza
    // con = + - @ se guardaría como fórmula (inyección de fórmulas).
    if (action !== 'redactar_informe' && action !== 'interpretar_notas') body = sanearEntrada_(body);

    // Las acciones administrativas (cambiar contraseña, secretos, chequeos de
    // Make, borrar cortes) ya no se exponen por la web: se corren desde el
    // editor de Apps Script o el menú "Cómo vamos" de la planilla. Así un token
    // robado no alcanza para cambiar la contraseña ni tocar secretos.
    if (action === 'agregar_semana') return ok(agregarSemana(body));
    if (action === 'agregar_sede') return ok(agregarSede(body));
    if (action === 'editar_sede') return ok(editarSede(body));
    if (action === 'set_sede_activa') return ok(setSedeActiva(body));
    if (action === 'set_config') return ok(setConfig(body));
    if (action === 'confirmar_envio_lote') return ok(confirmarEnvioLote(body));
    if (action === 'agregar_nota') return ok(agregarNotaSede(body));
    if (action === 'cerrar_campana') return ok(cerrarCampana(body));
    if (action === 'deshacer') return ok(deshacerUltimo(body));
    if (action === 'restaurar_backup') return ok(restaurarBackup(body));
    if (action === 'set_objetivo') return ok(setObjetivo(body));
    if (action === 'redactar_informe') return ok(redactarInforme(body));
    if (action === 'interpretar_notas') return ok(interpretarNotas(body));
    if (action === 'agregar_bitacora') return ok(agregarBitacora(body));
    if (action === 'cerrar_informe') return ok(cerrarInforme(body));
    if (action === 'reabrir_informe') return ok(reabrirInforme(body));
    // Envío por POST (el front nuevo): el HTML del mail ya no viaja en la URL.
    // Las mismas acciones siguen por GET para el front viejo.
    if (action === 'enviar_email') {
      if (!destinatarioPermitido(body.to, body.cod)) return err('Ese destinatario no está cargado en esa sede: ' + body.to);
      var problemaMail = validarMailSede_(body);
      if (problemaMail) return err(problemaMail);
      return ok(enviarEmailMake({
        to:      body.to,
        subject: body.subject,
        html:    body.html,
        sede:    body.sede,
        cod:     body.cod,
        fecha:   body.fecha,
        campana: body.campana,
        idempotente: body.idempotente,
        reenvio:     body.reenvio,
      }));
    }
    if (action === 'marcar_por_fuera') return ok(marcarPorFuera(body));
    if (action === 'desmarcar_por_fuera') return ok(desmarcarPorFuera(body));
    if (action === 'resumen_cele') {
      var items = typeof body.items === 'string' ? JSON.parse(body.items || '[]') : (body.items || []);
      return ok(enviarResumenCele({ campana: body.campana, fecha: body.fecha, items: items }));
    }

    return err('action no reconocida: ' + action);
  } catch(ex) {
    return err(ex.message);
  }
}

function sanearEntrada_(v, clave) {
  if (clave === 'token') return v;
  if (typeof v === 'string') return /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? "'" + v : v;
  if (Array.isArray(v)) return v.map(function(x) { return sanearEntrada_(x); });
  if (v && typeof v === 'object') {
    var r = {};
    Object.keys(v).forEach(function(k) { r[k] = sanearEntrada_(v[k], k); });
    return r;
  }
  return v;
}

// Corrige filas de log_envios marcadas 'enviado' que en realidad fallaron
// (ej: escenario de Make caído silenciosamente) — las pasa a 'error' para
// que la app las vuelva a mostrar como pendientes de envío.
function corregirLogEnvios(body) {
  var fecha = body.fecha;
  var campanaNombre = body.campana_nombre || null;
  if (!fecha) throw new Error('Falta fecha');

  var h = getLogSheet();
  var allRows = h.getDataRange().getValues();
  var corregidas = 0;
  for (var i = 1; i < allRows.length; i++) {
    var rowFecha = allRows[i][0];
    if (rowFecha instanceof Date) {
      rowFecha = Utilities.formatDate(rowFecha, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }
    rowFecha = String(rowFecha);
    var rowCampana = String(allRows[i][2] || '');
    var rowEstado = String(allRows[i][6] || '');
    if (rowFecha === fecha && rowEstado === 'enviado' && (!campanaNombre || rowCampana.indexOf(campanaNombre) >= 0)) {
      h.getRange(i + 1, 7).setValue('error');
      corregidas++;
    }
  }
  if (corregidas) SpreadsheetApp.flush();
  return { corregidas: corregidas };
}

// ── Chequeo real del escenario de Make vía su API ───────────────────────────
// El webhook solo confirma que Make RECIBIÓ el pedido (ver incidente del
// escenario desactivado) — esto consulta el historial de ejecuciones real
// de la API de Make para saber si el último envío falló de verdad, y avisa
// por mail directo desde Google (MailApp, no Make) para que la alerta llegue
// incluso si el propio Make está caído.
function chequearEstadoMake() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('MAKE_API_TOKEN');
  var scenarioId = props.getProperty('MAKE_SCENARIO_ID');
  var zone = props.getProperty('MAKE_ZONE') || 'us2';
  var alertaEmail = props.getProperty('ALERTA_EMAIL');
  if (!token || !scenarioId) throw new Error('Falta configurar MAKE_API_TOKEN o MAKE_SCENARIO_ID');

  var headers = { Authorization: 'Token ' + token };
  var base = 'https://' + zone + '.make.com/api/v2/scenarios/' + scenarioId;

  // 1) ¿Está activo el escenario? — esto es exactamente lo que pasó ayer:
  // Make lo desactivó solo y el webhook seguía devolviendo 200 igual.
  var respEscenario = UrlFetchApp.fetch(base, { method: 'get', headers: headers, muteHttpExceptions: true });
  if (respEscenario.getResponseCode() < 200 || respEscenario.getResponseCode() >= 300) {
    return { ok: false, error: 'API de Make (escenario) respondió ' + respEscenario.getResponseCode(), detalle: respEscenario.getContentText() };
  }
  var escenario = JSON.parse(respEscenario.getContentText()).scenario;
  var desactivado = escenario && (escenario.isActive === false || escenario.isPaused === true);

  // 2) ¿La última ejecución registrada terminó en error?
  var respLogs = UrlFetchApp.fetch(base + '/logs?pg[limit]=1&pg[sortDir]=desc', { method: 'get', headers: headers, muteHttpExceptions: true });
  var ultimo = null;
  if (respLogs.getResponseCode() >= 200 && respLogs.getResponseCode() < 300) {
    var dataLogs = JSON.parse(respLogs.getContentText());
    ultimo = dataLogs.scenarioLogs && dataLogs.scenarioLogs[0];
  }
  // status: 0/1 = éxito (con o sin warning), 2 = error — confirmado con un
  // envío real exitoso que devolvió status:1.
  var ultimoFallo = !!(ultimo && (ultimo.status === 2 || ultimo.status === 'error'));

  var fallo = desactivado || ultimoFallo;

  if (fallo && alertaEmail) {
    var motivo = desactivado ? 'El escenario está desactivado o pausado en Make.' : 'La última ejecución registrada en Make terminó con error.';
    MailApp.sendEmail({
      to: alertaEmail,
      subject: '⚠️ Alerta: el escenario de Make de Cómo Vamos no está enviando',
      htmlBody: '<p>' + motivo + '</p>' +
        '<p>Revisá el escenario directamente en Make.com — esta alerta se manda desde Google, no desde Make, para que llegue igual si Make está caído.</p>' +
        '<pre>escenario.isActive: ' + (escenario && escenario.isActive) + '\nescenario.isPaused: ' + (escenario && escenario.isPaused) + '</pre>' +
        (ultimo ? '<pre>' + JSON.stringify(ultimo, null, 2) + '</pre>' : ''),
    });
  }

  return { ok: true, fallo: fallo, desactivado: !!desactivado, ultimoFallo: ultimoFallo, ultimoLog: ultimo };
}

// Chequeo exploratorio: trae el detalle del escenario (no los logs) para ver
// el campo real que indica si está activo/desactivado — se usa una vez para
// confirmar el nombre exacto del campo antes de dejarlo en el chequeo diario.
function chequearEscenarioActivoMake() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('MAKE_API_TOKEN');
  var scenarioId = props.getProperty('MAKE_SCENARIO_ID');
  var zone = props.getProperty('MAKE_ZONE') || 'us2';
  if (!token || !scenarioId) throw new Error('Falta configurar MAKE_API_TOKEN o MAKE_SCENARIO_ID');

  var url = 'https://' + zone + '.make.com/api/v2/scenarios/' + scenarioId;
  var response = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Token ' + token },
    muteHttpExceptions: true,
  });
  var status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    return { ok: false, error: 'API de Make respondió ' + status, detalle: response.getContentText() };
  }
  return { ok: true, data: JSON.parse(response.getContentText()) };
}

// Wrapper sin argumentos — los triggers de Apps Script llaman a la función
// por nombre, sin parámetros. Si el chequeo mismo falla (token vencido, API de
// Make caída, config incompleta), antes se tragaba el error y la alarma quedaba
// muda sin que nadie se enterara: ahora avisa por mail a ALERTA_EMAIL.
function chequearEstadoMakeTrigger() {
  var motivo = null;
  try {
    var r = chequearEstadoMake();
    if (!r || r.ok === false) motivo = (r && r.error) ? r.error + (r.detalle ? '\n\n' + r.detalle : '') : 'El chequeo no devolvió resultado';
  } catch (ex) {
    motivo = ex.message;
  }
  if (!motivo) return;
  var alertaEmail = PropertiesService.getScriptProperties().getProperty('ALERTA_EMAIL');
  if (!alertaEmail) return;
  MailApp.sendEmail({
    to: alertaEmail,
    subject: 'Cómo Vamos: no se pudo chequear el escenario de Make',
    body: 'El chequeo diario del escenario de Make no se pudo hacer, así que hoy no se sabe si los mails a las sedes están saliendo.\n\n' +
      'Motivo: ' + motivo + '\n\n' +
      'Revisá MAKE_API_TOKEN, MAKE_SCENARIO_ID y MAKE_ZONE, o corré chequear_make a mano para ver el detalle.',
  });
}

// Instala (o reinstala, sin duplicar) un chequeo diario del estado real del
// escenario de Make. Se corre una sola vez desde una sesión ya autenticada.
function instalarChequeoMakeDiario() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'chequearEstadoMakeTrigger') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('chequearEstadoMakeTrigger').timeBased().everyDays(1).atHour(18).create();
  return { ok: true };
}

// Borra del historial todas las filas que matcheen exactamente una fecha
// (y opcionalmente una campaña). Uso puntual para limpiar cortes cargados
// con una fecha corrupta antes de volver a insertarlos bien.
function eliminarCorte(body) {
  var fecha = body.fecha;
  var campanaNombre = body.campana_nombre || null;
  if (!fecha) throw new Error('Falta fecha');

  var hHist = SS.getSheetByName('historial');
  var allRows = hHist.getDataRange().getValues();
  var rowsToDelete = [];
  for (var i = allRows.length - 1; i >= 1; i--) {
    var rowFecha = allRows[i][0];
    if (rowFecha instanceof Date) {
      rowFecha = Utilities.formatDate(rowFecha, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }
    rowFecha = String(rowFecha);
    var rowCampana = String(allRows[i][3] || '');
    if (rowFecha === fecha && (!campanaNombre || rowCampana.indexOf(campanaNombre) >= 0)) {
      rowsToDelete.push(i + 1);
    }
  }
  rowsToDelete.forEach(function(rowNum) { hHist.deleteRow(rowNum); });
  if (rowsToDelete.length) SpreadsheetApp.flush();
  return { eliminadas: rowsToDelete.length, fecha: fecha };
}

// ════════════════════════════════════════════════════════════════════════
// ENVÍO DE EMAIL VIA MAKE (llamado desde el browser via JSONP)
// ════════════════════════════════════════════════════════════════════════
var MAKE_WEBHOOK = PropertiesService.getScriptProperties().getProperty('MAKE_WEBHOOK');

// Clave compartida con Make: el escenario solo manda el mail si el pedido trae
// esta clave (filtro en Make). Si alguien consigue la URL del webhook, sin la
// clave no puede mandar mails a nombre de Cele. Se genera sola la primera vez;
// se ve desde el menú "Cómo vamos → Ver clave de Make" de la planilla.
function claveMake_() {
  var props = PropertiesService.getScriptProperties();
  var c = props.getProperty('MAKE_CLAVE');
  if (!c) { c = Utilities.getUuid().replace(/-/g, ''); props.setProperty('MAKE_CLAVE', c); }
  return c;
}

// params.fecha es la fecha del CORTE (queda en log_envios como fecha_corte).
// Con idempotente=1 (lo manda el front nuevo), si ese mail ya figura enviado
// para la misma sede, campaña, corte y dirección, no se vuelve a mandar y se
// devuelve { duplicado: true }; un reenvío explícito (reenvio=1) sale igual.
// Sin idempotente (front viejo) el comportamiento es el de siempre.
function enviarEmailMake(params) {
  // Un envío por vez: si llegan dos pedidos iguales juntos (dos pestañas, un
  // reintento), el segundo ya ve registrado al primero.
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (String(params.idempotente) === '1' && String(params.reenvio) !== '1' && yaSalioEsteMail(params)) {
      return { status: 200, duplicado: true };
    }
    var status = 0;
    try {
      var options = {
        method: 'post',
        headers: { 'Content-Type': 'application/json' },
        payload: JSON.stringify({
          to:      String(params.to || ''),
          subject: String(params.subject || ''),
          html:    String(params.html || ''),
          sede:    String(params.sede || ''),
          cod:     String(params.cod || ''),
          fecha:   String(params.fecha || ''),
          tipo:    'email',
          clave:   claveMake_()
        }),
        muteHttpExceptions: true
      };
      var response = UrlFetchApp.fetch(MAKE_WEBHOOK, options);
      status = response.getResponseCode();
    } catch(exFetch) {
      registrarEnvio({
        sede: params.sede, cod: params.cod, email: params.to,
        campana: (params.campana || '') + ' [ERROR FETCH: ' + exFetch.message + ']',
        fecha_corte: params.fecha,
        ok: false,
      });
      throw exFetch;
    }

    registrarEnvio({
      sede: params.sede,
      cod: params.cod,
      email: params.to,
      campana: params.campana || '',
      fecha_corte: params.fecha,
      ok: status >= 200 && status < 300,
    });

    return { status: status };
  } finally {
    lock.releaseLock();
  }
}

// Solo se manda a Cele o a una dirección cargada en ESA sede (si el pedido
// trae el código; el front viejo no lo manda y vale cualquier sede): con un
// token robado no se puede usar la cuenta para mandar a cualquiera.
function destinatarioPermitido(to, cod) {
  var t = String(to || '').trim().toLowerCase();
  if (!t) return false;
  if (t === EMAIL_CELE.toLowerCase()) return true;
  var c = cod !== undefined && cod !== null && String(cod) !== '' ? normCodigo(cod) : null;
  return getSedesTodas().some(function(s) {
    if (c !== null && normCodigo(s.cod_sede) !== c) return false;
    return String(s.email || '').split(/[,;\s]+/).some(function(a) { return a.trim().toLowerCase() === t; });
  });
}

// Límites del envío a sedes (dic 2026). Aunque alguien consiga un token, no
// puede usar la cuenta de Cele para mandar en masa ni cualquier contenido:
//  - asunto del "Cómo vamos" y HTML de tamaño razonable, sin scripts ni forms
//  - tope de mails por día (propiedad MAX_ENVIOS_DIA, 150 por defecto: 37
//    sedes con 2 o 3 direcciones y algún reenvío)
//  - tope de 3 envíos del mismo corte a la misma dirección
function validarMailSede_(body) {
  var asunto = String(body.subject || '');
  var html = String(body.html || '');
  if (!/c[oó]mo vamos/i.test(asunto)) return 'El asunto tiene que ser el del Cómo vamos';
  if (html.length > 100000) return 'El mail es demasiado largo';
  if (/<\s*(script|iframe|form|object|embed)\b|javascript:/i.test(html)) return 'El mail tiene contenido no permitido';

  var tz = Session.getScriptTimeZone();
  var hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var tope = Number(PropertiesService.getScriptProperties().getProperty('MAX_ENVIOS_DIA')) || 150;
  var rows = getLogSheet().getDataRange().getValues();
  var hdr = rows[0].map(String);
  var iEmail = hdr.indexOf('email'), iEstado = hdr.indexOf('estado'), iCorte = hdr.indexOf('fecha_corte'), iVia = hdr.indexOf('via');
  var to = String(body.to || '').trim().toLowerCase();
  var corte = String(body.fecha || '').slice(0, 10);
  var hoyN = 0, mismo = 0;
  for (var i = rows.length - 1; i >= 1; i--) {
    var r = rows[i];
    var f = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]).slice(0, 10);
    if (String(r[iEstado]) !== 'enviado' || (iVia !== -1 && r[iVia])) continue;
    var dir = String(r[iEmail] || '').trim().toLowerCase();
    if (dir === EMAIL_CELE.toLowerCase()) continue;
    if (f === hoy) hoyN++;
    if (iCorte !== -1 && corte && dir === to) {
      var fc = r[iCorte] instanceof Date ? Utilities.formatDate(r[iCorte], tz, 'yyyy-MM-dd') : String(r[iCorte] || '').slice(0, 10);
      if (fc === corte) mismo++;
    }
  }
  if (hoyN >= tope) return 'Se llegó al tope de ' + tope + ' mails por día. Si hace falta mandar más, Martín puede subirlo (propiedad MAX_ENVIOS_DIA).';
  if (mismo >= 3) return 'Ese corte ya salió 3 veces a ' + to + '. No se manda de nuevo.';
  return null;
}

// ¿Ya figura en log_envios como 'enviado' este mismo mail? Misma sede, misma
// campaña (columna campana exacta), mismo corte (fecha_corte) y misma
// dirección (en minúscula y sin espacios). Las filas viejas, sin fecha_corte,
// no cuentan: para esas sigue valiendo el cotejo del front.
function yaSalioEsteMail(params) {
  var rows = getLogSheet().getDataRange().getValues();
  if (rows.length <= 1) return false;
  var hdr = rows[0].map(String);
  var iCod = hdr.indexOf('cod_sede'), iCamp = hdr.indexOf('campana'), iEmail = hdr.indexOf('email');
  var iEstado = hdr.indexOf('estado'), iCorte = hdr.indexOf('fecha_corte');
  if (iCod === -1 || iCamp === -1 || iEmail === -1 || iEstado === -1 || iCorte === -1) return false;
  var corte = String(params.fecha || '').slice(0, 10);
  if (!corte) return false;
  var cod = normCodigo(params.cod), camp = String(params.campana || ''), to = String(params.to || '').trim().toLowerCase();
  var tz = Session.getScriptTimeZone();
  for (var i = rows.length - 1; i >= 1; i--) {
    var r = rows[i];
    if (String(r[iEstado]) !== 'enviado') continue;
    var fc = r[iCorte] instanceof Date ? Utilities.formatDate(r[iCorte], tz, 'yyyy-MM-dd') : String(r[iCorte] || '').slice(0, 10);
    if (fc === corte && normCodigo(r[iCod]) === cod && String(r[iCamp]) === camp &&
        String(r[iEmail]).trim().toLowerCase() === to) return true;
  }
  return false;
}

// Código de sede comparable: Sheets guarda "060" como 60
function normCodigo(v) {
  var s = String(v === null || v === undefined ? '' : v).trim().replace(/\.0+$/, '');
  return /^\d+$/.test(s) ? String(Number(s)) : s;
}

// ── Resumen ejecutivo a Cele tras cada tanda de envío ────────────────────
// Reactivado (24/07/2026): se envía por el mismo webhook de Make que ya
// usa enviarEmailMake para las sedes (no se usa MailApp.sendEmail porque
// siempre manda desde la cuenta dueña del Apps Script, no desde
// mcrossi@ucasal.edu.ar).
var EMAIL_CELE = 'mcrossi@ucasal.edu.ar';

function fmtFechaDDMMAAAA(iso) {
  var p = String(iso || '').slice(0, 10).split('-');
  if (p.length !== 3) return String(iso || '');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function escH_(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function enviarResumenCele(payload) {
  var items    = payload.items || [];
  var fecha    = payload.fecha || '';
  var campana  = payload.campana || '';
  var ok       = items.filter(function(it) { return it.estado === 'enviado'; }).length;
  var conError = items.length - ok;

  var filas = items.map(function(it) {
    var color = it.estado === 'enviado' ? '#059669' : '#e11d48';
    var texto = it.estado === 'enviado' ? '✓ Enviado' : '✗ Error';
    return '<tr><td style="padding:6px 10px;border:1px solid #e5e7eb">' + escH_(it.sede) + '</td>' +
      '<td style="padding:6px 10px;border:1px solid #e5e7eb">' + escH_(it.email) + '</td>' +
      '<td style="padding:6px 10px;border:1px solid #e5e7eb;color:' + color + ';font-weight:700">' + texto + '</td></tr>';
  }).join('');

  var html = '<p>Resumen del envío — <strong>' + escH_(campana) + '</strong> al ' + fmtFechaDDMMAAAA(fecha) + '</p>' +
    '<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px">' +
    '<tr style="background:#1a1a2e;color:#fff"><th style="padding:7px 10px;text-align:left;font-size:11px">SEDE</th>' +
    '<th style="padding:7px 10px;text-align:left;font-size:11px">EMAIL</th>' +
    '<th style="padding:7px 10px;text-align:left;font-size:11px">ESTADO</th></tr>' +
    filas + '</table>' +
    '<p>' + ok + ' enviados' + (conError > 0 ? ', ' + conError + ' con error' : '') + '.</p>';

  var status = 0;
  try {
    var response = UrlFetchApp.fetch(MAKE_WEBHOOK, {
      method: 'post',
      headers: { 'Content-Type': 'application/json' },
      payload: JSON.stringify({
        to:      EMAIL_CELE,
        subject: 'Resumen de envío — Cómo vamos — ' + campana + ' — ' + fmtFechaDDMMAAAA(fecha),
        html:    html,
        sede:    '',
        cod:     '',
        fecha:   fecha,
        tipo:    'email',
        clave:   claveMake_()
      }),
      muteHttpExceptions: true
    });
    status = response.getResponseCode();
  } catch (exFetch) {
    registrarEnvio({ sede: '[RESUMEN]', cod: '', email: EMAIL_CELE, campana: campana + ' [ERROR FETCH: ' + exFetch.message + ']', ok: false });
    return { enviado: false, error: exFetch.message };
  }

  var enviado = status >= 200 && status < 300;
  registrarEnvio({ sede: '[RESUMEN]', cod: '', email: EMAIL_CELE, campana: campana, ok: enviado });
  return { enviado: enviado, status: status };
}

// ── Configuración editable (plantilla de email, etc.) ───────────────────────
var DEFAULT_EMAIL_TEMPLATE = '<p>{{saludo}}:</p>\n' +
  '<p style="margin-top:6px">Enviamos el resultado del <strong>cómo vamos</strong> al {{fecha}}</p>\n' +
  '{{tabla}}\n' +
  '<p style="margin-top:8px">Quedamos a disposición para cualquier consulta o duda que puedas tener.</p>\n' +
  '<p style="margin-top:10px">Feliz fin de semana.<br>Saludos!</p>';

function getConfigSheet() {
  var h = SS.getSheetByName('config');
  if (!h) {
    h = SS.insertSheet('config');
    h.getRange(1, 1, 1, 2).setValues([['clave', 'valor']]);
    h.getRange(1, 1, 1, 2).setBackground('#1B2A6B').setFontColor('#ffffff').setFontWeight('bold');
    h.appendRow(['EMAIL_TEMPLATE', DEFAULT_EMAIL_TEMPLATE]);
    h.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return h;
}

function getConfig() {
  var h = getConfigSheet();
  var rows = h.getDataRange().getValues();
  var out = {};
  for (var i = 1; i < rows.length; i++) {
    out[rows[i][0]] = rows[i][1];
  }
  if (!out.EMAIL_TEMPLATE) out.EMAIL_TEMPLATE = DEFAULT_EMAIL_TEMPLATE;
  return out;
}

function setConfig(body) {
  if (!body.claves) throw new Error('Falta claves');
  var h = getConfigSheet();
  var rows = h.getDataRange().getValues();
  Object.keys(body.claves).forEach(function(clave) {
    var found = false;
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] === clave) {
        h.getRange(i + 1, 2).setValue(body.claves[clave]);
        found = true;
        break;
      }
    }
    if (!found) h.appendRow([clave, body.claves[clave]]);
  });
  SpreadsheetApp.flush();
  return { ok: true };
}

// ── Notas por sede (mini-CRM de seguimiento) ────────────────────────────────
function getNotasSheet() {
  var h = SS.getSheetByName('notas_sede');
  if (!h) {
    h = SS.insertSheet('notas_sede');
    h.getRange(1, 1, 1, 3).setValues([['fecha', 'cod_sede', 'nota']]);
    h.getRange(1, 1, 1, 3).setBackground('#1B2A6B').setFontColor('#ffffff').setFontWeight('bold');
    h.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return h;
}

function getNotasSede(cod_sede) {
  var h = getNotasSheet();
  var rows = h.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var keys = rows[0];
  var data = rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  if (cod_sede) data = data.filter(function(r) { return String(r.cod_sede) === String(cod_sede); });
  data.reverse();
  return data;
}

function agregarNotaSede(body) {
  if (!body.cod_sede || !body.nota) throw new Error('Falta cod_sede o nota');
  var h = getNotasSheet();
  var fecha = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  // Como texto: si no, Sheets lo convierte en fecha y se pierde la hora
  h.appendRow(["'" + fecha, body.cod_sede, body.nota]);
  SpreadsheetApp.flush();
  return { ok: true };
}

function getLogSheet() {
  var h = SS.getSheetByName('log_envios');
  if (!h) {
    h = SS.insertSheet('log_envios');
    h.getRange(1,1,1,7).setValues([['fecha','hora','campana','sede','cod_sede','email','estado']]);
    h.getRange(1,1,1,7).setBackground('#1B2A6B').setFontColor('#ffffff').setFontWeight('bold');
    h.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return h;
}

// El webhook de Make devuelve 200 apenas RECIBE el pedido, no cuando termina
// de mandar el mail de verdad (ver incidente del escenario desactivado) —
// no hay forma de confirmar la entrega real solo con código. Esto agrega una
// marca manual: Cele confirma a mano una tanda cuando de verdad la vio llegar.
function getLogSheetConConfirmado() {
  var h = getLogSheet();
  var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
  var idx = headers.indexOf('confirmado');
  if (idx === -1) {
    var nuevaCol = headers.length + 1;
    h.getRange(1, nuevaCol).setValue('confirmado');
    idx = nuevaCol - 1;
  }
  return { sheet: h, idxConfirmado: idx };
}

function confirmarEnvioLote(body) {
  if (!body.fecha || !body.hora) throw new Error('Falta fecha u hora');
  var info = getLogSheetConConfirmado();
  var h = info.sheet;
  var allRows = h.getDataRange().getValues();
  var count = 0;
  for (var i = 1; i < allRows.length; i++) {
    var rowFecha = allRows[i][0];
    if (rowFecha instanceof Date) rowFecha = Utilities.formatDate(rowFecha, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    rowFecha = String(rowFecha);
    var rowHora = allRows[i][1];
    if (rowHora instanceof Date) rowHora = Utilities.formatDate(rowHora, Session.getScriptTimeZone(), 'HH:mm:ss');
    rowHora = String(rowHora);
    if (rowFecha === body.fecha && rowHora.slice(0, 5) === String(body.hora).slice(0, 5)) {
      h.getRange(i + 1, info.idxConfirmado + 1).setValue('TRUE');
      count++;
    }
  }
  if (count) SpreadsheetApp.flush();
  return { confirmadas: count };
}

function registrarEnvio(p) {
  var h = getLogSheet();
  var now = new Date();
  var fecha = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var hora  = Utilities.formatDate(now, Session.getScriptTimeZone(), 'HH:mm:ss');
  var fila = [fecha, hora, p.campana, p.sede, p.cod, p.email, p.ok ? 'enviado' : 'error'];
  // fecha_corte: de qué corte es el mail ('fecha' es el día de ENVÍO). Va como
  // texto ("'"): si no, Sheets lo convierte en fecha. Las filas viejas quedan
  // con la columna vacía.
  var iCorte = asegurarColumna(h, 'fecha_corte');
  while (fila.length <= iCorte) fila.push('');
  fila[iCorte] = p.fecha_corte ? "'" + String(p.fecha_corte).slice(0, 10) : '';
  // via: 'por fuera' cuando el mail no salió por la app (ver marcarPorFuera).
  // La columna se crea recién la primera vez que hace falta.
  if (p.via) {
    var iVia = asegurarColumna(h, 'via');
    while (fila.length <= iVia) fila.push('');
    fila[iVia] = p.via;
  }
  h.appendRow(fila);
  SpreadsheetApp.flush();
}

// ── Mail enviado por fuera de la app ─────────────────────────────────────
// Cuando Cele le manda el corte a una sede a mano (por ejemplo Pilar, el
// 06/11), la app la seguía mostrando pendiente y ofrecía "Enviar el mail que
// falta", con riesgo de que le llegara dos veces. Esto deja una fila
// 'enviado' por cada dirección de la sede, con via = 'por fuera' y sin pasar
// por Make: el front la cuenta como enviada y el envío automático no la repite
// (yaSalioEsteMail). Las direcciones salen de la hoja sedes, no del pedido.
var VIA_POR_FUERA = 'por fuera';

function sedeParaMarcar(body) {
  var cod = normCodigo(body.cod);
  var corte = String(body.fecha || '').slice(0, 10);
  if (!cod) throw new Error('Falta la sede');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(corte)) throw new Error('Falta la fecha del corte');
  if (!String(body.campana || '')) throw new Error('Falta la campaña');
  var sede = getSedesTodas().filter(function(s) { return normCodigo(s.cod_sede) === cod; })[0];
  if (!sede) throw new Error('No se encontró la sede ' + body.cod);
  return { cod: cod, corte: corte, sede: sede };
}

function marcarPorFuera(body) {
  var x = sedeParaMarcar(body);
  var dirs = String(x.sede.email || '').split(/[,;\s]+/).filter(function(a) { return a; });
  if (!dirs.length) throw new Error('La sede no tiene email cargado');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var marcadas = [], yaEstaban = [];
    dirs.forEach(function(to) {
      var params = { cod: x.cod, campana: body.campana, fecha: x.corte, to: to };
      if (yaSalioEsteMail(params)) { yaEstaban.push(to); return; }
      registrarEnvio({ sede: x.sede.sede, cod: x.sede.cod_sede, email: to, campana: body.campana,
                       fecha_corte: x.corte, ok: true, via: VIA_POR_FUERA });
      marcadas.push(to);
    });
    return { marcadas: marcadas, ya_estaban: yaEstaban };
  } finally {
    lock.releaseLock();
  }
}

// Solo borra filas 'por fuera' de esa sede, campaña y corte: un mail que salió
// de verdad por la app no se toca.
function desmarcarPorFuera(body) {
  var x = sedeParaMarcar(body);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var h = getLogSheet();
    var rows = h.getDataRange().getValues();
    var hdr = rows[0].map(String);
    var iCod = hdr.indexOf('cod_sede'), iCamp = hdr.indexOf('campana'), iCorte = hdr.indexOf('fecha_corte'), iVia = hdr.indexOf('via');
    if (iVia === -1 || iCorte === -1) return { borradas: 0 };
    var tz = Session.getScriptTimeZone(), borradas = 0;
    for (var i = rows.length - 1; i >= 1; i--) {
      var r = rows[i];
      var fc = r[iCorte] instanceof Date ? Utilities.formatDate(r[iCorte], tz, 'yyyy-MM-dd') : String(r[iCorte] || '').slice(0, 10);
      if (String(r[iVia]) === VIA_POR_FUERA && fc === x.corte && normCodigo(r[iCod]) === x.cod &&
          String(r[iCamp]) === String(body.campana)) {
        h.deleteRow(i + 1);
        borradas++;
      }
    }
    SpreadsheetApp.flush();
    return { borradas: borradas };
  } finally {
    lock.releaseLock();
  }
}

function getLogEnvios(limite) {
  var h = getLogSheet();
  var rows = h.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var keys = rows[0];
  var data = rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  data.reverse(); // más reciente primero
  if (limite) data = data.slice(0, limite);
  return data;
}

// ════════════════════════════════════════════════════════════════════════
// LECTURAS
// ════════════════════════════════════════════════════════════════════════

function getCampanas() {
  var h = SS.getSheetByName('campanas');
  var rows = h.getDataRange().getValues();
  var keys = rows[0];
  return rows.slice(1).map(function(r) {
    return rowToObj(keys, r);
  });
}

// Una sede se considera activa salvo que la columna 'activa' diga explícitamente
// lo contrario — si la columna no existe todavía (sedes cargadas antes de esta
// función) o está vacía, se toma como activa por defecto.
function esSedeActiva(row) {
  var v = row.activa;
  if (v === undefined || v === null || v === '') return true;
  var s = String(v).trim().toUpperCase();
  return !(s === 'FALSE' || s === 'FALSO' || s === '0' || s === 'NO');
}

function getSedes() {
  var h = SS.getSheetByName('sedes');
  var rows = h.getDataRange().getValues();
  var keys = rows[0];
  var data = rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  return data.filter(esSedeActiva);
}

// Todas las sedes (activas e inactivas) — para el panel de gestión.
function getSedesTodas() {
  var h = SS.getSheetByName('sedes');
  var rows = h.getDataRange().getValues();
  var keys = rows[0];
  return rows.slice(1).map(function(r) { return rowToObj(keys, r); });
}

function getObjetivos(campanaId) {
  var h = SS.getSheetByName('objetivos');
  var rows = h.getDataRange().getValues();
  var keys = rows[0];
  var data = rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  if (campanaId) data = data.filter(function(r) { return r.campana_id === campanaId; });
  var sedesActivas = {};
  getSedes().forEach(function(s) { sedesActivas[String(s.cod_sede)] = true; });
  data = data.filter(function(r) { return sedesActivas[String(r.cod_sede)]; });
  return data;
}

// ── Gestión de sedes (alta / edición / activar-desactivar) ──────────────────
// Se agrega la columna 'activa' sola la primera vez que hace falta, para no
// depender de una migración manual en la planilla.
function getSedesSheetConActiva() {
  var h = SS.getSheetByName('sedes');
  var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
  var idxActiva = headers.indexOf('activa');
  if (idxActiva === -1) {
    var nuevaCol = headers.length + 1;
    h.getRange(1, nuevaCol).setValue('activa');
    var lastRow = h.getLastRow();
    if (lastRow > 1) {
      var vals = [];
      for (var i = 0; i < lastRow - 1; i++) vals.push(['TRUE']);
      h.getRange(2, nuevaCol, lastRow - 1, 1).setValues(vals);
    }
    idxActiva = nuevaCol - 1;
    headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
  }
  return { sheet: h, headers: headers, idxActiva: idxActiva };
}

function agregarSede(body) {
  if (!body.cod_sede || !body.sede) throw new Error('Falta cod_sede o sede');
  var info = getSedesSheetConActiva();
  var h = info.sheet;
  var idxCod = info.headers.indexOf('cod_sede');
  var allRows = h.getDataRange().getValues();
  for (var i = 1; i < allRows.length; i++) {
    if (String(allRows[i][idxCod]) === String(body.cod_sede)) {
      throw new Error('Ya existe una sede con ese código');
    }
  }
  var fila = info.headers.map(function(col) {
    if (col === 'cod_sede') return body.cod_sede;
    if (col === 'sede') return body.sede;
    if (col === 'email') return body.email || '';
    if (col === 'saludo') return body.saludo || '';
    if (col === 'activa') return 'TRUE';
    return '';
  });
  h.appendRow(fila);
  SpreadsheetApp.flush();
  // Igual que al cambiar un mail: una sede nueva con direcciones es un destino
  // nuevo para los envíos, así que Cele se entera siempre.
  if (body.email) {
    try {
      MailApp.sendEmail({
        to: EMAIL_CELE,
        subject: 'Cómo vamos: se agregó una sede',
        body: 'Se agregó la sede ' + body.cod_sede + ' (' + body.sede + ') con el mail: ' + body.email +
          '\n\nSi no fuiste vos, avisale a Martín.'
      });
    } catch (exAviso) { /* el aviso no frena el alta */ }
  }
  // Si viene el objetivo de la campaña activa se carga en el mismo paso: sin
  // objetivo, la sede entra al corte con 0% y no recibe el mail.
  if (body.campana_id && Number(body.objetivo) > 0) {
    setObjetivo({ campana_id: body.campana_id, cod_sede: body.cod_sede, objetivo: body.objetivo });
  }
  return { ok: true };
}

// Crea o actualiza el objetivo de una sede en una campaña (sin tocar la
// planilla a mano). Los cortes ya cargados conservan el objetivo con el que
// se guardaron; el tablero usa siempre el objetivo vigente.
function setObjetivo(body) {
  var campanaId = String(body.campana_id || '');
  var cod = String(body.cod_sede || '');
  var objetivo = Number(body.objetivo);
  if (!campanaId || !cod) throw new Error('Falta campaña o sede');
  if (!(objetivo >= 0)) throw new Error('El objetivo tiene que ser un número');
  var campana = getCampanas().filter(function(c) { return c.id === campanaId; })[0];
  if (!campana) throw new Error('No se encontró la campaña ' + campanaId);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var h = SS.getSheetByName('objetivos');
    var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
    var iCamp = headers.indexOf('campana_id'), iCod = headers.indexOf('cod_sede'), iObj = headers.indexOf('objetivo');
    var rows = h.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][iCamp]) === campanaId && String(rows[i][iCod]) === cod) {
        h.getRange(i + 1, iObj + 1).setValue(objetivo);
        SpreadsheetApp.flush();
        return { actualizado: true };
      }
    }
    var nombreSede = '';
    getSedesTodas().forEach(function(s) { if (String(s.cod_sede) === cod) nombreSede = s.sede; });
    h.appendRow(headers.map(function(col) {
      if (col === 'campana_id') return campanaId;
      if (col === 'cod_sede') return cod;
      if (col === 'objetivo') return objetivo;
      if (col === 'sede') return nombreSede;
      if (col === 'campana' || col === 'campaña' || col === 'campana_nombre') return campana.nombre;
      return '';
    }));
    SpreadsheetApp.flush();
    return { creado: true };
  } finally {
    lock.releaseLock();
  }
}

function editarSede(body) {
  if (!body.cod_sede) throw new Error('Falta cod_sede');
  var h = SS.getSheetByName('sedes');
  var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
  var idxCod = headers.indexOf('cod_sede');
  var allRows = h.getDataRange().getValues();
  for (var i = 1; i < allRows.length; i++) {
    if (String(allRows[i][idxCod]) === String(body.cod_sede)) {
      var idxMail = headers.indexOf('email');
      var mailViejo = idxMail !== -1 ? String(allRows[i][idxMail] || '') : '';
      if (idxMail !== -1 && body.email !== undefined && String(body.email) !== mailViejo) {
        try {
          MailApp.sendEmail({
            to: EMAIL_CELE,
            subject: 'Cómo vamos: cambió el mail de una sede',
            body: 'Se cambió el mail de la sede ' + body.cod_sede + ' (' + allRows[i][headers.indexOf('sede')] + ').\n\n' +
              'Antes: ' + mailViejo + '\nAhora: ' + body.email + '\n\nSi no fuiste vos, avisale a Martín.'
          });
        } catch (exAviso) { /* el aviso no frena el guardado */ }
      }
      ['sede', 'email', 'saludo'].forEach(function(campo) {
        var idx = headers.indexOf(campo);
        if (idx !== -1 && body[campo] !== undefined) {
          h.getRange(i + 1, idx + 1).setValue(body[campo]);
        }
      });
      SpreadsheetApp.flush();
      return { ok: true };
    }
  }
  throw new Error('No se encontró la sede');
}

function setSedeActiva(body) {
  if (!body.cod_sede) throw new Error('Falta cod_sede');
  var info = getSedesSheetConActiva();
  var h = info.sheet;
  var idxCod = info.headers.indexOf('cod_sede');
  var allRows = h.getDataRange().getValues();
  for (var i = 1; i < allRows.length; i++) {
    if (String(allRows[i][idxCod]) === String(body.cod_sede)) {
      h.getRange(i + 1, info.idxActiva + 1).setValue(body.activa ? 'TRUE' : 'FALSE');
      SpreadsheetApp.flush();
      return { ok: true };
    }
  }
  throw new Error('No se encontró la sede');
}

// Regla de pertenencia de una fila del historial a una campaña, por el valor
// de su columna de campaña. La usan getHistorial y el reemplazo de un corte.
function perteneceACampana(campanaId) {
  // Buscar por campana_id en hoja objetivos para obtener nombre exacto
  var campanas = getCampanas();
  var campObj = campanas.filter(function(c){ return c.id === campanaId; })[0];
  var nombreExacto = campObj ? campObj.nombre : null;
  // Nombres exactos de las OTRAS campañas: una fila que es exactamente de
  // otra campaña no se cuenta acá aunque la contenga como substring (ej:
  // "2do Ingreso" no se lleva las filas de "2do Ingreso 2027").
  var otrosNombres = {};
  campanas.forEach(function(c) { if (c.id !== campanaId) otrosNombres[String(c.nombre)] = true; });
  return function(valor) {
    var val = String(valor || '');
    if (nombreExacto) {
      if (val === nombreExacto) return true;
      if (otrosNombres[val]) return false;
      return val.indexOf(nombreExacto) >= 0;
    }
    // fallback
    var patron = campanaId === 'C1' ? '1er Ingreso' : '2do Ingreso';
    return val.indexOf(patron) >= 0;
  };
}

function getHistorial(campanaId) {
  var h = SS.getSheetByName('historial');
  var rows = h.getDataRange().getValues();
  var keys = rows[0];
  var data = rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  if (campanaId) {
    var esDeLaCampana = perteneceACampana(campanaId);
    data = data.filter(function(r) {
      return esDeLaCampana(r['campaña'] || r['campana'] || r[3] || '');
    });
  }
  return data;
}

function getSemanas(campanaId) {
  var hist = getHistorial(campanaId);
  var fechas = {};
  hist.forEach(function(r) { fechas[r.fecha] = true; });
  return Object.keys(fechas).sort();
}

function getSemanaActual(campanaId) {
  var hist = getHistorial(campanaId);
  if (!hist.length) return [];
  // Fecha más reciente
  var fechas = {};
  hist.forEach(function(r) { fechas[r.fecha] = true; });
  var sorted = Object.keys(fechas).sort();
  var ultima = sorted[sorted.length - 1];
  var anterior = sorted.length > 1 ? sorted[sorted.length - 2] : null;

  // Datos semana actual
  var actual = hist.filter(function(r) { return r.fecha === ultima; });

  // Mapa semana anterior para calcular variación
  var prevMap = {};
  if (anterior) {
    hist.filter(function(r) { return r.fecha === anterior; })
        .forEach(function(r) { prevMap[String(r.cod_sede)] = r.total; });
  }

  // Objetivos
  var objMap = {};
  getObjetivos(campanaId).forEach(function(o) {
    objMap[String(o.cod_sede)] = Number(o.objetivo);
  });

  // Sedes activas (código normalizado: Sheets guarda "060" como 60)
  var sedesMap = {};
  getSedes().forEach(function(s) {
    sedesMap[normCodigo(s.cod_sede)] = { sede: s.sede, email: s.email, saludo: s.saludo };
  });

  // Una sede desactivada sale del corte actual (antes seguía en el tablero y en
  // el envío, sin email ni objetivo). Su historial no se toca.
  actual = actual.filter(function(r) { return sedesMap[normCodigo(r.cod_sede)]; });

  return actual.map(function(r) {
    var cod = String(r.cod_sede);
    var total = Number(r.total) || 0;
    var obj = objMap[cod] || 0;
    var prev = prevMap[cod] !== undefined ? Number(prevMap[cod]) : null;
    var pct = obj > 0 ? Math.round(total / obj * 100) : 0;
    var info = sedesMap[normCodigo(cod)] || {};
    return {
      cod_sede:  cod,
      sede:      info.sede || r.sede,
      email:     info.email || '',
      saludo:    info.saludo || '',
      objetivo:  obj,
      total:     total,
      prev:      prev,
      var:       prev !== null ? total - prev : null,
      pct:       pct,
      fecha:     ultima,
      campana:   campanaId,
      // Año anterior a la misma fecha (null si ese corte no lo trajo)
      anio_anterior: r.anio_anterior === '' || r.anio_anterior === undefined || r.anio_anterior === null ? null : Number(r.anio_anterior)
    };
  });
}

// ════════════════════════════════════════════════════════════════════════
// ESCRITURA — Agregar o reemplazar semana
// ════════════════════════════════════════════════════════════════════════
function agregarSemana(body) {
  // Una carga por vez: dos cargas del mismo corte al mismo tiempo podían
  // borrarse o duplicarse entre sí.
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var hHist = SS.getSheetByName('historial');
    var campanaId   = body.campana_id;
    var campanaNombre = body.campana_nombre;
    var fecha       = body.fecha;       // "2026-06-19"
    var sedes       = body.sedes;       // [{cod, sede, total}]
    var reemplazar  = body.reemplazar === true;

    if (!fecha || !sedes || !sedes.length) throw new Error('Faltan datos: fecha y sedes son requeridos');

    // Objetivos y filas nuevas ANTES de borrar nada: si algo falla acá, el
    // corte que se iba a reemplazar queda intacto.
    var objMap = {};
    getObjetivos(campanaId).forEach(function(o) {
      objMap[String(o.cod_sede)] = Number(o.objetivo);
    });
    var filas = sedes.map(function(s) {
      var cod   = String(s.cod);
      var total = Number(s.total) || 0;
      var obj   = objMap[cod] || 0;
      var pct   = obj > 0 ? Math.round(total / obj * 100) + '%' : '0%';
      return [fecha, cod, s.sede, campanaNombre, total, obj, pct];
    });
    // Inscriptos del año anterior a la misma fecha (columna del Excel). Va en
    // su propia columna 'anio_anterior', que se crea la primera vez.
    var iAA = asegurarColumna(hHist, 'anio_anterior');
    var valoresAA = sedes.map(function(s) {
      var v = s.anio_anterior;
      return [v === '' || v === null || v === undefined || isNaN(Number(v)) ? '' : Number(v)];
    });

    // Verificar si ya existe esa fecha para esa campaña
    var hist = getHistorial(campanaId);
    var fechasExistentes = {};
    hist.forEach(function(r) { fechasExistentes[r.fecha] = true; });

    var reemplazadas = [];
    if (fechasExistentes[fecha]) {
      if (!reemplazar) {
        // El front va a capturar este mensaje y ofrecer el botón de reemplazar
        throw new Error('Ya existe el corte del ' + fecha + ' para ' + campanaId);
      }
      // Borrar las filas existentes para esa fecha y campaña antes de insertar,
      // con la misma regla de pertenencia que getHistorial (antes un indexOf
      // suelto: reemplazar en "2do Ingreso" borraba también "2do Ingreso 2027")
      var esDeLaCampana = perteneceACampana(campanaId);
      var allRows = hHist.getDataRange().getValues();
      var rowsToDelete = [];
      for (var i = allRows.length - 1; i >= 1; i--) {
        var rowFecha = allRows[i][0];
        if (rowFecha instanceof Date) {
          rowFecha = Utilities.formatDate(rowFecha, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        rowFecha = String(rowFecha);
        var rowCampana = String(allRows[i][3] || '');
        if (rowFecha === fecha && esDeLaCampana(rowCampana)) {
          rowsToDelete.push(i + 1); // +1 porque getValues es 0-indexed, deleteRow es 1-indexed
          var copia = allRows[i].slice(0, 7);
          copia[0] = rowFecha;
          copia.push(allRows[i][iAA] === undefined ? '' : allRows[i][iAA]); // [7] = anio_anterior
          // Sheets lee '62%' como 0.62 — se guarda de nuevo como texto, igual que al cargar
          var tot = Number(copia[4]) || 0, ob = Number(copia[5]) || 0;
          copia[6] = ob > 0 ? Math.round(tot / ob * 100) + '%' : '0%';
          reemplazadas.push(copia);
        }
      }
      rowsToDelete.forEach(function(rowNum) {
        hHist.deleteRow(rowNum);
      });
      SpreadsheetApp.flush();
    }

    var lastRow = hHist.getLastRow();
    hHist.getRange(lastRow + 1, 1, filas.length, 7).setValues(filas);
    hHist.getRange(lastRow + 1, iAA + 1, filas.length, 1).setValues(valoresAA);

    registrarDeshacer('agregar_semana',
      (reemplazar ? 'Reemplazo' : 'Carga') + ' del corte ' + fmtFechaDDMMAAAA(fecha) + ' · ' + campanaNombre,
      { campana_id: campanaId, campana_nombre: campanaNombre, fecha: fecha, reemplazadas: reemplazadas });

    return { insertadas: filas.length, fecha: fecha, campana: campanaId, reemplazado: reemplazar };
  } finally {
    lock.releaseLock();
  }
}

// ════════════════════════════════════════════════════════════════════════
// CIERRE DE CAMPAÑA — cierra la activa y abre la siguiente con sus objetivos
// ════════════════════════════════════════════════════════════════════════
// El historial de la campaña cerrada no se toca: queda tal cual para consultar
// y comparar. Cerrar solo cambia su estado (la app ya bloquea carga de Excel y
// envíos en campañas cerradas). Todo se valida antes de escribir, para no dejar
// la planilla a medias si algo viene mal.
function asegurarColumna(sheet, nombre) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var idx = headers.indexOf(nombre);
  if (idx !== -1) return idx;
  sheet.getRange(1, headers.length + 1).setValue(nombre);
  return headers.length;
}

function cerrarCampana(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var campanas = getCampanas();
    var aCerrar = null;
    if (body.campana_id) {
      aCerrar = campanas.filter(function(c) { return c.id === body.campana_id; })[0];
      if (!aCerrar) throw new Error('No se encontró la campaña ' + body.campana_id);
      if (aCerrar.estado === 'cerrada') throw new Error('La campaña ya está cerrada');
    }

    var nueva = body.nueva || null;
    var objetivos = [];
    if (nueva) {
      var nombre = String(nueva.nombre || '').trim();
      if (!nombre) throw new Error('Falta el nombre de la campaña nueva');
      // El historial y el log de envíos se asocian a la campaña por nombre
      // (con búsqueda por substring) — dos nombres donde uno contiene al otro
      // mezclarían datos entre campañas.
      var n = nombre.toLowerCase();
      campanas.forEach(function(c) {
        var o = String(c.nombre || '').toLowerCase();
        if (o && (o === n || o.indexOf(n) >= 0 || n.indexOf(o) >= 0)) {
          throw new Error('El nombre se superpone con la campaña existente "' + c.nombre + '". Usá un nombre distinto (ej: con el año).');
        }
      });
      if (nueva.fin && !/^\d{4}-\d{2}-\d{2}$/.test(String(nueva.fin))) throw new Error('Fecha de fin inválida');
      objetivos = (nueva.objetivos || [])
        .map(function(o) { return { cod_sede: String(o.cod_sede), objetivo: Number(o.objetivo) }; })
        .filter(function(o) { return o.cod_sede && o.objetivo > 0; });
      if (!objetivos.length) throw new Error('Cargá al menos un objetivo mayor a 0');
    }
    if (!aCerrar && !nueva) throw new Error('Nada para hacer');

    var resultado = { cerrada: aCerrar ? aCerrar.id : null, nueva_id: null };

    if (nueva) {
      // Id correlativo: C1, C2, ... → siguiente número libre
      var maxNum = 0;
      campanas.forEach(function(c) {
        var m = String(c.id).match(/(\d+)$/);
        if (m) maxNum = Math.max(maxNum, Number(m[1]));
      });
      var nuevaId = 'C' + (maxNum + 1);

      var hCamp = SS.getSheetByName('campanas');
      asegurarColumna(hCamp, 'inicio');
      asegurarColumna(hCamp, 'fin');
      var headersCamp = hCamp.getRange(1, 1, 1, hCamp.getLastColumn()).getValues()[0];
      hCamp.appendRow(headersCamp.map(function(col) {
        if (col === 'id') return nuevaId;
        if (col === 'nombre') return nombre;
        if (col === 'estado') return 'activa';
        if (col === 'inicio') return hoy;
        if (col === 'fin') return nueva.fin || '';
        return '';
      }));

      var nombresSede = {};
      getSedesTodas().forEach(function(s) { nombresSede[String(s.cod_sede)] = s.sede; });
      var hObj = SS.getSheetByName('objetivos');
      var headersObj = hObj.getRange(1, 1, 1, hObj.getLastColumn()).getValues()[0];
      var filas = objetivos.map(function(o) {
        return headersObj.map(function(col) {
          if (col === 'campana_id') return nuevaId;
          if (col === 'cod_sede') return o.cod_sede;
          if (col === 'objetivo') return o.objetivo;
          if (col === 'sede') return nombresSede[o.cod_sede] || '';
          if (col === 'campana' || col === 'campaña' || col === 'campana_nombre') return nombre;
          return '';
        });
      });
      hObj.getRange(hObj.getLastRow() + 1, 1, filas.length, headersObj.length).setValues(filas);
      resultado.nueva_id = nuevaId;
    }

    if (aCerrar) {
      var h = SS.getSheetByName('campanas');
      var idxCierre = asegurarColumna(h, 'fecha_cierre');
      var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
      var idxId = headers.indexOf('id');
      var idxEstado = headers.indexOf('estado');
      var rows = h.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][idxId]) === String(aCerrar.id)) {
          h.getRange(i + 1, idxEstado + 1).setValue('cerrada');
          h.getRange(i + 1, idxCierre + 1).setValue(hoy);
          break;
        }
      }
    }

    var partes = [];
    if (aCerrar) partes.push('Cierre de ' + aCerrar.nombre);
    if (nueva) partes.push('apertura de ' + nombre);
    registrarDeshacer('cerrar_campana', partes.join(' y '),
      { cerrada_id: resultado.cerrada, nueva_id: resultado.nueva_id });

    SpreadsheetApp.flush();
    return resultado;
  } finally {
    lock.releaseLock();
  }
}

// ════════════════════════════════════════════════════════════════════════
// DESHACER — registro de operaciones reversibles
// ════════════════════════════════════════════════════════════════════════
// Antes de cada carga de corte y cada cierre de campaña se guarda en la hoja
// 'deshacer' lo necesario para revertirlo (ej: las filas que un reemplazo
// pisó). Se deshace siempre la última operación pendiente, en orden inverso,
// así cada reversión parte del mismo estado que dejó la operación original.
function getDeshacerSheet() {
  var h = SS.getSheetByName('deshacer');
  if (!h) {
    h = SS.insertSheet('deshacer');
    h.getRange(1, 1, 1, 6).setValues([['id', 'fecha_hora', 'accion', 'descripcion', 'datos', 'deshecho']]);
    h.setFrozenRows(1);
  }
  return h;
}

function registrarDeshacer(accion, descripcion, datos) {
  var h = getDeshacerSheet();
  var ahora = new Date();
  var id = String(ahora.getTime());
  var fechaHora = Utilities.formatDate(ahora, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  // Texto plano: si no, Sheets convierte la fecha_hora en Date
  h.appendRow(["'" + id, "'" + fechaHora, accion, descripcion, JSON.stringify(datos), '']);
}

// Última operación todavía no deshecha, o null
function ultimaDeshacerFila() {
  var h = getDeshacerSheet();
  var rows = h.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (!rows[i][5]) return { fila: i + 1, id: String(rows[i][0]), fecha_hora: String(rows[i][1]), accion: rows[i][2], descripcion: rows[i][3], datos: rows[i][4] };
  }
  return null;
}

function getUltimoDeshacer() {
  var u = ultimaDeshacerFila();
  if (!u) return null;
  return { id: u.id, fecha_hora: u.fecha_hora, accion: u.accion, descripcion: u.descripcion };
}

function borrarFilasDonde(sheet, cond) {
  var rows = sheet.getDataRange().getValues();
  var n = 0;
  for (var i = rows.length - 1; i >= 1; i--) {
    if (cond(rows[i])) { sheet.deleteRow(i + 1); n++; }
  }
  return n;
}

function deshacerUltimo(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var u = ultimaDeshacerFila();
    if (!u) throw new Error('No hay nada para deshacer');
    if (String(body.id) !== u.id) throw new Error('La última operación cambió mientras tanto — recargá la página y volvé a intentar');
    var datos = JSON.parse(u.datos);
    var tz = Session.getScriptTimeZone();
    var seleccionar = null;

    if (u.accion === 'agregar_semana') {
      var hHist = SS.getSheetByName('historial');
      borrarFilasDonde(hHist, function(r) {
        var f = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]);
        return f === datos.fecha && String(r[3] || '') === datos.campana_nombre;
      });
      if (datos.reemplazadas && datos.reemplazadas.length) {
        // Las copias nuevas traen en [7] el año anterior; las viejas, no
        var desde = hHist.getLastRow() + 1;
        hHist.getRange(desde, 1, datos.reemplazadas.length, 7).setValues(datos.reemplazadas.map(function(c) { return c.slice(0, 7); }));
        if (datos.reemplazadas.some(function(c) { return c.length > 7; })) {
          var iAAd = asegurarColumna(hHist, 'anio_anterior');
          hHist.getRange(desde, iAAd + 1, datos.reemplazadas.length, 1).setValues(datos.reemplazadas.map(function(c) { return [c.length > 7 ? c[7] : '']; }));
        }
      }
      seleccionar = datos.campana_id;
    }
    else if (u.accion === 'cerrar_campana') {
      if (datos.nueva_id) {
        if (getHistorial(datos.nueva_id).length) {
          throw new Error('La campaña nueva ya tiene cortes cargados — deshacé primero esas cargas');
        }
        borrarFilasDonde(SS.getSheetByName('objetivos'), (function() {
          var hdr = SS.getSheetByName('objetivos').getRange(1, 1, 1, SS.getSheetByName('objetivos').getLastColumn()).getValues()[0];
          var idx = hdr.indexOf('campana_id');
          return function(r) { return String(r[idx]) === String(datos.nueva_id); };
        })());
        var hC = SS.getSheetByName('campanas');
        var idxId = hC.getRange(1, 1, 1, hC.getLastColumn()).getValues()[0].indexOf('id');
        borrarFilasDonde(hC, function(r) { return String(r[idxId]) === String(datos.nueva_id); });
      }
      if (datos.cerrada_id) {
        var h = SS.getSheetByName('campanas');
        var headers = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
        var rows = h.getDataRange().getValues();
        for (var i = 1; i < rows.length; i++) {
          if (String(rows[i][headers.indexOf('id')]) === String(datos.cerrada_id)) {
            h.getRange(i + 1, headers.indexOf('estado') + 1).setValue('activa');
            var idxCierre = headers.indexOf('fecha_cierre');
            if (idxCierre !== -1) h.getRange(i + 1, idxCierre + 1).setValue('');
            break;
          }
        }
        seleccionar = datos.cerrada_id;
      }
    }
    else throw new Error('Operación desconocida: ' + u.accion);

    getDeshacerSheet().getRange(u.fila, 6).setValue("'" + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'));
    SpreadsheetApp.flush();
    return { accion: u.accion, descripcion: u.descripcion, campana_id: seleccionar };
  } finally {
    lock.releaseLock();
  }
}

// Copia completa de la base para descargar como Excel de respaldo (también
// las notas de seguimiento y la configuración, que antes quedaban afuera; la
// restauración sigue tocando solo campañas, objetivos e historial)
function getBackup() {
  function hoja(nombre) {
    var h = SS.getSheetByName(nombre);
    if (!h) return [];
    var rows = h.getDataRange().getValues();
    var keys = rows[0];
    return rows.slice(1).map(function(r) { return rowToObj(keys, r); });
  }
  return {
    campanas: hoja('campanas'),
    objetivos: hoja('objetivos'),
    historial: hoja('historial'),
    sedes: hoja('sedes'),
    log_envios: hoja('log_envios'),
    notas_sede: hoja('notas_sede'),
    config: hoja('config'),
  };
}

// Vuelve campañas, objetivos e historial al estado de un Excel de backup
// (el que genera getBackup). Sedes y log de envíos no se tocan: son datos de
// contacto y registro de lo que ya se mandó, no el estado de las campañas.
// Todo se valida antes de escribir la primera hoja.
var HOJAS_RESTAURABLES = {
  campanas:  ['id', 'nombre', 'estado'],
  objetivos: ['campana_id', 'cod_sede', 'objetivo'],
  historial: ['fecha', 'cod_sede', 'total'],
};

// Compara el backup con la base actual sin escribir nada: filas de más o de
// menos y celdas distintas por hoja (la columna de % no cuenta: se recalcula).
function normCelda(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function simularRestauracion(hojas) {
  var res = {};
  Object.keys(HOJAS_RESTAURABLES).forEach(function(nombre) {
    var actual = SS.getSheetByName(nombre).getDataRange().getValues();
    var backup = hojas[nombre];
    var hA = actual[0].map(normCelda), hB = backup[0].map(normCelda);
    var ejemplos = [], distintas = 0;
    var ignorar = nombre === 'historial' ? (hA.indexOf('pct') !== -1 ? hA.indexOf('pct') : 6) : -1;
    var n = Math.max(actual.length, backup.length);
    var ancho = Math.max(hA.length, hB.length);
    for (var i = 0; i < n; i++) {
      for (var c = 0; c < ancho; c++) {
        if (i > 0 && c === ignorar) continue;
        var a = actual[i] ? normCelda(actual[i][c]) : '(no existe)';
        var b = backup[i] ? normCelda(backup[i][c]) : '(no existe)';
        if (a !== b) {
          distintas++;
          if (ejemplos.length < 5) ejemplos.push('fila ' + (i + 1) + ', ' + (hA[c] || hB[c] || 'col ' + (c + 1)) + ': actual "' + a + '" → backup "' + b + '"');
        }
      }
    }
    res[nombre] = { filas_actuales: actual.length - 1, filas_backup: backup.length - 1, celdas_distintas: distintas, ejemplos: ejemplos };
  });
  return { simulacion: true, hojas: res };
}

function restaurarBackup(body) {
  var hojas = body.hojas || {};
  Object.keys(HOJAS_RESTAURABLES).forEach(function(nombre) {
    var filas = hojas[nombre];
    if (!filas || !filas.length) throw new Error('El backup no tiene la hoja "' + nombre + '"');
    var header = filas[0].map(String);
    HOJAS_RESTAURABLES[nombre].forEach(function(col) {
      if (header.indexOf(col) === -1) throw new Error('La hoja "' + nombre + '" del backup no tiene la columna "' + col + '"');
    });
    if (nombre === 'campanas' && filas.length < 2) throw new Error('El backup no tiene ninguna campaña');
  });

  if (body.simular) return simularRestauracion(hojas);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Resguardo dentro de la misma planilla antes de pisar nada: una copia de
    // cada hoja como 'resguardo_<hoja>' (se reemplaza en cada restauración).
    Object.keys(HOJAS_RESTAURABLES).forEach(function(nombre) {
      var previo = SS.getSheetByName('resguardo_' + nombre);
      if (previo) SS.deleteSheet(previo);
      SS.getSheetByName(nombre).copyTo(SS).setName('resguardo_' + nombre).hideSheet();
    });

    var resumen = {};
    Object.keys(HOJAS_RESTAURABLES).forEach(function(nombre) {
      var filas = hojas[nombre];
      var header = filas[0].map(String);
      var ancho = header.length;
      var datos = filas.slice(1).map(function(f) {
        var fila = [];
        for (var c = 0; c < ancho; c++) fila.push(f[c] === null || f[c] === undefined ? '' : f[c]);
        return fila;
      });
      // El % del historial se guarda como texto '62%', igual que al cargar
      var idxPct = nombre === 'historial' ? header.indexOf('pct') : -1;
      if (idxPct === -1 && nombre === 'historial' && ancho >= 7) idxPct = 6;
      if (idxPct !== -1) {
        var iTot = header.indexOf('total'), iObj = header.indexOf('objetivo');
        datos.forEach(function(f) {
          var tot = Number(f[iTot]) || 0, ob = iObj !== -1 ? Number(f[iObj]) || 0 : 0;
          f[idxPct] = ob > 0 ? Math.round(tot / ob * 100) + '%' : '0%';
        });
      }
      // Un texto como '060' se convertiría en el número 60 al escribirlo:
      // se fuerza como texto para que el código no cambie.
      datos.forEach(function(f) {
        for (var c = 0; c < f.length; c++) {
          if (typeof f[c] === 'string' && /^0\d+$/.test(f[c])) f[c] = "'" + f[c];
        }
      });
      var h = SS.getSheetByName(nombre);
      h.clearContents();
      h.getRange(1, 1, 1, ancho).setValues([header]);
      if (datos.length) h.getRange(2, 1, datos.length, ancho).setValues(datos);
      resumen[nombre] = datos.length;
    });

    // Las operaciones pendientes de deshacer ya no aplican al estado restaurado
    var hD = getDeshacerSheet();
    var rowsD = hD.getDataRange().getValues();
    for (var i = 1; i < rowsD.length; i++) {
      if (!rowsD[i][5]) hD.getRange(i + 1, 6).setValue('anulada por restauración de backup');
    }

    SpreadsheetApp.flush();
    return resumen;
  } finally {
    lock.releaseLock();
  }
}

// ════════════════════════════════════════════════════════════════════════
// HELPER
// ════════════════════════════════════════════════════════════════════════
function rowToObj(keys, row) {
  var obj = {};
  keys.forEach(function(k, i) {
    var val = row[i];
    // Normalizar fechas a string YYYY-MM-DD — salvo la columna 'hora', que
    // Sheets guarda como Date con fecha epoch (1899-12-30) y solo la hora
    // importa; formatearla como fecha perdía la hora real (bug histórico).
    if (val instanceof Date) {
      val = (k === 'hora')
        ? Utilities.formatDate(val, Session.getScriptTimeZone(), 'HH:mm:ss')
        : Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }
    obj[k] = val;
  });
  return obj;
}
// ════════════════════════════════════════════════════════════════════════
// Menú "Cómo vamos" en la planilla — administración sin pasar por la web
// (solo lo ven quienes tienen acceso de edición a la planilla: Martín y Cele)
// ════════════════════════════════════════════════════════════════════════
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Cómo vamos')
    .addItem('Cambiar contraseña de la web', 'menuCambiarPassword')
    .addItem('Cerrar todas las sesiones', 'menuCerrarSesiones')
    .addItem('Desbloquear el login (demasiados intentos)', 'menuDesbloquearLogin')
    .addSeparator()
    .addItem('Ver clave de Make', 'menuVerClaveMake')
    .addToUi();
}

function menuCambiarPassword() {
  var html = HtmlService.createHtmlOutput(
    '<style>body{font-family:Arial,sans-serif;font-size:13px}input{width:100%;padding:6px;margin:4px 0 10px;box-sizing:border-box}' +
    'button{padding:7px 14px}#m{color:#C8102E;min-height:18px}</style>' +
    '<p>Mínimo 12 caracteres. Al guardar se cierran todas las sesiones abiertas (también las recordadas): hay que volver a entrar con la nueva.</p>' +
    '<label>Nueva contraseña<input id="a" type="password" autocomplete="new-password"></label>' +
    '<label>Repetila<input id="b" type="password" autocomplete="new-password"></label>' +
    '<div id="m"></div><button id="g" onclick="g()">Guardar</button>' +
    '<script>function g(){var a=document.getElementById("a").value,b=document.getElementById("b").value,m=document.getElementById("m");' +
    'if(a.length<12){m.textContent="Tiene que tener al menos 12 caracteres";return}if(a!==b){m.textContent="No coinciden";return}' +
    'document.getElementById("g").disabled=true;m.style.color="#333";m.textContent="Guardando…";' +
    'google.script.run.withSuccessHandler(function(){m.textContent="Listo. Contraseña cambiada y sesiones cerradas.";setTimeout(function(){google.script.host.close()},1800)})' +
    '.withFailureHandler(function(e){m.style.color="#C8102E";m.textContent=e.message;document.getElementById("g").disabled=false}).guardarPasswordNueva(a)}</script>'
  ).setWidth(380).setHeight(290);
  SpreadsheetApp.getUi().showModalDialog(html, 'Cambiar contraseña de la web');
}

// La llama el diálogo de arriba (google.script.run solo funciona desde HTML
// servido por este mismo proyecto; la web app no la expone).
function guardarPasswordNueva(password) {
  password = String(password || '');
  if (password.length < 12) throw new Error('Tiene que tener al menos 12 caracteres');
  var salt = Utilities.getUuid();
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    AUTH_PASSWORD_SALT: salt,
    AUTH_PASSWORD_HASH: sha256(password + salt),
    // Secreto de firma nuevo y aleatorio: el de los comienzos del proyecto
    // quedó en el historial público del repo.
    AUTH_SECRET: Utilities.getUuid() + Utilities.getUuid(),
  });
  revocarSesiones_();
  CacheService.getScriptCache().remove('login_fallos');
  return true;
}

function revocarSesiones_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('TOKEN_GEN', String((Number(props.getProperty('TOKEN_GEN')) || 1) + 1));
}

function menuCerrarSesiones() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.alert('Cerrar todas las sesiones', 'Todos los dispositivos (también los recordados) van a tener que volver a poner la contraseña. ¿Seguir?', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  revocarSesiones_();
  ui.alert('Listo: se cerraron todas las sesiones.');
}

function menuVerClaveMake() {
  SpreadsheetApp.getUi().alert('Clave de Make', 'Pegala en el filtro del escenario de Make (campo "clave" del webhook):\n\n' + claveMake_(), SpreadsheetApp.getUi().ButtonSet.OK);
}

function menuDesbloquearLogin() {
  CacheService.getScriptCache().remove('login_fallos');
  SpreadsheetApp.getUi().alert('Listo: se puede volver a entrar.');
}

// Manda a Make un pedido de muestra (sin destinatario) para que el webhook
// aprenda el campo "clave" ("Detect new values" en Make). Correr desde el
// editor solo cuando Make está escuchando: si el escenario lo procesara, el
// mail no sale porque no tiene destinatario.
function enviarMuestraMake() {
  var r = UrlFetchApp.fetch(MAKE_WEBHOOK, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ to: '', subject: '', html: '', sede: '', cod: '', fecha: '', tipo: 'muestra', clave: claveMake_() }),
    muteHttpExceptions: true
  });
  Logger.log('Make respondió ' + r.getResponseCode());
}

// Prueba del filtro de Make: manda dos mails a Martín, uno con una clave
// equivocada (Make lo tiene que frenar: NO debe llegar) y otro con la clave
// correcta (tiene que llegar). Correr desde el editor.
function probarFiltroMake() {
  var base = { to: 'martinsangui@gmail.com', sede: 'PRUEBA', cod: '0', fecha: '', tipo: 'email' };
  function mandar(asunto, clave) {
    var p = JSON.parse(JSON.stringify(base));
    p.subject = asunto;
    p.html = '<p>' + asunto + '</p><p>Prueba del filtro de seguridad de Make — Cómo vamos.</p>';
    p.clave = clave;
    var r = UrlFetchApp.fetch(MAKE_WEBHOOK, { method: 'post', contentType: 'application/json', payload: JSON.stringify(p), muteHttpExceptions: true });
    Logger.log(asunto + ' → Make respondió ' + r.getResponseCode());
  }
  mandar('PRUEBA 1 (clave falsa) — este mail NO debería llegar', 'clave-falsa');
  Utilities.sleep(3000);
  mandar('PRUEBA 2 (clave correcta) — este mail SÍ debería llegar', claveMake_());
}


// ════════════════════════════════════════════════════════════════════════
// INFORME SEMANAL CERRADO (dic 2026)
// ════════════════════════════════════════════════════════════════════════
// Cuando Cele cierra el informe de una semana se guarda acá una "foto" del
// contenido final (anotaciones + redacción + fecha del corte), así el
// informe cerrado es el mismo en la compu y en el celular, y no cambia
// aunque después se editen las notas de la planilla.
// Una fila por campaña + lunes de la semana. El contenido es JSON; como una
// celda admite 50.000 caracteres, se reparte en varias columnas (parte_1…).
var HOJA_INFORMES = 'informes_cerrados';
var PARTE_INFORME = 45000;
var MAX_PARTES_INFORME = 8;
// Cada parte va con esta marca adelante: si una parte empezara con ' Sheets se
// comería el apóstrofo y el JSON no se podría volver a leer.
var MARCA_PARTE = '~';

function getHojaInformes_() {
  var h = SS.getSheetByName(HOJA_INFORMES);
  if (!h) {
    h = SS.insertSheet(HOJA_INFORMES);
    var hdr = ['campana', 'lunes', 'cerrado', 'actualizado'];
    for (var i = 1; i <= MAX_PARTES_INFORME; i++) hdr.push('parte_' + i);
    h.getRange(1, 1, 1, hdr.length).setValues([hdr]);
    h.getRange(1, 1, 1, hdr.length).setBackground('#1B2A6B').setFontColor('#ffffff').setFontWeight('bold');
    h.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return h;
}

function filaInforme_(h, campana, lunes) {
  var n = h.getLastRow();
  if (n < 2) return -1;
  var vals = h.getRange(2, 1, n - 1, 2).getDisplayValues();
  for (var i = 0; i < vals.length; i++) {
    if (vals[i][0] === String(campana) && vals[i][1] === String(lunes)) return i + 2;
  }
  return -1;
}

function validarSemanaInforme_(campana, lunes) {
  if (!campana) throw new Error('Falta la campaña');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(lunes || ''))) throw new Error('Semana inválida');
}

function getInformeEstado(campana, lunes) {
  validarSemanaInforme_(campana, lunes);
  // Leer no crea la hoja (crearla sin candado choca con dos lecturas a la vez)
  var h = SS.getSheetByName(HOJA_INFORMES);
  if (!h) return { cerrado: null };
  var f = filaInforme_(h, campana, lunes);
  if (f === -1) return { cerrado: null };
  var fila = h.getRange(f, 1, 1, 4 + MAX_PARTES_INFORME).getDisplayValues()[0];
  if (!fila[2]) return { cerrado: null };
  // Cada parte se guardó con MARCA_PARTE adelante (ver cerrarInforme)
  var json = fila.slice(4).map(function(p) { return p.charAt(0) === MARCA_PARTE ? p.slice(1) : p; }).join('');
  var contenido = null;
  try { contenido = json ? JSON.parse(json) : null; } catch (e) { contenido = null; }
  return { cerrado: fila[2], contenido: contenido };
}

function cerrarInforme(body) {
  validarSemanaInforme_(body.campana, body.lunes);
  var json = typeof body.contenido === 'string' ? body.contenido : JSON.stringify(body.contenido || null);
  // Se guarda texto plano: sin fórmulas ni nada que Sheets interprete
  var partes = [];
  for (var i = 0; i < json.length; ) {
    var fin = Math.min(i + PARTE_INFORME, json.length);
    // No partir un emoji (par sustituto UTF-16) entre dos celdas
    var c = json.charCodeAt(fin - 1);
    if (fin < json.length && c >= 0xD800 && c <= 0xDBFF) fin--;
    partes.push(MARCA_PARTE + json.slice(i, fin));
    i = fin;
  }
  if (partes.length > MAX_PARTES_INFORME) throw new Error('El informe es demasiado grande para guardarlo');
  while (partes.length < MAX_PARTES_INFORME) partes.push('');
  var cerrado = new Date().toISOString();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var h = getHojaInformes_();
    var f = filaInforme_(h, body.campana, body.lunes);
    if (f === -1) f = h.getLastRow() + 1;
    var rango = h.getRange(f, 1, 1, 4 + MAX_PARTES_INFORME);
    rango.setNumberFormat('@'); // todo como texto
    rango.setValues([[String(body.campana), String(body.lunes), cerrado, cerrado].concat(partes)]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { cerrado: cerrado };
}

function reabrirInforme(body) {
  validarSemanaInforme_(body.campana, body.lunes);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var h = getHojaInformes_();
    var f = filaInforme_(h, body.campana, body.lunes);
    if (f !== -1) {
      // Se deja la fila (queda el último contenido como respaldo) pero sin cierre
      h.getRange(f, 3, 1, 2).setValues([['', new Date().toISOString()]]);
      SpreadsheetApp.flush();
    }
  } finally { lock.releaseLock(); }
  return { cerrado: null };
}
