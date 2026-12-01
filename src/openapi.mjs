const booleanos = new Set(['dryRun','datosPersonales','r1','r2','r3','r4','r5','tocaRutaProtegida','queClaro','comoClaro']);
const listas = new Set(['historias','invariantes','perfilNormativo','rutasProtegidas']);
const nulos = new Set(['motivoN0','apiKeyEnv','timeoutMs','repo','baseUrl']);
const objetos = new Set(['repo','resultados']);
function campo(nombre) {
  const tipo = booleanos.has(nombre) ? 'boolean' : listas.has(nombre) ? 'array' :
    objetos.has(nombre) ? 'object' : ['timeoutMs','timeboxHoras'].includes(nombre) ? 'integer' : 'string';
  return { type: nulos.has(nombre) ? [tipo,'null'] : tipo, ...(tipo === 'array' && { items: { type: 'string' } }) };
}
export function construirOpenApi(rutas) {
  const paths = {};
  for (const r of rutas) {
    const ruta = r.ruta.replace(/:([a-z]+)/gu, '{$1}');
    const parametros = [...ruta.matchAll(/\{([^}]+)\}/gu)].map(([,name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } }));
    const query = ruta.endsWith('/diff') ? ['de','a'] : ruta.endsWith('/arranque') ? ['modo'] : ruta.endsWith('/export.json') ? ['versiones'] : [];
    parametros.push(...query.map(name => ({ name, in: 'query', required: name !== 'versiones', schema: { type: 'string' } })));
    const codigos = [r.exito].flat();
    const errores = new Set([...r.errores, ...(!r.publica ? [401] : []), ...(r.cuerpo ? [413,415] : []), 500]);
    const responses = Object.fromEntries([
      ...codigos.map(c => [c,{ description: 'Operación completada', ...(c !== 204 && { content: { [r.mime ?? 'application/json']: { schema: r.mime ? { type: 'string' } : {} } } }) }]),
      ...[...errores].map(c => [c,{ description: 'Error de la operación', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }])
    ]);
    const operacion = { responses, ...(parametros.length && { parameters: parametros }), ...(r.publica && { security: [] }) };
    if (r.cuerpo) {
      const campos = r.cuerpo.split(' ');
      operacion.requestBody = { required: true, content: { 'application/json': { schema: {
        type: 'object', additionalProperties: false, required: campos.filter(n => !n.endsWith('?')),
        properties: Object.fromEntries(campos.map(n => [n.replace(/\?$/u,''),campo(n.replace(/\?$/u,''))]))
      } } } };
    }
    (paths[ruta] ??= {})[r.metodo.toLowerCase()] = operacion;
  }
  return {
    openapi: '3.1.0', info: { title: 'IRIS 2 Studio', version: '0.1.0' }, paths,
    security: [{ bearerAuth: [] }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      schemas: { Error: { type: 'object', required: ['error'], properties: {
        error: { type: 'object', required: ['codigo','mensaje','detalles'], properties: {
          codigo: { type: 'string' }, mensaje: { type: 'string' }, detalles: { type: 'array' }
        } }
      } } }
    }
  };
}
