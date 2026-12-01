import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { crearServidor } from '../../src/servidor.mjs';

export const token = 'token-iris-de-prueba-suficientemente-largo';
export const proyecto = { id: 'leasba', nombre: 'Leasba', prefijo: 'LEA' };
export const historia = { titulo: 'Aviso', intencion: 'Mostrar un aviso a la persona usuaria', autor: 'Luis' };
export const entrada = { r1:false,r2:false,r3:false,r4:false,r5:false,r6:'no',motivoN0:null,testExistente:'',tocaRutaProtegida:false,queClaro:true,comoClaro:true };
export const n0 = { ...entrada,motivoN0:'docs',testExistente:'test_existente' };
export const spike = { ...entrada,queClaro:false };
export const p = '/proyectos/leasba';
export const h = p+'/historias/LEA-1';
export const tarjeta = (nivel = 'N1') => [
  `ID: LEA-1 · Nivel: ${nivel} · Disparadores: ${nivel === 'N2' ? 'R1' : 'ninguno'}`,
  'Para quién y por qué: Piloto','Resultado esperado: Alerta','Debe seguir igual: Navegación',
  'Fuera de alcance: Pantallas','Criterios:',
  '  - CA1 Dado un aviso, cuando se abra, entonces se muestra.',
  '  - CA2 Dado un aviso, cuando se cierre, entonces se oculta.',
  'Dudas abiertas: ninguna','Aprobado por:'
].join('\n');
export const nota = 'N0 · LEA-1\nMotivo N0: docs\nPor qué no cambia el comportamiento: Solo documentación\nTest que ya lo cubre: test_existente';
export const delta = [
  '# Spec Delta LEA-1 v1','Requisito o norma: REQ-01','Riesgo y control: Regresión → prueba',
  'Contratos y datos: Sin cambio','Decisión técnica: Mantener el contrato','Requisitos (EARS):',
  '  E1 CUANDO se abra, EL SISTEMA DEBE mostrar el aviso.',
  'Vuelta atrás: Revertir el cambio','Segundo revisor: Marta'
].join('\n');
export const catalogo = (cantidad = 3) => ['# Catálogo de criterios LEA-1','**Avisos**',
  ...Array.from({ length:cantidad },(_,i) => `- LEA-1.C${String(i+1).padStart(2,'0')} CUANDO se seleccione el aviso ${i+1}, EL SISTEMA DEBE mostrar su detalle.`),
  '### Ejemplos','1. Aviso de prueba','### Orden de implementación','1. Preparar datos'
].join('\n');
export const test1 = 'test_lea1_ca1_dado_un_aviso_cuando_se_abra_entonces_se';
export const instrucciones = '# Proyecto Leasba\n## Invariantes\n- INV-1 Preservar el aviso';
export const evidencia = { commit:'9f3c2a1',pr:'#482',autor:'Luis',aprobador:'Marta',ciRun:'run-1187',release:'v2.7.0',datosPersonales:true,invariantes:['INV-1'] };

export async function entorno(t, opciones = {}) {
  const base = opciones.base ?? await mkdtemp(join(tmpdir(),'iris2-'));
  if (!opciones.base) t.after(() => rm(base,{ recursive:true,force:true }));
  const env = {
    PATH:process.env.PATH, IRIS_TOKEN:token, IRIS_DATA:join(base,'datos'), IRIS_PUERTO:'0',
    IRIS_CLAUDE_CMD:fileURLToPath(new URL('./claude-falso.mjs',import.meta.url)),
    IRIS_CODEX_CMD:fileURLToPath(new URL('./codex-falso.mjs',import.meta.url)),
    IRIS_REGISTRO_FALSO:join(base,'argv.jsonl'),
    GIT_AUTHOR_NAME:'Prueba',GIT_AUTHOR_EMAIL:'prueba@localhost',
    GIT_COMMITTER_NAME:'Prueba',GIT_COMMITTER_EMAIL:'prueba@localhost',
    ...opciones.env
  };
  const servidor = crearServidor({ ...opciones,env });
  servidor.listen(0,'127.0.0.1');
  await once(servidor,'listening');
  const origen = 'http://127.0.0.1:'+servidor.address().port;
  const cerrar = () => servidor.listening ? new Promise(resolve => servidor.close(resolve)) : Promise.resolve();
  t.after(cerrar);
  async function req(ruta, metodo = 'GET', cuerpo, configuracion = {}) {
    const r = await fetch(origen+(ruta.startsWith('/api') || ruta.startsWith('/core/') || ruta === '/' ? ruta : '/api'+ruta), {
      method:metodo, headers: {
        ...(configuracion.auth !== false && { Authorization: 'Bearer '+token }),
        ...(cuerpo !== undefined && { 'Content-Type':'application/json' }), ...configuracion.headers
      }, ...(cuerpo !== undefined && { body: configuracion.crudo ? cuerpo : JSON.stringify(cuerpo) })
    });
    const data = r.status === 204 ? null : r.headers.get('Content-Type').startsWith('application/json') ? await r.json() : await r.text();
    return { status:r.status, headers:r.headers, data };
  }
  async function ok(ruta, metodo, b, status = 200) {
    const r = await req(ruta,metodo,b);
    assert.equal(r.status,status,JSON.stringify(r.data));
    return r.data;
  }
  const doc = (tipo, contenido, ruta = h, autor = 'Luis') => ok(ruta+'/documentos/'+tipo,'PUT',{ contenido,autor });
  const aprobar = (tipo, ruta = h) => ok(ruta+'/documentos/'+tipo+'/aprobar','POST',{ aprobador:'Marta' });
  async function preparar({ clasificacion = entrada, datosProyecto = proyecto, datosHistoria = historia } = {}) {
    await ok('/proyectos','POST',datosProyecto,201);
    await ok(p+'/historias','POST',datosHistoria,201);
    if (clasificacion) await ok(h+'/clasificacion','PUT',clasificacion);
  }
  async function esperar(id) {
    const limite = Date.now()+7000;
    while (Date.now() < limite) {
      const trabajo = await ok('/trabajos/'+id);
      if (trabajo.estado !== 'en_curso') return trabajo;
      await new Promise(resolve => setTimeout(resolve,25));
    }
    throw new Error('El trabajo no terminó');
  }
  const agente = (agente = 'codex',modo = 'plan',dryRun = true,ruta = h) => req(ruta+'/agente','POST',{ agente,modo,dryRun });
  async function simulado(extra = {}) {
    return ok('/proveedores','POST',{ id:'sim',nombre:'Simulado',tipo:'simulado',modelo:'determinista',...extra },201);
  }
  return { base,env,origen,servidor,cerrar,req,ok,doc,aprobar,preparar,esperar,agente,simulado };
}
export function error(r,status,codigo) {
  assert.equal(r.status,status,JSON.stringify(r.data));
  assert.equal(r.data.error.codigo,codigo);
  return r.data.error;
}
