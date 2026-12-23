/* ============================================================
   NEXUSMED · Plataforma Clínica (prototipo)
   Módulos: Admisión · Registro Médico · Configuraciones
   Datos locales (localStorage). Sin dependencias externas.
   ============================================================ */
'use strict';

/* ---------- utilidades ---------- */
const $ = (id) => document.getElementById(id);
const store = {
  get(k, def){ try{ return JSON.parse(localStorage.getItem('nxm_'+k)) ?? def; }catch(e){ return def; } },
  set(k, v){ localStorage.setItem('nxm_'+k, JSON.stringify(v)); if(!store._silent && typeof window.cloudPush==='function'){ try{ window.cloudPush(k, v); }catch(e){} } },
  setSilent(k, v){ store._silent=true; try{ localStorage.setItem('nxm_'+k, JSON.stringify(v)); } finally { store._silent=false; } },
  _silent:false
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
function fmtFecha(iso){
  if(!iso) return '—';
  const d = new Date(String(iso).replace(' ','T'));
  if(isNaN(d)) return iso;
  return d.toLocaleString('es-CO',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
}
/* calcula la edad (en años) a partir de la fecha de nacimiento, referida a la fecha de atención (o a hoy) */
function edadAnios(nacIso, refIso){
  if(!nacIso) return '';
  const n = new Date(nacIso); if(isNaN(n)) return '';
  const r = refIso ? new Date(refIso) : new Date(); if(isNaN(r)) return '';
  let e = r.getFullYear() - n.getFullYear();
  const m = r.getMonth() - n.getMonth();
  if(m < 0 || (m === 0 && r.getDate() < n.getDate())) e--;
  if(e < 0 || e > 130) return '';
  return e + (e===1 ? ' año' : ' años');
}
function td(text, cls){ const c=document.createElement('td'); if(cls)c.className=cls; c.textContent=(text==null||text==='')?'—':String(text); return c; }
/* ISO -> valor de <input datetime-local> (hora local) y viceversa */
function isoToLocalInput(iso){ const d=iso?new Date(iso):new Date(); if(isNaN(d)) return ''; const t=new Date(d.getTime()-d.getTimezoneOffset()*60000); return t.toISOString().slice(0,16).replace('T',' '); }
function localInputToIso(val){ if(!val) return new Date().toISOString(); const d=new Date(String(val).replace(' ','T')); return isNaN(d)?new Date().toISOString():d.toISOString(); }
function flash(el, texto, tipo){ el.textContent=texto; el.className='msg'+(tipo?(' '+tipo):''); if(texto){ setTimeout(()=>{ if(el.textContent===texto){el.textContent='';el.className='msg';} }, 4000); } }

/* ============================================================
   AUTENTICACIÓN Y PERMISOS
   ============================================================ */
const ROLES = { maestro:'Maestro', admin:'Administrador', medico:'Médico', auxiliar:'Auxiliar de enfermería', administrativo:'Administrativo' };
/* Tipos de nota del núcleo clínico. La clave es estable; la etiqueta coincide con los
   botones de index.html. El permiso de CREAR/EDITAR es por tipo; VER siempre se permite
   a quien tenga acceso al módulo Registro. */
const TIPOS_NOTA = [
  {key:'hc',   label:'Historia clínica',                               corto:'H. clínica'},
  {key:'enf',  label:'Nota de enfermería',                              corto:'Enfermería'},
  {key:'psi',  label:'Evolución de psicología',                        corto:'Psicología'},
  {key:'tf',   label:'Evolución de terapia física',                     corto:'T. física'},
  {key:'fono', label:'Evolución de fonoaudiología',                     corto:'Fonoaud.'},
  {key:'so',   label:'Evolución de terapia de salud ocupacional',       corto:'T. ocup.'},
  {key:'cama', label:'Nota de servicio de cama',                        corto:'N. cama'},
  {key:'traq', label:'Limpieza y cuidado de la traqueotomía',           corto:'Traqueo.'}
];
const TIPO_KEY = {}; TIPOS_NOTA.forEach(t=> TIPO_KEY[t.label]=t.key);
/* Las notas ya guardadas se llamaban "Evolución de enfermería". El nombre viejo
   se traduce al actual solo para MOSTRAR y FILTRAR: así las notas anteriores
   siguen apareciendo con su nombre nuevo y ninguna queda oculta. */
const TIPO_ALIAS = { 'Evolución de enfermería':'Nota de enfermería' };
function tipoNombre(t){ return TIPO_ALIAS[t] || t || ''; }
function mismoTipo(a,b){ return tipoNombre(a)===tipoNombre(b); }
TIPO_KEY['Evolución de enfermería']='enf';   /* permisos de las notas anteriores */
/* construye un mapa {clave:valor} aplicando fn a cada tipo de nota */
function crearSet(fn){ const o={}; TIPOS_NOTA.forEach(t=> o[t.key]=fn(t.key)); return o; }
/* notas propias del personal de enfermería / auxiliar */
const TIPOS_ENFERMERIA = ['enf','cama','traq'];
const ESPECIALIDADES = ['General','Fisioterapeuta','Fonoaudiólogo','Terapeuta Ocupacional','Terapeuta Respiratorio','Psicólogo','Medicina Interna','Pediatría','Ginecología','Urología','Cirugía General','Ortopedia','Auxiliar de Enfermería','Enfermería Jefe'];
const MODS = ['admision','registro','consulta','config'];
function defaultPerms(rol){
  switch(rol){
    case 'maestro': return {admision:true, registro:true, consulta:true, config:true, editar:true, eliminar:true, crear:crearSet(()=>true)};
    case 'admin':   return {admision:true, registro:true, consulta:true, config:false, editar:true, eliminar:true, crear:crearSet(()=>true)};
    /* el médico crea todo MENOS las notas propias de enfermería/auxiliar */
    case 'medico':  return {admision:false, registro:true, consulta:true, config:false, editar:false, eliminar:false, crear:crearSet(k=> !TIPOS_ENFERMERIA.includes(k))};
    /* el auxiliar/enfermería SOLO crea sus notas; puede VER las demás */
    case 'auxiliar': return {admision:false, registro:true, consulta:true, config:false, editar:false, eliminar:false, crear:crearSet(k=> TIPOS_ENFERMERIA.includes(k))};
    case 'administrativo': return {admision:true, registro:false, consulta:true, config:false, editar:false, eliminar:false, crear:crearSet(()=>false)};
    default: return {admision:false, registro:false, consulta:false, config:false, editar:false, eliminar:false, crear:crearSet(()=>false)};
  }
}
function bytesToHex(b){ return Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join(''); }
function hexToBytes(h){ const a=new Uint8Array(h.length/2); for(let i=0;i<a.length;i++) a[i]=parseInt(h.substr(i*2,2),16); return a; }
/* hash de contraseña con PBKDF2 (Web Crypto); respaldo si no está disponible */
async function hashPwd(pwd, saltHex){
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  try{
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name:'PBKDF2', salt, iterations:150000, hash:'SHA-256'}, key, 256);
    return { salt: bytesToHex(salt), hash: bytesToHex(new Uint8Array(bits)) };
  }catch(e){
    let h=0; const s=bytesToHex(salt)+pwd; for(let i=0;i<s.length;i++){ h=(h*31 + s.charCodeAt(i))>>>0; }
    return { salt: bytesToHex(salt), hash: 'w'+h.toString(16) };
  }
}
function usuarios(){ return store.get('usuarios', []); }
function setUsuarios(l){ store.set('usuarios', l); }
/* Devuelve la imagen (dataURL) de firma/sello que debe salir en el PDF de una
   nota. Prioridad: 1) la imagen guardada EN la nota; 2) la firma ACTUAL del
   profesional que la creo/firmo (buscada por usuario, registro o nombre). Asi
   el sello sale en TODOS los registros apenas el profesional sube su sello. */
function resolverFirma(n){
  try{
    if(n && n.firma && /^data:image\/(png|jpeg)/.test(n.firma)) return n.firma;
    const list = usuarios();
    let u = null;
    if(n && n.creadoPor){ u = list.find(x=> (x.usuario||'').toLowerCase() === String(n.creadoPor).toLowerCase() && x.firma); }
    if(!u && n && n.registro){ u = list.find(x=> (x.registro||'') && String(x.registro)===String(n.registro) && x.firma); }
    if(!u && n && n.medico){ u = list.find(x=> x.firma && ((x.nombre||'')===n.medico || (x.usuario||'').toLowerCase()===String(n.medico).toLowerCase())); }
    if(u && u.firma && /^data:image\/(png|jpeg)/.test(u.firma)) return u.firma;
  }catch(_){}
  return (n && n.firma) || '';
}
function necesitaMaestro(){ const l=usuarios(); return l.length===0 || !l.some(u=>u.rol==='maestro' && u.hash); }
/* El link publicado (http/https en internet) es solo para entrar con usuario y
   contraseña: ahí NUNCA se ofrece crear el usuario maestro. La creación queda
   únicamente para cuando el sistema se abre en el propio PC (localhost). */
function esLinkPublico(){ try{ const h=location.hostname; return /^https?:$/.test(location.protocol) && !(h==='localhost'||h==='127.0.0.1'||h===''||/\.local$/.test(h)); }catch(e){ return false; } }
function sesionUser(){ const s=store.get('sesion',null); if(!s) return null; const u=usuarios().find(x=>x.usuario===s.usuario); return (u && u.activo && u.hash)?u:null; }
let CURRENT = null;
function can(mod){ if(CURRENT && CURRENT.rol==='maestro') return true; return !!(CURRENT && CURRENT.perms && CURRENT.perms[mod]); }
/* ¿el usuario actual puede CREAR o EDITAR una nota de este tipo? (VER siempre se permite) */
function puedeCrear(tipo){
  if(CURRENT && CURRENT.rol==='maestro') return true;
  const k = TIPO_KEY[tipo]; if(!k) return false;
  return !!(CURRENT && CURRENT.perms && CURRENT.perms.crear && CURRENT.perms.crear[k]);
}
/* ===== PRIVACIDAD: el AUXILIAR solo ve sus propias notas ===== */
function esAuxiliar(){ return !!(CURRENT && CURRENT.rol==='auxiliar'); }
function esMiNota(n){
  if(!CURRENT) return false;
  if(!esAuxiliar()) return true;                       /* los demás roles no cambian */
  return (n && (n.creadoPor||'')===CURRENT.usuario);
}
function notasVisibles(){
  const l=store.get('notas',[]);
  return esAuxiliar() ? l.filter(esMiNota) : l;
}
/* el maestro SIEMPRE tiene todos los permisos; a los demás se les completan las llaves faltantes
   conservando lo que el maestro ya les concedió */
function permsCompletos(rol, base){
  const d = defaultPerms(rol);
  const out = Object.assign({}, d, base||{});
  /* fusión profunda del mapa de creación por tipo de nota */
  out.crear = Object.assign({}, d.crear, (base&&base.crear)||{});
  if(rol==='maestro'){ Object.keys(d).forEach(k=>{ if(k!=='crear') out[k]=true; }); TIPOS_NOTA.forEach(t=> out.crear[t.key]=true); }
  return out;
}
function repararPerms(){
  const l=usuarios(); let ch=false;
  l.forEach(u=>{ const nuevo=permsCompletos(u.rol, u.perms); if(JSON.stringify(nuevo)!==JSON.stringify(u.perms||{})){ u.perms=nuevo; ch=true; } });
  if(ch) setUsuarios(l);
}

async function doLogin(usuario, clave){
  const u = usuarios().find(x=>x.usuario===usuario.toLowerCase());
  if(!u || !u.hash) return 'Usuario o contraseña incorrectos.';
  if(!u.activo) return 'Este usuario está desactivado.';
  const chk = await hashPwd(clave, u.salt);
  if(chk.hash !== u.hash) return 'Usuario o contraseña incorrectos.';
  const l=usuarios(); const t=l.find(x=>x.usuario===u.usuario); t.ultimo=new Date().toISOString(); setUsuarios(l);
  store.set('sesion', {usuario:u.usuario, ts:Date.now()});
  entrar(t); return null;
}
function entrar(u){
  CURRENT = u;
  $('gate').hidden = true;
  $('userName').textContent = u.usuario;
  $('userRole').textContent = (ROLES[u.rol]||u.rol).toUpperCase();
  aplicarPermisos();
  try{ notasAutoCerrar(); }catch(e){}
  renderAdm(); loadIps(); refreshPacList(); regMostrarTipos(); refreshMedList();
  epsRefrescarDatalist();
  if(can('config')){ renderUsr(); renderCrear(); renderUsrList(); renderEps(); segInfo(); }
  goView('home');
}
/* Refresca datos y tablas SIN cambiar de pantalla ni mover el scroll.
   Lo usa la nube cuando llega un cambio en vivo: así el usuario se queda
   justo donde estaba (no lo devuelve al inicio al crear/eliminar). No toca
   los formularios en curso (no llama renderCrear ni regMostrarTipos). */
function refrescarDatos(){
  if(!CURRENT) return;
  try{ const u=usuarios().find(x=>x.id===CURRENT.id); if(u){ CURRENT=u; } }catch(e){}
  try{ aplicarPermisos(); }catch(e){}
  try{ renderAdm(); }catch(e){}
  try{ refreshPacList(); }catch(e){}
  try{ refreshMedList(); }catch(e){}
  try{ if(typeof renderReg==='function') renderReg(); }catch(e){}
  try{ if(typeof renderAud==='function' && $('auditoria') && $('auditoria').classList.contains('sel')) renderAud(); }catch(e){}
  try{ epsRefrescarDatalist(); }catch(e){}
  try{ if(can('config')){ renderUsr(); renderUsrList(); renderEps(); } }catch(e){}
}
window.__refreshData = refrescarDatos;
function salir(){ store.set('sesion', null); CURRENT=null; mostrarGate(); }
function aplicarPermisos(){
  document.querySelectorAll('.modcard').forEach(c=>{ c.style.display = can(c.getAttribute('data-view')) ? '' : 'none'; });
}
function mostrarGate(){
  const alta = necesitaMaestro() && !esLinkPublico();
  $('gAlta').hidden = !alta; $('gLogin').hidden = alta;
  if($('gCambio')) $('gCambio').hidden = true;
  $('msgLogin').textContent=''; $('msgAlta').textContent='';
  $('gate').hidden = false;
}
$('formLogin').addEventListener('submit', async (e)=>{ e.preventDefault();
  const err = await doLogin($('inUsuario').value.trim(), $('inClave').value);
  if(err) flash($('msgLogin'), err, 'err'); else $('inClave').value='';
});
$('btnVer').addEventListener('click', ()=>{ const i=$('inClave'); i.type = i.type==='password'?'text':'password'; });
$('formAlta').addEventListener('submit', async (e)=>{ e.preventDefault();
  const usuario=$('altaUsuario').value.trim().toLowerCase(), c1=$('altaClave').value, c2=$('altaClave2').value;
  if(!/^[a-z0-9._-]{3,}$/.test(usuario)){ flash($('msgAlta'),'Usuario inválido (letras, números, punto, guion).','err'); return; }
  if(c1.length<5){ flash($('msgAlta'),'La contraseña debe tener al menos 5 caracteres.','err'); return; }
  if(c1!==c2){ flash($('msgAlta'),'Las contraseñas no coinciden.','err'); return; }
  const h = await hashPwd(c1);
  const maestro = { id:uid(), usuario, rol:'maestro', activo:true, ultimo:new Date().toISOString(), salt:h.salt, hash:h.hash, perms:defaultPerms('maestro') };
  setUsuarios([maestro]); store.set('sesion', {usuario, ts:Date.now()}); entrar(maestro);
});
$('btnSalir').addEventListener('click', salir);

/* ---------- cambiar contraseña desde el inicio (sin iniciar sesión) ---------- */
if($('btnIrCambio')){
  $('btnIrCambio').addEventListener('click', ()=>{
    $('gLogin').hidden=true; if($('gCambio')) $('gCambio').hidden=false;
    ['cbUsuario','cbActual','cbNueva','cbNueva2'].forEach(id=>{ if($(id)) $(id).value=''; });
    if($('msgCambio')) $('msgCambio').textContent='';
    if($('inUsuario') && $('cbUsuario')) $('cbUsuario').value=$('inUsuario').value.trim();
    if($('cbUsuario')) $('cbUsuario').focus();
  });
}
if($('btnVolverLogin')){
  $('btnVolverLogin').addEventListener('click', ()=>{ if($('gCambio')) $('gCambio').hidden=true; $('gLogin').hidden=false; $('msgLogin').textContent=''; });
}
if($('btnVerCb')){
  $('btnVerCb').addEventListener('click', ()=>{ const i=$('cbActual'); i.type = i.type==='password'?'text':'password'; });
}
if($('formCambio')){
  $('formCambio').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const usuario=$('cbUsuario').value.trim().toLowerCase();
    const act=$('cbActual').value, n1=$('cbNueva').value, n2=$('cbNueva2').value;
    if(!usuario){ flash($('msgCambio'),'Escriba su usuario.','err'); return; }
    const u=usuarios().find(x=>x.usuario===usuario);
    if(!u || !u.hash){ flash($('msgCambio'),'Usuario o contraseña actual incorrectos.','err'); return; }
    const chk=await hashPwd(act, u.salt);
    if(chk.hash!==u.hash){ flash($('msgCambio'),'Usuario o contraseña actual incorrectos.','err'); return; }
    if(n1.length<5){ flash($('msgCambio'),'La nueva contraseña debe tener al menos 5 caracteres.','err'); return; }
    if(n1!==n2){ flash($('msgCambio'),'Las nuevas contraseñas no coinciden.','err'); return; }
    if(n1===act){ flash($('msgCambio'),'La nueva contraseña debe ser distinta a la actual.','err'); return; }
    const h=await hashPwd(n1);
    const l=usuarios(); const t=l.find(x=>x.id===u.id);
    if(!t){ flash($('msgCambio'),'No se encontró el usuario.','err'); return; }
    t.salt=h.salt; t.hash=h.hash; setUsuarios(l);
    if(CURRENT && CURRENT.id===t.id){ CURRENT.salt=t.salt; CURRENT.hash=t.hash; }
    ['cbActual','cbNueva','cbNueva2'].forEach(id=>{ $(id).value=''; });
    flash($('msgCambio'),'Contraseña actualizada. Ya puede iniciar sesión con la nueva.','ok');
    if($('inUsuario')) $('inUsuario').value=usuario;
    setTimeout(()=>{ if($('gCambio')) $('gCambio').hidden=true; $('gLogin').hidden=false; if($('inClave')) $('inClave').focus(); }, 1400);
  });
}

/* ---------- navegación entre vistas ---------- */
const VIEW_PERM = { admision:'admision', registro:'registro', consulta:'consulta', config:'config', auditoria:'auditoria' };
function goView(name){
  /* el catálogo CIE-10 se trae solo cuando se va a usar (deja rápido el inicio) */
  try{ if(name==='admision' || name==='registro') cargarCIE10(); }catch(e){}
  if(VIEW_PERM[name] && !can(VIEW_PERM[name])){ alert('No tienes permiso para acceder a este módulo.'); return; }
  if(name==='registro') regMostrarTipos();
  /* Consulta clínica entra SIEMPRE en limpio: al llegar desde Inicio o desde
     otro módulo no debe quedar el documento, los filtros ni los resultados de
     la búsqueda anterior (evita ver datos de otro paciente por descuido). */
  if(name==='consulta'){ refreshMedList(); consultaReset(); }
  if(name==='auditoria'){ try{ renderAud(); }catch(e){} }
  document.querySelectorAll('.view').forEach(v=> v.classList.toggle('sel', v.id===name));
  window.scrollTo({top:0,behavior:'smooth'});
}
document.querySelectorAll('[data-view]').forEach(el=>{
  el.addEventListener('click', ()=> goView(el.getAttribute('data-view')));
});

/* ============================================================
   MÓDULO 1 · ADMISIÓN
   ============================================================ */
function nombrePaciente(a){ return [a.n1,a.n2,a.a1,a.a2].filter(Boolean).join(' '); }

/* ---------- Geografía de Colombia · departamentos y municipios ----------
   Alimenta el bloque "Ubicación geográfica" de la admisión. El <select> de
   municipios depende del departamento elegido. Valores por defecto:
   Colombia → Magdalena → Fundación. Formato: "Departamento":"Mun1|Mun2|..." */
const GEO_CO = {
"Amazonas":"Leticia|Puerto Nariño",
"Antioquia":"Abejorral|Abriaquí|Alejandría|Amagá|Amalfi|Andes|Angelópolis|Angostura|Anorí|Anzá|Apartadó|Arboletes|Argelia|Armenia|Barbosa|Bello|Belmira|Betania|Betulia|Briceño|Buriticá|Cáceres|Caicedo|Caldas|Campamento|Cañasgordas|Caracolí|Caramanta|Carepa|Carolina del Príncipe|Caucasia|Chigorodó|Cisneros|Ciudad Bolívar|Cocorná|Concepción|Concordia|Copacabana|Dabeiba|Donmatías|Ebéjico|El Bagre|El Carmen de Viboral|El Peñol|El Retiro|El Santuario|Entrerríos|Envigado|Fredonia|Frontino|Giraldo|Girardota|Gómez Plata|Granada|Guadalupe|Guarne|Guatapé|Heliconia|Hispania|Itagüí|Ituango|Jardín|Jericó|La Ceja|La Estrella|La Pintada|La Unión|Liborina|Maceo|Marinilla|Medellín|Montebello|Murindó|Mutatá|Nariño|Nechí|Necoclí|Olaya|Peque|Pueblorrico|Puerto Berrío|Puerto Nare|Puerto Triunfo|Remedios|Rionegro|Sabanalarga|Sabaneta|Salgar|San Andrés de Cuerquia|San Carlos|San Francisco|San Jerónimo|San José de la Montaña|San Juan de Urabá|San Luis|San Pedro de Urabá|San Pedro de los Milagros|San Rafael|San Roque|San Vicente|Santa Bárbara|Santa Fe de Antioquia|Santa Rosa de Osos|Santo Domingo|Segovia|Sonsón|Sopetrán|Támesis|Tarazá|Tarso|Titiribí|Toledo|Turbo|Uramita|Urrao|Valdivia|Valparaíso|Vegachí|Venecia|Vigía del Fuerte|Yalí|Yarumal|Yolombó|Yondó|Zaragoza",
"Arauca":"Arauca|Arauquita|Cravo Norte|Fortul|Puerto Rondón|Saravena|Tame",
"Atlántico":"Baranoa|Barranquilla|Campo de la Cruz|Candelaria|Galapa|Juan de Acosta|Luruaco|Malambo|Manatí|Palmar de Varela|Piojó|Polonuevo|Ponedera|Puerto Colombia|Repelón|Sabanagrande|Sabanalarga|Santa Lucía|Santo Tomás|Soledad|Suán|Tubará|Usiacurí",
"Bogotá D.C.":"Bogotá D.C.",
"Bolívar":"Achí|Altos del Rosario|Arenal|Arjona|Arroyohondo|Barranco de Loba|Brazuelo de Papayal|Calamar|Cantagallo|Cartagena de Indias|Cicuco|Clemencia|Córdoba|El Carmen de Bolívar|El Guamo|El Peñón|Hatillo de Loba|Magangué|Mahates|Margarita|María la Baja|Mompós|Montecristo|Morales|Norosí|Pinillos|Regidor|Río Viejo|San Cristóbal|San Estanislao|San Fernando|San Jacinto del Cauca|San Jacinto|San Juan Nepomuceno|San Martín de Loba|San Pablo|Santa Catalina|Santa Rosa|Santa Rosa del Sur|Simití|Soplaviento|Talaigua Nuevo|Tiquisio|Turbaco|Turbaná|Villanueva|Zambrano",
"Boyacá":"Almeida|Aquitania|Arcabuco|Belén|Berbeo|Betéitiva|Boavita|Boyacá|Briceño|Buenavista|Busbanzá|Caldas|Campohermoso|Cerinza|Chinavita|Chiquinquirá|Chíquiza|Chiscas|Chita|Chitaraque|Chivatá|Chivor|Ciénega|Cómbita|Coper|Corrales|Covarachía|Cubará|Cucaita|Cuítiva|Duitama|El Cocuy|El Espino|Firavitoba|Floresta|Gachantivá|Gámeza|Garagoa|Guacamayas|Guateque|Guayatá|Güicán|Iza|Jenesano|Jericó|La Capilla|La Uvita|La Victoria|Labranzagrande|Macanal|Maripí|Miraflores|Mongua|Monguí|Moniquirá|Motavita|Muzo|Nobsa|Nuevo Colón|Oicatá|Otanche|Pachavita|Páez|Paipa|Pajarito|Panqueba|Pauna|Paya|Paz del Río|Pesca|Pisba|Puerto Boyacá|Quípama|Ramiriquí|Ráquira|Rondón|Saboyá|Sáchica|Samacá|San Eduardo|San José de Pare|San Luis de Gaceno|San Mateo|San Miguel de Sema|San Pablo de Borbur|Santa María|Santa Rosa de Viterbo|Santa Sofía|Santana|Sativanorte|Sativasur|Siachoque|Soatá|Socha|Socotá|Sogamoso|Somondoco|Sora|Soracá|Sotaquirá|Susacón|Sutamarchán|Sutatenza|Tasco|Tenza|Tibaná|Tibasosa|Tinjacá|Tipacoque|Toca|Togüí|Tópaga|Tota|Tunja|Tununguá|Turmequé|Tuta|Tutazá|Úmbita|Ventaquemada|Villa de Leyva|Viracachá|Zetaquira",
"Caldas":"Aguadas|Anserma|Aranzazu|Belalcázar|Chinchiná|Filadelfia|La Dorada|La Merced|Manizales|Manzanares|Marmato|Marquetalia|Marulanda|Neira|Norcasia|Pácora|Palestina|Pensilvania|Riosucio|Risaralda|Salamina|Samaná|San José|Supía|Victoria|Villamaría|Viterbo",
"Caquetá":"Albania|Belén de los Andaquíes|Cartagena del Chairá|Curillo|El Doncello|El Paujil|Florencia|La Montañita|Milán|Morelia|Puerto Rico|San José del Fragua|San Vicente del Caguán|Solano|Solita|Valparaíso",
"Casanare":"Aguazul|Chámeza|Hato Corozal|La Salina|Maní|Monterrey|Nunchía|Orocué|Paz de Ariporo|Pore|Recetor|Sabanalarga|Sácama|San Luis de Palenque|Támara|Tauramena|Trinidad|Villanueva|Yopal",
"Cauca":"Almaguer|Argelia|Balboa|Bolívar|Buenos Aires|Cajibío|Caldono|Caloto|Corinto|El Tambo|Florencia|Guachené|Guapí|Inzá|Jambaló|La Sierra|La Vega|López de Micay|Mercaderes|Miranda|Morales|Padilla|Páez|Patía|Piamonte|Piendamó|Popayán|Puerto Tejada|Puracé|Rosas|San Sebastián|Santa Rosa|Santander de Quilichao|Silvia|Sotará|Suárez|Sucre|Timbío|Timbiquí|Toribío|Totoró|Villa Rica",
"Cesar":"Aguachica|Agustín Codazzi|Astrea|Becerril|Bosconia|Chimichagua|Chiriguaná|Curumaní|El Copey|El Paso|Gamarra|González|La Gloria|La Jagua de Ibirico|La Paz|Manaure Balcón del Cesar|Pailitas|Pelaya|Pueblo Bello|Río de Oro|San Alberto|San Diego|San Martín|Tamalameque|Valledupar",
"Chocó":"Acandí|Alto Baudó|Bagadó|Bahía Solano|Bajo Baudó|Bojayá|Cantón de San Pablo|Cértegui|Condoto|El Atrato|El Carmen de Atrato|El Carmen del Darién|Istmina|Juradó|Litoral de San Juan|Lloró|Medio Atrato|Medio Baudó|Medio San Juan|Nóvita|Nuquí|Quibdó|Río Iró|Río Quito|Riosucio|San José del Palmar|Sipí|Tadó|Unión Panamericana|Unguía",
"Cundinamarca":"Agua de Dios|Albán|Anapoima|Anolaima|Apulo|Arbeláez|Beltrán|Bituima|Bojacá|Cabrera|Cachipay|Cajicá|Caparrapí|Cáqueza|Carmen de Carupa|Chaguaní|Chía|Chipaque|Choachí|Chocontá|Cogua|Cota|Cucunubá|El Colegio|El Peñón|El Rosal|Facatativá|Fómeque|Fosca|Funza|Fúquene|Fusagasugá|Gachalá|Gachancipá|Gachetá|Gama|Girardot|Granada|Guachetá|Guaduas|Guasca|Guataquí|Guatavita|Guayabal de Síquima|Guayabetal|Gutiérrez|Jerusalén|Junín|La Calera|La Mesa|La Palma|La Peña|La Vega|Lenguazaque|Machetá|Madrid|Manta|Medina|Mosquera|Nariño|Nemocón|Nilo|Nimaima|Nocaima|Pacho|Paime|Pandi|Paratebueno|Pasca|Puerto Salgar|Pulí|Quebradanegra|Quetame|Quipile|Ricaurte|San Antonio del Tequendama|San Bernardo|San Cayetano|San Francisco|San Juan de Rioseco|Sasaima|Sesquilé|Sibaté|Silvania|Simijaca|Soacha|Sopó|Subachoque|Suesca|Supatá|Susa|Sutatausa|Tabio|Tausa|Tena|Tenjo|Tibacuy|Tibirita|Tocaima|Tocancipá|Topaipí|Ubalá|Ubaque|Ubaté|Une|Útica|Venecia|Vergara|Vianí|Villagómez|Villapinzón|Villeta|Viotá|Yacopí|Zipacón|Zipaquirá",
"Córdoba":"Ayapel|Buenavista|Canalete|Cereté|Chimá|Chinú|Ciénaga de Oro|Cotorra|La Apartada|Lorica|Los Córdobas|Momil|Montelíbano|Montería|Moñitos|Planeta Rica|Pueblo Nuevo|Puerto Escondido|Puerto Libertador|Purísima|Sahagún|San Andrés de Sotavento|San Antero|San Bernardo del Viento|San Carlos|San José de Uré|San Pelayo|Tierralta|Tuchín|Valencia",
"Guainía":"Inírida",
"Guaviare":"Calamar|El Retorno|Miraflores|San José del Guaviare",
"Huila":"Acevedo|Agrado|Aipe|Algeciras|Altamira|Baraya|Campoalegre|Colombia|El Pital|Elías|Garzón|Gigante|Guadalupe|Hobo|Íquira|Isnos|La Argentina|La Plata|Nátaga|Neiva|Oporapa|Paicol|Palermo|Palestina|Pitalito|Rivera|Saladoblanco|San Agustín|Santa María|Suaza|Tarqui|Tello|Teruel|Tesalia|Timaná|Villavieja|Yaguará",
"La Guajira":"Albania|Barrancas|Dibulla|Distracción|El Molino|Fonseca|Hatonuevo|La Jagua del Pilar|Maicao|Manaure|Riohacha|San Juan del Cesar|Uribia|Urumita|Villanueva",
"Magdalena":"Algarrobo|Aracataca|Ariguaní|Cerro de San Antonio|Chibolo|Ciénaga|Concordia|El Banco|El Piñón|El Retén|Fundación|Guamal|Nueva Granada|Pedraza|Pijiño del Carmen|Pivijay|Plato|Pueblo Viejo|Remolino|Sabanas de San Ángel|Salamina|San Sebastián de Buenavista|San Zenón|Santa Ana|Santa Bárbara de Pinto|Santa Marta|Sitionuevo|Tenerife|Zapayán|Zona Bananera",
"Meta":"Acacías|Barranca de Upía|Cabuyaro|Castilla la Nueva|Cubarral|Cumaral|El Calvario|El Castillo|El Dorado|Fuente de Oro|Granada|Guamal|La Macarena|La Uribe|Lejanías|Mapiripán|Mesetas|Puerto Concordia|Puerto Gaitán|Puerto Lleras|Puerto López|Puerto Rico|Restrepo|San Carlos de Guaroa|San Juan de Arama|San Juanito|San Martín|Villavicencio|Vista Hermosa",
"Nariño":"Aldana|Ancuyá|Arboleda|Barbacoas|Belén|Buesaco|Chachagüí|Colón|Consacá|Contadero|Córdoba|Cuaspud|Cumbal|Cumbitara|El Charco|El Peñol|El Rosario|El Tablón|El Tambo|Francisco Pizarro|Funes|Guachucal|Guaitarilla|Gualmatán|Iles|Imués|Ipiales|La Cruz|La Florida|La Llanada|La Tola|La Unión|Leiva|Linares|Los Andes|Magüí Payán|Mallama|Mosquera|Nariño|Olaya Herrera|Ospina|Pasto|Policarpa|Potosí|Providencia|Puerres|Pupiales|Ricaurte|Roberto Payán|Samaniego|San Bernardo|San José de Albán|San Lorenzo|San Pablo|San Pedro de Cartago|Sandoná|Santa Bárbara|Santacruz|Sapuyes|Taminango|Tangua|Tumaco|Túquerres|Yacuanquer",
"Norte de Santander":"Ábrego|Arboledas|Bochalema|Bucarasica|Cáchira|Cácota|Chinácota|Chitagá|Convención|Cúcuta|Cucutilla|Duranía|El Carmen|El Tarra|El Zulia|Gramalote|Hacarí|Herrán|La Esperanza|La Playa de Belén|Labateca|Los Patios|Lourdes|Mutiscua|Ocaña|Pamplona|Pamplonita|Puerto Santander|Ragonvalia|Salazar de Las Palmas|San Calixto|San Cayetano|Santiago|Santo Domingo de Silos|Sardinata|Teorama|Tibú|Toledo|Villa Caro|Villa del Rosario",
"Putumayo":"Colón|Mocoa|Orito|Puerto Asís|Puerto Caicedo|Puerto Guzmán|Puerto Leguízamo|San Francisco|San Miguel|Santiago|Sibundoy|Valle del Guamuez|Villagarzón",
"Quindío":"Armenia|Buenavista|Calarcá|Circasia|Córdoba|Filandia|Génova|La Tebaida|Montenegro|Pijao|Quimbaya|Salento",
"Risaralda":"Apía|Balboa|Belén de Umbría|Dosquebradas|Guática|La Celia|La Virginia|Marsella|Mistrató|Pereira|Pueblo Rico|Quinchía|Santa Rosa de Cabal|Santuario",
"San Andrés y Providencia":"Providencia y Santa Catalina Islas|San Andrés",
"Santander":"Aguada|Albania|Aratoca|Barbosa|Barichara|Barrancabermeja|Betulia|Bolívar|Bucaramanga|Cabrera|California|Capitanejo|Carcasí|Cepitá|Cerrito|Charalá|Charta|Chima|Chipatá|Cimitarra|Concepción|Confines|Contratación|Coromoro|Curití|El Carmen de Chucurí|El Guacamayo|El Peñón|El Playón|El Socorro|Encino|Enciso|Florián|Floridablanca|Galán|Gámbita|Girón|Guaca|Guadalupe|Guapotá|Guavatá|Güepsa|Hato|Jesús María|Jordán|La Belleza|La Paz|Landázuri|Lebrija|Los Santos|Macaravita|Málaga|Matanza|Mogotes|Molagavita|Ocamonte|Oiba|Onzaga|Palmar|Palmas del Socorro|Páramo|Piedecuesta|Pinchote|Puente Nacional|Puerto Parra|Puerto Wilches|Rionegro|Sabana de Torres|San Andrés|San Benito|San Gil|San Joaquín|San José de Miranda|San Miguel|San Vicente de Chucurí|Santa Bárbara|Santa Helena del Opón|Simacota|Suaita|Sucre|Suratá|Tona|Valle de San José|Vélez|Vetas|Villanueva|Zapatoca",
"Sucre":"Buenavista|Caimito|Chalán|Colosó|Corozal|Coveñas|El Roble|Galeras|Guaranda|La Unión|Los Palmitos|Majagual|Morroa|Ovejas|Sampués|San Antonio de Palmito|San Benito Abad|San Juan de Betulia|San Marcos|San Onofre|San Pedro|Sincé|Sincelejo|Sucre|Tolú|Tolú Viejo",
"Tolima":"Alpujarra|Alvarado|Ambalema|Anzoátegui|Armero|Ataco|Cajamarca|Carmen de Apicalá|Casabianca|Chaparral|Coello|Coyaima|Cunday|Dolores|El Espinal|Falán|Flandes|Fresno|Guamo|Herveo|Honda|Ibagué|Icononzo|Lérida|Líbano|Mariquita|Melgar|Murillo|Natagaima|Ortega|Palocabildo|Piedras|Planadas|Prado|Purificación|Rioblanco|Roncesvalles|Rovira|Saldaña|San Antonio|San Luis|Santa Isabel|Suárez|Valle de San Juan|Venadillo|Villahermosa|Villarrica",
"Valle del Cauca":"Alcalá|Andalucía|Ansermanuevo|Argelia|Bolívar|Buenaventura|Buga|Bugalagrande|Caicedonia|Cali|Calima|Candelaria|Cartago|Dagua|El Águila|El Cairo|El Cerrito|El Dovio|Florida|Ginebra|Guacarí|Jamundí|La Cumbre|La Unión|La Victoria|Obando|Palmira|Pradera|Restrepo|Riofrío|Roldanillo|San Pedro|Sevilla|Toro|Trujillo|Tuluá|Ulloa|Versalles|Vijes|Yotoco|Yumbo|Zarzal",
"Vaupés":"Carurú|Mitú|Taraira",
"Vichada":"Cumaribo|La Primavera|Puerto Carreño|Santa Rosalía"
};
const DEPARTAMENTOS_CO = Object.keys(GEO_CO);
function municipiosDe(depto){ return String(GEO_CO[depto]||'').split('|').filter(Boolean); }
function llenarSelect(el, valores, valorSel){
  if(!el) return;
  el.innerHTML='';
  valores.forEach(function(v){ const o=document.createElement('option'); o.value=v; o.textContent=v; el.appendChild(o); });
  if(valorSel && valores.indexOf(valorSel)>=0) el.value=valorSel;
}
function admPintarMunicipios(sel){
  const dep=$('admDepto') ? $('admDepto').value : 'Magdalena';
  const lista=municipiosDe(dep);
  llenarSelect($('admMunicipio'), lista, sel || lista[0] || '');
}
function admPintarDepartamentos(dep, mun){
  const dpto=(dep && GEO_CO[dep]) ? dep : 'Magdalena';
  llenarSelect($('admDepto'), DEPARTAMENTOS_CO, dpto);
  admPintarMunicipios(mun || (dpto==='Magdalena' ? 'Fundación' : ''));
}

/* ---------- estado de la atención ----------
   Toda admisión nueva nace "activa". Al cerrar / dar de alta pasa a "cerrada"
   y deja de contar como atención vigente, pero NO se borra: el registro y sus
   notas se conservan. Las admisiones creadas antes de este cambio no tienen el
   campo, por eso se consideran activas. */
function admEstado(a){ return (a && a.estado==='cerrada') ? 'cerrada' : 'activa'; }
function atencionesActivas(){ return store.get('admisiones',[]).filter(a=> admEstado(a)==='activa'); }
function atencionActivaDeDoc(doc, exceptoId){
  doc=(doc||'').trim(); if(!doc) return null;
  return store.get('admisiones',[]).find(a=> (a.doc||'').trim()===doc && admEstado(a)==='activa' && a.id!==exceptoId) || null;
}
const MSG_ADM_DUP = 'Este paciente ya cuenta con una atención domiciliaria activa. Puedes evolucionarlo o editar sus datos desde "Atenciones activas".';
function normalizaTxt(s){
  return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
}
function ubicacionAdm(a){
  const ub=[a.municipio,a.departamento].filter(Boolean).join(', ');
  if(ub) return ub + (a.barrio ? (' - '+a.barrio) : '');
  return a.barrio || '';
}
function fechaAdmInput(val){
  if(!val) return '';
  if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/.test(val)) return String(val).replace('T',' ');   /* formato del input */
  return isoToLocalInput(val);                                   /* ISO antiguo/UTC */
}
/* aviso visible debajo del documento cuando ya existe una atención activa */
function mostrarAvisoDuplicado(a){
  const w=$('admDupWarn'), inp=$('admDoc');
  if(!w) return;
  if(!a){ w.hidden=true; w.textContent=''; if(inp) inp.classList.remove('bad'); return; }
  w.hidden=false;
  w.textContent='⚠ '+MSG_ADM_DUP+' (Atención activa desde '+fmtFecha(a.fecha)+')';
  if(inp) inp.classList.add('bad');
}
function verificarDuplicado(){
  const a=atencionActivaDeDoc($('admDoc') ? $('admDoc').value : '', editAdmId);
  mostrarAvisoDuplicado(a);
  return a;
}

/* ---------- tabla de "Atenciones activas" (modal) ---------- */
function renderAdm(){
  const tb=$('atnTb'); if(!tb) return;
  const q=normalizaTxt($('atnBuscar') ? $('atnBuscar').value : '');
  const todas=atencionesActivas();
  const lista=todas
    .filter(a=> !q || normalizaTxt(nombrePaciente(a)).indexOf(q)>=0 || normalizaTxt(a.doc||'').indexOf(q)>=0)
    .sort((a,b)=> String(b.fecha||'').localeCompare(String(a.fecha||'')));
  if($('atnCount')){
    $('atnCount').textContent = q
      ? (lista.length+' de '+todas.length+' atención(es) activa(s)')
      : (lista.length + (lista.length===1 ? ' atención activa' : ' atenciones activas'));
  }
  tb.innerHTML='';
  if(!lista.length){
    const tr=document.createElement('tr');
    const c=td(q ? 'No hay atenciones activas que coincidan con la búsqueda.' : 'No hay atenciones activas en este momento.');
    c.colSpan=6; c.className='vacio'; tr.appendChild(c); tb.appendChild(tr); return;
  }
  lista.forEach(a=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(fmtFecha(a.fecha)));
    const celPac=document.createElement('td');
    celPac.textContent=nombrePaciente(a);
    const sub=document.createElement('span'); sub.className='hint'; sub.style.display='block'; sub.style.margin='0';
    sub.textContent=(a.tipoDoc||'')+' '+(a.doc||'');
    celPac.appendChild(sub);
    tr.appendChild(celPac);
    tr.appendChild(td(ubicacionAdm(a)));
    const ac=document.createElement('td');
    if(a.acompanante || a.telAcomp){
      ac.textContent=(a.acompanante||'—') + (a.parentesco ? (' ('+a.parentesco+')') : '');
      if(a.telAcomp){
        const sp=document.createElement('span'); sp.className='hint'; sp.style.display='block'; sp.style.margin='0';
        sp.textContent='Tel. '+a.telAcomp; ac.appendChild(sp);
      }
    } else { ac.textContent='—'; }
    tr.appendChild(ac);
    tr.appendChild(td(a.dx));
    const acc=document.createElement('td'); acc.className='right';
    const accbox=document.createElement('div');
    accbox.style.cssText='display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end';
    if(can('editar')){
      const be=document.createElement('button'); be.type='button'; be.className='btn ghost mini'; be.textContent='Editar';
      be.addEventListener('click', ()=>{ cerrarAtenciones(); cargarAdm(a.id); });
      accbox.appendChild(be);
    }
    const ba=document.createElement('button'); ba.type='button'; ba.className='btn ghost mini'; ba.textContent='Cerrar / Dar de alta';
    ba.addEventListener('click', ()=> darAltaAdm(a));
    accbox.appendChild(ba);
    const bd=document.createElement('button'); bd.type='button'; bd.className='btn del mini'; bd.textContent='Eliminar';
    bd.addEventListener('click', ()=> eliminarAdm(a));
    accbox.appendChild(bd);
    acc.appendChild(accbox);
    tr.appendChild(acc);
    tb.appendChild(tr);
  });
}
function abrirAtenciones(){
  if($('atnBuscar')) $('atnBuscar').value='';
  renderAdm();
  if($('ovAtn')) $('ovAtn').hidden=false;
  setTimeout(()=>{ if($('atnBuscar')) $('atnBuscar').focus(); },60);
}
function cerrarAtenciones(){ if($('ovAtn')) $('ovAtn').hidden=true; }
function eliminarAdm(a){
  if(!confirm('¿Eliminar la admisión de '+nombrePaciente(a)+'?\n\nSe borra el registro de la admisión. Sus notas clínicas y evoluciones NO se borran.')) return;
  store.set('admisiones', store.get('admisiones',[]).filter(x=>x.id!==a.id));
  if(editAdmId===a.id) cancelarEdicionAdm();
  renderAdm(); refreshPacList();
  flash($('admMsg'),'Admisión eliminada. Las notas del paciente se conservan.','ok');
}
function darAltaAdm(a){
  if(!confirm('¿Cerrar (dar de alta) la atención domiciliaria de '+nombrePaciente(a)+'?\n\nLa atención deja de figurar como activa, pero el registro y sus notas se conservan en el historial.')) return;
  const l=store.get('admisiones',[]); const r=l.find(x=>x.id===a.id);
  if(!r){ renderAdm(); return; }
  r.estado='cerrada';
  r.fechaCierre=new Date().toISOString();
  r.cerradoPor=(CURRENT && CURRENT.usuario)||'';
  store.set('admisiones',l);
  if(editAdmId===a.id) cancelarEdicionAdm();
  renderAdm(); refreshPacList();
  flash($('admMsg'),'Atención cerrada. El paciente quedó dado de alta.','ok');
}

/* ---------- formulario de admisión ---------- */
let editAdmId = null;

/* lee todos los campos del formulario de admisión */
function datosAdmForm(){
  const v=id=> ($(id) ? $(id).value : '');
  return {
    tipoDoc: v('admTipoDoc'),
    doc: v('admDoc').trim(),
    n1: v('admN1').trim(), n2: v('admN2').trim(),
    a1: v('admA1').trim(), a2: v('admA2').trim(),
    nac: v('admNac'), sexo: v('admSexo'),
    tel: v('admTel').trim(),
    eps: v('admEps').trim(), regimen: v('admReg'),
    ingreso: 'Atención domiciliaria',
    dx: v('admDx').trim(),
    pais: v('admPais') || 'Colombia',
    departamento: v('admDepto'),
    municipio: v('admMunicipio'),
    barrio: v('admBarrio').trim(),
    dir: v('admDir').trim(),
    acompanante: v('admAcompNombre').trim(),
    parentesco: v('admAcompParentesco'),
    telAcomp: v('admAcompTel').trim(),
    obs: v('admObs').trim()
  };
}

/* ---------- CIE-10 vigente: catálogo y validación del diagnóstico ----------
   El catálogo completo (14.400 códigos) va en un archivo aparte (cie10.js) y se
   carga SOLO cuando se necesita: al entrar a Admisión/Registro o al tocar el
   campo del diagnóstico. Antes se armaban 14.000 opciones al iniciar y eso era
   lo que ponía lento el sistema. */
const CIE10_ARCHIVO = 'cie10.js';
let CIE10_ESTADO = 'inicial';        /* inicial | cargando | listo | error */
let CIE10_ESPERA = [];
let CIE10_MAPA = null;
let CIE10_POR_NOMBRE = null;
let CIE10_FILAS = null;

function cie10Mapa(){
  if(CIE10_MAPA) return CIE10_MAPA;
  CIE10_MAPA = new Map();
  const arr = Array.isArray(window.CIE10) ? window.CIE10 : [];
  arr.forEach(it=>{
    const c=String((it&&it[0])||'').toUpperCase().replace(/[.\s]/g,'');
    if(c) CIE10_MAPA.set(c, (it[1]||''));
  });
  return CIE10_MAPA;
}
function cie10Norm(t){
  return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
}
function cie10Nombres(){
  if(CIE10_POR_NOMBRE) return CIE10_POR_NOMBRE;
  CIE10_POR_NOMBRE = new Map();
  cie10Mapa().forEach((desc,cod)=>{ const k=cie10Norm(desc); if(k && !CIE10_POR_NOMBRE.has(k)) CIE10_POR_NOMBRE.set(k,cod); });
  return CIE10_POR_NOMBRE;
}
function cie10Filas(){
  if(CIE10_FILAS) return CIE10_FILAS;
  CIE10_FILAS = [];
  cie10Mapa().forEach((d,c)=> CIE10_FILAS.push({ c:c, d:d, n:cie10Norm(d) }));
  CIE10_FILAS.sort((a,b)=> a.c<b.c ? -1 : (a.c>b.c ? 1 : 0));
  return CIE10_FILAS;
}
/* arma los indices en un rato libre para que el primer tecleo no espere */
function cie10Preparar(){
  const f=()=>{ try{ cie10Filas(); cie10Nombres(); }catch(e){} };
  if(window.requestIdleCallback){ try{ requestIdleCallback(f, {timeout:2000}); return; }catch(e){} }
  setTimeout(f, 80);
}
/* carga el catálogo completo una sola vez (no bloquea: se avisa por callback) */
function cargarCIE10(cb){
  if(typeof cb==='function') CIE10_ESPERA.push(cb);
  if(CIE10_ESTADO==='listo' || CIE10_ESTADO==='cargando' || CIE10_ESTADO==='error'){ cie10CorrerEspera(); return; }
  CIE10_ESTADO='cargando';
  const sc=document.createElement('script');
  sc.src=CIE10_ARCHIVO; sc.async=true;
  sc.onload=function(){
    if(Array.isArray(window.CIE10_COMPLETO) && window.CIE10_COMPLETO.length){
      const base=Array.isArray(window.CIE10) ? window.CIE10 : [];
      const vistos=new Set(base.map(x=>x[0]));
      const extra=[];
      window.CIE10_COMPLETO.forEach(it=>{
        if(it && it[0] && it[1] && !vistos.has(it[0])){ extra.push(it); vistos.add(it[0]); }
      });
      window.CIE10 = base.concat(extra);
      window.CIE10_COMPLETO = null;          /* libera memoria */
      CIE10_MAPA=null; CIE10_POR_NOMBRE=null; CIE10_FILAS=null;
      CIE10_ESTADO='listo';
      cie10Preparar();
    }else{
      CIE10_ESTADO='error';
    }
    cie10CorrerEspera();
  };
  sc.onerror=function(){ CIE10_ESTADO='error'; cie10CorrerEspera(); };
  document.head.appendChild(sc);
}
function cie10CorrerEspera(){
  const lista=CIE10_ESPERA; CIE10_ESPERA=[];
  lista.forEach(f=>{ try{ f(); }catch(e){} });
  try{ cie10Pintar(); }catch(e){}
}
/* saca el código exacto de lo escrito: "I69.3", "i693", "I693 - Secuelas..." */
function cie10Codigo(txt){
  const bruto=String(txt||'').trim();
  if(!bruto) return '';
  let token=bruto.split(/\s+-\s+|\s+/)[0];
  token=token.toUpperCase().replace(/[.:;,]+$/,'').replace(/[.\s]/g,'');
  if(!/^[A-Z]\d{2}[0-9X]?$/.test(token)) return '';
  if(token.length===3) token+='X';
  return token;
}
/* resuelve lo escrito: ok / vacio / ambiguo / no / sin-catalogo */
function cie10Resolver(txt){
  const v=String(txt||'').trim();
  if(!v) return { estado:'vacio' };
  const mapa=cie10Mapa();
  if(!mapa.size) return { estado:'sin-catalogo' };
  const cod=cie10Codigo(v);
  if(cod && mapa.has(cod)) return { estado:'ok', cod, desc:mapa.get(cod) };
  const k=cie10Norm(v), idx=cie10Nombres();
  if(k){
    if(idx.has(k)){ const c=idx.get(k); return { estado:'ok', cod:c, desc:mapa.get(c) }; }
    const hits=[], gener=[];
    idx.forEach((c,nom)=>{
      if(nom.indexOf(k)!==0) return;
      hits.push(c);
      if(/^\s*[\(,]/.test(nom.slice(k.length))) gener.push(c);
    });
    if(hits.length===1) return { estado:'ok', cod:hits[0], desc:mapa.get(hits[0]) };
    if(gener.length===1) return { estado:'ok', cod:gener[0], desc:mapa.get(gener[0]) };
    if(hits.length>1) return { estado:'ambiguo', cods:hits.slice(0,4) };
  }
  return { estado:'no' };
}
function cie10Hint(el){
  if(!el) return null;
  const id='hint_'+el.id;
  let h=$(id);
  if(!h){
    h=document.createElement('div'); h.id=id;
    /* altura fija: así el aviso nunca mueve los botones (antes el botón se
       corría justo antes del clic y el primer clic no hacía nada) */
    h.style.cssText='margin-top:3px;font-size:11.5px;line-height:1.3;height:30px;overflow:hidden';
    if(el.parentNode) el.parentNode.appendChild(h);
  }
  return h;
}
/* mensaje en vivo debajo del campo */
function cie10Pintar(){
  const el=$('admDx'); if(!el) return;
  const h=cie10Hint(el); if(!h) return;
  const v=String(el.value||'').trim();
  if(!v){ h.textContent=''; return; }
  const mapa=cie10Mapa();
  if(!mapa.size){
    h.style.color=(CIE10_ESTADO==='error')?'#c0392b':'#5b6b7c';
    h.textContent=(CIE10_ESTADO==='error')?'No se pudo cargar la lista CIE-10 (falta el archivo cie10.js).':'';
    return;
  }
  const c=cie10Codigo(v);
  if(c && mapa.has(c)){
    h.style.color='#0b7fa6'; h.textContent='✓ '+c+' — '+mapa.get(c);
    el.classList.remove('bad');
  }else if(c){
    h.style.color='#c0392b'; h.textContent='✗ Ese código no está en el catálogo CIE-10 (ej. I693).';
  }else{
    h.style.color='#5b6b7c'; h.textContent='Escriba el código o el nombre y elíjalo de la lista.';
  }
}
/* aviso detallado (al salir del campo o al intentar guardar) */
function cie10Avisar(r){
  const el=$('admDx'); if(!el) return;
  const h=cie10Hint(el); if(!h) return;
  const mapa=cie10Mapa();
  if(r && r.estado==='ambiguo'){
    h.style.color='#8a5a00';
    h.textContent='Hay varios CIE-10 con ese nombre: '+r.cods.map(c=>c+' — '+mapa.get(c)).join(' / ')+'. Escriba el código exacto.';
  }else if(r && r.estado==='no'){
    h.style.color='#c0392b';
    h.textContent='✗ Ese código no está en el catálogo CIE-10 (ej. I693).';
  }else{
    cie10Pintar();
  }
}
/* buscador rápido de CIE-10. Devuelve hasta "max" filas en "lista" y en
   "cuenta.total" cuántas coincidencias hay en total (para avisar "mostrando
   X de Y" y poder bajar por toda la lista sin cortarse en 25). */
function cie10Buscar(q, max){
  const cuenta={ total:0 };
  const k=cie10Norm(q);
  if(!k || k.length<2) return { lista:[], total:0 };
  const qc=String(q||'').toUpperCase().replace(/[.\s]/g,'');
  const out=[], vistos=new Set(), filas=cie10Filas();
  const push=f=>{ if(!vistos.has(f.c)){ vistos.add(f.c); cuenta.total++; if(out.length<max) out.push(f); } };
  /* código: "J0", "J00", "I10X"... (empieza por letra y sigue con dígitos/X) */
  if(/^[A-Z][0-9X]{0,3}$/.test(qc)){
    /* la lista esta ordenada por codigo: salto binario al primer codigo que empieza igual */
    let lo=0, hi=filas.length-1, pos=filas.length;
    while(lo<=hi){ const mid=(lo+hi)>>1; if(filas[mid].c>=qc){ pos=mid; hi=mid-1; } else lo=mid+1; }
    for(let i=pos;i<filas.length;i++){
      if(filas[i].c.slice(0,qc.length)!==qc) break;
      push(filas[i]);
    }
  }
  /* nombre: todas las descripciones que contengan lo escrito */
  for(let i=0;i<filas.length;i++){ if(filas[i].n.indexOf(k)>=0) push(filas[i]); }
  return { lista:out, total:cuenta.total };
}
/* lista de sugerencias propia (rápida) en cualquier campo CIE-10.
   - Se ancla al campo y se reubica al hacer scroll (antes: cualquier scroll
     cerraba la lista, por eso no se podía bajar a ver las opciones de abajo).
   - Si abajo no cabe, se abre hacia arriba.
   - Muestra todas las coincidencias (hasta 200) y avisa si hay más. */
function cie10AutocompletarEn(el){
  if(!el || el.dataset.cieac==='1') return;
  el.dataset.cieac='1';
  el.removeAttribute('list');
  el.setAttribute('autocomplete','off');
  const LIMITE=200;
  const box=document.createElement('div');
  box.style.cssText='position:fixed;z-index:80;display:none;background:#fff;border:1px solid #cfd8e3;border-radius:10px;box-shadow:0 10px 26px rgba(19,41,61,.18);overflow:auto;overscroll-behavior:contain;font-size:12.5px;line-height:1.35';
  document.body.appendChild(box);
  let items=[], sel=-1, total=0;
  const cerrar=()=>{ box.style.display='none'; sel=-1; };
  const ubicar=()=>{
    const r=el.getBoundingClientRect();
    const m=8;
    const abajo=window.innerHeight - r.bottom - m;
    const arriba=r.top - m;
    box.style.width=Math.max(300, Math.round(r.width))+'px';
    box.style.left=Math.max(8, Math.round(r.left))+'px';
    if(abajo >= 180 || abajo >= arriba){
      box.style.top=Math.round(r.bottom+4)+'px';
      box.style.bottom='auto';
      box.style.maxHeight=Math.max(120, Math.min(300, abajo))+'px';
    }else{
      box.style.bottom=Math.round(window.innerHeight - r.top + 4)+'px';
      box.style.top='auto';
      box.style.maxHeight=Math.max(120, Math.min(300, arriba))+'px';
    }
  };
  const pintarLista=()=>{
    if(!items.length){ cerrar(); return; }
    let html='';
    items.forEach((f,i)=>{
      const bg=(i===sel)?'background:#e8f4fa;':'';
      html+='<div data-i="'+i+'" style="padding:6px 10px;cursor:pointer;border-bottom:1px solid #eef2f7;'+bg+'"><b>'+escapaHtml(f.c)+'</b> — '+escapaHtml(f.d)+'</div>';
    });
    if(total>items.length){
      html+='<div style="padding:7px 10px;color:#5b6b7c;font-size:11.5px;background:#f4f9fd">Mostrando '+items.length+' de '+total+' coincidencias. Escriba más letras para acotar la lista.</div>';
    }
    box.innerHTML=html;
    ubicar(); box.style.display='block';
  };
  const elegir=i=>{
    const f=items[i]; if(!f) return;
    el.value=f.c+' - '+f.d; cerrar(); cie10Pintar();
    try{ el.dispatchEvent(new Event('change',{bubbles:true})); }catch(e){}
  };
  const buscar=()=>{
    const v=String(el.value||'').trim();
    if(v.length<2){ items=[]; total=0; cerrar(); return; }
    if(CIE10_ESTADO!=='listo'){ cargarCIE10(()=>{ if(document.activeElement===el) buscar(); }); }
    const r=cie10Buscar(v,LIMITE);
    items=r.lista; total=r.total; sel=items.length?0:-1; pintarLista();
  };
  let timer=null;
  const buscarLuego=()=>{ clearTimeout(timer); timer=setTimeout(buscar, 70); };
  el.addEventListener('input', buscarLuego);
  el.addEventListener('focus', ()=>{ cargarCIE10(); if(String(el.value||'').trim().length>=2) buscar(); });
  el.addEventListener('blur', ()=> setTimeout(cerrar, 130));
  box.addEventListener('mousedown', ev=>{
    const d=ev.target && ev.target.closest ? ev.target.closest('[data-i]') : null;
    if(d){ ev.preventDefault(); elegir(parseInt(d.getAttribute('data-i'),10)); }
  });
  el.addEventListener('keydown', ev=>{
    if(box.style.display!=='block' || !items.length){
      if(ev.key==='ArrowDown' && String(el.value||'').trim().length>=2){ ev.preventDefault(); clearTimeout(timer); buscar(); }
      return;
    }
    if(ev.key==='ArrowDown'){ ev.preventDefault(); sel=(sel+1)%items.length; pintarLista();
      const act=box.querySelector('[data-i="'+sel+'"]'); if(act && act.scrollIntoView) act.scrollIntoView({block:'nearest'}); }
    else if(ev.key==='ArrowUp'){ ev.preventDefault(); sel=(sel-1+items.length)%items.length; pintarLista();
      const act=box.querySelector('[data-i="'+sel+'"]'); if(act && act.scrollIntoView) act.scrollIntoView({block:'nearest'}); }
    else if(ev.key==='Enter'){ if(sel>=0){ ev.preventDefault(); elegir(sel); } }
    else if(ev.key==='Escape'){ cerrar(); }
  });
  /* el scroll DENTRO de la lista no la cierra; si se mueve la pantalla (modal),
     la lista acompaña al campo. Si el campo sale de vista, se cierra. */
  window.addEventListener('scroll', ev=>{
    if(box.style.display!=='block') return;
    if(ev && ev.target && ev.target.nodeType===1 && box.contains(ev.target)) return;
    const r=el.getBoundingClientRect();
    if(r.bottom<0 || r.top>window.innerHeight){ cerrar(); return; }
    ubicar();
  }, true);
  window.addEventListener('resize', ()=>{ if(box.style.display==='block') ubicar(); });
}
function escapaHtml(t){
  return String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function cie10Autocompletar(){
  document.querySelectorAll('input[list="cie10DL"]').forEach(el=>{ try{ cie10AutocompletarEn(el); }catch(e){} });
}
/* al salir del campo se completa con el código y el nombre oficiales */
if($('admDx')){
  $('admDx').addEventListener('blur', ()=>{
    const el=$('admDx'); const r=cie10Resolver(el.value); const mapa=cie10Mapa();
    if(r.estado==='ok' && r.cod) el.value=r.cod+' - '+mapa.get(r.cod);
    cie10Avisar(r);
  });
}
cie10Autocompletar();

/* Campos OBLIGATORIOS de la admisión: son exactamente los que llevan * rojo
   en la etiqueta. No se puede guardar ni actualizar una admisión si alguno
   queda vacío (tampoco en modo edición). */
const ADM_OBLIGATORIOS = [
  ['admTipoDoc','Tipo de documento'],
  ['admDoc','Número de documento'],
  ['admN1','Primer nombre'],
  ['admA1','Primer apellido'],
  ['admNac','Fecha de nacimiento'],
  ['admSexo','Sexo'],
  ['admTel','Teléfono'],
  ['admEps','EPS / Aseguradora'],
  ['admReg','Régimen'],
  ['admDx','Diagnóstico de ingreso (CIE-10)'],
  ['admPais','País'],
  ['admDepto','Departamento'],
  ['admMunicipio','Municipio'],
  ['admBarrio','Barrio'],
  ['admDir','Dirección']
];
/* valor real de un campo: recorta espacios y trata "—" como vacío en las listas */
function valorObligatorio(el){
  if(!el) return '';
  const v=String(el.value==null?'':el.value).trim();
  if(el.tagName==='SELECT' && (v===''||v==='—'||v==='-')) return '';
  return v;
}
/* revisa todos los obligatorios, pinta en rojo los que faltan y devuelve la lista */
function validarAdmision(){
  const faltan=[]; let primero=null;
  ADM_OBLIGATORIOS.forEach(([id,etiqueta])=>{
    const el=$(id);
    const ok=!!valorObligatorio(el);
    if(el) el.classList.toggle('bad', !ok);
    if(!ok){ faltan.push(etiqueta); if(!primero && el) primero=el; }
  });
  /* el diagnóstico de ingreso debe ser un CIE-10 del catálogo vigente */
  const dx=$('admDx');
  if(dx && String(dx.value||'').trim()){
    if(CIE10_ESTADO!=='listo' && CIE10_ESTADO!=='error') cargarCIE10();
    const r=cie10Resolver(dx.value);
    if(r.estado==='sin-catalogo'){
      if(CIE10_ESTADO!=='error'){
        faltan.push('Catálogo CIE-10 cargando: espere un segundo y guarde de nuevo');
        if(!primero) primero=dx;
      }
    }else if(r.estado!=='ok'){
      dx.classList.add('bad');
      const escrito=String(dx.value).trim().slice(0,40);
      faltan.push('Diagnóstico de ingreso (CIE-10) — «'+escrito+'» ' + (r.estado==='ambiguo' ? 'coincide con varios códigos: escriba el código exacto' : 'no está en el catálogo'));
      try{ cie10Avisar(r); }catch(e){}
      if(!primero) primero=dx;
    }
  }
  return { faltan, primero };
}
/* al corregir un campo se le quita la marca roja */
['input','change'].forEach(t=> $('formAdm').addEventListener(t, (ev)=>{
  const el=ev.target; if(el && el.classList && el.classList.contains('bad') && valorObligatorio(el)) el.classList.remove('bad');
}, true));

$('formAdm').addEventListener('submit', (e)=>{
  e.preventDefault();
  const rev=validarAdmision();
  if(rev.faltan.length){
    flash($('admMsg'), 'Faltan datos obligatorios: '+rev.faltan.join(', ')+'.','err');
    alert('Faltan datos obligatorios de la admisión:\n\n• '+rev.faltan.join('\n• ')+'\n\nComplete los campos marcados con * (rojo) para poder guardar.');
    if(rev.primero){
      try{ rev.primero.scrollIntoView({behavior:'smooth',block:'center'}); }catch(_){}
      try{ rev.primero.focus({preventScroll:true}); }catch(_){ try{ rev.primero.focus(); }catch(__){} }
    }
    return;
  }
  const f=datosAdmForm();

  /* --- anti-duplicados: un paciente solo puede tener UNA atención activa --- */
  const dup=atencionActivaDeDoc(f.doc, editAdmId);
  if(dup){
    mostrarAvisoDuplicado(dup);
    flash($('admMsg'), MSG_ADM_DUP, 'err');
    alert(MSG_ADM_DUP);
    return;
  }
  mostrarAvisoDuplicado(null);

  if(editAdmId){
    if(!can('editar')){ flash($('admMsg'),'No tienes permiso para editar admisiones.','err'); return; }
    const l=store.get('admisiones',[]); const r=l.find(x=>x.id===editAdmId);
    if(!r){ cancelarEdicionAdm(); flash($('admMsg'),'La admisión ya no existe.','err'); renderAdm(); return; }
    Object.assign(r, f);
    if($('admFecha') && $('admFecha').value) r.fecha=$('admFecha').value;
    r.estado = r.estado || 'activa';
    r.editadoPor=(CURRENT&&CURRENT.usuario)||''; r.editadoEl=new Date().toISOString();
    store.set('admisiones',l);
    /* al actualizar, el formulario se autolimpia: queda listo para una nueva admisión */
    cancelarEdicionAdm(); limpiarAdm(false);
    flash($('admMsg'),'Admisión actualizada correctamente.','ok');
    renderAdm(); refreshPacList(); return;
  }

  const reg=Object.assign({
    id:uid(),
    fecha:(($('admFecha')&&$('admFecha').value)||new Date().toISOString()),
    estado:'activa',
    creadoPor:(CURRENT&&CURRENT.usuario)||'',
    creadoEl:new Date().toISOString()
  }, f);
  const l=store.get('admisiones',[]); l.push(reg); store.set('admisiones',l);
  flash($('admMsg'),'Admisión guardada correctamente.','ok');
  limpiarAdm(true); renderAdm(); refreshPacList();
});

function cargarAdm(id){
  const a=store.get('admisiones',[]).find(x=>x.id===id); if(!a) return;
  const set=(elId,val)=>{ if($(elId)) $(elId).value=val; };
  const setSel=(elId,val)=>{ const el=$(elId); if(el && val!=null && val!=='') el.value=val; };
  setSel('admTipoDoc', a.tipoDoc||'CC');
  set('admDoc', a.doc||''); set('admN1', a.n1||''); set('admN2', a.n2||'');
  set('admA1', a.a1||''); set('admA2', a.a2||''); set('admNac', a.nac||'');
  setSel('admSexo', a.sexo||'');
  set('admTel', a.tel||''); set('admEps', a.eps||''); setSel('admReg', a.regimen||'Contributivo');
  setSel('admIng', 'Atención domiciliaria');
  set('admFecha', fechaAdmInput(a.fecha)); set('admDx', a.dx||'');
  setSel('admPais','Colombia');
  admPintarDepartamentos(a.departamento||'Magdalena', a.municipio||'');
  set('admBarrio', a.barrio||''); set('admDir', a.dir||'');
  set('admAcompNombre', a.acompanante||'');
  setSel('admAcompParentesco', a.parentesco||'');
  set('admAcompTel', a.telAcomp||'');
  set('admObs', a.obs||'');
  editAdmId=id; $('admGuardar').textContent='Actualizar admisión';
  $('admLimpiar').textContent='Cancelar edición';
  mostrarAvisoDuplicado(null);
  flash($('admMsg'),'Editando una admisión existente. Guarda para aplicar los cambios.','ok');
  window.scrollTo({top:0,behavior:'smooth'});
}
function cancelarEdicionAdm(){
  editAdmId=null;
  if($('admGuardar')) $('admGuardar').textContent='Guardar admisión';
  if($('admLimpiar')) $('admLimpiar').textContent='Limpiar';
}
function limpiarAdm(keepFecha){
  ['admDoc','admN1','admN2','admA1','admA2','admNac','admTel','admEps','admDx','admObs',
   'admBarrio','admDir','admAcompNombre','admAcompTel'].forEach(id=>{
    if($(id)){ $(id).value=''; $(id).classList.remove('bad'); }
  });
  if($('admTipoDoc')) $('admTipoDoc').value='CC';
  if($('admSexo')) $('admSexo').value='';
  if($('admReg')) $('admReg').value='Contributivo';
  if($('admIng')) $('admIng').value='Atención domiciliaria';
  if($('admAcompParentesco')) $('admAcompParentesco').value='';
  if($('admPais')) $('admPais').value='Colombia';
  admPintarDepartamentos('Magdalena','Fundación');
  mostrarAvisoDuplicado(null);
  if(!keepFecha && $('admFecha')){
    const n=new Date(); n.setMinutes(n.getMinutes()-n.getTimezoneOffset());
    $('admFecha').value=n.toISOString().slice(0,16).replace('T',' ');   /* el campo es de solo lectura: se deja la hora actual */
  }
}
$('admLimpiar').addEventListener('click', ()=>{ limpiarAdm(false); cancelarEdicionAdm(); flash($('admMsg'),''); });
if($('admDoc')) $('admDoc').addEventListener('blur', verificarDuplicado);
if($('admDepto')) $('admDepto').addEventListener('change', ()=> admPintarMunicipios());
if($('admVerActivas')) $('admVerActivas').addEventListener('click', abrirAtenciones);
if($('atnX')) $('atnX').addEventListener('click', cerrarAtenciones);
if($('atnBuscar')) $('atnBuscar').addEventListener('input', renderAdm);
if($('ovAtn')) $('ovAtn').addEventListener('click', (e)=>{ if(e.target===$('ovAtn')) cerrarAtenciones(); });
document.addEventListener('keydown', (e)=>{ if(e.key==='Escape' && $('ovAtn') && !$('ovAtn').hidden) cerrarAtenciones(); });

/* ============================================================
   MÓDULO 2 · REGISTRO MÉDICO (flujo simple por tipo + paciente)
   ============================================================ */
let regTipo = null;          /* tipo de nota elegido */
let regPac  = null;          /* {nombre, doc} paciente resuelto */
let regMesSel = null;        /* mes elegido en el filtro: 'AAAA-MM' o 'todos' */
let editNotaId = null;       /* id de la nota en edición (modal) */
let soloLectura = false;     /* true cuando se abre una nota en modo ver (sin permiso de crear) */
let finalizarPendiente = false; /* true cuando el usuario pulsó "Finalizar" y hay que cerrar la nota al guardar */

/* índice de pacientes a partir de admisiones (y notas previas) */
function indicePacientes(){
  const map=new Map();
  store.get('admisiones',[]).forEach(a=>{ const doc=(a.doc||'').trim(); const nom=nombrePaciente(a); if(doc && !map.has(doc)) map.set(doc,nom); });
  notasVisibles().forEach(n=>{ const doc=(n.doc||'').trim(); if(doc && !map.has(doc)) map.set(doc,n.pac||''); });
  return map;
}
/* llena el datalist con "Nombre (documento)" */
function refreshPacList(){
  const dl=$('pacFull'); if(!dl) return; dl.innerHTML='';
  indicePacientes().forEach((nom,doc)=>{ const o=document.createElement('option'); o.value=(nom?nom+' ':'')+'('+doc+')'; dl.appendChild(o); });
}
/* vuelve al listado de tipos */
function regMostrarTipos(){
  regTipo=null; regPac=null;
  regOcultarSugerencias();
  $('regTipos').hidden=false; $('regPanel').hidden=true;
}
/* abre el panel de un tipo concreto */
function regAbrirTipo(tipo){
  regTipo=tipo; regPac=null; regMesSel=null;
  $('regTipoTit').textContent=tipo;
  $('regBuscar').value=''; $('regPacNom').value=''; $('regPacDoc').value='';
  $('regNueva').disabled=true; flash($('regMsg'),'');
  regPrepararBuscador(); regOcultarSugerencias();   /* búsqueda explícita (sin auto-selección) */
  if(typeof actualizarBotonQuitarPac==='function') actualizarBotonQuitarPac();
  if(!puedeCrear(tipo)){ flash($('regMsg'),'Su perfil puede VER estas notas pero no crearlas ni editarlas (solo lectura).','warn'); }
  $('regTipos').hidden=true; $('regPanel').hidden=false;
  refreshPacList(); renderReg();
  setTimeout(()=>$('regBuscar').focus(),50);
}
$('regTipoList').addEventListener('click', (e)=>{ const b=e.target.closest('[data-tipo]'); if(b) regAbrirTipo(b.getAttribute('data-tipo')); });
$('regVolver').addEventListener('click', regMostrarTipos);
if($('regMes')) $('regMes').addEventListener('change', ()=>{ regMesSel=$('regMes').value; renderReg(); });

/* ============================================================
   BUSCADOR DE PACIENTES · selección explícita (seguridad clínica)
   ------------------------------------------------------------
   Antes, al escribir una sola letra se seleccionaba automáticamente el primer
   paciente coincidente y se habilitaba "+ Nueva nota": riesgo de registrar una
   evolución en el paciente equivocado. Ahora el flujo es:
     1) se escribe el nombre o el documento,
     2) se busca con el botón "Buscar" o con Enter,
     3) se listan las coincidencias (Paciente · Documento · EPS),
     4) SOLO al hacer clic en un paciente se cargan sus datos y se habilita
        "+ Nueva nota".
   La "X" limpia la búsqueda y quita la selección.
   ============================================================ */
function etiquetaPac(p){ return p ? ((p.nombre ? p.nombre : p.doc) + ' (' + p.doc + ')') : ''; }

/* pacientes disponibles para buscar: los de admisión (con su EPS) y los que
   solo tienen notas previas */
function pacientesBuscables(){
  const map=new Map();
  store.get('admisiones',[]).forEach(a=>{
    const doc=(a.doc||'').trim(); if(!doc) return;
    const act=(typeof admEstado==='function') ? (admEstado(a)==='activa') : true;
    const prev=map.get(doc);
    if(!prev || (act && !prev.activa)){
      map.set(doc, { doc:doc, nombre:nombrePaciente(a), eps:a.eps||'', activa:act });
    }
  });
  notasVisibles().forEach(n=>{
    const doc=(n.doc||'').trim(); if(!doc || map.has(doc)) return;
    map.set(doc, { doc:doc, nombre:n.pac||'', eps:'', activa:false });
  });
  return Array.from(map.values());
}

/* crea (una sola vez) el botón Buscar, la X y el panel de coincidencias */
function regPrepararBuscador(){
  const inp=$('regBuscar'); if(!inp || inp.dataset.buscador==='1') return;
  inp.dataset.buscador='1';
  inp.removeAttribute('list');          /* sin autocompletado nativo que auto-seleccione */
  inp.setAttribute('autocomplete','off');

  const fila=document.createElement('div');
  fila.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap';
  inp.parentNode.insertBefore(fila, inp);
  inp.style.flex='1 1 220px';

  const bBuscar=document.createElement('button');
  bBuscar.type='button'; bBuscar.id='regBuscarBtn'; bBuscar.className='btn mini'; bBuscar.textContent='Buscar';
  bBuscar.style.flex='0 0 auto';

  const bX=document.createElement('button');
  bX.type='button'; bX.id='regBuscarX'; bX.className='btn ghost mini'; bX.textContent='✕';
  bX.title='Limpiar búsqueda y quitar la selección';
  bX.setAttribute('aria-label','Limpiar búsqueda');
  bX.style.flex='0 0 auto';

  fila.appendChild(inp); fila.appendChild(bBuscar); fila.appendChild(bX);

  const box=document.createElement('div');
  box.id='regSug'; box.hidden=true; box.className='tablebox';
  box.style.cssText='margin-top:10px;max-height:260px';
  fila.insertAdjacentElement('afterend', box);

  bBuscar.addEventListener('click', regBuscarPacientes);
  bX.addEventListener('click', regLimpiarBusqueda);
  inp.addEventListener('keydown', (ev)=>{ if(ev.key==='Enter'){ ev.preventDefault(); regBuscarPacientes(); } });
  inp.addEventListener('input', regAlEscribir);
}
function regOcultarSugerencias(){ const box=$('regSug'); if(box){ box.hidden=true; box.innerHTML=''; } }
/* quita la selección actual (sin tocar el texto que el usuario esté escribiendo) */
function regDeseleccionar(){
  regPac=null; regMesSel=null;
  if($('regPacNom')) $('regPacNom').value='';
  if($('regPacDoc')) $('regPacDoc').value='';
  if($('regNueva')) $('regNueva').disabled=true;
  actualizarBotonQuitarPac();
  renderReg();
}
/* al escribir NO se selecciona nada: solo se cierra la lista anterior y, si
   había un paciente elegido y el texto cambió, se quita esa selección */
function regAlEscribir(){
  regOcultarSugerencias();
  if(regPac && $('regBuscar').value.trim()!==etiquetaPac(regPac)) regDeseleccionar();
}
function regBuscarPacientes(){
  const box=$('regSug'); if(!box) return;
  let txt=$('regBuscar').value.trim();
  if(regPac && txt===etiquetaPac(regPac)) txt=regPac.doc;   /* permite volver a listar al ya elegido */
  const q=normalizaTxt(txt);
  if(!q){ regOcultarSugerencias(); flash($('regMsg'),'Escriba el nombre o el número de documento del paciente.','err'); return; }
  const res=pacientesBuscables().filter(p=> normalizaTxt(p.nombre).indexOf(q)>=0 || normalizaTxt(p.doc).indexOf(q)>=0);
  res.sort((a,b)=>{
    const ax=(a.doc.toLowerCase()===q)?0:1, bx=(b.doc.toLowerCase()===q)?0:1;
    if(ax!==bx) return ax-bx;                                   /* documento exacto primero */
    const an=(normalizaTxt(a.nombre).indexOf(q)===0)?0:1, bn=(normalizaTxt(b.nombre).indexOf(q)===0)?0:1;
    if(an!==bn) return an-bn;                                   /* nombres que empiezan igual */
    return (a.nombre||'').localeCompare(b.nombre||'');
  });
  regPintarSugerencias(res.slice(0,50), res.length);
  if(!res.length) flash($('regMsg'),'No se encontraron pacientes con ese nombre o documento.','err');
  else flash($('regMsg'), res.length+(res.length===1?' coincidencia':' coincidencias')+'. Haga clic en el paciente para seleccionarlo.','ok');
}
/* lista de coincidencias: Nombre completo · Documento · EPS */
function regPintarSugerencias(lista, total){
  const box=$('regSug'); if(!box) return;
  box.innerHTML='';
  if(!lista.length){
    const vac=document.createElement('div');
    vac.style.cssText='padding:14px;text-align:center;color:#546b83;font-size:13px';
    vac.textContent='Sin coincidencias. Revise el nombre o el número de documento.';
    box.appendChild(vac); box.hidden=false; return;
  }
  const tabla=document.createElement('table');
  const thead=document.createElement('thead'); const htr=document.createElement('tr');
  ['Paciente','Documento','EPS'].forEach(t=>{ const th=document.createElement('th'); th.textContent=t; htr.appendChild(th); });
  thead.appendChild(htr); tabla.appendChild(thead);
  const tb=document.createElement('tbody');
  lista.forEach(p=>{
    const tr=document.createElement('tr');
    tr.style.cursor='pointer';
    tr.tabIndex=0;
    tr.title='Clic para seleccionar a este paciente';
    tr.appendChild(td(p.nombre||'—'));
    tr.appendChild(td(p.doc));
    tr.appendChild(td(p.eps||'—'));
    tr.addEventListener('click', ()=> regElegirPaciente(p));
    tr.addEventListener('keydown', (ev)=>{ if(ev.key==='Enter' || ev.key===' '){ ev.preventDefault(); regElegirPaciente(p); } });
    tb.appendChild(tr);
  });
  tabla.appendChild(tb); box.appendChild(tabla);
  if(total>lista.length){
    const mas=document.createElement('div');
    mas.style.cssText='padding:8px 12px;color:#546b83;font-size:12px';
    mas.textContent='Mostrando las primeras '+lista.length+' de '+total+' coincidencias. Escriba más datos para afinar la búsqueda.';
    box.appendChild(mas);
  }
  box.hidden=false;
}
/* selección EXPLÍCITA del paciente (solo desde la lista) */
function regElegirPaciente(p){
  if(!p) return;
  regPac={ doc:p.doc, nombre:p.nombre };
  regMesSel=null;
  if($('regBuscar')) $('regBuscar').value=etiquetaPac(regPac);
  if($('regPacNom')) $('regPacNom').value=p.nombre||'—';
  if($('regPacDoc')) $('regPacDoc').value=p.doc;
  if($('regNueva')) $('regNueva').disabled=!puedeCrear(regTipo);
  regOcultarSugerencias();
  actualizarBotonQuitarPac();
  renderReg();
  if(!puedeCrear(regTipo)) flash($('regMsg'),'Su perfil puede VER estas notas pero no crearlas ni editarlas (solo lectura).','warn');
  else flash($('regMsg'),'Paciente seleccionado: '+(p.nombre||p.doc)+'.','ok');
}
/* X: limpia el texto, la lista y la selección */
function regLimpiarBusqueda(){
  if($('regBuscar')) $('regBuscar').value='';
  regOcultarSugerencias();
  regDeseleccionar();
  flash($('regMsg'),'Búsqueda limpia. Escriba el nombre o el documento y presione Buscar.','');
  setTimeout(()=>{ if($('regBuscar')) $('regBuscar').focus(); },50);
}

/* el botón "Quitar paciente" solo se ve con un paciente seleccionado y permiso de eliminar */
function actualizarBotonQuitarPac(){
  const b=$('regQuitarPac'); if(!b) return;
  b.hidden = !(regPac && can('eliminar'));
}
function quitarPacienteActual(){
  if(!regPac){ return; }
  if(!can('eliminar')){ flash($('regMsg'),'No tienes permiso para eliminar.','err'); return; }
  const doc=regPac.doc;
  const nAdm=store.get('admisiones',[]).filter(x=>(x.doc||'').trim()===doc).length;
  const nNot=store.get('notas',[]).filter(x=>(x.doc||'').trim()===doc && esMiNota(x)).length;
  const ok=confirm('¿Quitar al paciente con documento '+doc+'?\n\nSe eliminarán su admisión y TODAS sus notas de todos los tipos.\n\nAdmisiones: '+nAdm+'\nNotas: '+nNot+'\n\nEsta acción no se puede deshacer.');
  if(!ok) return;
  store.set('admisiones', store.get('admisiones',[]).filter(x=>(x.doc||'').trim()!==doc));
  store.set('notas', store.get('notas',[]).filter(x=> (x.doc||'').trim()!==doc || !esMiNota(x)));
  regPac=null; $('regBuscar').value=''; $('regPacNom').value=''; $('regPacDoc').value='';
  $('regNueva').disabled=true; actualizarBotonQuitarPac();
  regOcultarSugerencias();
  refreshPacList(); renderReg(); renderAdm();
  flash($('regMsg'),'Paciente eliminado ('+(nAdm+nNot)+' registro(s)).','ok');
}
if($('regQuitarPac')) $('regQuitarPac').addEventListener('click', quitarPacienteActual);

/* ---- filtro por mes de la lista "Notas anteriores" (aplica a TODOS los tipos) ---- */
const MESES_F=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function mesKey(iso){ const d=new Date(iso); if(isNaN(d)) return ''; return d.getFullYear()+'-'+(d.getMonth()<9?'0':'')+(d.getMonth()+1); }
function mesLabel(key){ const p=String(key).split('-'); const mi=(+p[1])-1; return (MESES_F[mi]||'')+' '+p[0]; }

/* ============================================================
   CIERRE E INALTERABILIDAD DE LAS NOTAS
   - "Finalizar" cierra la nota en el acto (confirmación previa).
   - Si pasan 12 horas desde su creación (o desde la última reapertura),
     la nota se cierra sola, sin temporizadores ni avisos en pantalla.
   - Una nota cerrada no se puede editar ni eliminar: solo Ver.
   - El Usuario Maestro y el Administrador pueden reabrirla ("Desbloquear")
     para una corrección autorizada; al reabrirla cuentan otras 12 horas.
   ============================================================ */
const NOTA_HORAS_ABIERTA = 12;
function puedeReabrirNota(){
  const r = (CURRENT && CURRENT.rol) || '';
  return r==='maestro' || r==='admin';
}
/* momento desde el que cuentan las 12 horas: la creación o la última reapertura */
function notaBaseTiempo(n){
  return (n && (n.reabiertaEl || n.creadoEl || n.fecha)) || '';
}
function notaLimiteCierre(n){
  const t = Date.parse(notaBaseTiempo(n));
  return isNaN(t) ? 0 : (t + NOTA_HORAS_ABIERTA*60*60*1000);
}
function notaCerrada(n){
  if(!n) return false;
  if(n.estado==='cerrada') return true;
  const lim = notaLimiteCierre(n);
  return lim>0 && Date.now() >= lim;
}
/* guarda el cierre automático de las notas que ya cumplieron 12 horas (silencioso) */
function notasAutoCerrar(){
  const l=store.get('notas',[]); let cambios=0;
  const ahora=new Date().toISOString();
  l.forEach(n=>{
    if(n.estado!=='cerrada' && notaCerrada(n)){
      n.estado='cerrada'; n.cerradoEl=ahora; n.cerradoAuto=true; cambios++;
    }
  });
  if(cambios) store.set('notas', l);
  return cambios;
}
/* reapertura autorizada (Maestro / Administrador) */
function reabrirNota(id){
  if(!puedeReabrirNota()){ flash($('regMsg'),'Solo el Usuario Maestro o el Administrador pueden reabrir una nota cerrada.','err'); return; }
  const l=store.get('notas',[]); const n=l.find(x=>x.id===id); if(!n) return;
  if(!confirm('¿Reabrir esta nota cerrada?\n\nVolverá a poder editarse durante las próximas '+NOTA_HORAS_ABIERTA+' horas y quedará registrado quién la reabrió.')) return;
  n.estado='abierta'; n.reabiertaEl=new Date().toISOString(); n.reabiertaPor=(CURRENT&&CURRENT.usuario)||'';
  delete n.cerradoEl; delete n.cerradoAuto;
  store.set('notas', l);
  renderReg();
  flash($('regMsg'),'Nota reabierta. Podrá editarla durante las próximas '+NOTA_HORAS_ABIERTA+' horas.','ok');
}

function renderReg(){
  const tb=$('regTb'); if(!tb) return; tb.innerHTML='';
  notasAutoCerrar();
  const selMes=$('regMes');
  let todas=[];
  if(regPac){ todas=notasVisibles().filter(n=> (n.doc||'').trim()===regPac.doc && mismoTipo(n.tipo, regTipo)); }
  todas.sort((a,b)=> (b.fecha||'').localeCompare(a.fecha||''));

  /* meses con notas (más reciente primero) */
  const meses=[]; todas.forEach(n=>{ const k=mesKey(n.fecha); if(k && meses.indexOf(k)<0) meses.push(k); });

  /* mes en curso del sistema */
  const hoy=new Date(); const curKey=hoy.getFullYear()+'-'+(hoy.getMonth()<9?'0':'')+(hoy.getMonth()+1);

  /* selección: respetar la del usuario si sigue siendo válida; por defecto,
     el mes en curso cuando tiene notas; si no, "Todos los meses" (así nunca
     parece que se perdieron datos) */
  if(regMesSel && regMesSel!=='todos' && meses.indexOf(regMesSel)<0) regMesSel=null;
  if(regMesSel===null){ regMesSel = (meses.indexOf(curKey)>=0) ? curKey : 'todos'; }

  /* repoblar el selector de meses */
  if(selMes){
    selMes.innerHTML='';
    const oAll=document.createElement('option'); oAll.value='todos'; oAll.textContent='Todos los meses'; selMes.appendChild(oAll);
    meses.forEach(k=>{ const o=document.createElement('option'); o.value=k; o.textContent=mesLabel(k); selMes.appendChild(o); });
    selMes.value=regMesSel;
    selMes.disabled = !regPac || !meses.length;
  }

  /* notas visibles según el mes elegido */
  const lista = (regMesSel==='todos') ? todas.slice() : todas.filter(n=> mesKey(n.fecha)===regMesSel);

  $('regCount').textContent = lista.length + (lista.length===1?' registro':' registros');
  if(!regPac){ const tr=document.createElement('tr'); const c=td('Busque un paciente para ver sus notas.'); c.colSpan=4; c.className='vacio'; tr.appendChild(c); tb.appendChild(tr); return; }
  if(!todas.length){ const tr=document.createElement('tr'); const c=td('Este paciente aún no tiene notas de este tipo.'); c.colSpan=4; c.className='vacio'; tr.appendChild(c); tb.appendChild(tr); return; }
  if(!lista.length){ const tr=document.createElement('tr'); const c=td('No hay notas en el mes elegido. Cambie el mes o elija “Todos los meses”.'); c.colSpan=4; c.className='vacio'; tr.appendChild(c); tb.appendChild(tr); return; }
  lista.forEach(n=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(fmtFecha(n.fecha)));
    const tt=document.createElement('td'); const p=document.createElement('span'); p.className='pill cy'; p.textContent=tipoNombre(n.tipo); tt.appendChild(p); tr.appendChild(tt);
    tr.appendChild(td(n.medico));
    const acc=document.createElement('td'); acc.className='right';
    const cerrada = notaCerrada(n);
    /* Editar: con permiso 'editar' puede editar cualquier nota; sin ese permiso, solo el autor puede editar la suya */
    const esAutor = (n.creadoPor||'') === ((CURRENT&&CURRENT.usuario)||'');
    const puede = can('editar') || esAutor;
    let primero=true;
    const sep=(el)=>{ if(!primero) el.style.marginLeft='6px'; primero=false; acc.appendChild(el); };
    /* nota cerrada: etiqueta que lo advierte y solo queda "Ver" */
    if(cerrada){
      const bb=document.createElement('span');
      bb.textContent='🔒 Cerrada';
      bb.title='Nota cerrada: no se puede editar ni eliminar. Solo lectura.';
      bb.style.cssText='display:inline-block;font-size:11.5px;font-weight:700;color:#5b6b7c;background:#edf1f5;border:1px solid #d7dfe7;border-radius:999px;padding:3px 9px;margin-right:6px;vertical-align:middle';
      acc.appendChild(bb);
    }
    /* Editar: solo si el perfil puede crear/editar este tipo y la nota sigue abierta */
    if(puede && !cerrada){
      const be=document.createElement('button'); be.className='btn ghost mini'; be.textContent='Editar';
      be.addEventListener('click', ()=> abrirNota(n.id));
      sep(be);
    }
    /* Ver: SIEMPRE disponible (lectura). HC usa la vista previa; el resto, formulario de solo lectura */
    const bv=document.createElement('button'); bv.className='btn ghost mini'; bv.textContent='Ver';
    if(esHC(n.tipo)) bv.addEventListener('click', ()=> hcPreview(n.id));
    else bv.addEventListener('click', ()=> abrirNota(n.id, true));
    sep(bv);
    if(n.tipo==='Historia clínica'){
      const bp=document.createElement('button'); bp.className='btn mini'; bp.textContent='PDF EPS';
      bp.addEventListener('click', ()=> historiaClinicaPDF(n.id));
      sep(bp);
    }
    /* reapertura: solo Maestro / Administrador, y solo en notas cerradas */
    if(cerrada && puedeReabrirNota()){
      const bu=document.createElement('button'); bu.className='btn ghost mini'; bu.textContent='Desbloquear';
      bu.title='Reabrir la nota para una corrección autorizada';
      bu.addEventListener('click', ()=> reabrirNota(n.id));
      sep(bu);
    }
    if(can('eliminar') && !cerrada){
      const bd=document.createElement('button'); bd.className='btn del mini'; bd.textContent='Eliminar';
      bd.addEventListener('click', ()=>{
        if(!esMiNota(n)){ flash($('regMsg'),'Solo puede eliminar las notas creadas por usted.','err'); return; }
        if(notaCerrada(n)){ flash($('regMsg'),'La nota está cerrada: no se puede eliminar. Desbloquéela primero si es imprescindible.','err'); return; }
        if(confirm('¿Eliminar esta nota?')){ store.set('notas', store.get('notas',[]).filter(x=>x.id!==n.id)); renderReg(); }
      });
      sep(bd);
    }
    tr.appendChild(acc); tb.appendChild(tr);
  });
}

/* ---- modal de nota (crear / editar) ---- */
/* campos del formulario estructurado de Historia Clínica */
const HC_FIELDS = ['hcMotivo','hcEnf','hcTA','hcFC','hcFR','hcT','hcSat','hcPeso','hcTalla','hcIMC',
  'hcDxNut','hcAntPer','hcAntFam','hcAlerg','hcQuir','hcGineco','hcExGen','hcExCab','hcExTorax',
  'hcExAbd','hcExGen2','hcExExt','hcExSNC','hcExPiel','hcAnalisis','hcDxPrincipal','hcDxRelacionado','hcDx','hcPlan','hcPara','hcFormula'];
/* textos "normal" predeterminados del examen físico */
const HC_NORMALES = {
  hcExGen:'Paciente en buen estado general, consciente, orientado en las tres esferas, hidratado, afebril, con adecuada perfusión.',
  hcExCab:'Normocéfalo. Pupilas isocóricas reactivas a la luz. Conjuntivas normocrómicas. Fosas nasales permeables. Mucosa oral húmeda. Orofaringe sin alteraciones. Cuello móvil, sin adenomegalias ni ingurgitación yugular.',
  hcExTorax:'Tórax simétrico y expansible. Ruidos cardíacos rítmicos, sin soplos. Murmullo vesicular conservado en ambos campos pulmonares, sin agregados.',
  hcExAbd:'Abdomen blando, depresible, no doloroso a la palpación, sin masas ni megalias. Ruidos intestinales presentes y normales.',
  hcExGen2:'Genitales externos de aspecto normal para la edad y el sexo, sin lesiones.',
  hcExExt:'Extremidades simétricas, sin edema. Pulsos periféricos presentes y simétricos. Llenado capilar menor a 2 segundos. Movilidad conservada.',
  hcExSNC:'Paciente alerta, Glasgow 15/15, sin focalización neurológica. Fuerza y sensibilidad conservadas. Reflejos osteotendinosos normales.',
  hcExPiel:'Piel íntegra, hidratada, normocoloreada, sin lesiones. Faneras de aspecto normal.'
};
(function(){
  document.querySelectorAll('.normbtn').forEach(b=>{
    b.addEventListener('click', ()=>{ const id=b.getAttribute('data-norm'); const el=$(id); if(el && HC_NORMALES[id]){ el.value=HC_NORMALES[id]; } });
  });
  const all=$('hcNormAll');
  if(all) all.addEventListener('click', ()=>{ Object.keys(HC_NORMALES).forEach(id=>{ const el=$(id); if(el && !el.value.trim()) el.value=HC_NORMALES[id]; }); });
})();
const esHC = (tipo)=> tipo==='Historia clínica';
/* el turno/horario es propio de la evolución de enfermería */
const esEnf = (tipo)=> mismoTipo(tipo, 'Nota de enfermería');
function turnoToggle(tipo){
  const box=$('ntTurnoBox'); if(!box) return;
  box.hidden = !esEnf(tipo);
  if(!esEnf(tipo) && $('ntTurno')) $('ntTurno').value='';
}
function hcToggle(tipo){
  const on=esHC(tipo);
  const hc=$('ntHC'), simple=$('ntSimpleBox');
  if(hc) hc.hidden=!on;
  if(simple) simple.hidden=on;
  turnoToggle(tipo);
  const modal=$('ovNota')&&$('ovNota').querySelector('.modal');
  if(modal) modal.classList.toggle('hc', on);
}
function hcFill(hc){
  hc=hc||{};
  HC_FIELDS.forEach(id=>{ const el=$(id); if(el) el.value=hc[id]||''; });
  /* órdenes médicas: varios soportes. Compatibilidad con notas antiguas (un solo campo hcOrdenes). */
  let lista = Array.isArray(hc.hcOrdenesLista) ? hc.hcOrdenesLista.slice()
            : ((hc.hcOrdenes!=null && hc.hcOrdenes!=='') ? [hc.hcOrdenes] : []);
  hcOrdenesRender(lista.length?lista:['']);
}
function hcClear(){ HC_FIELDS.forEach(id=>{ const el=$(id); if(el){ el.value=''; el.classList.remove('bad'); } }); const pb=$('hcParaBuscar'); if(pb) pb.value=''; hcOrdenesRender(['']); }
function hcCollect(){ const o={}; HC_FIELDS.forEach(id=>{ const el=$(id); o[id]=el?(el.value||'').trim():''; }); o.hcOrdenesLista=hcOrdenesCollect(); return o; }

/* Validación EXIGENTE de la Historia Clínica: no deja guardar si falta alguno
   de los campos obligatorios. Devuelve {id,label} del PRIMER campo vacío
   (en orden de arriba hacia abajo) o null si todo está completo. */
function hcValidarObligatorios(hc){
  hc=hc||{};
  const vacio = (id)=> !((hc[id]||'').trim());
  const req = [
    ['hcMotivo','Motivo de la consulta'],
    ['hcEnf','Enfermedad actual'],
    ['hcTA','Signos vitales – TA (tensión arterial)'],
    ['hcFC','Signos vitales – FC (frecuencia cardíaca)'],
    ['hcFR','Signos vitales – FR (frecuencia respiratoria)'],
    ['hcT','Signos vitales – Temperatura'],
    ['hcDxNut','Revisión por sistemas'],
    ['hcAntPer','Antecedentes personales'],
    ['hcExGen','Examen físico – Estado general y conciencia'],
    ['hcExCab','Examen físico – Cabeza, cara y cuello'],
    ['hcExTorax','Examen físico – Tórax'],
    ['hcExAbd','Examen físico – Abdomen'],
    ['hcExExt','Examen físico – Extremidades'],
    ['hcExSNC','Examen físico – Sistema nervioso central'],
    ['hcExPiel','Examen físico – Piel y faneras'],
    ['hcAnalisis','Análisis'],
    ['hcDxPrincipal','Diagnóstico principal (CIE-10)'],
    ['hcPlan','Plan de manejo']
  ];
  for(const [id,label] of req){ if(vacio(id)) return {id, label}; }
  return null;
}

/* ---- Catálogos CIE-10 / CUPS: llenar listas y autocompletar ---- */
function catTexto(item){ return (item[0]||'') + ' - ' + (item[1]||''); }
function llenarDatalist(idDL, arr){
  const dl=$(idDL); if(!dl || !Array.isArray(arr)) return;
  if(dl.dataset.listo==='1') return;
  let html='';
  for(let i=0;i<arr.length;i++) html+='<option value="'+escapaHtml(catTexto(arr[i]))+'"></option>';
  dl.innerHTML=html; dl.dataset.listo='1';
}
/* Conecta un buscador CUPS a un textarea destino: al elegir una opción del
   listado (o escribir y salir), agrega la línea al textarea y limpia el buscador. */
function cupsWire(input, destino, catalogo){
  if(!input || !destino) return;
  const lista = Array.isArray(catalogo) ? catalogo : (window.CUPS||[]);
  const valores = new Set(lista.map(catTexto));
  const agregar = ()=>{
    const v=(input.value||'').trim(); if(!v) return;
    const actual=(destino.value||'').trim();
    const yaEsta = actual.split(/\n+/).map(s=>s.trim()).includes(v);
    if(!yaEsta){ destino.value = actual ? (actual+'\n'+v) : v; }
    input.value='';
  };
  input.addEventListener('change', agregar);
  input.addEventListener('input', ()=>{ if(valores.has((input.value||'').trim())) agregar(); });
}
function inicializarCatalogos(){
  try{
    llenarDatalist('cupsAyudaDL', window.CUPS_AYUDA);
    llenarDatalist('cupsOrdenesDL', window.CUPS_ORDENES);
    const pb=$('hcParaBuscar'); const para=$('hcPara');
    if(pb && para && pb.dataset.listo!=='1'){ cupsWire(pb, para, window.CUPS_AYUDA); pb.dataset.listo='1'; }
  }catch(_){}
}

/* ---- Órdenes médicas: cada bloque es un soporte aparte; el botón ＋ agrega otro ---- */
function hcOrdenesCollect(){
  const wrap=$('hcOrdenesWrap'); if(!wrap) return [];
  return Array.from(wrap.querySelectorAll('.hcOrden')).map(t=>(t.value||'').trim()).filter(Boolean);
}
function hcOrdenRenum(){
  const wrap=$('hcOrdenesWrap'); if(!wrap) return;
  const items=wrap.querySelectorAll('.hcOrdenItem'); const varias=items.length>1;
  items.forEach((it,i)=>{
    const tag=it.querySelector('.hcOrdenTag'); if(tag) tag.textContent= varias?('Orden médica '+(i+1)):'Orden médica';
    const q=it.querySelector('.hcOrdenQuitar'); if(q) q.style.display= varias?'':'none';
  });
}
function hcOrdenMakeBlock(valor){
  const wrap=$('hcOrdenesWrap'); if(!wrap) return;
  const item=document.createElement('div'); item.className='hcOrdenItem';
  const bar=document.createElement('div'); bar.className='hcOrdenBar';
  const tag=document.createElement('span'); tag.className='hcOrdenTag'; tag.textContent='Orden médica'; bar.appendChild(tag);
  const quitar=document.createElement('button'); quitar.type='button'; quitar.className='btn ghost mini hcOrdenQuitar'; quitar.textContent='Quitar';
  quitar.addEventListener('click', ()=>{ item.remove(); hcOrdenRenum(); });
  bar.appendChild(quitar);
  const ta=document.createElement('textarea'); ta.className='hcOrden'; ta.rows=2; ta.placeholder='Oxigenoterapia\nCuración diaria'; ta.value=valor||'';
  const busca=document.createElement('input'); busca.type='text'; busca.className='hcOrdenCups'; busca.setAttribute('list','cupsOrdenesDL'); busca.setAttribute('autocomplete','off'); busca.placeholder='Buscar cita especializada o procedimiento por CUPS (código o nombre)...';
  busca.style.marginBottom='6px';
  cupsWire(busca, ta, window.CUPS_ORDENES);
  item.appendChild(bar); item.appendChild(busca); item.appendChild(ta); wrap.appendChild(item);
}
function hcOrdenesRender(lista){
  const wrap=$('hcOrdenesWrap'); if(!wrap) return;
  wrap.innerHTML='';
  (lista&&lista.length?lista:['']).forEach(v=> hcOrdenMakeBlock(v));
  hcOrdenRenum();
}
(function(){ const b=$('hcOrdenAdd'); if(b) b.addEventListener('click', ()=>{ hcOrdenMakeBlock(''); hcOrdenRenum(); const w=$('hcOrdenesWrap'); if(w){ const tas=w.querySelectorAll('.hcOrden'); const last=tas[tas.length-1]; if(last) last.focus(); } }); })();
function hcCalcIMC(){
  const p=parseFloat(($('hcPeso').value||'').replace(',','.'));
  const t=parseFloat(($('hcTalla').value||'').replace(',','.'));
  if(p>0 && t>0){ const m=t/100; const v=p/(m*m); $('hcIMC').value=isFinite(v)?v.toFixed(1):''; }
  else { $('hcIMC').value=''; }
}
/* resumen de texto para la lista (vista de tabla) a partir de la HC */
function hcResumen(hc){
  hc=hc||{};
  const dxLista=[hc.hcDxPrincipal, hc.hcDxRelacionado].filter(x=>(x||'').trim())
    .concat((hc.hcDx||'').split(/\n+/).filter(Boolean));
  const dx=dxLista.join('; ');
  return [hc.hcMotivo?('Motivo: '+hc.hcMotivo):'', dx?('Dx: '+dx):''].filter(Boolean).join('  |  ') || '(historia clínica)';
}
(function(){
  ['hcPeso','hcTalla'].forEach(id=>{ const el=$(id); if(el) el.addEventListener('input', hcCalcIMC); });
})();

function abrirNota(id, ro){
  editNotaId = id || null;
  soloLectura = !!ro;
  flash($('ntMsg'),'');
  hcClear();
  inicializarCatalogos();
  if(editNotaId){
    const n=store.get('notas',[]).find(x=>x.id===editNotaId); if(!n){ return; }
    if(!esMiNota(n)){ flash($('ntMsg'),'Esta nota pertenece a otro usuario: no puede consultarla ni editarla.','err'); return; }
    /* nota cerrada: se abre SIEMPRE en solo lectura; para corregir hay que desbloquearla */
    if(notaCerrada(n) && !soloLectura){
      soloLectura = true;
      flash($('ntMsg'),'Esta nota está cerrada: solo se puede consultar. Para corregirla, un usuario maestro o administrador debe desbloquearla.','warn');
    }
    $('notaTit').textContent=(soloLectura?'Ver ':'Editar ')+(tipoNombre(n.tipo)||'nota').toLowerCase();
    $('ntTipo').value=tipoNombre(n.tipo); $('ntPac').value=n.pac||'—'; $('ntDoc').value=n.doc||'';
    $('ntMed').value=n.medico||''; $('ntTexto').value=n.texto||''; $('ntFecha').value=isoToLocalInput(n.fecha);
    if($('ntTurno')) $('ntTurno').value=n.turno||'';
    hcToggle(n.tipo); if(esHC(n.tipo)) hcFill(n.hc);
    $('notaGuardar').textContent='Actualizar nota';
  } else {
    if(!regPac){ flash($('regMsg'),'Primero busque y seleccione un paciente.','err'); return; }
    if(!puedeCrear(regTipo)){ flash($('regMsg'),'Su perfil no tiene permiso para crear este tipo de nota.','err'); return; }
    $('notaTit').textContent='Nueva '+(regTipo||'nota').toLowerCase();
    $('ntTipo').value=regTipo; $('ntPac').value=regPac.nombre||'—'; $('ntDoc').value=regPac.doc;
    $('ntMed').value=(CURRENT&&(CURRENT.nombre||CURRENT.usuario))||''; $('ntTexto').value=''; $('ntFecha').value=isoToLocalInput();
    if($('ntTurno')){ $('ntTurno').value=''; $('ntTurno').classList.remove('bad'); }   /* por defecto: sin turno (se exige al guardar) */
    hcToggle(regTipo);
    $('notaGuardar').textContent='Guardar nota';
  }
  aplicarSoloLectura(soloLectura);
  $('ovNota').hidden=false; setTimeout(()=>$('ntMed').focus(),50);
}
/* bloquea/desbloquea el formulario para el modo solo lectura (sin permiso de creación) */
function aplicarSoloLectura(ro){
  const editables=['ntMed','ntTexto','ntFecha','ntTurno'].concat(HC_FIELDS);
  editables.forEach(id=>{ const el=$(id); if(el) el.disabled=!!ro; });
  document.querySelectorAll('#formNota .normbtn, #formNota .normall').forEach(b=> b.disabled=!!ro);
  document.querySelectorAll('#hcOrdenesWrap .hcOrden, #hcOrdenesWrap .hcOrdenQuitar').forEach(el=> el.disabled=!!ro);
  const g=$('notaGuardar'); if(g) g.hidden=!!ro;
  const fz=$('notaFinalizar'); if(fz) fz.hidden=!!ro;
  const c=$('notaCancel'); if(c) c.textContent = ro?'Cerrar':'Cancelar';
}
function cerrarNota(){ $('ovNota').hidden=true; editNotaId=null; soloLectura=false; finalizarPendiente=false; }
$('regNueva').addEventListener('click', ()=> abrirNota());
$('notaX').addEventListener('click', cerrarNota);
$('notaCancel').addEventListener('click', cerrarNota);
/* al elegir el turno se quita la marca roja de "falta" */
if($('ntTurno')) $('ntTurno').addEventListener('change', ()=>{ if(($('ntTurno').value||'').trim()) $('ntTurno').classList.remove('bad'); });
/* Finalizar: guarda y deja la nota CERRADA (con confirmación previa) */
if($('notaFinalizar')) $('notaFinalizar').addEventListener('click', ()=>{
  if(soloLectura) return;
  if(!confirm('¿Finalizar y cerrar esta nota?\n\nDespués de cerrarla ya no se podrá editar ni eliminar. Solo un usuario maestro o administrador podría reabrirla.')) return;
  finalizarPendiente = true;
  const f=$('formNota');
  if(f.requestSubmit) f.requestSubmit();
  else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
});
$('formNota').addEventListener('submit', (e)=>{
  e.preventDefault();
  const cerrar = finalizarPendiente; finalizarPendiente=false;
  const tipo=tipoNombre($('ntTipo').value);   /* unifica el nombre anterior */
  if(soloLectura){ cerrarNota(); return; }
  if(editNotaId){
    /* Editar: con permiso 'editar' cualquier nota; sin ese permiso, solo el autor puede editar la suya */
    const _l=store.get('notas',[]); const _n=_l.find(x=>x.id===editNotaId);
    if(_n && !esMiNota(_n)){ flash($('ntMsg'),'Solo puede editar las notas creadas por usted.','err'); return; }
    const _esAutor = _n && ((_n.creadoPor||'')===((CURRENT&&CURRENT.usuario)||''));
    if(notaCerrada(_n)){ flash($('ntMsg'),'Esta nota está cerrada: no se puede modificar. Solo un usuario maestro o administrador puede reabrirla.','err'); return; }
    if(!(can('editar')||_esAutor)){ flash($('ntMsg'),'Solo el autor de la nota o un usuario con permiso de edición puede modificarla.','err'); return; }
  } else {
    if(!puedeCrear(tipo)){ flash($('ntMsg'),'No tiene permiso para crear este tipo de nota.','err'); return; }
  }
  let texto, hc=null;
  if(esHC(tipo)){
    hc=hcCollect();
    const falta=hcValidarObligatorios(hc);
    if(falta){
      HC_FIELDS.forEach(id=>{ const el=$(id); if(el) el.classList.remove('bad'); });
      const el=$(falta.id);
      if(el){ el.classList.add('bad'); try{ el.scrollIntoView({behavior:'smooth',block:'center'}); el.focus({preventScroll:true}); }catch(_){ try{ el.focus(); }catch(e){} } }
      flash($('ntMsg'),'Falta diligenciar: '+falta.label+'. La historia no se puede guardar incompleta.','err');
      return;
    }
    HC_FIELDS.forEach(id=>{ const el=$(id); if(el) el.classList.remove('bad'); });
    texto=hcResumen(hc);
  } else {
    /* Turno de enfermería: OBLIGATORIO en la Nota de enfermería */
    if(esEnf(tipo)){
      const selT=$('ntTurno');
      if(!selT || !String(selT.value||'').trim()){
        if(selT){ selT.classList.add('bad'); try{ selT.scrollIntoView({behavior:'smooth',block:'center'}); selT.focus({preventScroll:true}); }catch(_){ try{ selT.focus(); }catch(e){} } }
        flash($('ntMsg'),'Falta el turno: seleccione el turno de la nota de enfermería.','err');
        return;
      }
      selT.classList.remove('bad');
    }
    texto=$('ntTexto').value.trim();
    const ta=$('ntTexto');
    if(!texto){
      if(ta) ta.classList.add('bad');
      flash($('ntMsg'),'Escribe el contenido de la nota.','err');
      try{ if(ta) ta.focus(); }catch(_){}
      return;
    }
    /* Validación mínima del contenido: evita guardar una evolución vacía o con
       texto de relleno ("ok", "...", "sin novedad") por error. */
    if(texto.length < 30){
      if(ta) ta.classList.add('bad');
      flash($('ntMsg'),'El contenido es muy corto: escribe al menos 30 caracteres describiendo el estado del paciente, los hallazgos y lo realizado.','err');
      try{ if(ta) ta.focus(); }catch(_){}
      return;
    }
    if(ta) ta.classList.remove('bad');
  }
  if(editNotaId){
    const l=store.get('notas',[]); const n=l.find(x=>x.id===editNotaId);
    if(!n){ cerrarNota(); renderReg(); return; }
    if(!esMiNota(n)){ flash($('ntMsg'),'Solo puede editar las notas creadas por usted.','err'); return; }
    if(notaCerrada(n)){ flash($('ntMsg'),'Esta nota está cerrada: no se puede modificar.','err'); return; }
    n.medico=$('ntMed').value.trim(); n.texto=texto; n.fecha=localInputToIso($('ntFecha').value);
    if(esHC(tipo)) n.hc=hc; else delete n.hc;
    /* turno de enfermería: se guarda el texto tal como se imprime en el PDF */
    n.turno = esEnf(tipo) ? (($('ntTurno')&&$('ntTurno').value)||'') : '';
    if(!n.turno) delete n.turno;
    n.editadoPor=(CURRENT&&CURRENT.usuario)||''; n.editadoEl=new Date().toISOString();
    /* Guardar deja la nota abierta; Finalizar la cierra */
    if(cerrar){ n.estado='cerrada'; n.cerradoEl=new Date().toISOString(); n.cerradoPor=(CURRENT&&CURRENT.usuario)||''; delete n.cerradoAuto; }
    else if(n.estado!=='cerrada'){ n.estado='abierta'; }
    store.set('notas',l);
  } else {
    const prof=CURRENT||{};
    const nota={ id:uid(), fecha:localInputToIso($('ntFecha').value), creadoEl:new Date().toISOString(), tipo:tipo, pac:$('ntPac').value.trim(), doc:$('ntDoc').value.trim(), medico:$('ntMed').value.trim(), especialidad:prof.especialidad||'', registro:prof.registro||'', firma:prof.firma||'', texto, creadoPor:(CURRENT&&CURRENT.usuario)||'' };
    if(esHC(tipo)) nota.hc=hc;
    const turno = esEnf(tipo) ? (($('ntTurno')&&$('ntTurno').value)||'') : '';
    if(turno) nota.turno=turno;
    /* Guardar la deja abierta; Finalizar la deja cerrada desde el inicio */
    if(cerrar){ nota.estado='cerrada'; nota.cerradoEl=new Date().toISOString(); nota.cerradoPor=(CURRENT&&CURRENT.usuario)||''; }
    else nota.estado='abierta';
    const l=store.get('notas',[]); l.push(nota); store.set('notas',l);
  }
  cerrarNota(); renderReg();
  flash($('regMsg'), cerrar?'Nota finalizada y cerrada. Ya no puede editarse.':'Nota guardada. Queda abierta para correcciones.','ok');
});

/* ============================================================
   MÓDULO · CONSULTA (búsqueda por documento + exportar PDF)
   ============================================================ */
let csResultados = [];
function fechaSoloDia(iso){
  /* Devuelve el día (YYYY-MM-DD) en la HORA LOCAL del equipo, no en UTC.
     Antes se cortaba el ISO en UTC: una nota creada de noche (p. ej. 11:15 p.m.
     en Colombia, UTC-5) quedaba guardada como el día siguiente en UTC y el
     filtro por fecha la dejaba fuera del rango. */
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return (iso||'').slice(0,10);
  const t = new Date(d.getTime() - d.getTimezoneOffset()*60000);
  return t.toISOString().slice(0,10);
}
function consultaFiltrar(){
  const doc=$('csDoc').value.trim();
  const serv=$('csServ').value;
  const med=$('csMed')?$('csMed').value:'';
  const d1=$('csD1').value, d2=$('csD2').value;
  if(!doc){ flash($('csMsg'),'Indica el número de documento del paciente.','err'); return null; }
  let lista=notasVisibles().filter(n=> (n.doc||'').trim()===doc);
  if(serv) lista=lista.filter(n=> mismoTipo(n.tipo, serv));
  if(med) lista=lista.filter(n=> (n.medico||'').trim()===med);
  if(d1) lista=lista.filter(n=> fechaSoloDia(n.fecha) >= d1);
  if(d2) lista=lista.filter(n=> fechaSoloDia(n.fecha) <= d2);
  lista.sort((a,b)=> (a.fecha||'').localeCompare(b.fecha||''));
  return lista;
}
/* llena el filtro de profesionales con los nombres que ya figuran en las notas */
function refreshMedList(){
  const sel=$('csMed'); if(!sel) return;
  const prev=sel.value;
  const set=new Set();
  notasVisibles().forEach(n=>{ const m=(n.medico||'').trim(); if(m) set.add(m); });
  const nombres=Array.from(set).sort((a,b)=> a.localeCompare(b));
  sel.innerHTML='';
  const o0=document.createElement('option'); o0.value=''; o0.textContent='Todos los profesionales'; sel.appendChild(o0);
  nombres.forEach(m=>{ const o=document.createElement('option'); o.value=m; o.textContent=m; sel.appendChild(o); });
  if(prev && set.has(prev)) sel.value=prev;
}
/* deja el módulo como recién abierto: documento y filtros vacíos, tabla sin
   filas y estado de RESULTADOS limpio (no se muestran consultas anteriores). */
function consultaReset(){
  if($('csDoc'))  $('csDoc').value='';
  if($('csServ')) $('csServ').value='';
  if($('csMed'))  $('csMed').value='';
  if($('csD1'))   $('csD1').value='';
  if($('csD2'))   $('csD2').value='';
  csResultados = [];
  const tb=$('csTb'); if(tb) tb.innerHTML='';
  if($('csCount')) $('csCount').textContent='0 registros';
  if($('csPdf')) $('csPdf').disabled=true;
  if($('csVer')) $('csVer').disabled=true;
  if($('csPac')) $('csPac').textContent='';
  if($('csMsg')) flash($('csMsg'),'');
}
/* la píldora del servicio se ve (y se comporta) como un enlace: se inyecta una
   sola vez el estilo, sin tocar la hoja de estilos del proyecto. */
function consultaPillEstilo(){
  if(document.getElementById('csPillCss')) return;
  const st=document.createElement('style'); st.id='csPillCss';
  st.textContent =
    '#csTb .pill.cy{cursor:pointer;transition:filter .15s ease, box-shadow .15s ease, transform .15s ease}'+
    '#csTb .pill.cy:hover,#csTb .pill.cy:focus-visible{filter:brightness(.9);box-shadow:0 0 0 2px rgba(20,90,180,.28);transform:translateY(-1px);outline:none}';
  document.head.appendChild(st);
}
function renderConsulta(lista){
  consultaPillEstilo();
  csResultados = lista;
  const tb=$('csTb'); tb.innerHTML='';
  $('csCount').textContent = lista.length + (lista.length===1?' registro':' registros');
  $('csPdf').disabled = lista.length===0;
  if($('csVer')) $('csVer').disabled = lista.length===0;
  const nombre = lista.length ? lista[0].pac : nombrePorDoc($('csDoc').value.trim());
  $('csPac').textContent = nombre ? ('Paciente: '+nombre+'  ·  Documento: '+$('csDoc').value.trim()) : '';
  if(!lista.length){ const tr=document.createElement('tr'); const c=td('No hay servicios para ese documento en el rango indicado.'); c.colSpan=4; c.className='vacio'; tr.appendChild(c); tb.appendChild(tr); return; }
  lista.forEach(n=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(fmtFecha(n.fecha)));
    /* Servicio: la píldora abre SOLO ese registro en vista previa */
    const tt=document.createElement('td');
    const p=document.createElement('span');
    p.className='pill cy';
    p.textContent=tipoNombre(n.tipo);
    p.title='Ver solo esta nota en PDF';
    p.tabIndex=0;
    p.addEventListener('click', (ev)=>{ ev.stopPropagation(); reporteConsulta('ver', n); });
    p.addEventListener('keydown', (ev)=>{ if(ev.key==='Enter' || ev.key===' '){ ev.preventDefault(); reporteConsulta('ver', n); } });
    tt.appendChild(p); tr.appendChild(tt);
    tr.appendChild(td(n.pac));
    tr.appendChild(td(n.medico));
    tb.appendChild(tr);
  });
}
function nombrePorDoc(doc){
  const a=store.get('admisiones',[]).find(x=>(x.doc||'').trim()===doc); if(a) return nombrePaciente(a);
  const n=store.get('notas',[]).find(x=>(x.doc||'').trim()===doc); return n?n.pac:'';
}
$('formCons').addEventListener('submit', (e)=>{ e.preventDefault(); const l=consultaFiltrar(); if(l){ flash($('csMsg'),''); renderConsulta(l); } });
$('csLimpiar').addEventListener('click', ()=>{ consultaReset(); });
$('csServ').addEventListener('change', ()=>{ if($('csDoc').value.trim()){ const l=consultaFiltrar(); if(l) renderConsulta(l); } });
if($('csMed')) $('csMed').addEventListener('change', ()=>{ if($('csDoc').value.trim()){ const l=consultaFiltrar(); if(l) renderConsulta(l); } });
['csD1','csD2'].forEach(id=>{ if($(id)) $(id).addEventListener('change', ()=>{ if($('csDoc').value.trim()){ const l=consultaFiltrar(); if(l) renderConsulta(l); } }); });
$('csPdf').addEventListener('click', consultaPDF);
if($('csVer')) $('csVer').addEventListener('click', consultaVer);

function consultaPDF(){ reporteConsulta('descargar'); }
function consultaVer(){ reporteConsulta('ver'); }

/* Construye el reporte de servicios (el que se envia a la EPS) y, segun el
   modo, lo ABRE para vista previa en una pestana nueva ('ver') o lo DESCARGA
   ('descargar'). Cada registro queda firmado y sellado por su profesional
   (auxiliar, medico o terapeuta). */
/* Título del encabezado según lo que se exporta: si todos los registros son del
   mismo servicio, el título lo nombra; si vienen mezclados, el genérico. */
function tituloReporteServicios(lista){
  const tipos=Array.from(new Set((lista||[]).map(n=>tipoNombre(((n&&n.tipo)||'').trim())).filter(Boolean)));
  /* varios servicios: encabezado general (sin la palabra "Reporte") */
  if(tipos.length!==1) return 'Servicios clínicos domiciliarios';
  /* un solo servicio: el título es el nombre de la nota + DOMICILIARIA */
  return tipos[0]+' domiciliaria';
}
function reporteConsulta(modo, solo){
  /* solo = un registro concreto: se genera el MISMO PDF pero con esa única
     nota (lo usa el clic en la píldora del servicio). Sin 'solo' se exporta
     la consulta completa, como siempre. */
  const lista = solo ? [solo] : csResultados;
  if(!lista.length){ flash($('csMsg'),'Primero realiza una consulta con resultados.','err'); return; }
  if(!(window.jspdf && window.jspdf.jsPDF)){ flash($('csMsg'),'No se pudo cargar el generador de PDF.','err'); return; }
  const doc=($('csDoc').value.trim() || (solo&&solo.doc) || '');
  const nombre=lista[0].pac || nombrePorDoc(doc) || '—';
  const d1=$('csD1').value, d2=$('csD2').value, serv=$('csServ').value;
  const med=$('csMed')?$('csMed').value:'';
  /* nota sintetica: reutiliza el mismo encabezado + ficha de paciente
     (desde la admision) que la historia clinica. La firma unica del pie se
     omite (sinFirma) porque cada registro lleva SU propia firma y sello. */
  const synth={ doc:doc, pac:nombre, fecha:new Date().toISOString(), medico:(med||''), firma:'' };
  const { d } = construirDoc(synth, tituloReporteServicios(lista), (ctx)=>{
    if(solo){
      /* vista de UNA nota: en vez de los filtros de la búsqueda se indica el
         servicio exacto que se está abriendo */
      ctx.band('Registro consultado');
      ctx.campo('Servicio', tipoNombre(solo.tipo)||'—');
    }else{
      ctx.band('Parámetros del reporte');
      ctx.campo('Rango', (d1||d2) ? ((d1||'inicio')+' a '+(d2||'hoy')) : 'Todas las fechas');
      ctx.campo('Servicio', serv||'Todos');
      ctx.campo('Profesional', med||'Todos');
      ctx.campo('Total', lista.length+' registro(s)');
    }
    lista.forEach((n,i)=>{
      ctx.band((i+1)+'. '+(tipoNombre(n.tipo)||'Registro clínico')+' – Domiciliaria');
      ctx.campo('Fecha', fmtFecha(n.fecha));
      ctx.campo('Profesional', n.medico||'—');
      if(n.especialidad){ ctx.campo('Especialidad', n.especialidad); }
      if(n.registro){ ctx.campo('Registro médico', n.registro); }
      /* Historia clinica: imprimir el cuerpo COMPLETO (Motivo -> Plan),
         es la que se envia a la EPS para el cobro. El resto de notas
         conservan el resumen de texto. */
      if(esHC(n.tipo)){ cuerpoHistoria(ctx, n.hc||{}); }
      else {
        /* turno de enfermería (si se registró): en negrilla sobre el contenido */
        if(n.turno) ctx.negrita(n.turno);
        /* el texto de la nota va en su propia línea, debajo de "Contenido:" */
        ctx.campo('Contenido', (n.texto&&n.texto.trim())?n.texto:'(sin contenido)', {salto:true});
      }
      /* firma + sello del profesional que firmo ESTE registro */
      ctx.firma(n);
    });
  }, { sinFirma:true, reporte:true });
  const safe=(nombre||'paciente').replace(/[^a-z0-9]+/gi,'_').replace(/^_+|_+$/g,'').toLowerCase();
  if(modo==='ver'){
    try{
      const url=d.output('bloburl');
      const w=window.open(url,'_blank');
      if(!w){ flash($('csMsg'),'El navegador bloqueó la ventana. Permita las ventanas emergentes o use Descargar PDF.','err'); return; }
      flash($('csMsg'),'Vista previa abierta en otra pestaña.','ok');
    }catch(_){ flash($('csMsg'),'No se pudo abrir la vista previa. Use Descargar PDF.','err'); }
  }else{
    d.save('reporte_'+(doc||'doc')+'_'+safe+'.pdf');
    flash($('csMsg'),'PDF generado.','ok');
  }
}

/* obtiene la admisión (datos demográficos) de un paciente por documento */
function admisionPorDoc(doc){
  doc=(doc||'').trim();
  const l=store.get('admisiones',[]).filter(x=>(x.doc||'').trim()===doc);
  if(!l.length) return null;
  /* si el paciente tuvo varias admisiones (p. ej. una ya cerrada), se usan los
     datos de la atención ACTIVA y, entre varias, la más reciente. */
  const act=l.filter(x=>admEstado(x)==='activa');
  const pool=act.length ? act : l;
  return pool.slice().sort((a,b)=> String(b.fecha||'').localeCompare(String(a.fecha||'')))[0];
}

/* ============================================================
   PDF HISTORIA CLÍNICA (formato para envío a la EPS)
   Reproduce la estructura estándar: encabezado IPS + datos del
   paciente + secciones + firma del profesional.
   ============================================================ */
/* ============================================================
   PDF HISTORIA CLÍNICA + documentos aparte (paraclínicos,
   orden médica, fórmula médica). Vista previa antes de imprimir.
   ============================================================ */

/* construye un documento base (encabezado IPS + recuadro paciente +
   firma + pie) y delega el cuerpo a drawBody(ctx). Devuelve {d, nombre}. */
function construirDoc(note, titulo, drawBody, opts){
  opts=opts||{};
  const { jsPDF } = window.jspdf;
  const d = new jsPDF({ unit:'pt', format:'a4' });
  const ml=42, mr=42, mt=46; const pw=d.internal.pageSize.getWidth(), ph=d.internal.pageSize.getHeight();
  const ancho = pw-ml-mr; let y=mt;
  const ips=store.get('ips',{});
  const a=admisionPorDoc(note.doc)||{};
  const INK=[20,28,40], GRIS=[90,100,115], LINEA=[120,135,150];

  function nl(h){ if(y+h > ph-56){ d.addPage(); y=mt; } }
  function band(titulo){
    nl(26); y+=4;
    d.setFillColor(217,217,217); d.setDrawColor(217,217,217);
    d.rect(ml, y-11, ancho, 17, 'F');
    d.setFont('helvetica','bold'); d.setFontSize(9.5); d.setTextColor(20,28,40);
    d.text(titulo.toUpperCase(), ml+6, y+1); y+=16;
    d.setTextColor(INK[0],INK[1],INK[2]);
  }
  /* campo(label, valor, opciones)
     opciones.salto = true → imprime la etiqueta sola y el valor empieza en la
     línea siguiente, alineado al margen izquierdo (se usa en "Contenido:" de
     cada evolución para que la nota no quede pegada a la palabra). */
  function campo(label, valor, op){
    op = op || {};
    valor=(valor==null||valor==='')?'—':String(valor);
    d.setFont('helvetica','bold'); d.setFontSize(9); d.setTextColor(60,72,88);
    const lab=(label?label+': ':'');
    const labW = op.salto ? 0 : d.getTextWidth(lab);
    d.setFont('helvetica','normal'); d.setTextColor(INK[0],INK[1],INK[2]);
    const lineas=d.splitTextToSize(valor, op.salto ? (ancho-8) : (ancho-labW-10));
    /* El texto FLUYE linea por linea: si es largo, continua en la pagina
       siguiente en vez de saltar el bloque completo (eso dejaba una hoja casi
       vacia). Solo aseguramos que la primera linea quepa; si el valor va en
       línea aparte, se reserva también el renglón de la etiqueta. */
    nl(op.salto ? 26 : 14);
    if(lab){ d.setFont('helvetica','bold'); d.setTextColor(60,72,88); d.text(lab, ml+4, y); }
    if(op.salto){ y+=13; }                  /* salto de línea tras la etiqueta */
    d.setFont('helvetica','normal'); d.setTextColor(INK[0],INK[1],INK[2]);
    lineas.forEach((ln,i)=>{
      if(i>0) nl(12);
      d.text(ln, ml+4+(i===0?labW:0), y); y+=12;
    });
    y+=2;
  }

  /* línea completa en negrilla, sin etiqueta (p. ej. el turno de enfermería) */
  function negrita(txt){
    const t=(txt==null?'':String(txt)).trim();
    if(!t) return;
    nl(14);
    d.setFont('helvetica','bold'); d.setFontSize(9.5); d.setTextColor(INK[0],INK[1],INK[2]);
    d.text(t, ml+4, y); y+=14;
  }

  /* ---------- encabezado (membrete de TODOS los PDF) ---------- */
  /* 1) Primero se arma el texto del membrete: Nombre, NIT/Habilitación,
        Dirección/Tel/Correo y Ciudad/Municipio. Se calcula aparte para saber
        qué alto ocupa el bloque y dimensionar el logo contra esa referencia. */
  const subLineas=[];
  const idItems=[ips.nit?('NIT '+ips.nit):'', ips.hab?('Habilitación '+ips.hab):''].filter(Boolean).join('     ·     ');
  if(idItems) subLineas.push(idItems);
  if(ips.dir) subLineas.push('Dirección: '+ips.dir);
  const contacto=[ips.tel?('Tel. '+ips.tel):'', ips.email?('Correo: '+ips.email):''].filter(Boolean).join('     ·     ');
  if(contacto) subLineas.push(contacto);
  if(ips.ciudad) subLineas.push(ips.ciudad);

  const topY = y;                                  /* borde superior del membrete */
  const altoInfo = 15 + subLineas.length*11;       /* alto real de las líneas de la IPS (~48-59 pt) */
  /* 2) Logo del membrete. Antes quedaba topado en 62 pt de alto y 76 pt de
        ancho, así que se veía pequeño. Ahora:
        · manda el ALTO y el ancho sale de la proporción real de la imagen
          (equivalente a object-fit: contain), por lo que NUNCA se deforma;
        · un logo horizontal (lo habitual) crece a lo ancho hasta ocupar el
          alto de las 4 líneas de la IPS y se limita solo por el espacio que
          deja el texto, sin empujarlo fuera del margen;
        · un logo cuadrado/alto crece en alto, que es lo único que lo agranda. */
  d.setFont('helvetica','normal'); d.setFontSize(8.5);
  let anchoTxt=0; subLineas.forEach(function(l){ anchoTxt=Math.max(anchoTxt, d.getTextWidth(l)); });
  if(ips.nombre){ d.setFont('helvetica','bold'); d.setFontSize(15); anchoTxt=Math.max(anchoTxt, d.getTextWidth(ips.nombre)); }
  const logoWMax = Math.max(120, Math.min(250, ancho - 24 - anchoTxt));  /* ancho que deja libre el texto */
  const logoTop = topY - 8;                        /* el logo sube un poco sobre la primera línea */
  let txtX=ml, logoH=0, logoW=0;
  if(ips.logo && /^data:image\/(png|jpeg)/.test(ips.logo)){
    try{
      const fmt=/^data:image\/png/.test(ips.logo)?'PNG':'JPEG';
      let ar=1;                                    /* proporción ancho/alto del logo */
      try{ const pr=d.getImageProperties(ips.logo); if(pr&&pr.width&&pr.height){ ar=pr.width/pr.height; } }catch(_){}
      /* alto objetivo: horizontal = alto del bloque de la IPS (sin mover la
         paginación); cuadrado/alto = hasta 88 pt para que sí se agrande */
      const altoObj = (ar>=1.6) ? Math.min(70, Math.max(66, Math.round(altoInfo*1.18)))
                                : Math.min(88, Math.max(74, Math.round(altoInfo*1.5)));
      logoH=altoObj; logoW=logoH*ar;
      if(logoW>logoWMax){ logoW=logoWMax; logoH=logoW/ar; }   /* object-fit: contain */
      d.addImage(ips.logo, fmt, ml, logoTop, logoW, logoH);
      txtX=ml+logoW+20;
    }catch(_){ logoH=0; logoW=0; txtX=ml; }
  }
  /* 3) El texto del membrete se centra verticalmente frente al logo. */
  let ty = topY + (logoH>altoInfo ? (logoH-altoInfo)/2 : 0);
  d.setFont('helvetica','bold'); d.setFontSize(15); d.setTextColor(11,22,34);
  if(ips.nombre){ d.text(ips.nombre, txtX, ty); ty+=15; }
  d.setFont('helvetica','normal'); d.setFontSize(8.5); d.setTextColor(GRIS[0],GRIS[1],GRIS[2]);
  subLineas.forEach(function(ln){ d.text(ln, txtX, ty); ty+=11; });
  if(!ips.nombre && !subLineas.length){ ty+=16; }
  /* 4) El corte del membrete va debajo de lo más alto (logo o texto). Si cabe
        en la banda de siempre (66 pt) se deja EXACTAMENTE igual que antes, así
        la paginación del documento no se mueve por el logo. */
  y = Math.max(ty+4, logoTop+logoH+4);
  if(y <= mt+72){ y = mt+66; }
  d.setDrawColor(LINEA[0],LINEA[1],LINEA[2]); d.setLineWidth(0.8); d.line(ml,y,pw-mr,y); y+=4;
  d.setFont('helvetica','bold'); d.setFontSize(11.5); d.setTextColor(11,22,34);
  d.text(String(titulo).toUpperCase(), pw/2, y+12, {align:'center'}); y+=22;

  /* ---------- datos del paciente (recuadro) ---------- */
  const nombre=note.pac || nombrePaciente(a) || '—';
  const tipoDoc=a.tipoDoc?(a.tipoDoc+' '):'';
  const boxTop=y; y+=12;
  const colL=ml+6, colR=ml+ancho/2+4, colAncho=ancho/2-14;
  /* fila de dos columnas: cada valor se ajusta al ancho de SU columna, así un
     diagnóstico, una ubicación o una dirección larga no se salen del recuadro. */
  function fila(izq, der){
    const cols=[{x:colL, p:izq},{x:colR, p:der}];
    let maxL=1; const draw=[];
    cols.forEach(c=>{
      if(!c.p) return;
      const lab = c.p[0] ? (c.p[0]+': ') : '';
      d.setFont('helvetica','bold'); d.setFontSize(8.5);
      const labW = lab ? d.getTextWidth(lab) : 0;
      d.setFont('helvetica','normal');
      const val = (c.p[1]==null || c.p[1]==='') ? '—' : String(c.p[1]);
      const lineas = d.splitTextToSize(val, Math.max(60, colAncho-labW));
      draw.push({x:c.x, lab, labW, lineas:(lineas.length?lineas:['—'])});
      if(lineas.length>maxL) maxL=lineas.length;
    });
    draw.forEach(it=>{
      it.lineas.forEach((ln,i)=>{
        const yy=y+i*11;
        if(i===0 && it.lab){ d.setFont('helvetica','bold'); d.setTextColor(60,72,88); d.text(it.lab, it.x, yy); }
        d.setFont('helvetica','normal'); d.setTextColor(INK[0],INK[1],INK[2]);
        d.text(ln, it.x+(i===0?it.labW:0), yy);
      });
    });
    y += 13 + (maxL-1)*11;
  }
  const _edad=edadAnios(a.nac, note.fecha);
  const _ubic=[a.municipio, a.departamento].filter(Boolean).join(', ') + (a.barrio ? (' - '+a.barrio) : '');
  const _acomp=(a.acompanante||'') + (a.parentesco ? (' ('+a.parentesco+')') : '');
  fila(['Paciente',nombre], ['Documento',tipoDoc+(note.doc||'')]);
  fila(['Sexo',a.sexo||'—'], ['Fecha nac.', (a.nac||'—') + (_edad ? ('   ·   Edad: '+_edad) : '')]);
  fila(['Ubicación', _ubic], ['Dirección', a.dir||'—']);
  fila(['Teléfono', a.tel||'—'], ['Empresa', a.eps||'—']);
  fila(['Acompañante', _acomp], ['Tel. acompañante', a.telAcomp||'—']);
  fila(['Diagnóstico (CIE-10)', a.dx||'—'], ['Régimen', a.regimen||'—']);
  /* En el reporte de servicios NO se repite la fecha ni el profesional arriba:
     cada evolución del cuerpo muestra su propia fecha, hora y profesional. */
  if(!opts.reporte){ fila(['Fecha de atención', fmtFecha(note.fecha)], ['Profesional', note.medico||'—']); }
  y+=4;
  d.setDrawColor(LINEA[0],LINEA[1],LINEA[2]); d.setLineWidth(0.8);
  d.rect(ml, boxTop, ancho, y-boxTop);
  y+=8;

  /* ---------- bloque de firma + sello (reutilizable por registro) ----------
     Dibuja la firma digital (imagen), el nombre, el cargo/especialidad y el
     registro/sello profesional de QUIEN firma. Se usa tanto para la firma
     unica al pie de la historia clinica como para firmar CADA registro del
     reporte que se envia a la EPS (auxiliar, medico, terapeuta, etc.). */
  function firmaBloque(n){
    n=n||note;
    const fx=ml+4;
    /* Imagen de firma/sello: si la nota no trae su propia imagen (p. ej. se
       creo antes de cargar el sello), se busca la firma ACTUAL del profesional
       que la firmo en la lista de usuarios. Asi el sello sale IGUAL en TODOS
       los registros una vez el profesional sube su firma/sello al perfil. */
    const imgFirma = resolverFirma(n);
    let fw=140, fh=0, fmt='PNG';
    if(imgFirma && /^data:image\/(png|jpeg)/.test(imgFirma)){
      fmt=/^data:image\/png/.test(imgFirma)?'PNG':'JPEG';
      fh=46;
      try{ const pr=d.getImageProperties(imgFirma); if(pr&&pr.width&&pr.height){ fh=Math.min(50, fw*pr.height/pr.width); } }catch(_){ }
    }
    /* Espacio exacto que necesita el bloque: respiro + imagen + linea de firma
       + nombre + (especialidad) + (registro/sello). Asi NO se monta sobre el
       texto anterior y NO deja huecos grandes: solo salta de pagina si de
       verdad no cabe completo. */
    const altoTexto = 12 + (n.especialidad?11:0) + 11 + 6;
    const need = 14 + (fh?fh+6:0) + 12 + altoTexto;
    nl(need);
    y+=14;
    if(fh){
      try{ d.addImage(imgFirma, fmt, fx, y, fw, fh); }catch(_){ }
      y += fh + 6;
    }
    d.setDrawColor(INK[0],INK[1],INK[2]); d.setLineWidth(0.8); d.line(fx, y, fx+220, y); y+=12;
    d.setFont('helvetica','bold'); d.setFontSize(9.5); d.setTextColor(INK[0],INK[1],INK[2]);
    d.text((n.medico||'—'), fx, y); y+=12;
    d.setFont('helvetica','normal'); d.setFontSize(8.5); d.setTextColor(GRIS[0],GRIS[1],GRIS[2]);
    if(n.especialidad){ d.text(n.especialidad, fx, y); y+=11; }
    if(n.registro){ d.text('Registro / sello: '+n.registro, fx, y); y+=11; }
    else { d.text('Firma y sello', fx, y); y+=11; }
    y+=6;
  }

  /* ---------- cuerpo ---------- */
  drawBody({ band, campo, negrita, firma: firmaBloque });

  /* ---------- firma del profesional (pie) ---------- */
  if(!opts.sinFirma){
    firmaBloque(note);
  }

  /* ---------- pie con numeración ---------- */
  const tot=d.internal.getNumberOfPages();
  for(let p=1;p<=tot;p++){
    d.setPage(p); d.setFontSize(7.5); d.setTextColor(150,160,172);
    const pie=[ips.nombre||'', titulo, 'página '+p+' de '+tot].filter(Boolean).join(' · ');
    d.text(pie, ml, ph-26);
    d.text('Documento generado el '+fmtFecha(new Date().toISOString()), pw-mr, ph-26, {align:'right'});
  }
  return { d, nombre };
}

/* cuerpo de la historia clínica (sin paraclínicos / órdenes / fórmula) */
function cuerpoHistoria(ctx, hc){
  ctx.band('Motivo de la consulta'); ctx.campo('', hc.hcMotivo);
  ctx.band('Enfermedad actual'); ctx.campo('', hc.hcEnf);
  ctx.band('Revisión por sistemas · Signos vitales');
  const vit=[['TA',hc.hcTA,'mmHg'],['FC',hc.hcFC,'lpm'],['FR',hc.hcFR,'rpm'],['Temp',hc.hcT,'°C'],
             ['SatO2',hc.hcSat,'%'],['Peso',hc.hcPeso,'kg'],['Talla',hc.hcTalla,'cm'],['IMC',hc.hcIMC,'']];
  const vitTxt=vit.filter(v=>v[1]).map(v=> v[0]+': '+v[1]+(v[2]?(' '+v[2]):'')).join('     ');
  ctx.campo('', vitTxt || '—');
  if(hc.hcDxNut) ctx.campo('Dx nutricional', hc.hcDxNut);
  ctx.band('Antecedentes');
  ctx.campo('Personales', hc.hcAntPer);
  ctx.campo('Familiares', hc.hcAntFam);
  ctx.campo('Alergias', hc.hcAlerg);
  ctx.campo('Quirúrgicos', hc.hcQuir);
  if(hc.hcGineco) ctx.campo('Gineco-obstétricos', hc.hcGineco);
  ctx.band('Examen físico');
  ctx.campo('Estado general y conciencia', hc.hcExGen);
  ctx.campo('Cabeza, cara y cuello', hc.hcExCab);
  ctx.campo('Tórax', hc.hcExTorax);
  ctx.campo('Abdomen', hc.hcExAbd);
  if(hc.hcExGen2) ctx.campo('Genitales', hc.hcExGen2);
  ctx.campo('Extremidades', hc.hcExExt);
  ctx.campo('Sistema nervioso central', hc.hcExSNC);
  ctx.campo('Piel y faneras', hc.hcExPiel);
  ctx.band('Análisis'); ctx.campo('', hc.hcAnalisis);
  ctx.band('Diagnóstico');
  ctx.campo('Diagnóstico principal (CIE-10)', hc.hcDxPrincipal || '—');
  if((hc.hcDxRelacionado||'').trim()) ctx.campo('Diagnóstico relacionado (CIE-10)', hc.hcDxRelacionado);
  const dxs=(hc.hcDx||'').split(/\n+/).filter(Boolean);
  if(dxs.length){ ctx.campo('Diagnóstico de manejo', ''); dxs.forEach((dx,i)=> ctx.campo('', (i+1)+'. '+dx)); }
  ctx.band('Plan'); ctx.campo('', hc.hcPlan);
}

function nombreArchivo(prefijo, note, nombre){
  const safe=(nombre||'paciente').replace(/[^a-z0-9]+/gi,'_').replace(/^_+|_+$/g,'').toLowerCase();
  return prefijo+'_'+(note.doc||'doc')+'_'+safe+'.pdf';
}

/* genera SOLO la historia clínica */
function generarHistoria(note){
  const hc=note.hc||{};
  const g=construirDoc(note, 'Historia clínica – Consulta domiciliaria', (ctx)=> cuerpoHistoria(ctx, hc));
  g.d.save(nombreArchivo('historia_clinica', note, g.nombre));
}
/* lista de diagnósticos (código CIE-10 sin puntos + manejo) para anexar a los documentos aparte */
function dxDeHc(hc){
  hc=hc||{};
  const out=[];
  if((hc.hcDxPrincipal||'').trim())   out.push('Principal: '+hc.hcDxPrincipal.trim());
  if((hc.hcDxRelacionado||'').trim()) out.push('Relacionado: '+hc.hcDxRelacionado.trim());
  (hc.hcDx||'').split(/\n+/).map(s=>s.trim()).filter(Boolean).forEach(d=> out.push('De manejo: '+d));
  return out;
}
/* genera un documento aparte (ayuda diagnóstica / orden / fórmula) */
function generarExtra(note, titulo, contenido, prefijo){
  const hc=note.hc||{};
  const g=construirDoc(note, titulo, (ctx)=>{
    ctx.band(titulo);
    const lineas=(contenido||'').split(/\n+/).map(s=>s.trim()).filter(Boolean);
    if(lineas.length>1) lineas.forEach((ln,i)=> ctx.campo('', (i+1)+'. '+ln));
    else ctx.campo('', contenido);
    const dxs=dxDeHc(hc);
    if(dxs.length){ ctx.band('Diagnóstico'); dxs.forEach(d=> ctx.campo('', d)); }
  });
  g.d.save(nombreArchivo(prefijo, note, g.nombre));
}

/* lista de documentos aparte presentes en una nota */
/* lista de órdenes médicas (varios soportes), con compatibilidad hacia notas antiguas */
function ordenesDeHc(hc){
  hc=hc||{};
  let lista = Array.isArray(hc.hcOrdenesLista) ? hc.hcOrdenesLista.slice()
            : ((hc.hcOrdenes!=null) ? [hc.hcOrdenes] : []);
  return lista.map(s=>(s||'').trim()).filter(Boolean);
}
function extrasDeNota(hc){
  hc=hc||{};
  const out=[];
  if((hc.hcPara||'').trim())    out.push({titulo:'Ayuda diagnóstica',  prefijo:'ayuda_diagnostica',   contenido:hc.hcPara});
  if((hc.hcFormula||'').trim()) out.push({titulo:'Fórmula médica',prefijo:'formula_medica', contenido:hc.hcFormula});
  const ordenes=ordenesDeHc(hc); const varias=ordenes.length>1;
  ordenes.forEach((txt,i)=>{
    out.push({ titulo: varias?('Orden médica '+(i+1)):'Orden médica',
               prefijo: varias?('orden_medica_'+(i+1)):'orden_medica',
               contenido: txt });
  });
  return out;
}

/* dispatcher: descarga la historia + cada documento aparte en PDF separados */
function historiaClinicaPDF(id){
  const n=store.get('notas',[]).find(x=>x.id===id);
  if(!n){ return; }
  if(!esMiNota(n)){ return; }
  if(!(window.jspdf && window.jspdf.jsPDF)){ flash($('regMsg'),'No se pudo cargar el generador de PDF.','err'); return; }
  const hc=n.hc||{};
  generarHistoria(n);
  extrasDeNota(hc).forEach(e=> generarExtra(n, e.titulo, e.contenido, e.prefijo));
  const extra=extrasDeNota(hc).length;
  flash($('regMsg'), 'PDF generado'+(extra?(' + '+extra+' documento(s) aparte'):'')+'.', 'ok');
}

/* ---------- VISTA PREVIA (antes de imprimir) ---------- */
function prevSeccion(cont, label, valor){
  if(valor==null || String(valor).trim()==='') valor='—';
  const d=document.createElement('div'); d.className='psec';
  if(label){ const b=document.createElement('b'); b.textContent=label+': '; d.appendChild(b); }
  const v=document.createElement('span'); v.className='pval'; v.textContent=String(valor); d.appendChild(v);
  cont.appendChild(d);
}
function prevTarjeta(titulo, nombre, note, llenar){
  const card=document.createElement('div'); card.className='prevdoc';
  const ips=store.get('ips',{});
  const h5=document.createElement('h5'); h5.textContent=(ips.nombre||'IPS'); card.appendChild(h5);
  const t=document.createElement('div'); t.className='ptitle'; t.textContent=titulo; card.appendChild(t);
  const meta=document.createElement('div'); meta.className='pmeta';
  meta.textContent='Paciente: '+nombre+'  ·  Documento: '+(note.doc||'—')+'  ·  Fecha: '+fmtFecha(note.fecha)+'  ·  Profesional: '+(note.medico||'—');
  card.appendChild(meta);
  llenar(card);
  return card;
}
function hcPreview(id){
  const n=store.get('notas',[]).find(x=>x.id===id);
  if(!n){ return; }
  if(!esMiNota(n)){ return; }
  const hc=n.hc||{};
  const a=admisionPorDoc(n.doc)||{};
  const nombre=n.pac || nombrePaciente(a) || '—';
  const docs=$('prevDocs'); docs.innerHTML='';
  const acts=$('prevActions'); acts.innerHTML='';

  // tarjeta historia clínica
  docs.appendChild(prevTarjeta('Historia clínica – Consulta domiciliaria', nombre, n, (card)=>{
    prevSeccion(card,'Motivo', hc.hcMotivo);
    prevSeccion(card,'Enfermedad actual', hc.hcEnf);
    const vit=[['TA',hc.hcTA],['FC',hc.hcFC],['FR',hc.hcFR],['Temp',hc.hcT],['SatO2',hc.hcSat],['Peso',hc.hcPeso],['Talla',hc.hcTalla],['IMC',hc.hcIMC]];
    prevSeccion(card,'Signos vitales', vit.filter(v=>v[1]).map(v=>v[0]+' '+v[1]).join('   ')||'—');
    prevSeccion(card,'Antecedentes personales', hc.hcAntPer);
    prevSeccion(card,'Examen físico – Abdomen', hc.hcExAbd);
    prevSeccion(card,'Análisis', hc.hcAnalisis);
    prevSeccion(card,'Diagnóstico', (hc.hcDx||'').split(/\n+/).filter(Boolean).join('; '));
    prevSeccion(card,'Plan', hc.hcPlan);
  }));

  // tarjetas de documentos aparte
  extrasDeNota(hc).forEach(e=>{
    docs.appendChild(prevTarjeta(e.titulo+'  (documento aparte)', nombre, n, (card)=>{
      prevSeccion(card,'', e.contenido);
      const dxs=dxDeHc(hc);
      if(dxs.length) prevSeccion(card,'Diagnóstico', dxs.join('   ·   '));
    }));
  });

  // acciones
  const bH=document.createElement('button'); bH.className='btn mini'; bH.textContent='Descargar historia clínica';
  bH.addEventListener('click', ()=> generarHistoria(n));
  acts.appendChild(bH);
  extrasDeNota(hc).forEach(e=>{
    const bt=document.createElement('button'); bt.className='btn ghost mini'; bt.textContent='Descargar '+e.titulo.toLowerCase();
    bt.addEventListener('click', ()=> generarExtra(n, e.titulo, e.contenido, e.prefijo));
    acts.appendChild(bt);
  });
  const bAll=document.createElement('button'); bAll.className='btn mini'; bAll.textContent='Descargar todo';
  bAll.addEventListener('click', ()=> historiaClinicaPDF(n.id));
  acts.appendChild(bAll);
  const bC=document.createElement('button'); bC.className='btn ghost mini'; bC.textContent='Cerrar';
  bC.addEventListener('click', cerrarPrev);
  acts.appendChild(bC);

  $('ovPrev').hidden=false;
}
function cerrarPrev(){ $('ovPrev').hidden=true; }
(function(){
  const x=$('prevX'); if(x) x.addEventListener('click', cerrarPrev);
})();

/* ============================================================
   MÓDULO 3 · CONFIGURACIONES (parámetros IPS + usuarios)
   ============================================================ */
/* -- parámetros de la IPS -- */
let ipsLogoData = null; /* dataURL del logo cargado */
function loadIps(){
  const p=store.get('ips',{});
  $('ipsNombre').value=p.nombre||''; $('ipsNit').value=p.nit||''; $('ipsHab').value=p.hab||'';
  if($('ipsDir')) $('ipsDir').value=p.dir||'';
  if($('ipsTel')) $('ipsTel').value=p.tel||'';
  if($('ipsEmail')) $('ipsEmail').value=p.email||'';
  if($('ipsCiudad')) $('ipsCiudad').value=p.ciudad||'';
  ipsLogoData = (p.logo && /^data:image\/(png|jpeg)/.test(p.logo)) ? p.logo : null;
  const prev=$('ipsLogoPrev');
  if(prev){
    if(ipsLogoData){ prev.src=ipsLogoData; prev.hidden=false; }
    else { prev.hidden=true; prev.removeAttribute('src'); }
  }
}
if($('ipsLogoFile')){
  $('ipsLogoFile').addEventListener('change', ()=>{
    const f=$('ipsLogoFile').files[0], prev=$('ipsLogoPrev');
    if(!f){ return; }
    if(!/image\/(png|jpeg)/.test(f.type)){ flash($('ipsMsg'),'El logo debe ser PNG o JPEG.','err'); $('ipsLogoFile').value=''; return; }
    const r=new FileReader();
    r.onload=()=>{ ipsLogoData=r.result; if(prev){ prev.src=r.result; prev.hidden=false; } };
    r.readAsDataURL(f);
  });
}
if($('ipsLogoQuitar')){
  $('ipsLogoQuitar').addEventListener('click', ()=>{
    ipsLogoData=null; $('ipsLogoFile').value='';
    const prev=$('ipsLogoPrev'); if(prev){ prev.hidden=true; prev.removeAttribute('src'); }
  });
}
$('formIps').addEventListener('submit', (e)=>{
  e.preventDefault();
  store.set('ips',{ nombre:$('ipsNombre').value.trim(), nit:$('ipsNit').value.trim(), hab:$('ipsHab').value.trim(),
    dir:($('ipsDir')?$('ipsDir').value.trim():''), tel:($('ipsTel')?$('ipsTel').value.trim():''),
    email:($('ipsEmail')?$('ipsEmail').value.trim():''), ciudad:($('ipsCiudad')?$('ipsCiudad').value.trim():''),
    logo:ipsLogoData||'' });
  flash($('ipsMsg'),'Parámetros guardados.','ok');
});
/* -- usuarios y permisos (solo el maestro ve esta vista) -- */
function renderUsr(){
  const lista=usuarios();
  const tb=$('usrTb'); tb.innerHTML='';
  lista.forEach(u=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(u.usuario));
    const rc=document.createElement('td'); const rp=document.createElement('span'); rp.className='pill '+((u.rol==='maestro'||u.rol==='admin')?'cy':'gr'); rp.textContent=ROLES[u.rol]||u.rol; rc.appendChild(rp); tr.appendChild(rc);
    MODS.forEach(m=>{
      const c=document.createElement('td'); c.className='csw';
      const lab=document.createElement('label'); lab.className='sw';
      const inp=document.createElement('input'); inp.type='checkbox'; inp.checked=(u.rol==='maestro')?true:!!(u.perms&&u.perms[m]);
      if(u.rol==='maestro') inp.disabled=true; /* el maestro conserva todos los permisos */
      inp.addEventListener('change', ()=>{ const l=usuarios(); const t=l.find(x=>x.id===u.id); if(!t) return; if(!t.perms) t.perms={}; t.perms[m]=inp.checked; setUsuarios(l); });
      const tk=document.createElement('span'); tk.className='track';
      lab.appendChild(inp); lab.appendChild(tk); c.appendChild(lab); tr.appendChild(c);
    });
    /* columna Editar admisiones (permiso independiente) */
    const ce=document.createElement('td'); ce.className='csw';
    const le=document.createElement('label'); le.className='sw';
    const ie=document.createElement('input'); ie.type='checkbox'; ie.checked=(u.rol==='maestro')?true:!!(u.perms&&u.perms.editar);
    if(u.rol==='maestro') ie.disabled=true;
    ie.addEventListener('change', ()=>{ const l=usuarios(); const t=l.find(x=>x.id===u.id); if(!t) return; if(!t.perms) t.perms={}; t.perms.editar=ie.checked; setUsuarios(l); });
    const tke=document.createElement('span'); tke.className='track';
    le.appendChild(ie); le.appendChild(tke); ce.appendChild(le);
    /* columna Eliminar notas clínicas (permiso independiente) */
    const cx=document.createElement('td'); cx.className='csw';
    const lx=document.createElement('label'); lx.className='sw';
    const ix=document.createElement('input'); ix.type='checkbox'; ix.checked=(u.rol==='maestro')?true:!!(u.perms&&u.perms.eliminar);
    if(u.rol==='maestro') ix.disabled=true;
    ix.addEventListener('change', ()=>{ const l=usuarios(); const t=l.find(x=>x.id===u.id); if(!t) return; if(!t.perms) t.perms={}; t.perms.eliminar=ix.checked; setUsuarios(l); });
    const tkx=document.createElement('span'); tkx.className='track';
    lx.appendChild(ix); lx.appendChild(tkx); cx.appendChild(lx);
    tr.appendChild(ce); tr.appendChild(cx);
    tb.appendChild(tr);
  });
}
/* -- matriz de CREACIÓN de notas por tipo (quien no tenga el permiso solo podrá VER) -- */
function renderCrear(){
  const tb=$('usrCrearTb'); if(!tb) return; tb.innerHTML='';
  usuarios().forEach(u=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(u.usuario));
    const rc=document.createElement('td'); const rp=document.createElement('span'); rp.className='pill '+((u.rol==='maestro'||u.rol==='admin')?'cy':'gr'); rp.textContent=ROLES[u.rol]||u.rol; rc.appendChild(rp); tr.appendChild(rc);
    TIPOS_NOTA.forEach(t=>{
      const c=document.createElement('td'); c.className='csw';
      const lab=document.createElement('label'); lab.className='sw';
      const inp=document.createElement('input'); inp.type='checkbox';
      inp.checked=(u.rol==='maestro')?true:!!(u.perms&&u.perms.crear&&u.perms.crear[t.key]);
      if(u.rol==='maestro') inp.disabled=true;
      inp.addEventListener('change', ()=>{ const l=usuarios(); const x=l.find(y=>y.id===u.id); if(!x) return; if(!x.perms) x.perms={}; if(!x.perms.crear) x.perms.crear={}; x.perms.crear[t.key]=inp.checked; setUsuarios(l); });
      const tk=document.createElement('span'); tk.className='track';
      lab.appendChild(inp); lab.appendChild(tk); c.appendChild(lab); tr.appendChild(c);
    });
    tb.appendChild(tr);
  });
}
/* lista de gestión de usuarios (estado / último acceso / acciones) */
function renderUsrList(){
  const lista=usuarios();
  const tb=$('usrListTb'); if(!tb) return; tb.innerHTML='';
  const cnt=$('usrCount'); if(cnt) cnt.textContent = lista.length + (lista.length===1?' usuario':' usuarios');
  lista.forEach(u=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(u.usuario));
    tr.appendChild(td(u.nombre||''));
    tr.appendChild(td(u.especialidad||''));
    const rc=document.createElement('td'); const rp=document.createElement('span'); rp.className='pill '+((u.rol==='maestro'||u.rol==='admin')?'cy':'gr'); rp.textContent=ROLES[u.rol]||u.rol; rc.appendChild(rp); tr.appendChild(rc);
    const ec=document.createElement('td'); const ep=document.createElement('span'); ep.className='pill '+(u.activo?'ok':'off'); ep.textContent=u.activo?'Activo':'Inactivo'; ec.appendChild(ep); tr.appendChild(ec);
    tr.appendChild(td(u.ultimo?fmtFecha(u.ultimo):'Nunca'));
    const acc=document.createElement('td'); acc.className='right';
    /* botón Editar: disponible para todos (incluido el maestro) para subir/corregir
       firma y datos del profesional sin tener que borrar y volver a crear el usuario */
    const be=document.createElement('button'); be.className='btn ghost mini'; be.textContent='Editar';
    be.addEventListener('click', ()=> usrCargarParaEditar(u.id));
    if(u.rol==='maestro'){
      const b=document.createElement('span'); b.className='pill gr'; b.textContent='Tú (maestro)'; b.style.marginRight='6px'; acc.appendChild(b);
      acc.appendChild(be);
    } else {
      const bt=document.createElement('button'); bt.className='btn ghost mini'; bt.textContent=u.activo?'Desactivar':'Activar'; bt.style.marginLeft='6px';
      bt.addEventListener('click', ()=>{ const l=usuarios(); const t=l.find(x=>x.id===u.id); if(t){t.activo=!t.activo; setUsuarios(l); renderUsrList();} });
      const bd=document.createElement('button'); bd.className='btn del mini'; bd.textContent='Eliminar'; bd.style.marginLeft='6px';
      bd.addEventListener('click', ()=>{ if(confirm('¿Eliminar el usuario '+u.usuario+'?')){ setUsuarios(usuarios().filter(x=>x.id!==u.id)); renderUsr(); renderCrear(); renderUsrList(); } });
      acc.appendChild(be); acc.appendChild(bt); acc.appendChild(bd);
    }
    tr.appendChild(acc); tb.appendChild(tr);
  });
}
/* navegación por apartados dentro de Configuraciones */
function cfgTab(name){
  document.querySelectorAll('.cfgtab').forEach(b=>b.classList.toggle('active', b.getAttribute('data-cfg')===name));
  document.querySelectorAll('.cfgpane').forEach(p=>{ p.hidden = (p.id!=='cfg-'+name); });
  if(name==='respaldo' && typeof bkRefrescar==='function') bkRefrescar();
  if(name==='eps' && typeof renderEps==='function') renderEps();
  if(name==='seguridad' && typeof segInfo==='function') segInfo();
  if(name==='limpiar' && typeof limInfoRefrescar==='function') limInfoRefrescar();
}
(function(){
  const nav=$('cfgNav');
  if(nav) nav.addEventListener('click', (e)=>{ const b=e.target.closest('[data-cfg]'); if(b) cfgTab(b.getAttribute('data-cfg')); });
})();

/* ============================================================
   LIMPIAR SISTEMA · borra SOLO pacientes (admisiones + notas)
   Conserva intactos: usuarios, EPS e IPS.
   ============================================================ */
function limInfoRefrescar(){
  const info=$('limInfo'); if(!info) return;
  const nPac = store.get('admisiones',[]).length;
  const nNotas = store.get('notas',[]).length;
  info.textContent = 'Actualmente hay '+nPac+' paciente(s) y '+nNotas+' nota(s) de historia clínica. Se eliminarán todos; los usuarios, EPS e IPS NO se tocan.';
  const i=$('limConfirm'); if(i) i.value='';
  const m=$('limMsg'); if(m){ m.textContent=''; m.className='msg'; }
}
(function(){
  const btn=$('btnLimpiar'); if(!btn) return;
  btn.addEventListener('click', ()=>{
    const msg=$('limMsg');
    const txt=(($('limConfirm')&&$('limConfirm').value)||'').trim().toUpperCase();
    if(txt!=='BORRAR'){ flash(msg,'Escriba la palabra BORRAR para confirmar.','err'); return; }
    if(!confirm('¿Seguro que desea borrar TODOS los pacientes y sus notas? Los usuarios, EPS e IPS se conservan. Esta acción no se puede deshacer.')) return;
    store.set('admisiones', []);
    store.set('notas', []);
    if($('limConfirm')) $('limConfirm').value='';
    try{ refreshPacList(); renderReg&&renderReg(); renderAdm&&renderAdm(); refreshMedList&&refreshMedList(); }catch(e){}
    if(msg){ msg.className='msg ok'; msg.textContent='✓ Sistema limpio. Se borraron los pacientes y sus notas; usuarios, EPS e IPS intactos.'; }
    limInfoRefrescar();
    if(msg){ msg.className='msg ok'; msg.textContent='✓ Sistema limpio. Se borraron los pacientes y sus notas; usuarios, EPS e IPS intactos.'; }
  });
})();

/* ============================================================
   RESPALDO · Exportar / Importar (traslado manual entre equipos)
   No es sincronización ni servidor: genera/lee un archivo JSON.
   ============================================================ */
const BK_CLAVES = ['usuarios','admisiones','notas','ips','eps','auditoria'];

function bkInfoTexto(){
  const u=store.get('usuarios',[]).length;
  const a=store.get('admisiones',[]).length;
  const n=store.get('notas',[]).length;
  return 'En este dispositivo hay '+u+' usuario(s), '+a+' admisión(es) y '+n+' registro(s) médico(s).';
}
function bkRefrescar(){ const el=$('bkInfo'); if(el) el.textContent=bkInfoTexto(); }

function exportarRespaldo(){
  const datos={};
  BK_CLAVES.forEach(k=>{ datos[k]=store.get(k, Array.isArray(store.get(k,null))?[]:null); });
  if(esAuxiliar()){ delete datos.notas; }   /* el auxiliar no exporta notas ajenas */
  const paquete={ app:'NEXUSMED', tipo:'respaldo', version:1, generadoEl:new Date().toISOString(), datos:datos };
  const texto=JSON.stringify(paquete, null, 2);
  const blob=new Blob([texto], {type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  const sello=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  a.href=url; a.download='nexusmed-respaldo-'+sello+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1500);
  flash($('bkMsg'),'Respaldo exportado. Envíe el archivo al otro equipo e impórtelo allá.','ok');
}

function importarRespaldo(texto){
  let paquete;
  try{ paquete=JSON.parse(texto); }catch(e){ flash($('bkMsg'),'El archivo no es un respaldo válido.','err'); return; }
  if(!paquete || paquete.tipo!=='respaldo' || !paquete.datos){ flash($('bkMsg'),'El archivo no corresponde a un respaldo de NEXUSMED.','err'); return; }
  const d=paquete.datos;
  const resumen='Se reemplazarán los datos de ESTE dispositivo por los del respaldo:\n\n'
    +'• Usuarios: '+((d.usuarios||[]).length)+'\n'
    +'• Admisiones: '+((d.admisiones||[]).length)+'\n'
    +'• Registros médicos: '+((d.notas||[]).length)+'\n\n'
    +'Esta acción no se puede deshacer. ¿Continuar?';
  if(!confirm(resumen)) return;
  BK_CLAVES.forEach(k=>{ if(d[k]!==undefined && d[k]!==null) store.set(k, d[k]); });
  flash($('bkMsg'),'Respaldo importado. La aplicación se recargará para aplicar los cambios.','ok');
  setTimeout(()=>location.reload(), 1200);
}

(function(){
  const bEx=$('btnExport'), bPick=$('btnImportPick'), file=$('fileImport');
  if(bEx) bEx.addEventListener('click', exportarRespaldo);
  if(bPick && file){
    bPick.addEventListener('click', ()=> file.click());
    file.addEventListener('change', ()=>{
      const f=file.files && file.files[0]; if(!f) return;
      const r=new FileReader();
      r.onload=()=>{ importarRespaldo(String(r.result||'')); file.value=''; };
      r.onerror=()=>{ flash($('bkMsg'),'No se pudo leer el archivo.','err'); file.value=''; };
      r.readAsText(f);
    });
  }
})();
/* -- poblar lista de especialidades y manejar la firma digital -- */
(function(){
  const sel=$('nuEspec');
  if(sel){ ESPECIALIDADES.forEach(e=>{ const o=document.createElement('option'); o.value=e; o.textContent=e; sel.appendChild(o); }); }
})();
let nuFirmaData = null; /* dataURL de la firma cargada */
(function(){
  const file=$('nuFirmaFile'), prev=$('nuFirmaPrev'), quit=$('nuFirmaQuitar');
  if(!file) return;
  file.addEventListener('change', ()=>{
    const f=file.files && file.files[0];
    if(!f){ nuFirmaData=null; prev.hidden=true; prev.removeAttribute('src'); return; }
    if(!/^image\/(png|jpeg)$/.test(f.type)){ flash($('usrMsg'),'La firma debe ser una imagen PNG o JPG.','err'); file.value=''; return; }
    if(f.size>600*1024){ flash($('usrMsg'),'La imagen de la firma es muy grande (máx. 600 KB).','err'); file.value=''; return; }
    const r=new FileReader();
    r.onload=()=>{ nuFirmaData=r.result; prev.src=r.result; prev.hidden=false; };
    r.readAsDataURL(f);
  });
  quit.addEventListener('click', ()=>{ nuFirmaData=null; file.value=''; prev.hidden=true; prev.removeAttribute('src'); });
})();
let usrEditId = null; /* id del usuario que se está editando (null = crear nuevo) */

/* restaura el formulario de usuario a modo "Crear" y limpia los campos */
function usrLimpiarForm(){
  usrEditId = null;
  $('nuUsuario').value=''; $('nuClave').value=''; $('nuNombre').value=''; $('nuDoc').value=''; $('nuRegistro').value=''; if($('nuEspec')) $('nuEspec').selectedIndex=0;
  if($('nuRol')) $('nuRol').selectedIndex=0;
  nuFirmaData=null; $('nuFirmaFile').value=''; $('nuFirmaPrev').hidden=true; $('nuFirmaPrev').removeAttribute('src');
  $('nuUsuario').removeAttribute('readonly');
  if($('usrFormTitle')) $('usrFormTitle').textContent='Crear usuario';
  if($('usrSubmitBtn')) $('usrSubmitBtn').textContent='Crear usuario';
  if($('nuClave').previousElementSibling) $('nuClave').previousElementSibling.classList.add('req');
  if($('usrCancelEdit')) $('usrCancelEdit').hidden=true;
}

/* carga los datos de un usuario en el formulario para EDITARLO (sin borrarlo) */
function usrCargarParaEditar(id){
  const u = usuarios().find(x=>x.id===id);
  if(!u){ flash($('usrMsg'),'No se encontró el usuario.','err'); return; }
  usrEditId = id;
  $('nuUsuario').value = u.usuario || '';
  $('nuUsuario').setAttribute('readonly','readonly'); /* el nombre de usuario no se cambia */
  $('nuClave').value = '';
  $('nuNombre').value = u.nombre || '';
  $('nuDoc').value = u.doc || '';
  $('nuRegistro').value = u.registro || '';
  if($('nuEspec')) $('nuEspec').value = u.especialidad || '';
  if($('nuRol')) $('nuRol').value = u.rol || 'administrativo';
  /* firma: si ya tiene una, se conserva y se muestra; si sube otra la reemplaza */
  nuFirmaData = u.firma || null;
  if(u.firma){ $('nuFirmaPrev').src=u.firma; $('nuFirmaPrev').hidden=false; }
  else { $('nuFirmaPrev').hidden=true; $('nuFirmaPrev').removeAttribute('src'); }
  $('nuFirmaFile').value='';
  if($('usrFormTitle')) $('usrFormTitle').textContent='Editar usuario: '+(u.usuario||'');
  if($('usrSubmitBtn')) $('usrSubmitBtn').textContent='Guardar cambios';
  if($('nuClave').previousElementSibling) $('nuClave').previousElementSibling.classList.remove('req');
  if($('usrCancelEdit')) $('usrCancelEdit').hidden=false;
  flash($('usrMsg'),'Editando a "'+(u.usuario||'')+'". Deje la contraseña en blanco si no la va a cambiar.','ok');
  const panel=$('cfg-usuarios'); if(panel && panel.scrollIntoView) panel.scrollIntoView({behavior:'smooth',block:'start'});
}

if($('usrCancelEdit')){ $('usrCancelEdit').addEventListener('click', ()=>{ usrLimpiarForm(); flash($('usrMsg'),'Edición cancelada.',''); }); }

$('formUsr').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const usuario=$('nuUsuario').value.trim().toLowerCase(), clave=$('nuClave').value, rol=$('nuRol').value;
  const nombre=$('nuNombre').value.trim(), docn=$('nuDoc').value.trim(), registro=$('nuRegistro').value.trim(), especialidad=$('nuEspec').value;

  /* ---------- MODO EDICIÓN: corregir un usuario existente sin borrarlo ---------- */
  if(usrEditId){
    const l=usuarios(); const t=l.find(x=>x.id===usrEditId);
    if(!t){ flash($('usrMsg'),'No se encontró el usuario a editar.','err'); usrLimpiarForm(); return; }
    t.nombre=nombre; t.doc=docn; t.registro=registro; t.especialidad=especialidad;
    t.firma = nuFirmaData||''; /* firma actualizada (o conservada / quitada) */
    if(rol && rol!==t.rol){ t.rol=rol; t.perms=defaultPerms(rol); } /* si cambia el rol, se reinician sus permisos base */
    /* contraseña: solo se cambia si escribió una nueva (mínimo 5) */
    if(clave){
      if(clave.length<5){ flash($('usrMsg'),'La nueva contraseña debe tener al menos 5 caracteres.','err'); return; }
      const h=await hashPwd(clave); t.salt=h.salt; t.hash=h.hash;
      if(CURRENT && CURRENT.id===t.id){ CURRENT.salt=t.salt; CURRENT.hash=t.hash; }
    }
    setUsuarios(l);
    flash($('usrMsg'),'Cambios guardados para "'+t.usuario+'".','ok');
    usrLimpiarForm(); renderUsr(); renderCrear(); renderUsrList();
    return;
  }

  /* ---------- MODO CREAR: alta de un usuario nuevo ---------- */
  if(!/^[a-z0-9._-]{3,}$/.test(usuario)){ flash($('usrMsg'),'Usuario inválido (letras, números, punto, guion).','err'); return; }
  if(clave.length<5){ flash($('usrMsg'),'La contraseña debe tener al menos 5 caracteres.','err'); return; }
  if(usuarios().some(x=>x.usuario===usuario)){ flash($('usrMsg'),'Ese usuario ya existe.','err'); return; }
  const h = await hashPwd(clave);
  const nuevo = { id:uid(), usuario, nombre, doc:docn, registro, especialidad, firma:nuFirmaData||'', rol, activo:true, ultimo:null, salt:h.salt, hash:h.hash, perms:defaultPerms(rol) };
  const l=usuarios(); l.push(nuevo); setUsuarios(l);
  usrLimpiarForm();
  flash($('usrMsg'),'Usuario creado con permisos de '+(ROLES[rol]||rol)+'.','ok'); renderUsr(); renderCrear(); renderUsrList();
});

/* ============================================================
   SEGURIDAD · Cambio de contraseña del usuario activo
   ============================================================ */
function segInfo(){
  const el=$('segUser'); if(el) el.textContent=(CURRENT&&(CURRENT.usuario||'su usuario'))||'su usuario';
}
if($('formPwd')){
  $('formPwd').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const u=sesionUser();
    if(!u){ flash($('pwMsg'),'Debe iniciar sesión para cambiar la contraseña.','err'); return; }
    const act=$('pwActual').value, n1=$('pwNueva').value, n2=$('pwNueva2').value;
    const chk=await hashPwd(act, u.salt);
    if(chk.hash!==u.hash){ flash($('pwMsg'),'La contraseña actual no es correcta.','err'); return; }
    if(n1.length<5){ flash($('pwMsg'),'La nueva contraseña debe tener al menos 5 caracteres.','err'); return; }
    if(n1!==n2){ flash($('pwMsg'),'Las nuevas contraseñas no coinciden.','err'); return; }
    if(n1===act){ flash($('pwMsg'),'La nueva contraseña debe ser distinta a la actual.','err'); return; }
    const h=await hashPwd(n1);
    const l=usuarios(); const t=l.find(x=>x.id===u.id);
    if(!t){ flash($('pwMsg'),'No se encontró el usuario.','err'); return; }
    t.salt=h.salt; t.hash=h.hash; setUsuarios(l);
    if(CURRENT && CURRENT.id===t.id){ CURRENT.salt=t.salt; CURRENT.hash=t.hash; }
    $('pwActual').value=''; $('pwNueva').value=''; $('pwNueva2').value='';
    flash($('pwMsg'),'Contraseña actualizada correctamente.','ok');
  });
}

/* ============================================================
   GESTIÓN DE EPS · entidades a las que se presta el servicio
   ============================================================ */
let epsEditId = null;
function epsLista(){ return store.get('eps', []); }
function setEps(l){ store.set('eps', l); }
function epsLimpiarForm(){
  epsEditId=null;
  ['epsCodigo','epsNombre','epsUrl','epsNit','epsTel','epsEmail','epsObs'].forEach(id=>{ if($(id)) $(id).value=''; });
  if($('epsRegimen')) $('epsRegimen').selectedIndex=0;
  if($('epsGuardar')) $('epsGuardar').textContent='Guardar EPS';
}
function epsRefrescarDatalist(){
  const dl=$('epsListDL'); if(!dl) return;
  dl.textContent='';
  epsLista().filter(e=>e.activo!==false).forEach(e=>{
    const o=document.createElement('option'); o.value=e.nombre||''; dl.appendChild(o);
  });
}
function renderEps(){
  const tb=$('epsTb'); if(!tb) return;
  const l=epsLista(); tb.textContent='';
  const cnt=$('epsCount'); if(cnt) cnt.textContent=l.length+' EPS';
  if(!l.length){
    const tr=document.createElement('tr'); const td=document.createElement('td');
    td.colSpan=8; td.className='hint'; td.style.textAlign='center'; td.textContent='Aún no hay EPS registradas.';
    tr.appendChild(td); tb.appendChild(tr); return;
  }
  l.forEach(e=>{
    const tr=document.createElement('tr');
    [e.codigo||'—', e.nombre||'—', e.regimen||'—', e.nit||'—', e.tel||'—', e.email||'—'].forEach(v=>{
      const td=document.createElement('td'); td.textContent=v; tr.appendChild(td);
    });
    /* activo */
    const ca=document.createElement('td');
    const lab=document.createElement('label'); lab.className='sw';
    const inp=document.createElement('input'); inp.type='checkbox'; inp.checked=(e.activo!==false);
    inp.addEventListener('change', ()=>{ const ll=epsLista(); const t=ll.find(x=>x.id===e.id); if(t){ t.activo=inp.checked; setEps(ll); epsRefrescarDatalist(); } });
    const tk=document.createElement('span'); tk.className='track';
    lab.appendChild(inp); lab.appendChild(tk); ca.appendChild(lab); tr.appendChild(ca);
    /* acciones */
    const ac=document.createElement('td');
    const bt=document.createElement('button'); bt.className='btn ghost mini'; bt.type='button'; bt.textContent='Editar';
    bt.addEventListener('click', ()=>{
      epsEditId=e.id;
      $('epsCodigo').value=e.codigo||''; $('epsNombre').value=e.nombre||''; $('epsUrl').value=e.url||'';
      $('epsRegimen').value=e.regimen||'Contributivo'; $('epsNit').value=e.nit||''; $('epsTel').value=e.tel||'';
      $('epsEmail').value=e.email||''; $('epsObs').value=e.obs||'';
      if($('epsGuardar')) $('epsGuardar').textContent='Actualizar EPS';
      $('epsCodigo').focus();
    });
    const bd=document.createElement('button'); bd.className='btn del mini'; bd.type='button'; bd.textContent='Eliminar';
    bd.addEventListener('click', ()=>{ if(confirm('¿Eliminar la EPS '+(e.nombre||'')+'?')){ setEps(epsLista().filter(x=>x.id!==e.id)); if(epsEditId===e.id) epsLimpiarForm(); renderEps(); epsRefrescarDatalist(); } });
    ac.appendChild(bt); ac.appendChild(document.createTextNode(' ')); ac.appendChild(bd); tr.appendChild(ac);
    tb.appendChild(tr);
  });
}
if($('formEps')){
  $('formEps').addEventListener('submit', (e)=>{
    e.preventDefault();
    const nombre=$('epsNombre').value.trim();
    if(!nombre){ flash($('epsMsg'),'El nombre de la EPS es obligatorio.','err'); return; }
    const datos={ codigo:$('epsCodigo').value.trim(), nombre:nombre, url:$('epsUrl').value.trim(),
      regimen:$('epsRegimen').value, nit:$('epsNit').value.trim(), tel:$('epsTel').value.trim(),
      email:$('epsEmail').value.trim(), obs:$('epsObs').value.trim() };
    const l=epsLista();
    if(epsEditId){
      const t=l.find(x=>x.id===epsEditId);
      if(t){ Object.assign(t, datos); setEps(l); flash($('epsMsg'),'EPS actualizada.','ok'); }
    } else {
      datos.id=uid(); datos.activo=true; l.push(datos); setEps(l);
      flash($('epsMsg'),'EPS registrada.','ok');
    }
    epsLimpiarForm(); renderEps(); epsRefrescarDatalist();
  });
}
if($('epsLimpiar')) $('epsLimpiar').addEventListener('click', ()=>{ epsLimpiarForm(); flash($('epsMsg'),'',''); });

/* ============================================================
   CALENDARIO EMERGENTE · con botón "Aceptar" para salir
   Se engancha a cualquier input .datepick (texto, readonly).
   El valor del input queda como AAAA-MM-DD (compatible con los
   filtros existentes). Se dispara 'change' al aceptar o borrar.
   ============================================================ */
(function(){
  const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const DOW=['Lu','Ma','Mi','Ju','Vi','Sá','Do'];
  let pop=null, target=null, view=null, sel=null;

  function pad(n){ return (n<10?'0':'')+n; }
  function iso(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  function parseISO(s){ const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||''); if(!m) return null; const d=new Date(+m[1],+m[2]-1,+m[3]); return isNaN(d)?null:d; }

  function build(){
    pop=document.createElement('div'); pop.className='cal'; pop.hidden=true;
    const head=document.createElement('div'); head.className='cal-head';
    const prev=document.createElement('button'); prev.type='button'; prev.className='cal-nav'; prev.textContent='‹';
    const title=document.createElement('span'); title.className='cal-title';
    const next=document.createElement('button'); next.type='button'; next.className='cal-nav'; next.textContent='›';
    head.appendChild(prev); head.appendChild(title); head.appendChild(next);
    const dow=document.createElement('div'); dow.className='cal-dow';
    DOW.forEach(x=>{ const s=document.createElement('span'); s.textContent=x; dow.appendChild(s); });
    const grid=document.createElement('div'); grid.className='cal-grid';
    const foot=document.createElement('div'); foot.className='cal-foot';
    const borrar=document.createElement('button'); borrar.type='button'; borrar.className='btn ghost'; borrar.textContent='Borrar';
    const aceptar=document.createElement('button'); aceptar.type='button'; aceptar.className='btn'; aceptar.textContent='Aceptar';
    foot.appendChild(borrar); foot.appendChild(aceptar);
    pop.appendChild(head); pop.appendChild(dow); pop.appendChild(grid); pop.appendChild(foot);
    document.body.appendChild(pop);

    prev.addEventListener('click', ()=>{ view.setMonth(view.getMonth()-1); paint(title, grid); });
    next.addEventListener('click', ()=>{ view.setMonth(view.getMonth()+1); paint(title, grid); });
    borrar.addEventListener('click', ()=>{ if(target){ target.value=''; target.dispatchEvent(new Event('change',{bubbles:true})); } cerrar(); });
    aceptar.addEventListener('click', ()=>{ if(target){ target.value=sel?iso(sel):''; target.dispatchEvent(new Event('change',{bubbles:true})); } cerrar(); });
    pop._title=title; pop._grid=grid;
  }

  function paint(title, grid){
    const y=view.getFullYear(), m=view.getMonth();
    title.textContent=MESES[m]+' '+y;
    grid.textContent='';
    const first=new Date(y,m,1);
    let start=first.getDay(); start=(start===0)?6:start-1; /* lunes primero */
    const diasMes=new Date(y,m+1,0).getDate();
    const hoy=iso(new Date());
    for(let i=0;i<start;i++){ const b=document.createElement('button'); b.type='button'; b.className='cal-day muted'; b.textContent=''; b.disabled=true; grid.appendChild(b); }
    for(let d=1;d<=diasMes;d++){
      const cur=new Date(y,m,d); const ciso=iso(cur);
      const b=document.createElement('button'); b.type='button'; b.className='cal-day'; b.textContent=String(d);
      if(ciso===hoy) b.classList.add('today');
      if(sel && iso(sel)===ciso) b.classList.add('sel');
      b.addEventListener('click', ()=>{ sel=cur; grid.querySelectorAll('.cal-day.sel').forEach(x=>x.classList.remove('sel')); b.classList.add('sel'); });
      grid.appendChild(b);
    }
  }

  function abrir(inp){
    if(!pop) build();
    target=inp;
    sel=parseISO(inp.value);
    view=sel?new Date(sel.getFullYear(), sel.getMonth(), 1):new Date();
    paint(pop._title, pop._grid);
    pop.hidden=false;
    const r=inp.getBoundingClientRect();
    let top=r.bottom+window.scrollY+6, left=r.left+window.scrollX;
    const pw=280; if(left+pw>window.scrollX+document.documentElement.clientWidth-8){ left=window.scrollX+document.documentElement.clientWidth-pw-8; }
    if(left<window.scrollX+8) left=window.scrollX+8;
    pop.style.top=top+'px'; pop.style.left=left+'px';
  }
  function cerrar(){ if(pop){ pop.hidden=true; } target=null; }

  document.addEventListener('click', (e)=>{
    const dp=e.target.closest && e.target.closest('.datepick');
    if(dp){ e.preventDefault(); abrir(dp); return; }
    if(pop && !pop.hidden && !(e.target.closest && e.target.closest('.cal'))){ cerrar(); }
  });
  window.addEventListener('resize', cerrar);
})();

/* ============================================================
   FECHA + HORA EMERGENTE · con botón "Aceptar" para confirmar
   Se engancha a cualquier input .dtpick (texto, readonly).
   El valor del input queda como AAAA-MM-DD HH:MM (con espacio, sin la "T"
   en el medio). Los lectores aceptan espacio o "T", así no se rompe el guardado.
   El usuario elige fecha + hora y confirma con "Aceptar": ya no
   hay que hacer clic fuera de la página.
   ============================================================ */
(function(){
  const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const DOW=['Lu','Ma','Mi','Ju','Vi','Sá','Do'];
  let pop=null, target=null, view=null, selDay=null, hSel=null, mSel=null;

  function pad(n){ return (n<10?'0':'')+n; }
  function dIso(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  function parse(v){ const m=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v||''); if(!m) return null; const d=new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]); return isNaN(d)?null:d; }

  function build(){
    pop=document.createElement('div'); pop.className='cal cal-dt'; pop.hidden=true;
    const head=document.createElement('div'); head.className='cal-head';
    const prev=document.createElement('button'); prev.type='button'; prev.className='cal-nav'; prev.textContent='‹';
    const title=document.createElement('span'); title.className='cal-title';
    const next=document.createElement('button'); next.type='button'; next.className='cal-nav'; next.textContent='›';
    head.appendChild(prev); head.appendChild(title); head.appendChild(next);
    const dow=document.createElement('div'); dow.className='cal-dow';
    DOW.forEach(x=>{ const s=document.createElement('span'); s.textContent=x; dow.appendChild(s); });
    const grid=document.createElement('div'); grid.className='cal-grid';
    const tr=document.createElement('div'); tr.className='cal-time';
    const lab=document.createElement('label'); lab.textContent='Hora:';
    hSel=document.createElement('select');
    for(let h=0;h<24;h++){ const o=document.createElement('option'); o.value=h; o.textContent=pad(h); hSel.appendChild(o); }
    const sep=document.createElement('span'); sep.className='cal-sep'; sep.textContent=':';
    mSel=document.createElement('select');
    for(let mi=0;mi<60;mi++){ const o=document.createElement('option'); o.value=mi; o.textContent=pad(mi); mSel.appendChild(o); }
    tr.appendChild(lab); tr.appendChild(hSel); tr.appendChild(sep); tr.appendChild(mSel);
    const foot=document.createElement('div'); foot.className='cal-foot';
    const borrar=document.createElement('button'); borrar.type='button'; borrar.className='btn ghost'; borrar.textContent='Borrar';
    const ahora=document.createElement('button'); ahora.type='button'; ahora.className='btn ghost'; ahora.textContent='Ahora';
    const aceptar=document.createElement('button'); aceptar.type='button'; aceptar.className='btn'; aceptar.textContent='Aceptar';
    foot.appendChild(borrar); foot.appendChild(ahora); foot.appendChild(aceptar);
    pop.appendChild(head); pop.appendChild(dow); pop.appendChild(grid); pop.appendChild(tr); pop.appendChild(foot);
    document.body.appendChild(pop);

    prev.addEventListener('click', ()=>{ view.setMonth(view.getMonth()-1); paint(title, grid); });
    next.addEventListener('click', ()=>{ view.setMonth(view.getMonth()+1); paint(title, grid); });
    borrar.addEventListener('click', ()=>{ if(target){ target.value=''; target.dispatchEvent(new Event('change',{bubbles:true})); } cerrar(); });
    ahora.addEventListener('click', ()=>{ const n=new Date(); selDay=new Date(n.getFullYear(),n.getMonth(),n.getDate()); view=new Date(selDay); hSel.value=n.getHours(); mSel.value=n.getMinutes(); paint(title, grid); });
    aceptar.addEventListener('click', ()=>{ if(target){ if(selDay){ target.value=dIso(selDay)+' '+pad(+hSel.value)+':'+pad(+mSel.value); } target.dispatchEvent(new Event('change',{bubbles:true})); } cerrar(); });
    pop._title=title; pop._grid=grid;
  }

  function paint(title, grid){
    const y=view.getFullYear(), m=view.getMonth();
    title.textContent=MESES[m]+' '+y;
    grid.textContent='';
    const first=new Date(y,m,1);
    let start=first.getDay(); start=(start===0)?6:start-1; /* lunes primero */
    const diasMes=new Date(y,m+1,0).getDate();
    const hoy=dIso(new Date());
    for(let i=0;i<start;i++){ const b=document.createElement('button'); b.type='button'; b.className='cal-day muted'; b.textContent=''; b.disabled=true; grid.appendChild(b); }
    for(let d=1;d<=diasMes;d++){
      const cur=new Date(y,m,d); const ciso=dIso(cur);
      const b=document.createElement('button'); b.type='button'; b.className='cal-day'; b.textContent=String(d);
      if(ciso===hoy) b.classList.add('today');
      if(selDay && dIso(selDay)===ciso) b.classList.add('sel');
      b.addEventListener('click', ()=>{ selDay=cur; grid.querySelectorAll('.cal-day.sel').forEach(x=>x.classList.remove('sel')); b.classList.add('sel'); });
      grid.appendChild(b);
    }
  }

  function abrir(inp){
    if(!pop) build();
    target=inp;
    const base=parse(inp.value)||new Date();
    selDay=new Date(base.getFullYear(), base.getMonth(), base.getDate());
    hSel.value=base.getHours(); mSel.value=base.getMinutes();
    view=new Date(base.getFullYear(), base.getMonth(), 1);
    paint(pop._title, pop._grid);
    pop.hidden=false;
    const r=inp.getBoundingClientRect();
    let top=r.bottom+window.scrollY+6, left=r.left+window.scrollX;
    const pw=280; if(left+pw>window.scrollX+document.documentElement.clientWidth-8){ left=window.scrollX+document.documentElement.clientWidth-pw-8; }
    if(left<window.scrollX+8) left=window.scrollX+8;
    pop.style.top=top+'px'; pop.style.left=left+'px';
  }
  function cerrar(){ if(pop){ pop.hidden=true; } target=null; }

  document.addEventListener('click', (e)=>{
    const dp=e.target.closest && e.target.closest('.dtpick');
    if(dp){ e.preventDefault(); abrir(dp); return; }
    if(pop && !pop.hidden && !(e.target.closest && e.target.closest('.cal-dt'))){ cerrar(); }
  });
  window.addEventListener('resize', cerrar);
})();

/* ---------- arranque ---------- */
function init(){
  const now = new Date(); now.setMinutes(now.getMinutes()-now.getTimezoneOffset());
  if($('admFecha')) $('admFecha').value = now.toISOString().slice(0,16).replace('T',' ');
  try{ admPintarDepartamentos('Magdalena','Fundación'); }catch(e){}   /* Colombia · Magdalena · Fundación */
  repararPerms();
  inicializarCatalogos();
  try{ regPrepararBuscador(); }catch(e){}   /* botón Buscar + lista de coincidencias */
  const u = sesionUser();
  if(u){ entrar(u); } else { mostrarGate(); }
}
/* El módulo de nube (nube.js) descarga primero los datos compartidos y luego
   llama a window.__startApp() para mostrar el inicio de sesión (usuario + clave).
   Si no hay nube disponible, la app arranca sola en el siguiente ciclo. */
window.__startApp = init;
/* La nube llama a esto cuando llegan datos compartidos (descarga tardía o
   cambio en vivo de otro dispositivo) y AÚN no se ha iniciado sesión: así la
   pantalla pasa sola de "Crear usuario maestro" a "Iniciar sesión" en cuanto el
   maestro ya existe en la nube, sin tener que recargar. */
window.__refreshGate = function(){
  try{
    if(typeof CURRENT !== 'undefined' && CURRENT) return;   /* ya hay sesión */
    var g=$('gate'); if(g && !g.hidden){ mostrarGate(); }
  }catch(e){}
};
setTimeout(function(){ if(!window.__cloudWillBoot){ init(); } }, 0);

/* ============================================================
   MÓDULO · AUDITORÍA DE TURNOS DE ENFERMERÍA
   Solo vigila los pacientes agregados y programados aquí (nunca
   todos los pacientes del sistema). Cruza los días marcados en
   el calendario con las notas de "Nota de enfermería" del
   Registro Médico y pinta el semáforo del día:
     verde  = completo (24 h: diurna + nocturna)
     ámbar  = incompleto (24 h con una sola de las dos)
     rojo   = faltante (ninguna evolución de enfermería)
   ============================================================ */
const AUD_ESQUEMAS = {
  '24':{label:'24 horas', exige:2, texto:'Exige 2 notas por día: diurna y nocturna'},
  '12':{label:'12 horas', exige:1, texto:'Exige 1 nota diurna por día'},
  '8': {label:'8 horas',  exige:1, texto:'Exige 1 nota diurna por día'}
};
const AUD_ORDEN=['24','12','8'];   /* orden exacto del desplegable */
const AUD_MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
let AUD_MES = {};    /* mes que se está viendo en el calendario de cada paciente */
let AUD_DRAFT = {};  /* días marcados sin guardar, por paciente */

function audLista(){ return store.get('auditoria', []); }
function audGuardar(l){ store.set('auditoria', l); }
function audMesActual(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
function audDiaISO(y,m,d){ return y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'); }

/* turno de la nota: nocturno o diurno (las notas viejas sin turno se
   acomodan solas en el día donde falte, para no inventar faltantes) */
function audTurno(n){
  const t=(n && n.turno ? String(n.turno) : '').toUpperCase();
  if(!t) return 'sin';
  if(/NOCTURN|NOCHE/.test(t)) return 'nocturno';
  if(/DIURN|MANANA|MAÑANA|TARDE/.test(t)) return 'diurno';
  /* el turno impreso empieza con la hora de inicio: 7:00 PM = nocturno,
     7:00 AM = diurno (así no se confunde el turno de 12 h nocturno) */
  const m=t.match(/(\d{1,2}):(\d{2})\s*([AP])\.?\s*M/);
  if(m) return (m[3]==='P') ? 'nocturno' : 'diurno';
  const h2=t.match(/(\d{1,2}):(\d{2})/);
  if(h2){ const h=+h2[1]; return (h>=18 || h<6) ? 'nocturno' : 'diurno'; }
  return 'sin';
}
function audNotasDia(doc, dia){
  const d=(doc||'').trim();
  return notasVisibles().filter(n=> (n.doc||'').trim()===d && mismoTipo(n.tipo,'Nota de enfermería') && fechaSoloDia(n.fecha)===dia);
}
/* estado de un día programado */
function audEstadoDia(a, dia){
  const ns=audNotasDia(a.doc, dia);
  let diu=0, noc=0, sin=0;
  ns.forEach(n=>{ const t=audTurno(n); if(t==='nocturno') noc++; else if(t==='diurno') diu++; else sin++; });
  if(sin){
    if(a.esquema==='24'){ if(!diu && sin>0){ diu++; sin--; } if(!noc && sin>0){ noc++; sin--; } }
    else if(!diu){ diu+=sin; sin=0; }
  }
  if(a.esquema==='24'){
    if(diu && noc) return {c:'ok',   txt:'Completo: evolución diurna y nocturna' };
    if(diu)        return {c:'warn', txt:'Incompleto: falta la evolución nocturna' };
    if(noc)        return {c:'warn', txt:'Incompleto: falta la evolución diurna' };
    return {c:'bad', txt:'Faltante: sin evolución de enfermería' };
  }
  if(diu) return {c:'ok',  txt:'Completo: evolución diurna registrada' };
  if(noc) return {c:'bad', txt:'Faltante: solo hay evolución nocturna, falta la diurna' };
  return {c:'bad', txt:'Faltante: sin evolución de enfermería' };
}
function audDias(a){
  if(!AUD_DRAFT[a.id]) AUD_DRAFT[a.id]=new Set((a.dias||[]).slice());
  return AUD_DRAFT[a.id];
}
function audResumen(a, dias){
  let ok=0, warn=0, bad=0;
  dias.forEach(d=>{ const st=audEstadoDia(a,d); if(st.c==='ok') ok++; else if(st.c==='warn') warn++; else bad++; });
  return {total:dias.length, ok:ok, warn:warn, bad:bad};
}

/* ---------- tarjeta de cada paciente ---------- */
function audCard(a){
  const card=document.createElement('div'); card.className='audcard';

  const top=document.createElement('div'); top.className='audtop';
  const izq=document.createElement('div');
  const nom=document.createElement('div'); nom.className='audnom'; nom.textContent=a.pac || '(sin nombre)';
  const doc=document.createElement('div'); doc.className='auddoc';
  doc.textContent='Documento '+(a.doc||'—')+(a.eps?(' · '+a.eps):'');
  izq.appendChild(nom); izq.appendChild(doc); top.appendChild(izq);
  const q=document.createElement('button'); q.type='button'; q.className='btn del mini'; q.textContent='Quitar';
  q.title='Retirar al paciente de la auditoría';
  q.addEventListener('click', ()=> audQuitar(a.id));
  top.appendChild(q);
  card.appendChild(top);

  /* esquema de turno */
  const ctrl=document.createElement('div'); ctrl.className='audctrl';
  const lbl=document.createElement('span'); lbl.className='lbl'; lbl.textContent='Esquema de turno';
  const sel=document.createElement('select');
  AUD_ORDEN.forEach(k=>{
    const o=document.createElement('option'); o.value=k; o.textContent=AUD_ESQUEMAS[k].label; sel.appendChild(o);
  });
  sel.value=AUD_ESQUEMAS[a.esquema] ? a.esquema : '12';
  sel.addEventListener('change', ()=> audSetEsquema(a.id, sel.value));
  ctrl.appendChild(lbl); ctrl.appendChild(sel);
  card.appendChild(ctrl);
  const tip=document.createElement('div'); tip.className='hint'; tip.style.margin='0';
  tip.textContent=AUD_ESQUEMAS[sel.value] ? AUD_ESQUEMAS[sel.value].texto : '';
  card.appendChild(tip);

  /* calendario del mes */
  const mes=AUD_MES[a.id] || audMesActual();
  const py=+mes.split('-')[0], pm=+mes.split('-')[1];
  const head=document.createElement('div'); head.className='audmes';
  const bPre=document.createElement('button'); bPre.type='button'; bPre.className='audnav'; bPre.textContent='‹'; bPre.title='Mes anterior';
  bPre.addEventListener('click', ()=> audMoverMes(a.id, py, pm, -1));
  const tit=document.createElement('b'); tit.textContent=(AUD_MESES[pm-1]||'')+' '+py;
  const bSig=document.createElement('button'); bSig.type='button'; bSig.className='audnav'; bSig.textContent='›'; bSig.title='Mes siguiente';
  bSig.addEventListener('click', ()=> audMoverMes(a.id, py, pm, 1));
  head.appendChild(bPre); head.appendChild(tit); head.appendChild(bSig);
  card.appendChild(head);

  const cal=document.createElement('div'); cal.className='audcal';
  ['L','M','M','J','V','S','D'].forEach(d=>{ const w=document.createElement('div'); w.className='dw'; w.textContent=d; cal.appendChild(w); });
  const primer=new Date(py, pm-1, 1);
  const huecos=(primer.getDay()+6)%7;                 /* lunes como primer día */
  const totalDias=new Date(py, pm, 0).getDate();
  const hoy=new Date(); const hoyIso=audDiaISO(hoy.getFullYear(), hoy.getMonth()+1, hoy.getDate());
  for(let i=0;i<huecos;i++){ const e=document.createElement('button'); e.type='button'; e.className='d off'; e.tabIndex=-1; cal.appendChild(e); }
  const set=audDias(a);
  for(let d=1; d<=totalDias; d++){
    const iso=audDiaISO(py,pm,d);
    const b=document.createElement('button'); b.type='button'; b.className='d'; b.textContent=String(d);
    if(iso===hoyIso) b.classList.add('today');
    if(set.has(iso)){
      const st=audEstadoDia(a, iso);
      b.classList.add(st.c);
      b.title=d+'/'+pm+'/'+py+' · '+st.txt+'\nClic para quitar este día.';
    }else{
      b.title=d+'/'+pm+'/'+py+' · No programado\nClic para programar este día.';
    }
    b.addEventListener('click', ()=>{
      if(set.has(iso)) set.delete(iso); else set.add(iso);
      renderAud();
    });
    cal.appendChild(b);
  }
  card.appendChild(cal);

  /* resumen y acciones */
  const dias=Array.from(set).sort();
  const r=audResumen(a, dias);
  const sum=document.createElement('div'); sum.className='audsum';
  const s1=document.createElement('span'); s1.textContent='Días programados: '+r.total; sum.appendChild(s1);
  const s2=document.createElement('span'); s2.className = r.ok ? 'c-ok' : ''; s2.textContent='Completos: '+r.ok; sum.appendChild(s2);
  if(r.warn){ const s3=document.createElement('span'); s3.className='c-warn'; s3.textContent='Incompletos: '+r.warn; sum.appendChild(s3); }
  const s4=document.createElement('span'); s4.className = r.bad ? 'c-bad' : ''; s4.textContent='Faltantes: '+r.bad; sum.appendChild(s4);
  card.appendChild(sum);

  const pie=document.createElement('div'); pie.className='actions'; pie.style.marginTop='10px';
  const bG=document.createElement('button'); bG.type='button'; bG.className='btn mini'; bG.textContent='Guardar programación';
  bG.addEventListener('click', ()=> audGuardarProgramacion(a.id));
  pie.appendChild(bG);
  const guardados=(a.dias||[]).slice().sort().join(',');
  if(guardados!==dias.join(',')){
    const av=document.createElement('span'); av.className='auddirty'; av.textContent='Cambios sin guardar';
    pie.appendChild(av);
  }
  card.appendChild(pie);
  return card;
}

function audMoverMes(id, y, m, delta){
  let ny=y, nm=m+delta;
  if(nm<1){ nm=12; ny--; } if(nm>12){ nm=1; ny++; }
  AUD_MES[id]=ny+'-'+String(nm).padStart(2,'0');
  renderAud();
}
function audSetEsquema(id, val){
  const l=audLista(); const a=l.find(x=>x.id===id); if(!a) return;
  a.esquema = AUD_ESQUEMAS[val] ? val : '12';
  a.actualizadoEl=new Date().toISOString();
  audGuardar(l);
  flash($('audMsg'),'Esquema del paciente actualizado a '+AUD_ESQUEMAS[a.esquema].label+'.','ok');
  renderAud();
}
function audGuardarProgramacion(id){
  const l=audLista(); const a=l.find(x=>x.id===id); if(!a) return;
  const set=audDias(a);
  a.dias=Array.from(set).sort();
  a.actualizadoEl=new Date().toISOString();
  a.actualizadoPor=(CURRENT&&CURRENT.usuario)||'';
  audGuardar(l);
  renderAud();
  flash($('audMsg'),'Programación guardada: '+a.dias.length+' día(s) para '+(a.pac||a.doc)+'.','ok');
}
function audQuitar(id){
  const a=audLista().find(x=>x.id===id); if(!a) return;
  if(!confirm('¿Retirar a '+(a.pac||a.doc)+' de la auditoría?\n\nSe borra su programación de días. Las notas del Registro Médico no se tocan.')) return;
  audGuardar(audLista().filter(x=>x.id!==id));
  delete AUD_DRAFT[id]; delete AUD_MES[id];
  renderAud();
  flash($('audMsg'),'Paciente retirado de la auditoría.','ok');
}

function renderAud(){
  const box=$('audLista'); if(!box) return;
  const lista=audLista();
  const cnt=$('audCount');
  if(cnt) cnt.textContent = lista.length + (lista.length===1 ? ' paciente' : ' pacientes');
  box.innerHTML='';
  if(!lista.length){
    const v=document.createElement('div'); v.className='audempty';
    v.textContent='Aún no hay pacientes en auditoría. Use «+ Agregar paciente a auditoría» y elija solo los que requieren control de turnos.';
    box.appendChild(v); return;
  }
  lista.forEach(a=> box.appendChild(audCard(a)));
}

/* ---------- agregar paciente (buscador) ---------- */
function audAbrirAgregar(){
  if(!$('ovAudPac')) return;
  $('ovAudPac').hidden=false;
  $('audBuscarPac').value=''; $('audSugPac').hidden=true; $('audSugPac').innerHTML='';
  flash($('audPacMsg'),'');
  setTimeout(()=>{ try{ $('audBuscarPac').focus(); }catch(e){} }, 60);
}
function audCerrarAgregar(){ if($('ovAudPac')) $('ovAudPac').hidden=true; }
function audBuscarPacientes(){
  const box=$('audSugPac'); if(!box) return;
  const q=normalizaTxt($('audBuscarPac').value.trim());
  if(!q){ box.hidden=true; box.innerHTML=''; flash($('audPacMsg'),'Escriba el nombre o el número de documento del paciente.','err'); return; }
  const res=pacientesBuscables().filter(p=> normalizaTxt(p.nombre).indexOf(q)>=0 || normalizaTxt(p.doc).indexOf(q)>=0);
  res.sort((x,y)=> (x.doc.toLowerCase()===q?0:1)-(y.doc.toLowerCase()===q?0:1));
  box.innerHTML='';
  if(!res.length){
    box.hidden=true; flash($('audPacMsg'),'No se encontraron pacientes con ese nombre o documento.','err'); return;
  }
  const tb=document.createElement('table');
  const th=document.createElement('thead'); const htr=document.createElement('tr');
  ['Paciente','Documento','EPS'].forEach(t=>{ const c=document.createElement('th'); c.textContent=t; htr.appendChild(c); });
  th.appendChild(htr); tb.appendChild(th);
  const tbody=document.createElement('tbody');
  res.slice(0,80).forEach(p=>{
    const tr=document.createElement('tr');
    tr.appendChild(td(p.nombre||''));
    tr.appendChild(td(p.doc||''));
    tr.appendChild(td(p.eps||''));
    tr.addEventListener('click', ()=> audAgregarPac(p));
    tbody.appendChild(tr);
  });
  tb.appendChild(tbody); box.appendChild(tb); box.hidden=false;
  flash($('audPacMsg'), res.length+(res.length===1?' coincidencia':' coincidencias')+'. Haga clic en el paciente para agregarlo.','ok');
}
function audAgregarPac(p){
  const doc=((p && p.doc)||'').trim(); if(!doc) return;
  if(audLista().some(x=> (x.doc||'').trim()===doc)){
    flash($('audPacMsg'),'Ese paciente ya está en la auditoría.','err'); return;
  }
  const l=audLista();
  l.push({ id:uid(), doc:doc, pac:(p && p.nombre)||'', eps:(p && p.eps)||'', esquema:'12', dias:[],
           creadoEl:new Date().toISOString(), creadoPor:(CURRENT&&CURRENT.usuario)||'' });
  audGuardar(l);
  audCerrarAgregar(); renderAud();
  flash($('audMsg'),'Paciente agregado. Elija el esquema, marque los días y guarde la programación.','ok');
}

/* ---------- enlaces del módulo ---------- */
if($('audAgregar')) $('audAgregar').addEventListener('click', audAbrirAgregar);
if($('audPacX')) $('audPacX').addEventListener('click', audCerrarAgregar);
if($('audBuscarBtn')) $('audBuscarBtn').addEventListener('click', audBuscarPacientes);
if($('audBuscarPac')) $('audBuscarPac').addEventListener('keydown', (e)=>{
  if(e.key==='Enter'){ e.preventDefault(); audBuscarPacientes(); }
});
