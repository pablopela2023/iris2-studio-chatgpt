import { spawn } from 'node:child_process';
const limite = 1024 * 1024;

export function entornoProceso(env, proveedores) {
  const secretos = new Set([
    'IRIS_TOKEN', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'SPARK_VLLM_KEY',
    ...proveedores.map(p => p.apiKeyEnv).filter(Boolean)
  ]);
  return Object.fromEntries(Object.entries(env).filter(([nombre]) => !secretos.has(nombre)));
}

export function ejecutar(comando, args, { cwd, env, timeoutMs }) {
  return new Promise(resolve => {
    const grupo = process.platform !== 'win32';
    const hijo = spawn(comando, args, { cwd, env, shell: false, detached: grupo, stdio: ['ignore', 'pipe', 'pipe'] });
    function terminar(señal) {
      if (!hijo.pid) return;
      if (!grupo) { hijo.kill(señal); return; }
      try { process.kill(-hijo.pid, señal); }
      catch (error) { if (error.code !== 'ESRCH') hijo.kill(señal); }
    }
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
      terminar('SIGTERM');
      forzar = setTimeout(() => terminar('SIGKILL'), 5000);
    }, timeoutMs);
    hijo.on('error', () => { stderr = agregar(stderr, Buffer.from('No se pudo ejecutar el proceso'), 2048); });
    hijo.on('close', codigoSalida => {
      clearTimeout(limiteTiempo);
      clearTimeout(forzar);
      resolve({ timeout, codigoSalida, salida: salida.toString(), stdout: stdout.toString(), stderr: stderr.toString() });
    });
  });
}
