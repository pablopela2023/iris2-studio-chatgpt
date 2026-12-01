#!/usr/bin/env node
import { appendFile } from 'node:fs/promises';
const registro = { agente: 'claude', args: process.argv.slice(2), token: process.env.IRIS_TOKEN ?? null, clave: process.env.TEST_KEY ?? null };
if (process.env.IRIS_REGISTRO_FALSO) await appendFile(process.env.IRIS_REGISTRO_FALSO,JSON.stringify(registro)+'\n');
await new Promise(resolve => setTimeout(resolve, Number(process.env.IRIS_DORMIR_FALSO ?? 0)));
process.stdout.write(JSON.stringify(registro));
