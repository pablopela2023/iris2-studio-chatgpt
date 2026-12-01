import { createServer } from 'node:http';
import { once } from 'node:events';

export async function servidorIaFalso(t, responder) {
  const peticiones = [];
  const servidor = createServer(async (req,res) => {
    let texto = '';
    for await (const parte of req) texto += parte;
    const dato = { ruta: req.url, cabeceras: req.headers, cuerpo: JSON.parse(texto) };
    peticiones.push(dato);
    const { status = 200, cuerpo, crudo } = await responder(dato);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(crudo ?? JSON.stringify(cuerpo));
  });
  servidor.listen(0,'127.0.0.1');
  await once(servidor,'listening');
  t.after(() => new Promise(resolve => servidor.close(resolve)));
  return { url: 'http://127.0.0.1:'+servidor.address().port, peticiones };
}
