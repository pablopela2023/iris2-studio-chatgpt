import { validar } from '/core/validadores.mjs';
import { actual, lineas } from '/core/normalizar.mjs';
import { clasificar } from '/core/clasificador.mjs';
import { plantilla } from '/core/plantillas.mjs';

export function renderizarDiff(diff, documento) {
  const contenedor = documento.createElement('div');
  const lineas = documento.createElement('pre');
  for (const { op, texto } of diff) {
    const linea = documento.createElement('span');
    linea.className = { '+': 'mas', '-': 'menos', '=': 'igual' }[op];
    linea.textContent = (op === '-' ? '−' : op === '=' ? ' ' : '+') + ' ' + texto;
    lineas.append(linea);
  }
  contenedor.append(lineas);
  for (const accion of ['Aceptar', 'Rechazar']) {
    const boton = documento.createElement('button');
    boton.type = 'button';
    boton.textContent = accion;
    contenedor.append(boton);
  }
  return contenedor;
}
const el = (tipo, texto, clase) => {
  const nodo = document.createElement(tipo);
  if (texto !== undefined) nodo.textContent = texto;
  if (clase) nodo.className = clase;
  return nodo;
};
const enlace = (nombre, href) => { const a = el('a', nombre); a.href = href; return a; };
const aviso = (mensaje, error = false) => {
  const nodo = document.querySelector('#aviso');
  nodo.textContent = mensaje;
  nodo.classList.toggle('error', error);
};
function accion(nombre, operar, secundario = false) {
  const b = el('button', nombre, secundario ? 'secundario' : null);
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    aviso('');
    try { await operar(); } catch (e) { aviso(e.message, true); } finally { b.disabled = false; }
  });
  return b;
}
let secuenciaCampos = 0;
function campo(nombre, tipo = 'text', valor = '', opciones = []) {
  const fila = el('div', undefined, 'campo');
  const etiqueta = el('label', nombre);
  const control = el(['select','textarea'].includes(tipo) ? tipo : 'input');
  control.id = 'campo-' + ++secuenciaCampos;
  etiqueta.htmlFor = control.id;
  if (control.tagName === 'INPUT') control.type = tipo;
  if (tipo === 'select') {
    for (const [clave, nombre] of opciones) {
      const o = el('option', nombre);
      o.value = clave;
      control.append(o);
    }
  }
  if (tipo === 'checkbox') control.checked = !!valor;
  else control.value = valor ?? '';
  fila.append(etiqueta, control);
  return { fila, control, valor: () => tipo === 'checkbox' ? control.checked : control.value };
}
function formulario(campos, nombre, procesar) {
  const f = el('form', undefined, 'formulario');
  const enviar = el('button', nombre);
  enviar.type = 'submit';
  f.append(...Object.values(campos).map(c => c.fila), enviar);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    aviso('');
    enviar.disabled = true;
    try {
      await procesar(Object.fromEntries(Object.entries(campos).map(([k,c]) => [k,c.valor()])));
    } catch (error) { aviso(error.message, true); } finally { enviar.disabled = false; }
  });
  return f;
}
const panel = (titulo, ...hijos) => { const s = el('section', undefined, 'panel'); s.append(el('h2', titulo), ...hijos); return s; };
const plegable = (titulo, ...hijos) => { const s = el('details', undefined, 'panel'); s.append(el('summary', titulo), ...hijos); return s; };
const botones = (...hijos) => { const fila = el('div', undefined, 'acciones'); fila.append(...hijos); return fila; };
export async function api(ruta, metodo = 'GET', cuerpo) {
  const r = await fetch('/api' + ruta, {
    method: metodo,
    ...(cuerpo !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
  });
  if (r.status === 204) return null;
  const tipo = r.headers.get('Content-Type') ?? '';
  if (!r.ok) {
    const cuerpoError = tipo.startsWith('application/json') ? await r.json().catch(() => null) : null;
    const error = cuerpoError?.error;
    const mensaje = error ? [error.mensaje, ...(error.faltan ?? []), ...(error.detalles ?? []).map(d => d.mensaje ?? d.campo ?? d.paso)].filter(Boolean).join(' · ') : '';
    throw Object.assign(new Error(mensaje || `Error HTTP ${r.status}`), { status: r.status });
  }
  return tipo.startsWith('application/json') ? r.json() : r.text();
}
const lineasLista = dato => dato.split('\n').map(l => l.trim()).filter(Boolean);
const omitir = (obj, claves) => { for (const clave of claves) if (!obj[clave]) delete obj[clave]; return obj; };
function lista(nodos) {
  const ul = el('ul', undefined, 'lista');
  for (const nodo of nodos) { const li = el('li'); li.append(nodo); ul.append(li); }
  return ul;
}
function acceso(vista) {
  vista.append(panel('Acceso', formulario({ token: campo('Token de acceso', 'password') }, 'Entrar', async b => {
    await api('/sesion','POST',b);
    if (location.hash === '#/acceso') location.hash = '#/proyectos';
    else await navegar();
  })));
}
function proyectoCampos(p) {
  return {
    ...(!p && { id: campo('ID del proyecto'), prefijo: campo('Prefijo de historias') }),
    nombre: campo('Nombre', 'text', p?.nombre),
    perfilNormativo: campo('Perfil normativo, una entrada por línea','textarea',p?.perfilNormativo.join('\n')),
    rutasProtegidas: campo('Rutas protegidas, una por línea','textarea',p?.rutasProtegidas.join('\n')),
    url: campo('URL del repositorio','text',p?.repo?.url),
    ramaBase: campo('Rama base','text',p?.repo?.ramaBase ?? 'main')
  };
}
function cuerpoProyecto({ url,ramaBase,perfilNormativo,rutasProtegidas,...b }) {
  return { ...b, repo: url ? { url, ramaBase } : null, perfilNormativo: lineasLista(perfilNormativo), rutasProtegidas: lineasLista(rutasProtegidas) };
}
async function proyectos(vista) {
  const proyectos = await api('/proyectos');
  vista.append(el('h1','Proyectos'),
    panel('Tus proyectos', proyectos.length ? lista(proyectos.map(p => enlace(p.nombre + ' · ' + p.prefijo, '#/proyectos/' + p.id))) : el('p','Todavía no hay proyectos.')),
    plegable('Crear proyecto', formulario(proyectoCampos(), 'Crear proyecto', async b => {
      const p = await api('/proyectos','POST',cuerpoProyecto(b));
      location.hash = '#/proyectos/' + p.id;
    })));
}
function historiaCampos(h) {
  return {
    ...(!h && { id: campo('ID de historia (opcional)') }),
    titulo: campo('Título','text',h?.titulo), intencion: campo('Intención','textarea',h?.intencion), autor: campo('Autor','text',h?.autor)
  };
}
async function proyecto(vista, id) {
  const ruta = '/proyectos/' + id;
  const [p,historias,proveedores] = await Promise.all([api(ruta), api(ruta+'/historias'), api('/proveedores')]);
  const salida = el('pre');
  salida.hidden = true;
  vista.append(enlace('Proyectos','#/proyectos'), el('h1',p.nombre),
    panel('Historias', historias.length ? lista(historias.map(h => enlace(`${h.id} · ${h.titulo} · ${h.nivel ?? 'Sin clasificar'}`, '#' + ruta + '/historias/' + h.id))) : el('p','Todavía no hay historias.')),
    plegable('Crear historia',formulario(historiaCampos(),'Crear historia',async b => {
      const h = await api(ruta+'/historias','POST',omitir(b,['id']));
      location.hash = '#' + ruta + '/historias/' + h.id;
    })),
    plegable('Editar proyecto',formulario(proyectoCampos(p),'Guardar proyecto',async b => {
      await api(ruta,'PATCH',cuerpoProyecto(b)); await navegar();
    })),
    panel('Exportación y trazabilidad', botones(enlace('Descargar JSON','/api'+ruta+'/export.json'), enlace('Descargar CSV','/api'+ruta+'/matriz.csv'),
      accion('Ver matriz', async () => {
        const { filas, excluidas } = await api(ruta+'/matriz.json');
        salida.textContent = JSON.stringify({ filas, excluidas }, null, 2); salida.hidden = false;
      },true),
      ...[true,false].map(dryRun => accion(dryRun ? 'Simular exportación' : 'Exportar a GitHub',async () => {
        salida.textContent = JSON.stringify(await api(ruta+'/exportar/github','POST',{ dryRun }),null,2); salida.hidden = false;
      },dryRun))), salida),
    editor(ruta+'/documentos/instrucciones','instrucciones',p.documentos.instrucciones,p,null,proveedores));
}
const nombresDoc = {
  tarjeta: 'Tarjeta de Intención', 'nota-n0': 'Nota N0', 'spec-delta': 'Spec Delta',
  catalogo: 'Catálogo de criterios', instrucciones: 'Instrucciones del agente',
  'tests-aceptacion': 'Tests de aceptación', evidencia: 'Evidencia'
};
function mostrarValidacion(region, tipo, texto, validacion) {
  const contador = tipo === 'tarjeta' ? `${lineas(texto).length}/15 líneas` : tipo === 'instrucciones'
    ? `${lineas(texto).length}/199 líneas` : tipo === 'spec-delta' ? `${texto.trim() ? texto.trim().split(/\s+/u).length : 0}/600 palabras` : '';
  region.replaceChildren(el('p', [contador, validacion.valido ? 'Documento válido' : 'Documento con errores'].filter(Boolean).join(' · ')));
  for (const { linea, mensaje } of [...validacion.errores,...validacion.avisos]) region.append(el('p', (linea ? 'Línea ' + linea + ' · ' : '') + mensaje));
}
function propuestaDialogo(propuesta,tipo,autor) {
  const dialogo = document.querySelector('#propuesta');
  const cuerpo = document.querySelector('#cuerpo-propuesta');
  const diff = renderizarDiff(propuesta.diff,document);
  const validacion = el('div');
  mostrarValidacion(validacion,tipo,propuesta.contenidoPropuesto,propuesta.validacion);
  cuerpo.replaceChildren(validacion,diff);
  const botones = diff.querySelectorAll('button');
  botones.forEach((boton,i) => boton.addEventListener('click',async () => {
    if (!i && !autor()) { cuerpo.append(el('p','Indica el autor antes de aceptar.','error')); return; }
    botones.forEach(b => { b.disabled = true; });
    try {
      await api('/propuestas/'+propuesta.id+(i ? '/rechazar' : '/aceptar'),'POST',i ? undefined : { autor: autor() });
      dialogo.close();
      await navegar();
    } catch (e) { cuerpo.append(el('p',e.message,'error')); }
    finally { botones.forEach(b => { b.disabled = false; }); }
  }));
  dialogo.showModal();
}
function editor(ruta,tipo,doc,p,h,proveedores) {
  const contenido = campo('Contenido de ' + nombresDoc[tipo], 'textarea', actual(doc)?.contenido ?? plantilla(tipo,p,h));
  contenido.control.className = 'editor';
  contenido.control.readOnly = tipo === 'evidencia';
  const region = el('div');
  region.setAttribute('aria-live','polite');
  const estado = el('p',doc ? `Versión ${actual(doc).n} · ${doc.estado}` : 'Sin versiones','sello');
  const actualizar = () => mostrarValidacion(region,tipo,contenido.valor(),validar(tipo,contenido.valor(),h));
  contenido.control.addEventListener('input',actualizar);
  actualizar();
  const autor = campo('Autor de la versión','text',h?.autor ?? '');
  const aprobador = campo('Aprobador');
  const proveedor = campo('Proveedor','select',proveedores[0]?.id ?? '',proveedores.map(p => [p.id,p.nombre]));
  const indicaciones = campo('Instrucciones para la IA','textarea');
  const historial = el('div');
  const acciones = [];
  if (tipo !== 'evidencia') acciones.push(accion('Guardar versión', async () => {
    await api(ruta,'PUT',{ contenido: contenido.valor(), autor: autor.valor() }); await navegar();
  }));
  if (['tarjeta','nota-n0','spec-delta','instrucciones','catalogo'].includes(tipo)) acciones.push(accion('Aprobar',async () => {
    await api(ruta+'/aprobar','POST',{ aprobador: aprobador.valor() }); await navegar();
  }));
  if (tipo === 'tests-aceptacion') acciones.push(accion('Derivar tests',async () => {
    await api(ruta+'/derivar','POST',{ autor: autor.valor() }); await navegar();
  },true));
  if (doc) acciones.push(accion('Versiones', async () => {
    const versiones = await api(ruta+'/versiones');
    const vista = el('pre');
    historial.replaceChildren(lista(versiones.map(v => botones(el('span',`v${v.n} · ${v.origen} · ${v.autor}`),
      accion('Ver',async () => { vista.textContent = (await api(ruta+'/versiones/'+v.n)).contenido; },true),
      ...(tipo !== 'evidencia' ? [accion('Restaurar',async () => {
        await api(ruta+'/versiones/'+v.n+'/restaurar','POST',{ autor: autor.valor() }); await navegar();
      },true)] : [])))),vista);
  },true));
  const ia = tipo !== 'evidencia' && proveedores.length ? [
    proveedor.fila, indicaciones.fila, botones(...['generar','mejorar'].map(accionIA => accion(accionIA === 'generar' ? 'Generar con IA' : 'Mejorar con IA', async () =>
      propuestaDialogo(await api(ruta+'/'+accionIA,'POST',{ proveedorId: proveedor.valor(), instrucciones: indicaciones.valor() }),tipo,autor.valor),true)))
  ] : [];
  return panel(nombresDoc[tipo],estado,contenido.fila,region,...(tipo === 'evidencia' ? [] : [autor.fila]),
    ...(acciones.some(a => a.textContent === 'Aprobar') ? [aprobador.fila] : []),botones(...acciones),historial,...ia);
}
const preguntas = {
  r1: 'R1 · ¿Datos personales, de salud o financieros?',
  r2: 'R2 · ¿Cambia lógica crítica?',
  r3: 'R3 · ¿Requisito regulatorio, contractual o control de riesgo?',
  r4: 'R4 · ¿Cambia un contrato entre sistemas o equipos?',
  r5: 'R5 · ¿Es difícil o imposible de revertir?',
  tocaRutaProtegida: '¿Toca una ruta protegida?',
  queClaro: '¿Está claro qué se quiere?',
  comoClaro: '¿Está claro cómo hacerlo?'
};
function clasificador(ruta,h) {
  const entrada = h.clasificacion?.entrada ?? {};
  const controles = Object.fromEntries(Object.entries(preguntas).map(([id,pregunta]) =>
    [id,campo(pregunta,'checkbox',entrada[id] ?? ['queClaro','comoClaro'].includes(id))]));
  controles.r6 = campo('R6 · Clase IEC 62304','select',entrada.r6 ?? 'no',[['no','No aplica'],['A','A'],['B','B'],['C','C']]);
  controles.motivoN0 = campo('Motivo N0','select',entrada.motivoN0 ?? '',[['','Ninguno'],['errata','Errata'],['docs','Documentación'],['parche-dependencia','Parche de dependencia'],['refactor','Refactor']]);
  controles.testExistente = campo('Test existente','text',entrada.testExistente);
  controles.timeboxHoras = campo('Horas del spike','number',entrada.timeboxHoras);
  const resultado = el('p',h.clasificacion?.explicacion ?? 'Historia sin clasificar');
  resultado.setAttribute('aria-live','polite');
  const extraer = () => {
    const b = Object.fromEntries(Object.entries(controles).map(([k,c]) => [k,c.valor()]));
    b.motivoN0 ||= null;
    if (b.timeboxHoras) b.timeboxHoras = Number(b.timeboxHoras);
    else delete b.timeboxHoras;
    return b;
  };
  return plegable('Clasificación R1–R6',resultado,formulario(controles,'Guardar clasificación',async () => {
    await api(ruta+'/clasificacion','PUT',extraer()); await navegar();
  }),accion('Calcular nivel', async () => { resultado.textContent = clasificar(extraer()).explicacion; },true));
}
function evidencia(ruta,h) {
  const f = {
    commit: campo('Commit'), pr: campo('PR'), autor: campo('Autor','text',h.autor), aprobador: campo('Aprobador'),
    ciRun: campo('Ejecución de CI'), release: campo('Release'), agente: campo('Agente'),
    datosPersonales: campo('Incluye datos personales','checkbox'), invariantes: campo('Invariantes, uno por línea','textarea'),
    resultados: campo('Resultados, uno por línea (nombre=ok o nombre=fallo)','textarea')
  };
  return plegable('Registrar evidencia',formulario(f,'Registrar evidencia',async ({ invariantes,resultados,...b }) => {
    const filas = lineasLista(resultados).map(l => l.split('='));
    if (filas.some(l => l.length !== 2)) throw new Error('Cada resultado debe seguir el formato nombre=ok o nombre=fallo');
    await api(ruta+'/evidencia','POST',{ ...omitir(b,['ciRun','release','agente']), invariantes: lineasLista(invariantes), resultados: Object.fromEntries(filas) });
    await navegar();
  }));
}
function lanzamiento(ruta,h) {
  const agente = campo('Agente de código','select','claude',[['claude','Claude Code'],['codex','Codex (ChatGPT)']]);
  const modo = campo('Modo','select',h.clasificacion?.nivel === 'N0' ? 'implementar' : 'plan',[['plan','Plan'],['implementar','Implementar']]);
  const prompt = el('pre');
  const resultado = el('pre');
  resultado.hidden = true;
  const cargar = async () => {
    try { prompt.textContent = (await api(ruta+'/arranque?modo='+modo.valor())).prompt; }
    catch (e) { prompt.textContent = e.message; }
  };
  modo.control.addEventListener('change',cargar);
  void cargar();
  return panel('Agente y prompt de arranque',agente.fila,modo.fila,prompt,
    botones(accion('Copiar',async () => {
      await navigator.clipboard.writeText((await api(ruta+'/arranque?modo='+modo.valor())).prompt); aviso('Prompt copiado');
    },true), ...[true,false].map(dryRun => accion(dryRun ? 'Probar en seco' : 'Lanzar',async () => {
      const dato = await api(ruta+'/agente','POST',{ agente: agente.valor(), modo: modo.valor(), dryRun });
      if (dryRun) { resultado.textContent = JSON.stringify(dato,null,2); resultado.hidden = false; }
      else location.hash = '#/trabajos/'+dato.trabajoId;
    },dryRun))),resultado,
    plegable('Aprobar plan',formulario({ trabajoId: campo('ID del trabajo'), aprobador: campo('Aprobador','text',h.autor) },'Aprobar plan',async b => {
      await api(ruta+'/agente/plan/aprobar','POST',b); await navegar(); aviso('Plan aprobado');
    })));
}
export function vistaDocumentoIris(id, ruta, texto, documento = document) {
  const panel = documento.createElement('details');
  panel.className = 'panel';
  const titulo = documento.createElement('summary');
  titulo.textContent = 'Documento IRIS 2';
  const descarga = documento.createElement('a');
  descarga.textContent = 'Descargar ' + id + '.md';
  descarga.href = '/api' + ruta + '/iris.md';
  descarga.download = id + '.md';
  const previa = documento.createElement('pre');
  previa.textContent = texto;
  panel.append(titulo, descarga, previa);
  return panel;
}
let documentoElegido = '';
async function historia(vista,pid,hid,docPreferido) {
  const base = '/proyectos/'+pid;
  const ruta = base+'/historias/'+hid;
  const [p,h,proveedores,iris] = await Promise.all([api(base),api(ruta),api('/proveedores'),api(ruta+'/iris.md')]);
  const tipos = [...new Set([...(h.clasificacion?.documentosRequeridos ?? []),
    ...(['N1','N2'].includes(h.clasificacion?.nivel) ? ['catalogo'] : []),
    ...(h.clasificacion?.nivel === 'SPIKE' ? ['tarjeta'] : []),
    ...Object.keys(h.documentos).filter(t => h.documentos[t])])];
  const activo = tipos.includes(docPreferido) ? docPreferido : tipos.includes(documentoElegido) ? documentoElegido : tipos[0];
  const panelEditor = el('div');
  const activar = tipo => { documentoElegido = tipo; panelEditor.replaceChildren(editor(ruta+'/documentos/'+tipo,tipo,h.documentos[tipo],p,h,proveedores)); };
  if (activo) activar(activo);
  vista.append(enlace(p.nombre,'#'+base),el('h1',h.titulo),el('p',h.id+' · '+(h.clasificacion?.nivel ?? 'Sin clasificar'),'sello'),el('p',h.intencion),
    plegable('Editar historia',formulario(historiaCampos(h),'Guardar historia',async b => { await api(ruta,'PATCH',b); await navegar(); })),
    clasificador(ruta,h));
  if (tipos.length) {
    const pestanas = botones();
    pestanas.setAttribute('role','tablist');
    pestanas.setAttribute('aria-label','Documentos de la historia');
    panelEditor.id = 'documento-activo';
    panelEditor.setAttribute('role','tabpanel');
    const controles = tipos.map(tipo => {
      const boton = el('button',nombresDoc[tipo],'secundario');
      boton.type = 'button';
      boton.id = 'pestana-' + tipo;
      boton.setAttribute('role','tab');
      boton.setAttribute('aria-controls',panelEditor.id);
      boton.addEventListener('click',() => seleccionar(tipo));
      pestanas.append(boton);
      return boton;
    });
    function seleccionar(tipo) {
      controles.forEach((boton,i) => {
        const elegido = tipos[i] === tipo;
        boton.setAttribute('aria-selected',String(elegido));
        boton.tabIndex = elegido ? 0 : -1;
        if (elegido) panelEditor.setAttribute('aria-labelledby',boton.id);
      });
      if (tipo !== documentoElegido || !panelEditor.hasChildNodes()) activar(tipo);
    }
    pestanas.addEventListener('keydown',e => {
      const i = controles.indexOf(e.target);
      const indices = { ArrowRight:(i+1)%tipos.length, ArrowLeft:(i+tipos.length-1)%tipos.length, Home:0, End:tipos.length-1 };
      if (i < 0 || !Object.hasOwn(indices,e.key)) return;
      e.preventDefault();
      seleccionar(tipos[indices[e.key]]);
      controles[indices[e.key]].focus();
    });
    seleccionar(activo);
    vista.append(panel('Documentos',pestanas,panelEditor));
  }
  vista.append(evidencia(ruta,h),vistaDocumentoIris(h.id, ruta, iris),lanzamiento(ruta,h));
}
const preajustes = {
  openai: ['OpenAI o compatible','openai-compatible','https://api.openai.com/v1','OPENAI_API_KEY'],
  anthropic: ['Anthropic','anthropic','https://api.anthropic.com','ANTHROPIC_API_KEY'],
  gemini: ['Google Gemini','gemini','https://generativelanguage.googleapis.com','GEMINI_API_KEY'],
  ollama: ['Ollama local','ollama','http://127.0.0.1:11434',''],
  spark: ['DGX Spark','openai-compatible','','SPARK_VLLM_KEY'],
  simulado: ['Simulado (sin IA)','simulado','','']
};
function formularioProveedor(p) {
  const tipoOpciones = [...new Set(Object.values(preajustes).map(c => c[1]))].map(t => [t,t]);
  const controles = {
    ...(!p && { id: campo('ID') }), nombre: campo('Nombre','text',p?.nombre),
    tipo: campo('Tipo','select',p?.tipo ?? 'simulado',tipoOpciones),
    baseUrl: campo('URL base','text',p?.baseUrl), modelo: campo('Modelo','text',p?.modelo ?? 'simulado'),
    apiKeyEnv: campo('Variable de entorno para la clave','text',p?.apiKeyEnv),
    timeoutMs: campo('Tiempo máximo (ms)','number',p?.timeoutMs),
    simular: campo('Resultado simulado','select',p?.simular ?? 'ok',[['ok','Correcto'],['error','Error'],['timeout','Tiempo agotado'],['vacio','Vacío']])
  };
  const presets = campo('Preajuste','select','', [['','Elegir preajuste'], ...Object.entries(preajustes).map(([k,c]) => [k,c[0]])]);
  presets.control.addEventListener('change',() => {
    const pre = preajustes[presets.valor()];
    if (!pre) return;
    ['nombre','tipo','baseUrl','apiKeyEnv'].forEach((k,i) => { controles[k].control.value = pre[i]; });
    if (controles.id) controles.id.control.value = presets.valor();
    controles.modelo.control.value = pre[1] === 'simulado' ? 'simulado' : '';
  });
  return [presets.fila, formulario(controles,p ? 'Guardar proveedor' : 'Crear proveedor',async b => {
    b.apiKeyEnv ||= null;
    b.baseUrl ||= null;
    b.timeoutMs = b.timeoutMs ? Number(b.timeoutMs) : null;
    if (b.tipo !== 'simulado') delete b.simular;
    await api('/proveedores'+(p ? '/'+p.id : ''),p ? 'PATCH' : 'POST',b); await navegar();
  })];
}
async function proveedores(vista) {
  const condiciones = await api('/proveedores');
  vista.append(el('h1','Proveedores'),plegable('Crear proveedor',...formularioProveedor()));
  for (const p of condiciones) {
    const salida = el('p');
    salida.setAttribute('aria-live','polite');
    vista.append(panel(p.nombre,el('p',`${p.tipo} · ${p.modelo} · Clave ${p.clavePresente ? 'presente' : 'ausente'}`),
      botones(accion('Probar conexión',async () => {
        const r = await api('/proveedores/'+p.id+'/probar','POST');
        salida.textContent = r.ok ? `${r.muestra} · ${r.latenciaMs} ms` : r.mensaje;
      }),accion('Borrar proveedor',async () => {
        await api('/proveedores/'+p.id,'DELETE'); await navegar();
      },true)),salida,plegable('Editar proveedor',...formularioProveedor(p))));
  }
}
async function trabajos(vista,id) {
  vista.append(el('h1','Trabajos'));
  if (id) {
    const t = await api('/trabajos/'+id);
    vista.append(enlace('Todos los trabajos','#/trabajos'),panel(t.historia+' · '+t.modo,
      el('p',`${t.agente} · ${t.estado} · ${t.id}`),el('pre',t.salida),
      botones(accion('Actualizar',navegar,true),enlace('Volver a la historia',`#/proyectos/${t.proyecto}/historias/${t.historia}`))));
  } else {
    const datos = await api('/trabajos');
    vista.append(datos.length ? lista(datos.map(t => enlace(`${t.historia} · ${t.agente} · ${t.modo} · ${t.estado}`,'#/trabajos/'+t.id))) : el('p','Todavía no hay trabajos.'));
  }
}
let navegacion = 0;
async function navegar() {
  const turno = ++navegacion;
  const raiz = document.querySelector('#vista');
  const salir = document.querySelector('#salir');
  const vista = el('div');
  const [area,pid,seccion,hid] = location.hash.slice(2).split('/');
  aviso('');
  try {
    if (area === 'acceso') { salir.hidden = true; acceso(vista); }
    else {
      if (area === 'proveedores') await proveedores(vista);
      else if (area === 'trabajos') await trabajos(vista,pid);
      else if (pid && seccion === 'historias' && hid) await historia(vista,pid,hid);
      else if (pid) await proyecto(vista,pid);
      else await proyectos(vista);
      if (turno === navegacion) salir.hidden = false;
    }
  } catch (e) {
    if (turno !== navegacion) return;
    if (e.status === 401) { salir.hidden = true; acceso(vista); }
    else aviso(e.message,true);
  }
  if (turno === navegacion) raiz.replaceChildren(vista);
}
if (typeof document !== 'undefined') {
  document.querySelector('#salir').addEventListener('click',async () => {
    try { await api('/sesion','DELETE'); location.hash = '#/acceso'; }
    catch (error) { aviso(error.message,true); }
  });
  window.addEventListener('hashchange', () => { if (location.hash !== '#contenido') void navegar(); });
  void navegar();
}
