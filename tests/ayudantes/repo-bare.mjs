import { join } from 'node:path';
import { ejecutar } from '../../src/ejecutor.mjs';
export async function repoBare(base) {
  const repo = join(base,'remoto.git');
  const inicial = join(base,'origen');
  const git = async (...args) => {
    const r = await ejecutar('git',args,{ env: {
      ...process.env, GIT_AUTHOR_NAME:'Prueba',GIT_AUTHOR_EMAIL:'prueba@localhost',
      GIT_COMMITTER_NAME:'Prueba',GIT_COMMITTER_EMAIL:'prueba@localhost'
    },timeoutMs:10000 });
    if (r.codigoSalida !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  await git('init','--bare','--initial-branch=main',repo);
  await git('init','--initial-branch=main',inicial);
  await git('-C',inicial,'commit','--allow-empty','-m','Inicial');
  await git('-C',inicial,'push',repo,'main');
  return { repo, git, env: { IRIS_REPO_PERMITIR_LOCAL: '1' } };
}
