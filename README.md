# IRIS 2 Studio

Aplicación autoalojada para convertir una intención en un documento IRIS 2, mantener sus versiones y vincular cada criterio con tests y evidencia. La interfaz en español y la API HTTP comparten validadores. Los datos se guardan en JSON en el servidor.

## Arranque

Requiere Node.js 24 LTS (mínimo 22) y Git para la exportación y la preparación de trabajos. No hay dependencias que instalar.

```sh
export IRIS_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")"
npm start
```

Abre `http://127.0.0.1:8787` e introduce el valor de `IRIS_TOKEN`. Para acceso remoto, usa Tailscale o un proxy TLS y configura el origen público y la cookie segura.

```sh
npm test
```

Los 113 tests usan directorios temporales, HTTP en loopback, ejecutables de agente falsos y repositorios bare locales. Las llamadas a proveedores reales solo ocurren si se configura uno y se solicita una operación que lo use.

## Configuración

Las variables de entorno tienen prioridad sobre el archivo opcional `IRIS_CONFIG`, fuera del repositorio. El valor del token y las claves de los proveedores se suministran por entorno.

| Variable | Predeterminado | Uso |
|---|---|---|
| `IRIS_TOKEN` | Obligatoria | Token de acceso de 32 caracteres o más. |
| `IRIS_HOST` | `127.0.0.1` | Dirección de escucha. |
| `IRIS_PUERTO` | `8787` | Puerto HTTP. |
| `IRIS_ORIGEN` | Origen de escucha | Origen exacto para operaciones con cookie. |
| `IRIS_COOKIE_SECURE` | `0` | Define `1` cuando el navegador accede por HTTPS. |
| `IRIS_DATA` | `~/.local/share/iris2` | Directorio de datos, clones y trabajos. |
| `IRIS_CONFIG` | `~/.config/iris2/config.json` | Archivo JSON opcional fuera del repositorio. |
| `IRIS_GIT_CMD` | `git` | Ejecutable Git. |
| `IRIS_CLAUDE_CMD` | `claude` | Ejecutable de Claude Code. |
| `IRIS_CODEX_CMD` | `codex` | Ejecutable de Codex. |
| `IRIS_IA_TIMEOUT_MS` | `120000` | Tiempo máximo por solicitud al proveedor. |
| `IRIS_AGENTE_TIMEOUT_MS` | `1800000` | Tiempo máximo por trabajo de agente. |
| `IRIS_REPO_PERMITIR_LOCAL` | `0` | `1` permite repositorios locales en las pruebas. |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `SPARK_VLLM_KEY` | Ausentes | Variables referenciadas por `apiKeyEnv` en la configuración del proveedor. |

El archivo opcional admite `host`, `puerto`, `origen`, `cookieSecure` (cadena `"0"` o `"1"`), `data`, `gitCmd`, `claudeCmd`, `codexCmd`, `iaTimeout` y `agenteTimeout`. Usa un objeto JSON, por ejemplo `{"host":"127.0.0.1","puerto":8787}`.

## API con curl

La documentación de rutas y cuerpos está en `GET /api/openapi.json`. En los ejemplos, `P`, `H` y `D` son el proyecto, la historia y el documento.

```sh
API=http://127.0.0.1:8787/api
P="$API/proyectos/leasba"
H="$P/historias/LEA-1"
D="$H/documentos/tarjeta"
AUTH="Authorization: Bearer $IRIS_TOKEN"
JSON='Content-Type: application/json'

# Salud, acceso y OpenAPI
curl "$API/salud"
node -p 'JSON.stringify({token:process.env.IRIS_TOKEN})' |
  curl -c sesion.txt -X POST -H "$JSON" --data-binary @- "$API/sesion"
curl -H "$AUTH" "$API/openapi.json"

# Proyectos e historias
curl -H "$AUTH" -H "$JSON" -d '{"id":"leasba","nombre":"Leasba","prefijo":"LEA"}' "$API/proyectos"
curl -H "$AUTH" -H "$JSON" -d '{"titulo":"Aviso","intencion":"Mostrar un aviso","autor":"Luis"}' "$P/historias"

# Clasificación
curl -H "$AUTH" -H "$JSON" -X PUT \
  -d '{"r1":false,"r2":false,"r3":false,"r4":false,"r5":false,"r6":"no","motivoN0":null,"testExistente":"","tocaRutaProtegida":false,"queClaro":true,"comoClaro":true}' \
  "$H/clasificacion"

# Proveedores
curl -H "$AUTH" -H "$JSON" -d '{"id":"sim","nombre":"Simulado","tipo":"simulado","modelo":"local"}' "$API/proveedores"
curl -H "$AUTH" -X POST "$API/proveedores/sim/probar"

# Propuestas. Sustituye PROPUESTA por el ID devuelto.
curl -H "$AUTH" -H "$JSON" -d '{"proveedorId":"sim"}' "$D/generar"
curl -H "$AUTH" -H "$JSON" -d '{"autor":"Luis"}' "$API/propuestas/PROPUESTA/aceptar"

# Versiones, validación y aprobación
curl -H "$AUTH" "$D/versiones"
curl -H "$AUTH" -H "$JSON" -d '{"contenido":""}' "$D/validar"
curl -H "$AUTH" -H "$JSON" -d '{"aprobador":"Marta"}' "$D/aprobar"

# Derivación y registro de evidencia
curl -H "$AUTH" -H "$JSON" -d '{"autor":"Luis"}' "$H/documentos/tests-aceptacion/derivar"
curl -H "$AUTH" -H "$JSON" \
  -d '{"commit":"9f3c2a1","pr":"#482","autor":"Luis","aprobador":"Marta","datosPersonales":false}' "$H/evidencia"

# Trazabilidad y exportaciones. Configura primero el repositorio para el dry-run.
curl -H "$AUTH" "$P/matriz.csv"
curl -H "$AUTH" "$P/export.json?versiones=todas"
curl -H "$AUTH" -H "$JSON" -d '{"repo":{"url":"https://github.com/owner/repo.git","ramaBase":"main"}}' -X PATCH "$P"
curl -H "$AUTH" -H "$JSON" -d '{"dryRun":true}' "$P/exportar/github"
curl -H "$AUTH" "$H/iris.md"

# Prompt, agente y trabajos
curl -H "$AUTH" "$H/arranque?modo=plan"
curl -H "$AUTH" -H "$JSON" -d '{"agente":"codex","modo":"plan","dryRun":true}' "$H/agente"
curl -H "$AUTH" "$API/trabajos"
```

## Decisiones de implementación

- El export JSON por HTTP usa la fecha de solicitud. La función pura que construye archivos usa la fecha de creación del proyecto como fecha estable, salvo cuando la exportación Git le pasa la fecha de ejecución.
- El archivo de arranque exportado corresponde a `plan` en N1 y N2 y a `implementar` en N0. En un trabajo, corresponde al modo solicitado. Las simulaciones de agente calculan el directorio sin inicializarlo.
- Las instrucciones exportadas conservan el contenido y los CRLF internos y terminan en un LF. Notas reproduce la versión guardada, incluidos sus saltos finales, con los títulos bajados un nivel (aclaración CA-74).
- Las versiones anteriores conservan sus bytes y sus hashes. Las aprobaciones sustituidas se conservan en el historial del documento y apuntan a su versión.
- La trazabilidad emplea nombres generados para los criterios. En N0 se usa el test existente indicado en la clasificación.
- El runner conserva el comando solicitado `node --test --test-concurrency=1 tests/`. El índice explícito de tests permite resolver el directorio en Node 24.
- Se comprobó el frontend mediante HTTP, análisis estático y DOM mínimo. Las pruebas de Git utilizan las credenciales locales de prueba y repositorios temporales. Las de agentes y proveedores utilizan dobles locales.
- Cambiar o quitar la URL del repositorio conserva el clon anterior en `IRIS_DATA/repos-archivados/<proyecto>/<uuid>`. La exportación evita coincidir con un trabajo activo y verifica el índice y el origen del clon antes de hacer cambios.
- Notas baja un nivel los títulos Markdown de las instrucciones (`##` → `###`, `###` → `####`…), sin tocar las líneas dentro de bloques de código. El título de nivel `#` baja a `###` (decisión final de Forja, igual que en A): conservarlo abriría una sección de nivel 1 tras «## Notas» y bajarlo a `##` crearía otra de nivel 2, contra el objetivo declarado (que «## Notas» sea la última sección). El nivel 6 se queda en 6. El único `# ` del documento es su primera línea. `CLAUDE.md` y `AGENTS.md` conservan los títulos originales, idénticos byte a byte.

## Aclaración de la spec v2.1 (CA-74)

Decisión de Forja, igual para A y B: dentro de «## Notas» del documento IRIS 2 (`iris/<HIST>.md`), los títulos de las instrucciones del agente se bajan un nivel (`##` → `###`, `###` → `####`; las líneas dentro de bloques de código no se tocan), de modo que «## Notas» es la última sección de nivel 2. `CLAUDE.md` y `AGENTS.md` exportados conservan los títulos originales (`##`), idénticos byte a byte. Aplicada en `src/core/documento-iris.mjs` (`bajarTitulos`, usada solo en «## Notas») y comprobada en T-CA-74: los títulos bajados en «## Notas» y la exportación idéntica byte a byte.

## Limitación conocida (clon compartido agente/exportación)

El agente y la exportación usan el mismo clon (`IRIS_DATA/repos/<p>`). Los archivos que el agente deja sin commitear (`CLAUDE.md`, `iris/…`) pueden hacer fallar `git switch -C` de la exportación siguiente con 502 `GIT_ERROR` si `origin/<ramaBase>` ya los contiene (git: «untracked working tree files would be overwritten»). T-CA-59 fija la lista de comandos, así que se deja documentado: retira esos archivos del clon (o muévelo) antes de exportar.
