import { spawn } from 'node:child_process';
const limite = 1024 * 1024;

export function entornoProceso(env, proveedores) {
  const secretos = new Set(['IRIS_TOKEN', ...proveedores.map(p => p.apiKeyEnv).filter(Boolean)]);
  return Object.fromEntries(Object.entries(env).filter(([nombre]) => !secretos.has(nombre)));
}

export function ejecutar(comando, args, { cwd, env, timeoutMs }) {
  return new Promise(resolve => {
    const hijo = spawn(comando, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let salida = Buffer.alloc(0);
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let timeout = false;
    let forzar;
    const agregar = (anterior, datos, maximo = limite) => Buffer.concat([anterior, datos]).subarray(-maximo);
    hijo.stdout.on('data', datos => { salida = agregar(salida, datos); stdout = agregar(stdout, datos); });
    hijo.stderr.on('data', datos => { salida = agregar(salida, datos); stderr = agregar(stderr, datos, 2048); });
    const limiteTiempo = setTimeout(() => {
      timeout = true;
      hijo.kill('SIGTERM');
      forzar = setTimeout(() => hijo.kill('SIGKILL'), 5000);
    }, timeoutMs);
    hijo.on('error', () => { stderr = agregar(stderr, Buffer.from('No se pudo ejecutar el proceso'), 2048); });
    hijo.on('close', codigoSalida => {
      clearTimeout(limiteTiempo);
      clearTimeout(forzar);
      resolve({ timeout, codigoSalida, salida: salida.toString(), stdout: stdout.toString(), stderr: stderr.toString() });
    });
  });
}
