import { clasificar } from '../core/clasificador.mjs';
import { construirMatriz, construirCsv } from '../core/matriz.mjs';
import { construirExportacion } from '../core/exportacion.mjs';
import { construirDocumentoIris } from '../core/documento-iris.mjs';

export function rutas({ sesiones, datos, docs, ia, github, agentes, fecha, openapi }) {
  const p = '/api/proyectos/:p';
  const h = p + '/historias/:h';
  const pr = '/api/propuestas/:id';
  const pv = '/api/proveedores';
  const listado = async p => { await datos.proyecto(p); return datos.listarHistorias(p); };
  const matriz = async p => construirMatriz(await listado(p));
  const rutas = [
    ['GET','/api/salud',200,null,[],() => ({ ok: true, version: '0.1.0' })],
    ['POST','/api/sesion',204,'token',[400,401,429],({req,res,b}) => sesiones.abrir(req,res,b)],
    ['DELETE','/api/sesion',204,null,[401],({req,res}) => sesiones.cerrar(req,res)],
    ['GET','/api/openapi.json',200,null,[401],() => openapi()],
    ['GET','/api/proyectos',200,null,[401],() => datos.listarProyectos()],
    ['POST','/api/proyectos',201,'id nombre prefijo perfilNormativo? rutasProtegidas? repo?',[400,409],({b}) => datos.crearProyecto(b)],
    ['GET',p,200,null,[404,500],({p}) => datos.proyecto(p)],
    ['PATCH',p,200,'nombre? perfilNormativo? rutasProtegidas? repo?',[400,404,409],({p,b}) => datos.editarProyecto(p,b)],
    ['GET',p+'/historias',200,null,[404],async ({p}) => (await listado(p)).map(h => ({
      id: h.id, titulo: h.titulo, nivel: h.clasificacion?.nivel ?? null,
      estadoDocs: Object.fromEntries(Object.entries(h.documentos).map(([k,v]) => [k,v?.estado ?? null]))
    }))],
    ['POST',p+'/historias',201,'id? titulo intencion autor',[400,404,409],({p,b}) => datos.crearHistoria(p,b)],
    ['GET',h,200,null,[404],async ({p,h}) => { await datos.proyecto(p); return datos.historia(p,h); }],
    ['PATCH',h,200,'titulo? intencion? autor?',[400,404],({p,h,b}) => datos.editarHistoria(p,h,b)],
    ['POST','/api/clasificar',200,'r1 r2 r3 r4 r5 r6 motivoN0 testExistente tocaRutaProtegida queClaro comoClaro timeboxHoras?',[400],({b}) => clasificar(b)],
    ['PUT',h+'/clasificacion',200,'r1 r2 r3 r4 r5 r6 motivoN0 testExistente tocaRutaProtegida queClaro comoClaro timeboxHoras?',[400,404],({p,h,b}) => datos.clasificarHistoria(p,h,b)],
    ['GET',pr,200,null,[404],({id}) => ia.localizar(id)],
    ['POST',pr+'/aceptar',200,'autor',[400,404,409],({id,b}) => ia.cerrar(id,b,true)],
    ['POST',pr+'/rechazar',200,null,[404,409],({id}) => ia.cerrar(id,null,false)],
    ['POST',h+'/documentos/tests-aceptacion/derivar',200,'autor',[404,409],({p,h,b}) => docs.derivar(p,h,b)],
    ['POST',h+'/evidencia',201,'commit pr autor aprobador ciRun? release? agente? datosPersonales invariantes? resultados?',[400,404,422],({p,h,b}) => docs.evidencia(p,h,b,agentes.listar)],
    ['GET',p+'/matriz.json',200,null,[404],({p}) => matriz(p)],
    ['GET',p+'/matriz.csv',200,null,[404],async ({p}) => construirCsv((await matriz(p)).filas),'text/csv'],
    ['GET',p+'/export.json',200,null,[404],async ({p,q}) => construirExportacion(await datos.proyecto(p),await listado(p),{ fecha: fecha(), todas: q.get('versiones') === 'todas' })],
    ['POST',p+'/exportar/github',200,'historias? dryRun',[400,404,409,502],({p,b}) => github(p,b)],
    ['GET',h+'/iris.md',200,null,[404],async ({p,h}) => construirDocumentoIris(await datos.proyecto(p),await datos.historia(p,h)),'text/markdown'],
    ['GET',h+'/arranque',200,null,[400,404,409],({p,h,q}) => agentes.prompt(p,h,q.get('modo'))],
    ['POST',h+'/agente',[200,202],'agente modo dryRun',[400,404,409],({p,h,b}) => agentes.lanzar(p,h,b)],
    ['POST',h+'/agente/plan/aprobar',200,'trabajoId aprobador',[404,409],({p,h,b}) => agentes.aprobar(p,h,b)],
    ['GET','/api/trabajos',200,null,[],() => agentes.listar()],
    ['GET','/api/trabajos/:id',200,null,[404],({id}) => agentes.trabajo(id)],
    ['GET',pv,200,null,[],() => ia.listar()],
    ['POST',pv,201,'id nombre tipo baseUrl modelo apiKeyEnv? timeoutMs? simular?',[400,409],({b}) => ia.crear(b)],
    ['PATCH',pv+'/:id',200,'nombre? tipo? baseUrl? modelo? apiKeyEnv? timeoutMs? simular?',[400,404],({id,b}) => ia.editar(id,b)],
    ['DELETE',pv+'/:id',204,null,[404],({id}) => ia.borrar(id)],
    ['POST',pv+'/:id/probar',200,null,[404],({id}) => ia.probar(id)]
  ];
  for (const [ruta, tipoFijo] of [[p+'/documentos/instrucciones','instrucciones'],[h+'/documentos/:tipo',null]]) {
    const acc = (x, accion, ...extras) => docs[accion](x.p,x.h ?? null,tipoFijo ?? x.tipo,...extras);
    rutas.push(
      ['GET',ruta,200,null,[404],x => acc(x,'consultar')],
      ['PUT',ruta,200,'contenido autor',[400,404,413],x => acc(x,'guardar',x.b)],
      ['POST',ruta+'/validar',200,'contenido tipo?',[400],x => acc(x,'validar',x.b)],
      ['POST',ruta+'/aprobar',200,'aprobador',[400,404,409,422],x => acc(x,'aprobar',x.b)],
      ['GET',ruta+'/versiones',200,null,[404],x => acc(x,'versiones')],
      ['GET',ruta+'/versiones/:n',200,null,[404],x => acc(x,'version',x.n)],
      ['POST',ruta+'/versiones/:n/restaurar',200,'autor',[404],x => acc(x,'restaurar',x.n,x.b)],
      ['GET',ruta+'/diff',200,null,[400,404],x => acc(x,'diff',x.q)],
      ...['generar','mejorar'].map(accion => ['POST',ruta+'/'+accion,201,`proveedorId instrucciones${accion === 'generar' ? '?' : ''}`,[400,404,409,502,504],
        x => ia.proponer(x.p,x.h ?? null,tipoFijo ?? x.tipo,accion,x.b)])
    );
  }
  return rutas.map(([metodo,ruta,exito,cuerpo,errores,accion,mime]) => ({
    metodo,ruta,exito,cuerpo,errores,accion,mime,
    consulta: ruta.endsWith('/diff') ? { de: { pattern: '^[0-9]+$' }, a: { pattern: '^[0-9]+$' } } :
      ruta.endsWith('/arranque') ? { modo: { enum: ['plan', 'implementar'] } } :
        ruta.endsWith('/export.json') ? { versiones: { enum: ['todas'], opcional: true } } : {},
    publica: ruta === '/api/salud' || (ruta === '/api/sesion' && metodo === 'POST')
  }));
}
