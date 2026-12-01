import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { esquema, fallo } from './errores.mjs';

const duracion = 43200;
const digest = token => createHash('sha256').update(token).digest();
export function sesiones(config) {
  const huella = digest(config.token);
  const abiertas = new Map();
  const intentos = new Map();
  const comparar = token => typeof token === 'string' && timingSafeEqual(huella, digest(token));
  const cookie = (id, maxAge) => `iris_sesion=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${config.secure ? '; Secure' : ''}`;
  function id(req) { return req.headers.cookie?.match(/(?:^|;\s*)iris_sesion=([\w-]{43})(?:;|$)/u)?.[1]; }
  const noAuth = () => fallo(401, 'NO_AUTENTICADO', 'Se requiere una sesión o un token válido');
  return {
    autenticar(req) {
      if (comparar(req.headers.authorization?.match(/^Bearer (.+)$/u)?.[1])) return;
      const clave = id(req);
      if (!(abiertas.get(clave) > config.ahora())) {
        abiertas.delete(clave);
        noAuth();
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin !== config.origen()) {
        fallo(403, 'ORIGEN_NO_PERMITIDO', 'El origen no está permitido');
      }
    },
    abrir(req, res, cuerpo) {
      const ahora = config.ahora();
      const ip = req.socket.remoteAddress;
      for (const [clave, valores] of intentos) if (valores.at(-1) <= ahora - 60000) intentos.delete(clave);
      for (const [clave, caduca] of abiertas) if (caduca <= ahora) abiertas.delete(clave);
      const recientes = (intentos.get(ip) ?? []).filter(fecha => fecha > ahora - 60000);
      if (recientes.length >= 10) fallo(429, 'DEMASIADOS_INTENTOS', 'Demasiados intentos de acceso');
      esquema(cuerpo, { token: dato => typeof dato === 'string' });
      if (!comparar(cuerpo.token)) {
        intentos.set(ip, [...recientes, ahora]);
        noAuth();
      }
      intentos.delete(ip);
      const clave = randomBytes(32).toString('base64url');
      abiertas.set(clave, ahora + duracion * 1000);
      res.setHeader('Set-Cookie', cookie(clave, duracion));
    },
    cerrar(req, res) {
      abiertas.delete(id(req));
      res.setHeader('Set-Cookie', cookie('', 0));
    }
  };
}
