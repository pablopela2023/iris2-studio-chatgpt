# Spec cerrada · IRIS 2 Studio: generador de documentos IRIS 2 con IA

*Flujo «Desarrolla», fase 1 · 30-nov-2026 · Versión de la spec: 2.1 (1-dic-2026) · Estado: **APROBADA por Pablo** con las 5 decisiones por defecto y los cambios de la v2 (ver changelog al final)*

Esta spec se entrega idéntica a la versión A (Claude Code) y a la versión B (Codex). Sustituye al Paquete común en todo lo que la sección 2 indica. Donde esta spec no diga nada, manda el Paquete común.

Fuente del método: `/workspace/minority/2026-11-30-idd-sdd/` (peloncho.md, positions.md, r1-*.md) y la Page de Peloncho «IDD + SDD para Leasba: método IRIS 2». Las plantillas de la sección 3.4 son las de IRIS 2, adaptadas para poder validarlas con reglas fijas.

---

## 1. Objetivo y usuario

**Objetivo.** Una app web autoalojada para crear, editar, versionar, validar y mejorar con IA los documentos del método **IRIS 2 (Intención · Riesgo · Invariantes · Sello)**, y para sacarlos hacia Git, JSON, una API y un agente de código (Claude Code o Codex).

**Neutralidad (v2).** El documento IRIS 2 que produce la app es Markdown neutro: no contiene nada específico de ningún modelo ni agente. Lo que debe ir en el archivo de instrucciones del agente va en un apartado final «## Notas», y la exportación lo copia, idéntico byte a byte, a `CLAUDE.md` (lo lee Claude Code) y a `AGENTS.md` (lo lee Codex). El prompt de arranque también es neutro e idéntico para los dos agentes.

La app junta las dos escuelas:
- **IDD:** cada historia empieza por una **intención** en texto libre. La IA la convierte en una Tarjeta de Intención corta (≤15 líneas) con criterios verificables.
- **SDD:** solo cuando el riesgo lo pide (N2), se añade una **Spec Delta** de una página en EARS. De los criterios salen los tests de aceptación, que la app deriva de forma determinista.
- **Sello:** el registro de evidencia y la matriz de trazabilidad se **generan**, nunca los redacta la IA. Enlazan criterio → test → commit → PR → aprobador → release.

**Usuario.** Un único usuario, Pablo Peláez, en su propio servidor. No hay cuentas ni roles. Toda la interfaz está en español.

**Futuro (no en este MVP).** La app será la base de un generador de apps totalmente automático. Por eso todo lo que hace la interfaz se puede hacer también por API (sección 5), con un token, para que otro agente la use.

**Glosario.**
- *Proyecto:* un repositorio o producto (por ejemplo «Leasba / PagoNorte», prefijo `LEA`).
- *Historia:* una unidad de trabajo con ID `LEA-214`.
- *Criterio:* `CA1…CA5` de la tarjeta o `E1…En` de la Spec Delta. Su ID de trazabilidad es `LEA-214.CA1`.
- *Nivel:* `N0`, `N1`, `N2` o `SPIKE`, que decide el clasificador de la sección 4.3.
- *Instrucciones del agente:* documento de proyecto de tipo `instrucciones` (en la v1 se llamaba `claude-md`). Contiene los invariantes, tiene 199 líneas como máximo, forma el apartado «## Notas» del documento IRIS 2 y se exporta a `CLAUDE.md` y `AGENTS.md`. En esta spec, «las instrucciones» significa este documento.
- *Documento IRIS 2:* el Markdown neutro de una historia (`iris/<HIST>.md`) que junta todas sus piezas en el orden de la sección 4.13.
- *Catálogo de criterios:* documento opcional de una historia N1 o N2 (tipo `catalogo`) con todos los criterios de un producto o funcionalidad grande, con IDs `<HIST>.C01…C99` (sección 4.13).

---

## 2. Stack y excepciones al Paquete común

Esta app **no es estática**: tiene servidor, guarda datos, llama a modelos y ejecuta `git`, `claude` y `codex`. Los puntos 1, 2, 3 (localStorage), 4 (runner) y 5 (CSP) del Paquete común quedan sustituidos así:

| Paquete común | En esta app |
|---|---|
| 1. App estática en GitHub Pages | **Node.js 24 LTS** (mínimo 22). Servidor con `node:http`, sin frameworks. Se arranca con `npm start`, que ejecuta `node src/servidor.mjs`. No se publica en GitHub Pages. |
| 1. Sin dependencias externas | **Cero dependencias** en `dependencies` y en `devDependencies`. Solo módulos de Node (`node:http`, `node:fs/promises`, `node:crypto`, `node:child_process`, `node:test`…) y `fetch` global. |
| 1. Navegadores | El frontend sigue igual: Chrome, Firefox y Safari actuales, responsive desde 360 px, **sin build**. Usa módulos ES servidos tal cual. |
| 2. Archivos index.html, styles.css, app.js | La estructura es la de abajo. `public/` contiene `index.html`, `styles.css`, `app.js` y, si hace falta, `public/vistas/*.js`. |
| 3. Datos en localStorage | **Prohibido** guardar datos o secretos en el navegador (ni localStorage ni sessionStorage). Todo vive en el servidor, en archivos JSON dentro de `IRIS_DATA` (por defecto `~/.local/share/iris2`), con escritura atómica (archivo temporal + `rename`). |
| 4. Tests sobre funciones puras de app.js | `node:test` + `node:assert`. Se ejecutan con `npm test`, que corre `node --test --test-concurrency=1 tests/`. Hay tests unitarios de `src/core/` y tests de integración que arrancan el servidor en el puerto 0 con un `IRIS_DATA` temporal. **Ningún test llama a un modelo real ni a la red**: se usan el proveedor `simulado` y servidores HTTP falsos en `127.0.0.1`. `git` se prueba contra un repositorio *bare* local en un directorio temporal, y `claude` y `codex` contra scripts falsos. |
| 5. CSP en meta etiqueta | La CSP va en **cabecera HTTP** (sección 6.2). La meta etiqueta es opcional y, si se pone, debe ser idéntica. |
| 6 y 7 (revisores, ambigüedad) | Se mantienen igual. |

**Estructura obligatoria** (los nombres de carpeta y de los módulos de `src/core/` son fijos, porque los tests de la sección 7 los importan):

```
package.json            # "type":"module", scripts: start, test; sin dependencias
README.md               # arranque, variables de entorno, ejemplos curl, decisiones tomadas
src/servidor.mjs        # lee config y entorno, arranca HTTP (exporta crearServidor(opciones) para tests)
src/http/               # router, auth, estáticos, errores, límites
src/almacen.mjs         # persistencia JSON atómica + mutex por proyecto
src/core/               # MÓDULOS PUROS, sin APIs de Node; se sirven también al navegador en /core/*.mjs
  clasificador.mjs  validadores.mjs  ears.mjs  criterios.mjs  diff.mjs
  tests-aceptacion.mjs  evidencia.mjs  matriz.mjs  plantillas.mjs  normalizar.mjs  exportacion.mjs
src/proveedores/        # index.mjs, openai.mjs, anthropic.mjs, gemini.mjs, ollama.mjs, simulado.mjs
src/ejecutor.mjs        # envoltorio de spawn (shell:false), inyectable en tests
src/github.mjs          # exportación a repo
src/agentes.mjs         # lanzamiento de Claude Code o Codex y trabajos
src/core/documento-iris.mjs  # documento IRIS 2 neutro y prompt de arranque (puro)
src/openapi.mjs         # documento OpenAPI 3.1 servido en /api/openapi.json
public/                 # index.html, styles.css, app.js (+ vistas/)
tests/                  # *.test.mjs y tests/ayudantes/ (servidor falso de IA, claude y codex falsos, repo bare)
```

**Configuración.** Solo por variables de entorno y por un archivo opcional `IRIS_CONFIG` (por defecto `~/.config/iris2/config.json`), siempre **fuera del repo**.

| Variable | Por defecto | Uso |
|---|---|---|
| `IRIS_TOKEN` | — (obligatoria, ≥32 caracteres) | Token de acceso a UI y API |
| `IRIS_HOST` / `IRIS_PUERTO` | `127.0.0.1` / `8787` | Dirección de escucha. Para acceder desde fuera, usar Tailscale o un proxy con TLS. |
| `IRIS_ORIGEN` | `http://<host>:<puerto>` | Origen permitido para peticiones con cookie (útil detrás de un proxy) |
| `IRIS_COOKIE_SECURE` | `0` | `1` añade `Secure` a la cookie |
| `IRIS_DATA` | `~/.local/share/iris2` | Datos, clones de repos, trabajos |
| `IRIS_GIT_CMD` / `IRIS_CLAUDE_CMD` / `IRIS_CODEX_CMD` | `git` / `claude` / `codex` | Ejecutables, inyectables en tests |
| `IRIS_IA_TIMEOUT_MS` | `120000` | Tiempo máximo de una llamada a un modelo |
| `IRIS_AGENTE_TIMEOUT_MS` | `1800000` | Tiempo máximo de un trabajo de agente (Claude Code o Codex) |
| `IRIS_REPO_PERMITIR_LOCAL` | `0` | `1` acepta URLs `file://` o rutas absolutas como repo. Solo para tests. |
| Claves de proveedor | — | Cada proveedor nombra su variable (`apiKeyEnv`), por ejemplo `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` o `SPARK_VLLM_KEY`. La app solo lee la variable; nunca guarda ni muestra su valor. |

---

## 3. Modelo de datos y esquema JSON de exportación

### 3.1 Entidades

**Proyecto** (`IRIS_DATA/proyectos/<id>/proyecto.json`)

| Campo | Tipo y regla |
|---|---|
| `id` | slug `^[a-z0-9][a-z0-9-]{1,39}$` |
| `nombre` | texto de 1 a 80 caracteres |
| `prefijo` | `^[A-Z]{2,6}$` (por ejemplo `LEA`) |
| `perfilNormativo` | lista de 0 a 10 textos de ≤60 caracteres (por ejemplo `["RGPD","DORA vía contrato"]`) |
| `rutasProtegidas` | lista de 0 a 20 rutas relativas (por ejemplo `["migrations/","auth/"]`), sin `..` ni rutas absolutas |
| `repo` | `null` o `{ url, ramaBase }`. `url` es `https://github.com/<owner>/<repo>(.git)` o `git@github.com:<owner>/<repo>.git`; `ramaBase` cumple `^[A-Za-z0-9._/-]{1,100}$`, no empieza por `-` ni contiene `..` (por defecto `main`). |
| `creadoEn` | fecha ISO-8601 |
| `documentos.instrucciones` | Documento (3.1): instrucciones del agente |

**Historia** (`IRIS_DATA/proyectos/<id>/historias/<HIST>.json`)

| Campo | Tipo y regla |
|---|---|
| `id` | `^<PREFIJO>-\d{1,6}$` |
| `titulo` | texto de 1 a 120 caracteres |
| `intencion` | texto libre de 1 a 4000 caracteres. Es la intención IDD que escribe Pablo. |
| `autor` | texto de 1 a 60 caracteres. Es quien implementa; el aprobador tiene que ser otra persona. |
| `clasificacion` | `null` o el resultado del clasificador (4.3) + `fecha` |
| `historialClasificacion` | lista de clasificaciones anteriores (solo se añade, nunca se borra) |
| `documentos` | objeto con claves `tarjeta`, `nota-n0`, `spec-delta`, `catalogo`, `tests-aceptacion` y `evidencia`; cada valor es un Documento o `null` |
| `evidencias` | lista de registros de evidencia (4.9) |
| `planAprobado` | `null` o `{ trabajoId, aprobador, fecha, versiones: { tarjeta, "spec-delta" } }` |
| `creadaEn` | fecha ISO-8601 |

**Documento**

```json
{
  "tipo": "tarjeta | nota-n0 | spec-delta | catalogo | instrucciones | tests-aceptacion | evidencia",
  "estado": "borrador | aprobado",
  "aprobacion": null,
  "versiones": [ { "n": 1, "contenido": "…", "sha256": "hex", "origen": "plantilla | manual | ia-generar | ia-mejorar | restaurado:<n> | derivado | evidencia", "autor": "pablo", "fecha": "ISO", "proveedor": null, "modelo": null } ]
}
```
`aprobacion` es `{ "por": "...", "fecha": "ISO", "version": n }`. La versión actual es la de mayor `n`. Las versiones **solo se añaden**: ningún endpoint las modifica ni las borra. Una versión nueva devuelve el documento a `borrador`.

**Propuesta de IA** (`IRIS_DATA/proyectos/<id>/propuestas/<uuid>.json`): `{ id, ambito: {proyecto, historia|null, tipo}, accion: "generar|mejorar", versionBase: n|0, contenidoPropuesto, diff, validacion, proveedor, modelo, estado: "pendiente|aceptada|rechazada", fecha }`.

**Proveedor** (`IRIS_DATA/proveedores.json`): `{ id, nombre, tipo: "openai-compatible|anthropic|gemini|ollama|simulado", baseUrl, modelo, apiKeyEnv: string|null, timeoutMs: number|null, simular?: "ok|error|timeout|vacio" }`. **No tiene campo de clave.**

**Trabajo de agente** (`IRIS_DATA/trabajos/<uuid>.json`): `{ id, proyecto, historia, agente: "claude|codex", modo: "plan|implementar", estado: "en_curso|ok|error|timeout", inicio, fin, codigoSalida, salida (últimos 1 MB de stdout+stderr), comando, args, cwd }`.

### 3.2 IDs de trazabilidad

| Eslabón | Formato | Ejemplo |
|---|---|---|
| Historia | `<PREFIJO>-<n>` | `LEA-214` |
| Criterio | `<HIST>.CA<n>` (tarjeta) o `<HIST>.E<n>` (Spec Delta); en N0, `<HIST>.N0` | `LEA-214.CA1`, `LEA-214.E3` |
| Test | `test_<hist en minúsculas sin guion>_<cid en minúsculas>_<slug>` | `test_lea214_ca1_dado_un_limite_de_1_000_y_800_ya` |
| Commit | SHA de 7 a 40 caracteres hex; el mensaje contiene `<HIST>` | `9f3c2a1` |
| PR | `#<n>` o URL `https://github.com/.../pull/<n>` | `#482` |
| Aprobador | nombre distinto del autor (regla de normalización en 4.6) | `marta` |
| CI / release | texto de 1 a 60 caracteres | `run-1187` / `v2.7.0` |

**Regla del slug** (determinista, en `src/core/criterios.mjs`):
1. Se toma el texto del criterio sin su ID.
2. Se pasa a minúsculas y se quitan las tildes (NFD y eliminar marcas combinantes; `ñ` pasa a `n`).
3. Cada tramo de caracteres que no sean `[a-z0-9]` se sustituye por `_`, y se quitan los `_` de los extremos.
4. Se corta en 40 caracteres como máximo, por el último `_` anterior al límite, si lo hay.
5. Si dos tests de la misma historia coinciden, al segundo se le añade `_2`, al tercero `_3`, y así sucesivamente.

### 3.3 Esquema JSON de exportación (`iris2-export/1`)

```json
{
  "esquema": "iris2-export/1",
  "generadoEn": "2026-11-30T21:00:00.000Z",
  "app": { "nombre": "iris2-studio", "version": "0.1.0" },
  "proyecto": { "id": "leasba", "nombre": "Leasba", "prefijo": "LEA",
                "perfilNormativo": ["RGPD"], "rutasProtegidas": ["migrations/"],
                "repo": { "url": "https://github.com/o/r.git", "ramaBase": "main" } },
  "instrucciones": { "estado": "aprobado", "version": 3, "sha256": "…", "contenido": "…", "aprobacion": null },
  "historias": [ {
    "id": "LEA-214", "titulo": "…", "intencion": "…", "autor": "luis", "creadaEn": "…",
    "clasificacion": { "nivel": "N2", "regla": "REGLA-1", "disparadores": ["R1","R2"],
                       "planMode": true, "ejemplos": false, "segundoRevisor": true,
                       "timeboxHoras": null, "documentosRequeridos": ["tarjeta","spec-delta","tests-aceptacion","evidencia"],
                       "entrada": { }, "fecha": "…" },
    "documentos": { "tarjeta": { "estado": "aprobado", "version": 2, "sha256": "…", "contenido": "…", "aprobacion": { } },
                    "nota-n0": null, "spec-delta": { }, "tests-aceptacion": { }, "evidencia": { } },
    "criterios": [ { "id": "LEA-214.CA1", "local": "CA1", "origen": "tarjeta", "texto": "…", "test": "test_lea214_ca1_…" } ],
    "evidencias": [ { "commit": "9f3c2a1", "pr": "#482", "autor": "luis", "aprobador": "marta",
                      "ciRun": "run-1187", "release": "v2.7.0", "agente": "Codex",
                      "datosPersonales": true, "invariantes": ["INV-2"], "resultados": { "test_lea214_ca1_…": "ok" }, "fecha": "…" } ],
    "planAprobado": null
  } ],
  "matriz": [ { "historia": "LEA-214", "criterio": "CA1", "test": "test_lea214_ca1_…", "commit": "9f3c2a1",
                "pr": "#482", "aprobador": "marta", "ci_run": "run-1187", "release": "v2.7.0", "estado": "completo" } ],
  "excluidas": [ { "historia": "LEA-220", "motivo": "SPIKE" } ]
}
```
Con `?versiones=todas`, cada documento incluye además `versiones` (lista completa de la sección 3.1). La exportación **nunca** contiene claves, tokens ni valores de variables de entorno.

### 3.4 Plantillas IRIS 2 (formato que validan las reglas)

Las etiquetas de cada línea son fijas. El orden de las líneas en la tarjeta es libre, salvo que la línea `ID:` va primero.

**Tarjeta de Intención (N1 y N2, ≤15 líneas)**
```
ID: LEA-214 · Nivel: N2 · Disparadores: R1, R2, R3, R4
Para quién y por qué: <usuario y problema, 1 línea>
Resultado esperado: <qué debe ser verdad al terminar>
Debe seguir igual: <comportamiento que no se puede romper>
Fuera de alcance: <1 línea>
Criterios:
  - CA1 Dado … cuando … entonces …   (o EARS: CUANDO …, EL SISTEMA DEBE …)
  - CA2 …
Dudas abiertas: <o "ninguna">
Aprobado por: <nombre o vacío>
```
En N1, la línea queda `ID: LEA-123 · Nivel: N1 · Disparadores: ninguno`.

**Nota N0 (exactamente 4 líneas)**
```
N0 · LEA-219
Motivo N0: errata | docs | parche de dependencia | refactor
Por qué no cambia el comportamiento: <1 línea>
Test que ya lo cubre: <nombre del test>
```

**Spec Delta (N2, una página: ≤60 líneas y ≤600 palabras)**
```
# Spec Delta LEA-214 v1
Requisito o norma: <REQ-… · DORA RD 2024/1774 art. 17 · …>
Riesgo y control: <peligro → control → test que lo verifica>
Contratos y datos: <API, esquema, campos personales> antes → después
Decisión técnica: <2 líneas o «ADR-021»>
Requisitos (EARS):
  E1 CUANDO <evento>, EL SISTEMA DEBE <respuesta>.
  E2 …
Vuelta atrás: <cómo revertir>
Segundo revisor: <nombre distinto del autor>
```

**Patrones EARS admitidos** (palabras clave en MAYÚSCULAS, la coma es opcional). Un requisito puede ocupar varias líneas: las líneas con sangría que siguen y no empiezan por `E<n>` se unen a él.

| Tipo | Patrón |
|---|---|
| Ubicuo | `EL SISTEMA (NO )?DEBE <respuesta>` |
| Evento | `CUANDO <disparador>, EL SISTEMA (NO )?DEBE <respuesta>` |
| Estado | `MIENTRAS <estado>, EL SISTEMA (NO )?DEBE <respuesta>` |
| No deseado | `SI <condición>, ENTONCES EL SISTEMA (NO )?DEBE <respuesta>` |
| Opcional | `DONDE <característica>, EL SISTEMA (NO )?DEBE <respuesta>` |
| Complejo | `MIENTRAS <estado>, CUANDO <disparador>, EL SISTEMA (NO )?DEBE <respuesta>` |

Reglas de validación de EARS:
- Cada requisito contiene exactamente una vez `EL SISTEMA DEBE` o `EL SISTEMA NO DEBE`, seguido de texto que no esté vacío.
- Lo que va delante es vacío o sigue uno de los patrones de la tabla.
- Los textos `<…>` tienen al menos una palabra.

**Instrucciones del agente (≤199 líneas, neutras)**: la plantilla inicial es la de IRIS 2 rellenada con el proyecto, sin nombrar ningún modelo ni agente:
```
# Proyecto <nombre> — instrucciones para el agente de código (máx. 199 líneas)
## Contexto
- Perfil normativo: <perfilNormativo o «ninguno declarado»>
## Invariantes (no negociables)
- INV-1 Nunca datos personales reales en logs, fixtures ni prompts.
## Flujo IRIS 2
- Antes de editar, lee iris/<HIST>.md (documento IRIS 2). Si no existe, para y pídelo.
- N1/N2: modo plan y espera aprobación. N2: no edites sin specs/<HIST>.md aprobada.
- Rutas protegidas: <rutasProtegidas>.
- Cada criterio CAn/En necesita un test con el ID en el nombre (tests/aceptacion/).
- Incluye el ID de la historia en cada mensaje de commit.
- Nunca marques una verificación como superada si el comando no pasó.
## Comandos
- Tests: <a completar>
```

**Registro de evidencia (generado, nunca por IA)**
```
Historia: LEA-214 (N2) · Spec Delta: specs/LEA-214.md v1
Criterios → tests: CA1 → test_lea214_ca1_… ✅ · CA2 → … ❌ · E3 → … ⏳
Invariantes tocados: INV-2, INV-3
Datos personales: sí → revisión RGPD
Agente: Codex · Autor: luis · Revisor humano (≠ autor): marta
Commit: 9f3c2a1 · PR: #482 · CI: run-1187 · Release: v2.7.0
```
Los símbolos significan: ✅ resultado `ok`, ❌ `fallo`, ⏳ sin resultado. Si no hay invariantes, la línea dice `ninguno`; si no hay datos personales, `Datos personales: no`. En N0, la primera línea es `Historia: LEA-219 (N0) · Nota N0` y los criterios quedan `N0 → <test existente> ✅`. Los campos vacíos se escriben `—`.

---

## 4. Funcionalidades y criterios de aceptación

Formato: EARS en español. Cada CA tiene exactamente un test con el mismo número (sección 7). En total hay **80 CA** (70 de la v1, algunos ajustados, y 10 nuevos en la v2: CA-71 a CA-80).

### 4.1 Arranque, sesión y límites (CA-01 a CA-06)

- **CA-01** SI `IRIS_TOKEN` no está definida o tiene menos de 32 caracteres, ENTONCES EL SISTEMA DEBE negarse a arrancar, con código de salida 1 y un mensaje en stderr que no incluya el valor de la variable.
- **CA-02** CUANDO llegue una petición a `/api/*` sin una cookie de sesión válida ni una cabecera `Authorization: Bearer <IRIS_TOKEN>` correcta, EL SISTEMA DEBE responder 401 con el código `NO_AUTENTICADO`. Las excepciones son `GET /api/salud` y `POST /api/sesion`. La comparación del token usa `crypto.timingSafeEqual`.
- **CA-03** CUANDO `POST /api/sesion` reciba `{ "token": <correcto> }`, EL SISTEMA DEBE:
  - responder 204;
  - poner una cookie `iris_sesion` con 32 bytes aleatorios en base64url, `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age=43200`, y `Secure` si `IRIS_COOKIE_SECURE=1`;
  - guardar la sesión solo en memoria, con caducidad a las 12 h.

  Con un token incorrecto, EL SISTEMA DEBE responder 401 sin cookie. `DELETE /api/sesion` cierra la sesión.
- **CA-04** SI una petición POST, PUT, PATCH o DELETE autenticada **por cookie** trae una cabecera `Origin` ausente o distinta de `IRIS_ORIGEN`, ENTONCES EL SISTEMA DEBE responder 403 con `ORIGEN_NO_PERMITIDO`. Las peticiones con Bearer quedan exentas.
- **CA-05** EL SISTEMA DEBE enviar en todas las respuestas las cabeceras de la sección 6.2 y escuchar por defecto solo en `127.0.0.1:8787`.
- **CA-06** EL SISTEMA DEBE aplicar estos límites:
  - SI el cuerpo supera 256 KB, ENTONCES responder 413 `DEMASIADO_GRANDE`.
  - SI un endpoint JSON recibe otro `Content-Type`, ENTONCES responder 415 `TIPO_NO_SOPORTADO`.
  - SI el JSON no es válido, ENTONCES responder 400 `JSON_INVALIDO`.
  - SI una IP hace más de 10 intentos fallidos de `POST /api/sesion` en 60 s, ENTONCES responder 429 `DEMASIADOS_INTENTOS`.

### 4.2 Proyectos e historias (CA-07 a CA-11)

- **CA-07** CUANDO `POST /api/proyectos` reciba datos válidos, EL SISTEMA DEBE crear el proyecto (201) con unas instrucciones del agente iniciales generadas desde la plantilla 3.4 como versión 1 y origen `plantilla`. SI el `id` ya existe, ENTONCES EL SISTEMA DEBE responder 409 `YA_EXISTE`.
- **CA-08** SI algún campo de proyecto o de historia incumple las reglas de 3.1, ENTONCES EL SISTEMA DEBE responder 400 `VALIDACION`, con `detalles: [{campo, mensaje}]` para **cada** campo erróneo, sin guardar nada.
- **CA-09** CUANDO se cree una historia sin `id`, EL SISTEMA DEBE asignarle `<PREFIJO>-<n>`, con `n` = el mayor número existente + 1 (o 1 si no hay ninguna). CUANDO se cree con `id` explícito, EL SISTEMA DEBE exigir el formato `^<PREFIJO>-\d{1,6}$` y que no exista (si existe, 409).
- **CA-10** CUANDO se cree una historia, EL SISTEMA DEBE guardar `titulo`, `intencion` y `autor`, con `clasificacion: null` y todos los documentos a `null`. `PATCH` permite cambiar `titulo`, `intencion` y `autor`.
- **CA-11** EL SISTEMA DEBE conservar todos los datos tras reiniciar con el mismo `IRIS_DATA`. Escribe cada archivo de forma atómica (temporal + `rename`) y serializa las escrituras de un mismo proyecto con un mutex en memoria.

### 4.3 Clasificador R1-R6 → N0/N1/N2/SPIKE (CA-12 a CA-17)

El clasificador es una función pura `clasificar(entrada)` de `src/core/clasificador.mjs`. **No usa IA.** Está disponible en `POST /api/clasificar` (no guarda nada) y en `PUT /api/proyectos/:p/historias/:h/clasificacion` (guarda).

**Entrada** (todos los campos son obligatorios; no hay valores por defecto implícitos):

| Campo | Tipo | Pregunta |
|---|---|---|
| `r1` | bool | ¿Toca datos personales, de salud o financieros, o crea un tratamiento nuevo? |
| `r2` | bool | ¿Cambia lógica crítica (importes, cálculos clínicos, autenticación, permisos, audit log)? |
| `r3` | bool | ¿Implementa un requisito regulatorio o contractual, o un control de riesgo con ID? |
| `r4` | bool | ¿Cambia un contrato con otros (API, esquema de BD, integración, dependencia entre módulos que no cubren los tests)? |
| `r5` | bool | ¿Es irreversible o difícil de revertir (migración, borrado, envío a terceros)? |
| `r6` | `"no"`, `"A"`, `"B"` o `"C"` | Clase IEC 62304 del software afectado |
| `motivoN0` | `null`, `"errata"`, `"docs"`, `"parche-dependencia"` o `"refactor"` | ¿Está en la lista cerrada de N0? |
| `testExistente` | texto de 0 a 200 caracteres | Test que ya cubre el comportamiento |
| `tocaRutaProtegida` | bool | ¿Toca alguna de las `rutasProtegidas` del proyecto? |
| `queClaro` | bool | ¿Está claro QUÉ se quiere? |
| `comoClaro` | bool | ¿Está claro CÓMO hacerlo? |
| `timeboxHoras` | entero de 1 a 16, opcional (por defecto 4) | Solo se usa en SPIKE |

**Tabla de reglas** (se evalúan en orden y gana la primera que se cumple):

| Regla | Condición | Nivel | Documentos requeridos | planMode | ejemplos | segundoRevisor |
|---|---|---|---|---|---|---|
| REGLA-1 | `r1 ∨ r2 ∨ r3 ∨ r4 ∨ r5 ∨ r6 ∈ {B, C}` | **N2** | tarjeta, spec-delta, tests-aceptacion, evidencia | sí | `¬comoClaro` | sí |
| REGLA-2 | `motivoN0 ≠ null ∧ trim(testExistente) ≠ "" ∧ ¬tocaRutaProtegida` | **N0** | nota-n0, evidencia | no | no | no |
| REGLA-3 | `¬queClaro` | **SPIKE** | ninguno; hay que reclasificar después | no | no | no |
| REGLA-4 | en cualquier otro caso | **N1** | tarjeta, tests-aceptacion, evidencia | sí | `¬comoClaro` | no |

**Salida:** `{ nivel, regla, disparadores: ["R1",…] (en orden; R6 aparece solo con B o C), documentosRequeridos, planMode, ejemplos, segundoRevisor, timeboxHoras (solo en SPIKE; en el resto null), explicacion }`. `explicacion` es una frase en español que nombra la regla y los disparadores.

- **CA-12** SI se cumple cualquiera de R1-R5, o R6 vale B o C, ENTONCES EL SISTEMA DEBE devolver N2 con REGLA-1, los disparadores en orden y los campos de la fila REGLA-1. Esto incluye la clase C, aunque el resto de las respuestas lleve a N0.
- **CA-13** SI no hay ningún disparador y se cumple la condición de REGLA-2, ENTONCES EL SISTEMA DEBE devolver N0 con REGLA-2.
- **CA-14** SI no hay disparadores, no se cumple REGLA-2 y `queClaro` es falso, ENTONCES EL SISTEMA DEBE devolver SPIKE con REGLA-3 y `timeboxHoras`. MIENTRAS una historia esté en SPIKE, EL SISTEMA DEBE rechazar con 409 `PUERTA_CERRADA` la aprobación de la tarjeta, la derivación de tests y el lanzamiento de agentes.
- **CA-15** En cualquier otro caso, EL SISTEMA DEBE devolver N1 con REGLA-4, `planMode: true` y `ejemplos = ¬comoClaro`.
- **CA-16** SI la entrada no cumple el esquema (falta un campo, sobra un campo, un tipo es incorrecto o un valor está fuera del enumerado), ENTONCES EL SISTEMA DEBE responder 400 `VALIDACION` sin clasificar. Para la misma entrada, EL SISTEMA DEBE devolver siempre la misma salida sin llamar a ningún proveedor.
- **CA-17** CUANDO se guarde una clasificación, EL SISTEMA DEBE:
  - guardarla en `clasificacion` con fecha;
  - añadir la anterior, si la había, a `historialClasificacion`;
  - si el nivel cambia, invalidar `planAprobado` (ponerlo a `null`).

### 4.4 Tarjeta de Intención (CA-18 a CA-21)

Validador: `validarTarjeta(texto, contexto)` en `src/core/validadores.mjs`. El contexto es `{historiaId, nivel, disparadores, ejemplos}`. Antes de validar se normalizan los finales de línea (CRLF pasa a LF) y se quitan las líneas en blanco del final.

- **CA-18** SI la tarjeta tiene más de 15 líneas (las líneas en blanco intermedias cuentan), ENTONCES EL SISTEMA DEBE devolver el error `TARJETA_LARGA`, con el número de líneas y el máximo.
- **CA-19** SI falta alguna etiqueta obligatoria (`ID:`, `Para quién y por qué:`, `Resultado esperado:`, `Debe seguir igual:`, `Fuera de alcance:`, `Criterios:`, `Dudas abiertas:`, `Aprobado por:`) o alguno de los cinco primeros campos de texto está vacío, ENTONCES EL SISTEMA DEBE devolver un error `CAMPO_FALTA` por cada campo, con el nombre del campo. Además:
  - SI la línea `ID:` no tiene el ID de la historia, ENTONCES error `ID_NO_COINCIDE`.
  - SI el nivel no coincide con la clasificación, ENTONCES error `NIVEL_NO_COINCIDE`.
  - SI la lista de disparadores no coincide (`ninguno` en N1), ENTONCES error `DISPARADORES_NO_COINCIDEN`.
- **CA-20** EL SISTEMA DEBE exigir entre 2 y 5 criterios con la forma `- CA<n> <texto>`, numerados de 1 en 1 desde CA1 y sin repetir. Las líneas con sangría que siguen y no empiezan por `-` se unen al criterio anterior. Cada incumplimiento da un error: `CRITERIOS_NUMERO`, `CRITERIO_DUPLICADO` o `CRITERIOS_NO_CONSECUTIVOS`.
- **CA-21** SI un criterio no contiene (sin distinguir mayúsculas) «cuando» y «entonces», ni el patrón EARS `EL SISTEMA (NO )?DEBE`, ENTONCES EL SISTEMA DEBE devolver `CRITERIO_NO_VERIFICABLE` con su ID. SI la clasificación tiene `ejemplos: true` y hay menos de 2 criterios en formato Dado/Cuando/Entonces, ENTONCES EL SISTEMA DEBE devolver `FALTAN_EJEMPLOS`.

### 4.5 Otras plantillas: Nota N0, Spec Delta EARS e instrucciones del agente (CA-22 a CA-26)

- **CA-22** EL SISTEMA DEBE validar que la Nota N0 tiene exactamente las 4 líneas de la plantilla 3.4 y que:
  - la primera es `N0 · <HIST>`;
  - el motivo pertenece a la lista cerrada;
  - los otros dos campos no están vacíos.

  Si no, devuelve `NOTA_N0_FORMATO` con la línea afectada. SI el test de la nota no coincide con `testExistente` de la clasificación, ENTONCES devuelve el aviso `TEST_DISTINTO_CLASIFICACION`.
- **CA-23** EL SISTEMA DEBE validar que la Spec Delta tiene:
  - la cabecera `# Spec Delta <HIST> v<n>`;
  - los 7 campos obligatorios de la plantilla, no vacíos (si no, `CAMPO_FALTA`);
  - como máximo 60 líneas y 600 palabras (palabras = tramos separados por espacios en blanco). Si no, `SPEC_LARGA`, con el recuento.
- **CA-24** EL SISTEMA DEBE exigir al menos un requisito `E<n>`, numerados de 1 en 1 y sin repetir. CUANDO un requisito no cumpla los patrones EARS de 3.4, EL SISTEMA DEBE devolver `EARS_INVALIDO` con su ID, la línea y el patrón más cercano. Las palabras clave en minúsculas no son válidas.
- **CA-25** SI el valor de `Segundo revisor:` coincide con el autor de la historia (con la normalización de 4.6), ENTONCES EL SISTEMA DEBE devolver `SEGUNDO_REVISOR_ES_AUTOR`.
- **CA-26** EL SISTEMA DEBE validar que las instrucciones del agente:
  - tienen 199 líneas o menos (si no, `INSTRUCCIONES_LARGAS`, con el recuento);
  - tiene un encabezado `## Invariantes` con al menos una línea `- INV-<n> <texto>` (si no, `SIN_INVARIANTES`);
  - no repite IDs de invariante (si los repite, `INVARIANTE_DUPLICADO`).

### 4.6 Validación general y aprobación: aprobador ≠ autor (CA-27 a CA-29)

**Normalización de nombres** (`src/core/normalizar.mjs`): quitar espacios de los extremos, quitar `@` iniciales, convertir a minúsculas, aplicar NFD y quitar las tildes, y reducir los espacios repetidos a uno.

- **CA-27** CUANDO `POST …/validar` reciba `{tipo, contenido}`, EL SISTEMA DEBE devolver `{ valido, errores: [{codigo, mensaje, linea?}], avisos: [...] }` con el validador del tipo y el contexto de la historia, **sin guardar nada**. La interfaz usa exactamente los mismos módulos de `src/core/`.
- **CA-28** CUANDO `POST …/aprobar` reciba `{aprobador}`, EL SISTEMA DEBE aprobar la versión actual solo si:
  - es válida (si no, 422 `DOCUMENTO_INVALIDO` con los errores);
  - el aprobador normalizado es distinto del autor de la historia (en las instrucciones, del autor de la última versión) (si no, 422 `APROBADOR_ES_AUTOR`);
  - el tipo es aprobable: tarjeta, spec-delta, catalogo, instrucciones o nota-n0 (si no, 400).

  Al aprobar, guarda `aprobacion: {por, fecha, version}` y pasa el documento a `aprobado`.
- **CA-29** CUANDO se guarde una versión nueva de un documento aprobado, EL SISTEMA DEBE volver a `borrador` y quitar la aprobación. Si es la tarjeta o la Spec Delta, invalida también `planAprobado`. La aprobación anterior queda en el historial de versiones, porque `aprobacion.version` apunta a una versión que sigue existiendo.

### 4.7 Edición y versionado (CA-30 a CA-33)

- **CA-30** CUANDO `PUT …/documentos/:tipo` reciba `{contenido, autor}`, EL SISTEMA DEBE crear la versión `n+1` con origen `manual`, su `sha256` y su fecha, y devolver 200 con el documento y su validación. Guarda aunque el documento no sea válido, porque es un borrador. SI el contenido es idéntico al de la versión actual, ENTONCES no crea versión y devuelve 200 con `sinCambios: true`. SI el contenido supera 64 KB, ENTONCES responde 413.
- **CA-31** EL SISTEMA DEBE listar las versiones en `GET …/versiones` (de la más nueva a la más antigua y sin contenido) y devolver una versión completa en `GET …/versiones/:n`. Si la versión no existe, responde 404.
- **CA-32** CUANDO `POST …/versiones/:n/restaurar`, EL SISTEMA DEBE crear una versión nueva con el contenido de `n` y origen `restaurado:<n>`. Ninguna versión anterior se modifica ni se borra.
- **CA-33** CUANDO `GET …/diff?de=a&a=b`, EL SISTEMA DEBE devolver el diff por líneas entre dos versiones, en el formato de CA-37.

### 4.8 IA: generar y mejorar con diff antes de aceptar (CA-34 a CA-40)

Tipos que la IA puede generar: `tarjeta`, `nota-n0`, `spec-delta`, `catalogo`, `instrucciones` y `tests-aceptacion`. La evidencia y la matriz **no se generan con IA** (principio IRIS 2: «evidencia generada, nunca redactada»).

- **CA-34** CUANDO `POST …/documentos/:tipo/generar` reciba `{proveedorId, instrucciones?}` (las instrucciones, de 0 a 2000 caracteres), EL SISTEMA DEBE construir el prompt con:
  - la plantilla del tipo (3.4);
  - la intención y el título de la historia;
  - la clasificación;
  - el perfil normativo;
  - los invariantes de las instrucciones del agente;
  - los documentos actuales de la historia;
  - la instrucción de responder solo con el documento, en español.

  Después llama al proveedor y devuelve 201 con una **propuesta** `{id, versionBase, contenidoPropuesto, diff, validacion, proveedor, modelo}`. **No crea ninguna versión.**
- **CA-35** CUANDO `POST …/documentos/:tipo/mejorar` reciba `{proveedorId, instrucciones}` (las instrucciones, de 1 a 2000 caracteres), EL SISTEMA DEBE pedir al modelo una versión mejorada del contenido actual que respete la plantilla y los límites, y devolver una propuesta igual que en CA-34. SI el documento no tiene ninguna versión, ENTONCES responde 409 `SIN_CONTENIDO`.
- **CA-36** CUANDO `POST /api/propuestas/:id/aceptar` reciba `{autor}`, EL SISTEMA DEBE crear una versión con origen `ia-generar` o `ia-mejorar`, con proveedor y modelo, solo si la versión actual sigue siendo `versionBase` (si no, 409 `PROPUESTA_OBSOLETA`). `POST …/rechazar` la marca como rechazada. Una propuesta aceptada o rechazada no se puede volver a usar (409 `PROPUESTA_CERRADA`).
- **CA-37** EL SISTEMA DEBE calcular el diff por líneas con LCS de forma determinista, como `[{op: "=" | "+" | "-", texto}]`. Al aplicar el diff sobre el texto base se obtiene exactamente el texto propuesto. Antes de comparar, normaliza CRLF a LF.
- **CA-38** CUANDO el modelo responda, EL SISTEMA DEBE quitar una única valla de código que envuelva toda la respuesta (```` ``` ````). SI la respuesta queda vacía o supera 64 KB, ENTONCES responde 502 `RESPUESTA_IA_INVALIDA`.
- **CA-39** SI el proveedor falla (HTTP no 2xx, red o JSON inesperado), ENTONCES EL SISTEMA DEBE responder 502 `PROVEEDOR_ERROR` con un mensaje en el que **se haya sustituido por `***` cualquier aparición del valor de la clave**. SI pasa el tiempo de `timeoutMs` del proveedor (o, si no lo tiene, `IRIS_IA_TIMEOUT_MS`), ENTONCES aborta con `AbortController` y responde 504 `PROVEEDOR_TIMEOUT`.
- **CA-40** SI se pide `generar` o `mejorar` para `evidencia`, ENTONCES EL SISTEMA DEBE responder 400 `TIPO_NO_GENERABLE_IA`.

### 4.9 Tests de aceptación, evidencia y matriz de trazabilidad (CA-41 a CA-50)

- **CA-41** CUANDO `POST …/documentos/tests-aceptacion/derivar` reciba `{autor}`, EL SISTEMA DEBE generar sin IA, con `src/core/tests-aceptacion.mjs`, un archivo `node:test` que:
  - importa `node:test` y `node:assert/strict`;
  - tiene un `test('<nombre>', () => { assert.fail('PENDIENTE <HIST>.<CID>') })` por cada criterio de la tarjeta (CA) y de la Spec Delta (E), en ese orden;
  - lleva encima de cada test un comentario con el texto completo del criterio.

  El resultado se guarda como versión nueva con origen `derivado`. Los nombres siguen la regla de 3.2.
- **CA-42** EL SISTEMA DEBE validar el documento de tests (también si lo ha generado o editado la IA o Pablo). Para cada criterio, debe haber exactamente un `test('test_<hist>_<cid>_…'`.
  - Si falta, error `TEST_FALTA:<cid>`.
  - Si está duplicado, error `TEST_DUPLICADO:<cid>`.
  - Si un test menciona un criterio que no existe, aviso `TEST_HUERFANO`.
- **CA-43** SI la historia es N0, SPIKE o está sin clasificar, ENTONCES EL SISTEMA DEBE responder 409 `PUERTA_CERRADA` a `derivar`. En N0, el test es el `testExistente`.
- **CA-44** CUANDO `POST …/historias/:h/evidencia` reciba `{commit, pr, autor, aprobador, ciRun?, release?, agente?, datosPersonales, invariantes?, resultados?}`, EL SISTEMA DEBE validar los formatos de 3.2, añadir el registro a `evidencias` y generar el documento `evidencia` con la plantilla 3.4, como versión nueva con origen `evidencia`. `agente` vale por defecto el del último trabajo `ok` de la historia (`Claude Code` o `Codex`) y, si no hay, `agente de código`. Es el endpoint que llaman CI u otro agente.
- **CA-45** SI el aprobador normalizado coincide con el autor, ENTONCES EL SISTEMA DEBE responder 422 `APROBADOR_ES_AUTOR`. SI algún `INV-n` no existe en las instrucciones actuales, ENTONCES responde 422 `INVARIANTE_DESCONOCIDO`. SI algún nombre de `resultados` no es un test de la historia, ENTONCES responde 422 `TEST_DESCONOCIDO`. En todos esos casos no guarda nada.
- **CA-46** EL SISTEMA DEBE escribir en el registro de evidencia cada criterio con su test y el símbolo ✅, ❌ o ⏳ según el último resultado conocido de ese test en cualquier evidencia de la historia.
- **CA-47** CUANDO `GET /api/proyectos/:p/matriz.json` o `matriz.csv`, EL SISTEMA DEBE generar la matriz con las columnas `historia,criterio,test,commit,pr,aprobador,ci_run,release,estado`:
  - una fila por criterio en las historias N1 y N2;
  - una fila `N0` en cada historia N0.

  Cada fila toma los datos de la última evidencia de la historia. `estado` es `completo` si todos los campos están llenos y el último resultado del test es `ok`; si no, es `pendiente`. Las filas se ordenan por número de historia y luego por criterio (CA antes que E, en orden numérico).
- **CA-48** EL SISTEMA DEBE servir el CSV en UTF-8 según RFC 4180, con cabecera. Para evitar la inyección de fórmulas, cada celda que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro se prefija con `'`.
- **CA-49** EL SISTEMA DEBE dejar fuera de la matriz las historias SPIKE o sin clasificar y listarlas en `excluidas` en la versión JSON.
- **CA-50** EL SISTEMA DEBE calcular la matriz solo a partir de los datos guardados (función pura `construirMatriz` en `src/core/matriz.mjs`). No hay ningún endpoint para editarla: `PUT`, `POST` o `PATCH` sobre la matriz responden 405.

### 4.10 Proveedores de IA (CA-51 a CA-56)

**Preajustes** que ofrece la interfaz (Pablo los puede editar):

| Preajuste | tipo | baseUrl | apiKeyEnv |
|---|---|---|---|
| OpenAI o compatible | openai-compatible | `https://api.openai.com/v1` | `OPENAI_API_KEY` |
| Anthropic | anthropic | `https://api.anthropic.com` | `ANTHROPIC_API_KEY` |
| Google Gemini | gemini | `https://generativelanguage.googleapis.com` | `GEMINI_API_KEY` |
| Ollama local | ollama | `http://127.0.0.1:11434` | ninguna |
| DGX Spark (vLLM por Tailscale) | openai-compatible | `http://<nombre-tailscale>:<puerto>/v1` (lo escribe Pablo) | `SPARK_VLLM_KEY` |
| Simulado (sin IA) | simulado | — | ninguna |

- **CA-51** CUANDO se cree o edite un proveedor (`POST /api/proveedores` o `PATCH /api/proveedores/:id`), EL SISTEMA DEBE validar `id` (slug), `nombre`, `tipo`, `modelo` (de 1 a 100 caracteres), `apiKeyEnv` (`^[A-Z][A-Z0-9_]{1,63}$` o null) y `baseUrl`. `baseUrl` debe ser `http` o `https`, sin usuario ni contraseña en la URL, y `https` obligatorio para anthropic y gemini. SI el cuerpo trae algún campo de clave (`apiKey`, `key`, `token`, `secret` o `password`), ENTONCES EL SISTEMA DEBE responder 400 `CLAVE_NO_PERMITIDA` sin guardar nada.
- **CA-52** CUANDO se listen los proveedores, EL SISTEMA DEBE devolver para cada uno `clavePresente: boolean` y **nunca** el valor ni un fragmento de la clave. Ninguna respuesta HTTP, archivo de `IRIS_DATA`, exportación ni log contiene el valor de una variable `apiKeyEnv`.
- **CA-53** EL SISTEMA DEBE construir las peticiones de cada adaptador así:
  - **openai-compatible:** `POST {baseUrl}/chat/completions`, con `Authorization: Bearer` (solo si hay clave) y cuerpo `{model, messages:[{role:"system"},{role:"user"}], max_tokens, temperature: 0.2}`. Lee `choices[0].message.content`.
  - **anthropic:** `POST {baseUrl}/v1/messages`, con `x-api-key`, `anthropic-version: 2023-06-01` y cuerpo `{model, system, messages:[{role:"user"}], max_tokens}`. Lee la concatenación de `content[].text`.
  - **gemini:** `POST {baseUrl}/v1beta/models/{modelo}:generateContent`, con `x-goog-api-key` y cuerpo `{systemInstruction:{parts:[{text}]}, contents:[{role:"user", parts:[{text}]}]}`. Lee `candidates[0].content.parts[].text`.
  - **ollama:** `POST {baseUrl}/api/chat`, con cuerpo `{model, messages, stream:false}`. Lee `message.content`.
- **CA-54** CUANDO `POST /api/proveedores/:id/probar`, EL SISTEMA DEBE mandar el prompt «Responde solo: OK» con `max_tokens` 16 y devolver 200 con uno de estos resultados:
  - `{ok:true, latenciaMs, modelo, muestra (≤100 caracteres)}`;
  - `{ok:false, codigo, mensaje}`, con `codigo` = `CLAVE_AUSENTE`, `NO_AUTORIZADO` (401 o 403), `TIMEOUT`, `SIN_CONEXION` o `RESPUESTA_INVALIDA`.

  `CLAVE_AUSENTE` se detecta **sin llamar a la red** cuando `apiKeyEnv` está definida y la variable no existe o está vacía.
- **CA-55** EL SISTEMA DEBE incluir el proveedor `simulado`, determinista y sin red:
  - En `generar`, devuelve un documento **válido** del tipo pedido, rellenado con los datos de la historia (ID, nivel, disparadores, dos criterios Dado/Cuando/Entonces y, en la Spec Delta, un requisito EARS por cada criterio).
  - En `mejorar`, devuelve el contenido actual con la línea `Dudas abiertas:` (o la última línea) cambiada de forma determinista.
  - Con `simular`, fuerza un resultado: `error` (502), `timeout` (504) o `vacio` (502).
- **CA-56** EL SISTEMA DEBE permitir borrar un proveedor (`DELETE`, 204). Las propuestas y versiones que lo citan conservan su `id` y su modelo. SI se pide generar con un proveedor que no existe, ENTONCES responde 404 `PROVEEDOR_NO_EXISTE`.

### 4.11 Exportaciones: JSON, Markdown a GitHub, API y agentes de código (CA-57 a CA-66)

**Estructura de archivos en el repo** (`construirArchivos()` en `src/core/exportacion.mjs`, pura). Cada `.md` de documento suelto empieza con `<!-- iris2 proyecto=<p> historia=<h|-> tipo=<t> version=<n> estado=<e> sha256=<hash> -->`. Excepciones: `CLAUDE.md` y `AGENTS.md` (sin cabecera, CA-76), `iris/<HIST>.md` (lleva sus metadatos en la segunda línea, CA-73) e `iris/<HIST>-arranque.md` (solo el prompt, CA-77).

| Documento | Ruta |
|---|---|
| Instrucciones del agente | `CLAUDE.md` y `AGENTS.md` (idénticos byte a byte, CA-76) |
| Documento IRIS 2 de la historia | `iris/<HIST>.md` (CA-73) |
| Prompt de arranque | `iris/<HIST>-arranque.md` (CA-77) |
| Catálogo de criterios | `catalogo/<HIST>.md` |
| Tarjeta | `intencion/<HIST>.md` |
| Nota N0 | `intencion/<HIST>-n0.md` |
| Spec Delta | `specs/<HIST>.md` |
| Tests de aceptación | `tests/aceptacion/<hist>.test.mjs` (sin comentario de cabecera iris2; lo lleva como comentario `//`) |
| Evidencia | `evidencia/<HIST>.md` |
| Matriz | `trazabilidad/matriz.csv` |
| Exportación JSON | `iris/export.json` |

- **CA-57** CUANDO `GET /api/proyectos/:p/export.json`, EL SISTEMA DEBE devolver un documento conforme al esquema 3.3, con `esquema: "iris2-export/1"`. Con `?versiones=todas`, incluye todas las versiones. La exportación no contiene claves, tokens ni valores de entorno.
- **CA-58** EL SISTEMA DEBE generar con `construirArchivos(proyecto, historias)` exactamente las rutas de la tabla, solo para los documentos que existen, y el mismo resultado para los mismos datos (en orden de rutas, sin fechas, salvo dentro de `export.json`).
- **CA-59** CUANDO `POST /api/proyectos/:p/exportar/github` reciba `{historias?: [ids], dryRun: true}`, EL SISTEMA DEBE devolver 200 `{rama, comandos: [[ejecutable, ...args]], archivos: [rutas]}` **sin ejecutar ningún proceso ni escribir ningún archivo**.
- **CA-60** CUANDO `dryRun` sea falso y el proyecto tenga `repo`, EL SISTEMA DEBE trabajar en el clon propio `IRIS_DATA/repos/<p>` y ejecutar en orden:
  1. `git clone -- <url> <dir>`, solo si el clon no existe;
  2. `git -C <dir> fetch origin`;
  3. `git -C <dir> switch -C iris/export-<AAAAMMDD-HHmmss> origin/<ramaBase>`;
  4. escribir los archivos;
  5. `git -C <dir> add -- <rutas>`;
  6. `git -C <dir> commit -m "<IDs separados por coma>: exporta documentos IRIS 2"`;
  7. `git -C <dir> push -u origin iris/export-<…>`.

  Devuelve `{rama, commit, urlComparar}`. SI el proyecto no tiene `repo`, ENTONCES responde 409 `SIN_REPO`. SI un paso falla, ENTONCES responde 502 `GIT_ERROR` con el paso y los últimos 2 KB de stderr.
- **CA-61** EL SISTEMA DEBE ejecutar `git`, `claude` y `codex` solo mediante `spawn(ejecutable, args, {shell: false})`, con un entorno sin `IRIS_TOKEN` y sin ninguna variable `apiKeyEnv` de proveedores. Los tiempos máximos son 120 s por paso de git e `IRIS_AGENTE_TIMEOUT_MS` para los agentes. SI una URL de repo o una rama no cumplen 3.1 (incluidas las que empiezan por `-` o contienen `--upload-pack`), ENTONCES EL SISTEMA DEBE responder 400 antes de ejecutar nada.
- **CA-62** CUANDO `POST …/historias/:h/agente` reciba `{agente: "claude" | "codex", modo: "plan" | "implementar", dryRun: true}`, EL SISTEMA DEBE devolver `{agente, comando, args, cwd, prompt}`, donde `prompt` es el prompt de arranque de CA-77 (el mismo texto para los dos agentes) y `args` es exactamente:
  - **claude** (`IRIS_CLAUDE_CMD`): `["-p", "--permission-mode", "plan" | "acceptEdits", "--output-format", "json", "--", <prompt>]`;
  - **codex** (`IRIS_CODEX_CMD`): `["exec", "--sandbox", "read-only" | "workspace-write", "--cd", <cwd>, "--skip-git-repo-check", "--json", "--", <prompt>]`.

  En los dos casos el prompt es **un único elemento**, el último, detrás de `--`. `cwd` es el clon del proyecto (o `IRIS_DATA/trabajo/<p>`, inicializado con `git init`, si no hay repo). `plan` corresponde a `plan` / `read-only` e `implementar` a `acceptEdits` / `workspace-write`.
- **CA-63** SI no se cumple la puerta del nivel, ENTONCES EL SISTEMA DEBE responder 409 `PUERTA_CERRADA` con `faltan: [...]`, también en dry-run. Las puertas son:
  - En todos los niveles, las instrucciones del agente deben ser válidas.
  - **N0:** nota-n0 válida; solo admite `modo: "implementar"`.
  - **N1:** tarjeta aprobada.
  - **N2:** tarjeta aprobada y Spec Delta aprobada.
  - **N1/N2 en modo `implementar`:** además, `planAprobado` no nulo.
  - **SPIKE o sin clasificar:** siempre cerrada.
- **CA-64** CUANDO `dryRun` sea falso y la puerta esté abierta, EL SISTEMA DEBE:
  - escribir los archivos en `cwd` sin hacer commit ni push;
  - lanzar el proceso en segundo plano y responder 202 `{trabajoId}`.

  `GET /api/trabajos/:id` devuelve el estado y la salida (como máximo el último 1 MB). El trabajo guarda `agente`. SI ya hay un trabajo `en_curso` en el proyecto (de cualquier agente), ENTONCES responde 409 `TRABAJO_EN_CURSO`. SI se supera el tiempo máximo, ENTONCES mata el proceso (SIGTERM y, 5 s después, SIGKILL) y deja el trabajo en `timeout`.
- **CA-65** CUANDO `POST …/historias/:h/agente/plan/aprobar` reciba `{trabajoId, aprobador}`, EL SISTEMA DEBE registrar `planAprobado` solo si ese trabajo es de esa historia, tiene `modo: "plan"` (de cualquiera de los dos agentes) y está en estado `ok` (si no, 409). Guarda las versiones vigentes de la tarjeta y de la Spec Delta. En este paso sí se admite que el aprobador sea el autor: en IRIS 2, el plan lo aprueba el dev.
- **CA-66** CUANDO `GET /api/openapi.json`, EL SISTEMA DEBE devolver un documento OpenAPI 3.1 válido en JSON, con esquema de seguridad `bearerAuth`, que contenga **exactamente** las rutas y métodos de la tabla de la sección 5, con sus cuerpos y códigos de error. El README incluye un ejemplo `curl` por cada bloque.

### 4.12 Interfaz web (CA-67 a CA-70)

- **CA-67** EL SISTEMA DEBE servir en `/` una SPA en español (`<html lang="es">`) con estas vistas:
  - **Acceso** (token);
  - **Proyectos**;
  - **Proyecto**: instrucciones del agente, lista de historias con su nivel, matriz y exportar;
  - **Historia**: intención, formulario del clasificador R1-R6 con explicación, pestañas por documento requerido, editor, validación, versiones, generar y mejorar con IA, aprobar, tests, evidencia, documento IRIS 2 y lanzamiento de agente;
  - **Proveedores**, con prueba de conexión;
  - **Trabajos**.

  La navegación funciona con hash (`#/proyectos/…`).
- **CA-68** MIENTRAS se edita un documento, EL SISTEMA DEBE mostrar la validación en vivo (errores con número de línea, contador `x/15` en la tarjeta, `x/199` en las instrucciones y `x/600 palabras` en la Spec Delta). Importa los mismos módulos de `/core/*.mjs` que usa el servidor y anuncia los errores en una región `aria-live="polite"`.
- **CA-69** CUANDO llegue una propuesta de IA, EL SISTEMA DEBE mostrar un diálogo de diff accesible con:
  - las líneas añadidas marcadas con `+` y las quitadas con `−`, además del color;
  - la validación de la propuesta;
  - los botones «Aceptar» y «Rechazar».

  Nada se guarda hasta pulsar «Aceptar».
- **CA-70** EL SISTEMA DEBE pintar todo el contenido dinámico con `textContent` o `createElement`. En `public/` no hay `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` ni `new Function`. Todos los controles de formulario tienen `<label>` asociado y se puede usar todo con el teclado.


### 4.13 Documento IRIS 2 neutro, Notas, catálogo y dos agentes (CA-71 a CA-80) · nuevo en v2

**Orden de secciones del documento IRIS 2** (`construirDocumentoIris(proyecto, historia)` en `src/core/documento-iris.mjs`, pura y determinista, sin fechas). Sigue el orden de `/workspace/iris2-atc/iris2-atc-inicial.md` para que Pablo pueda comparar:

```
# Documento IRIS 2 — <HIST> · <título>
<línea de metadatos: Proyecto · Nivel · Regla · Disparadores · estado y versión de cada documento>
## 1. Intención                         ← texto libre de la historia (IDD), citado con «>»
## 2. Evaluación R1–R6                  ← tabla Disparador | ¿Sí? | (respuestas guardadas), resto de campos, nivel, regla, documentos requeridos, explicación
## 3. Tarjeta de Intención              ← bloque ``` con la tarjeta. En N0: «## 3. Nota N0». En SPIKE: «## 3. Spike» con timebox y la frase «Reclasificar al terminar»
## 4. Spec Delta y criterios de aceptación
### 4.1 Spec Delta                      ← bloque ``` o «No aplica (N1).» / «No aplica (N0).»
### 4.2 Catálogo de criterios           ← criterios del catálogo, o «Sin catálogo: los criterios son los de la tarjeta.»
### 4.3 Ejemplos                        ← subsección «### Ejemplos» del catálogo, o «—»
### 4.4 Orden de implementación         ← subsección «### Orden de implementación» del catálogo, o «—»
## 5. Invariantes                       ← lista de los IDs INV-n con su texto, y «Texto completo en Notas.»
## 6. Tests de aceptación: criterio → test   ← tabla Criterio | Test | Archivo (CA, luego C, luego E; en N0 el test existente)
## 7. Matriz de trazabilidad            ← filas de la matriz (CA-47) de esta historia, en tabla Markdown
## 8. Evidencia                         ← documento de evidencia, o «Pendiente.»
## Notas                                ← SIEMPRE la última sección (CA-74)
```

**Catálogo de criterios** (`catalogo`, opcional en N1 y N2, generable por IA). Sirve para un producto nuevo o una funcionalidad grande, donde los 2-5 criterios de la tarjeta no bastan (es el «catálogo» del documento ATC):
```
# Catálogo de criterios ATC-001
**Seguridad operativa y aviso**
- ATC-001.C01 CUANDO se cargue la app, EL SISTEMA DEBE mostrar un aviso …
- ATC-001.C02 …
### Ejemplos
1. Torre: «…» — Piloto: «…»
### Orden de implementación
1. …
```

- **CA-71** EL SISTEMA DEBE validar el catálogo (`validarCatalogo`):
  - la cabecera es `# Catálogo de criterios <HIST>`;
  - hay de 1 a 99 criterios `- <HIST>.C<nn> <texto>` (dos dígitos), numerados de 1 en 1 desde C01 y sin repetir; las líneas con sangría siguientes se unen al criterio;
  - cada criterio cumple EARS (3.4), si no `EARS_INVALIDO`;
  - las líneas `**Grupo**` son opcionales; después de los criterios solo se admiten las subsecciones `### Ejemplos` y `### Orden de implementación`, en ese orden y como máximo una vez cada una;
  - como máximo 400 líneas y 64 KB.

  Otros fallos dan `CATALOGO_FORMATO` con la línea. SI la historia es N0, SPIKE o está sin clasificar, ENTONCES aprobar el catálogo responde 409 `PUERTA_CERRADA`.
- **CA-72** CUANDO exista catálogo, EL SISTEMA DEBE incluir sus criterios en `derivar` (CA-41), en la validación de tests (CA-42), en la evidencia (CA-46), en la matriz (CA-47) y en `criterios` del export JSON, con origen `catalogo`, ID `<HIST>.C<nn>` y test `test_<hist>_c<nn>_<slug>`. El orden en todos ellos es CA, luego C, luego E.
- **CA-73** CUANDO se pida `GET …/historias/:h/iris.md` o se exporte la historia, EL SISTEMA DEBE generar el documento IRIS 2 con exactamente las secciones de la tabla anterior, en ese orden y con esos títulos, usando la versión actual de cada documento. El documento se exporta en `iris/<HIST>.md`. Para los mismos datos, el resultado es idéntico byte a byte.
- **CA-74** EL SISTEMA DEBE terminar el documento IRIS 2 con `## Notas`, que contiene una línea fija («Contenido del archivo de instrucciones del agente de código. La exportación lo copia tal cual a los archivos de instrucciones de cada agente.»), una línea en blanco y, a continuación, **exactamente** la versión actual de las instrucciones del agente (≤199 líneas, CA-26). No hay ninguna sección después de `## Notas`. SI las instrucciones no son válidas, ENTONCES el documento se genera igual pero la línea de metadatos dice `instrucciones: NO VÁLIDAS` y las puertas de CA-63 siguen cerradas.
  - **Aclaración v2.1 (CA-74, decisión de Forja, igual para A y B):** dentro de «## Notas» del documento IRIS 2, los títulos Markdown de las instrucciones se bajan un nivel (`##` → `###`, `###` → `####`, y así sucesivamente; las líneas dentro de bloques de código ``` no se tocan), de modo que «## Notas» es la **última sección de nivel 2** del documento. `CLAUDE.md` y `AGENTS.md` exportados conservan los títulos originales (`##`), byte a byte como en CA-76. T-CA-74 debe comprobar las dos cosas.
- **CA-75** EL SISTEMA DEBE generar el documento IRIS 2, las plantillas de 3.4 y el prompt de arranque sin ningún texto fijo específico de un modelo o agente. Con datos de prueba neutros, el resultado no contiene (sin distinguir mayúsculas) ninguno de estos términos: `claude`, `chatgpt`, `codex`, `openai`, `anthropic`, `gemini`, `qwen`, `ollama`, `gpt`, `agents.md`, `plan mode`. Los nombres de agente solo pueden aparecer como **datos** (por ejemplo, el campo `Agente:` de una evidencia), nunca en el texto fijo. El término neutro para el modo plan es «modo plan».
- **CA-76** CUANDO se exporte un proyecto (GitHub, CA-60) o se preparen los archivos de un trabajo de agente (CA-64), EL SISTEMA DEBE escribir en la raíz `CLAUDE.md` y `AGENTS.md` con un contenido **idéntico byte a byte**: la versión actual de las instrucciones del agente, sin cabecera `<!-- iris2 … -->` ni ningún otro añadido, y terminada en un único salto de línea. `construirArchivos` (CA-58) devuelve las dos rutas con la misma cadena.
- **CA-77** EL SISTEMA DEBE construir el prompt de arranque con `construirPromptArranque(proyecto, historia, modo)` (pura, en `src/core/documento-iris.mjs`), **sin parámetro de agente**: el texto es el mismo para Claude Code y Codex. Lo devuelve `GET …/arranque?modo=` y se exporta en `iris/<HIST>-arranque.md`. El texto, neutro (CA-75), incluye:
  - la historia, su nivel y la ruta `iris/<HIST>.md` («lee el documento IRIS 2 y el archivo de instrucciones del agente de la raíz del repositorio antes de nada»);
  - la intención como datos citados (6.5);
  - en `plan` (N1/N2): «trabaja en modo plan: propón un plan numerado que cite cada criterio (CA/C/E) y cada invariante (INV); no edites archivos»;
  - en `implementar`: «escribe primero un test por criterio en tests/aceptacion/, con el ID del criterio en el nombre, comprueba que fallan, implementa hasta que pasen, ejecuta todos los tests, incluye <HIST> en cada commit y no hagas push»;
  - en N0: «aplica solo el cambio de la Nota N0 y comprueba que <test existente> sigue pasando».

  SI se pide `plan` en una historia N0, ENTONCES responde 409 `PUERTA_CERRADA`.
- **CA-78** EL SISTEMA DEBE aceptar en `POST …/agente` solo `agente ∈ {"claude", "codex"}` (si no, 400 `VALIDACION`). El dry-run y el lanzamiento real de los dos agentes usan el mismo prompt (CA-77), los mismos archivos preparados (CA-76) y la misma puerta (CA-63); solo cambian el ejecutable y los `args` de CA-62.
- **CA-79** EL SISTEMA DEBE construir los argumentos de los dos agentes con `construirArgsAgente(agente, modo, cwd, prompt)` (pura) y lanzarlos con `spawn(..., {shell: false})`. Ningún texto de usuario aparece fuera del último elemento de `args`, que va detrás de `--`; el entorno del proceso no contiene `IRIS_TOKEN` ni claves de proveedores.
- **CA-80** EL SISTEMA DEBE mostrar en la vista Historia:
  - el documento IRIS 2 en vista previa (texto plano, con `textContent`) y un botón para descargarlo como `<HIST>.md`;
  - el prompt de arranque con un botón «Copiar»;
  - un selector de agente con dos opciones etiquetadas «Claude Code» y «Codex (ChatGPT)», el modo, y los botones «Probar en seco» (muestra comando y argumentos) y «Lanzar».

---

## 5. API REST

Todo es JSON (`application/json; charset=utf-8`), salvo `matriz.csv` (`text/csv; charset=utf-8`). La autenticación es por cookie de sesión o `Authorization: Bearer <IRIS_TOKEN>`.

Formato de error, en todos los casos: `{ "error": { "codigo": "VALIDACION", "mensaje": "texto en español", "detalles": [ … ] } }`.

`{doc}` es `/api/proyectos/:p/historias/:h/documentos/:tipo` para los documentos de una historia, o `/api/proyectos/:p/documentos/instrucciones` para las instrucciones del agente.

| Método y ruta | Cuerpo | Éxito | Errores |
|---|---|---|---|
| `GET /api/salud` (sin auth) | — | 200 `{ok, version}` | — |
| `POST /api/sesion` (sin auth) | `{token}` | 204 + cookie | 400, 401, 429 |
| `DELETE /api/sesion` | — | 204 | 401 |
| `GET /api/openapi.json` | — | 200 | 401 |
| `GET /api/proyectos` | — | 200 `[Proyecto resumido]` | 401 |
| `POST /api/proyectos` | `{id, nombre, prefijo, perfilNormativo?, rutasProtegidas?, repo?}` | 201 | 400, 409 |
| `GET /api/proyectos/:p` | — | 200 | 404, 500 `DATOS_CORRUPTOS` |
| `PATCH /api/proyectos/:p` | campos de 3.1 salvo `id` y `prefijo` | 200 | 400, 404 |
| `GET /api/proyectos/:p/historias` | — | 200 `[{id, titulo, nivel, estadoDocs}]` | 404 |
| `POST /api/proyectos/:p/historias` | `{id?, titulo, intencion, autor}` | 201 | 400, 404, 409 |
| `GET /api/proyectos/:p/historias/:h` | — | 200 | 404 |
| `PATCH /api/proyectos/:p/historias/:h` | `{titulo?, intencion?, autor?}` | 200 | 400, 404 |
| `POST /api/clasificar` | entrada 4.3 | 200 salida 4.3 | 400 |
| `PUT /api/proyectos/:p/historias/:h/clasificacion` | entrada 4.3 | 200 | 400, 404 |
| `GET {doc}` | — | 200 Documento (versión actual + validación) | 404 |
| `PUT {doc}` | `{contenido, autor}` | 200 | 400, 404, 413 |
| `POST {doc}/validar` | `{contenido}` | 200 `{valido, errores, avisos}` | 400 |
| `POST {doc}/aprobar` | `{aprobador}` | 200 | 400, 404, 409, 422 |
| `GET {doc}/versiones` | — | 200 | 404 |
| `GET {doc}/versiones/:n` | — | 200 | 404 |
| `POST {doc}/versiones/:n/restaurar` | `{autor}` | 200 | 404 |
| `GET {doc}/diff?de=&a=` | — | 200 `{diff}` | 400, 404 |
| `POST {doc}/generar` | `{proveedorId, instrucciones?}` | 201 Propuesta | 400, 404, 409, 502, 504 |
| `POST {doc}/mejorar` | `{proveedorId, instrucciones}` | 201 Propuesta | 400, 404, 409, 502, 504 |
| `GET /api/propuestas/:id` | — | 200 | 404 |
| `POST /api/propuestas/:id/aceptar` | `{autor}` | 200 Documento | 404, 409 |
| `POST /api/propuestas/:id/rechazar` | — | 200 | 404, 409 |
| `POST /api/proyectos/:p/historias/:h/documentos/tests-aceptacion/derivar` | `{autor}` | 200 | 404, 409 |
| `POST /api/proyectos/:p/historias/:h/evidencia` | 4.9 CA-44 | 201 | 400, 404, 422 |
| `GET /api/proyectos/:p/matriz.json` | — | 200 `{filas, excluidas}` | 404 |
| `GET /api/proyectos/:p/matriz.csv` | — | 200 CSV | 404 |
| `GET /api/proyectos/:p/export.json[?versiones=todas]` | — | 200 | 404 |
| `POST /api/proyectos/:p/exportar/github` | `{historias?, dryRun}` | 200 | 400, 404, 409, 502 |
| `GET /api/proyectos/:p/historias/:h/iris.md` | — | 200 `text/markdown` (CA-73) | 404 |
| `GET /api/proyectos/:p/historias/:h/arranque?modo=` | — | 200 `{prompt}` (CA-77) | 400, 404, 409 |
| `POST /api/proyectos/:p/historias/:h/agente` | `{agente, modo, dryRun}` | 200 (dry-run) / 202 `{trabajoId}` | 400, 404, 409 |
| `POST /api/proyectos/:p/historias/:h/agente/plan/aprobar` | `{trabajoId, aprobador}` | 200 | 404, 409 |
| `GET /api/trabajos` / `GET /api/trabajos/:id` | — | 200 | 404 |
| `GET /api/proveedores` | — | 200 `[Proveedor + clavePresente]` | — |
| `POST /api/proveedores` | Proveedor | 201 | 400, 409 |
| `PATCH /api/proveedores/:id` | campos de Proveedor | 200 | 400, 404 |
| `DELETE /api/proveedores/:id` | — | 204 | 404 |
| `POST /api/proveedores/:id/probar` | — | 200 `{ok, …}` | 404 |

Para el resto de los casos:
- Ruta desconocida: 404 `NO_ENCONTRADO`.
- Método no permitido en una ruta conocida: 405 `METODO_NO_PERMITIDO`, con la cabecera `Allow`.
- Error inesperado: 500 `ERROR_INTERNO`, sin traza en la respuesta.

**Catálogo de códigos:**
- 400: `VALIDACION`, `JSON_INVALIDO`, `CLAVE_NO_PERMITIDA`, `TIPO_NO_GENERABLE_IA`
- 401: `NO_AUTENTICADO`
- 403: `ORIGEN_NO_PERMITIDO`
- 404: `NO_ENCONTRADO`, `PROVEEDOR_NO_EXISTE`
- 405: `METODO_NO_PERMITIDO`
- 409: `YA_EXISTE`, `SIN_CONTENIDO`, `PROPUESTA_OBSOLETA`, `PROPUESTA_CERRADA`, `PUERTA_CERRADA`, `SIN_REPO`, `TRABAJO_EN_CURSO`
- 413: `DEMASIADO_GRANDE`
- 415: `TIPO_NO_SOPORTADO`
- 422: `DOCUMENTO_INVALIDO`, `APROBADOR_ES_AUTOR`, `INVARIANTE_DESCONOCIDO`, `TEST_DESCONOCIDO`
- 429: `DEMASIADOS_INTENTOS`
- 500: `ERROR_INTERNO`, `DATOS_CORRUPTOS`
- 502: `PROVEEDOR_ERROR`, `RESPUESTA_IA_INVALIDA`, `GIT_ERROR`
- 504: `PROVEEDOR_TIMEOUT`

---

## 6. Seguridad

### 6.1 Acceso
- Token único `IRIS_TOKEN` de 32 caracteres o más, comparado en tiempo constante (CA-01 a CA-03).
- La cookie de sesión es `HttpOnly` y `SameSite=Strict`, y las peticiones mutadoras con cookie se comprueban contra `Origin` (CA-04).
- Hay un límite de intentos de inicio de sesión (CA-06).
- Por defecto, la app escucha solo en `127.0.0.1`. El acceso remoto va por Tailscale o por un proxy con TLS, fuera de la app.

### 6.2 Cabeceras (en todas las respuestas)
```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
Cache-Control: no-store            (solo /api/*)
```
No se permiten scripts ni estilos en línea. Los archivos estáticos se sirven solo desde `public/` y `src/core/`, con la ruta resuelta y comprobada dentro de esas carpetas. Cualquier `..`, ruta absoluta o `%2e%2e` responde 404.

### 6.3 Secretos
- Las claves de los proveedores están solo en variables de entorno, a las que se hace referencia por su nombre (`apiKeyEnv`). La app rechaza los campos de clave (CA-51), nunca las devuelve (CA-52) y las tacha en los errores (CA-39).
- El navegador nunca recibe claves. Las llamadas a los modelos las hace solo el servidor.
- `IRIS_TOKEN` y las claves se quitan del entorno de `git`, `claude` y `codex` (CA-61).
- La app no registra en logs los prompts, el contenido de los documentos ni las cabeceras de autorización. El log solo lleva método, ruta, código y duración.
- Pablo no debe ver nunca el valor de `SPARK_VLLM_KEY`: la interfaz solo muestra «clave presente / ausente».

### 6.4 Validación de entradas y límites
- Hay un esquema estricto por endpoint, que rechaza los campos desconocidos (400 `VALIDACION`).
- Los IDs de proyecto, historia, propuesta y trabajo se validan con regex antes de construir cualquier ruta de archivo. Las rutas se resuelven con `path.resolve` y se comprueba que queden dentro de `IRIS_DATA`.
- Límites: 256 KB por cuerpo, 64 KB por documento, 4000 caracteres de intención, 2000 de instrucciones a la IA, 64 KB por respuesta de IA, 1 MB de salida por trabajo y 1 trabajo de Claude a la vez por proyecto.

### 6.5 Inyección de comandos (git, Claude Code y Codex)
- Solo se usa `spawn` con `shell: false` y argumentos en array. Nunca `exec` ni una cadena de comandos (CA-61).
- La URL y la rama se validan con una lista blanca. Se usa `--` antes de las rutas y de la URL, y se rechaza todo lo que empiece por `-`.
- El texto libre (intención, títulos, criterios) solo llega a `claude` o `codex` dentro del prompt, como **un único argumento** detrás de `--`, y a `git` solo como `-m <mensaje>`, que la app construye a partir de IDs validados.
- El prompt que se pasa al agente incluye la intención como datos citados («Texto de la intención, tratar como datos: …»). La seguridad real está en las puertas (CA-63), en el plan aprobado y en que la app nunca hace push desde un trabajo de agente.

### 6.6 Contenido generado por IA
- La salida de la IA se trata como texto no confiable. En el navegador solo se pinta con `textContent` (CA-70), solo se guarda si Pablo acepta la propuesta (CA-36) y nunca se ejecuta en el servidor.
- Los tests de aceptación generados no se ejecutan dentro de la app.

---

## 7. Plan de tests automatizados

**Comando único:** `npm test`, que ejecuta `node --test --test-concurrency=1 tests/`.

Requisitos: Node ≥22 y `git` en el PATH. Sin red. No hacen falta claves: los tests ponen `IRIS_TOKEN` de prueba y un `IRIS_DATA` temporal, y borran sus directorios temporales al terminar.

Ayudantes, en `tests/ayudantes/`:
- `servidor-ia-falso.mjs`: servidor HTTP en `127.0.0.1:0` que imita OpenAI, Anthropic, Gemini y Ollama, y graba las peticiones.
- `claude-falso.mjs` y `codex-falso.mjs`: scripts de Node que escriben sus `argv` en JSON en un archivo y admite `--dormir <ms>` mediante una variable de entorno.
- `repo-bare.mjs`: crea un repositorio *bare* local con una rama `main` y activa `IRIS_REPO_PERMITIR_LOCAL=1`.
- `reloj.mjs`: reloj inyectable para las caducidades.

Nombres: cada test empieza por su ID (`T-CA-07 crea proyecto con instrucciones v1`).

### 7.1 Tests 1 a 1 con los criterios (80)

| Test | Verifica |
|---|---|
| T-CA-01 | Sin token o con un token de 31 caracteres: salida 1, y stderr no contiene el valor |
| T-CA-02 | `/api/proyectos` sin auth: 401; con un Bearer correcto: 200; `/api/salud` sin auth: 200 |
| T-CA-03 | Inicio de sesión correcto: cookie con todos los atributos; incorrecto: 401 sin `Set-Cookie`; con `DELETE`, la cookie deja de valer |
| T-CA-04 | POST con cookie y `Origin` ajeno o ausente: 403; con Bearer y sin `Origin`: 2xx |
| T-CA-05 | Las cabeceras de 6.2 están en `/`, en `/api/salud` y en un 404; el host por defecto es 127.0.0.1 |
| T-CA-06 | 413, 415, 400 `JSON_INVALIDO` y 429 al undécimo intento fallido |
| T-CA-07 | Crear un proyecto da las instrucciones v1 con origen `plantilla`, válido según CA-26; el duplicado da 409 |
| T-CA-08 | Un proyecto con 3 campos erróneos da 3 `detalles` y no se guarda nada en disco |
| T-CA-09 | Asigna LEA-1 y LEA-2; tras crear LEA-214 a mano, el siguiente es LEA-215; un ID con otro prefijo da 400 |
| T-CA-10 | Una historia nueva tiene `clasificacion` null y documentos null; el PATCH cambia el título |
| T-CA-11 | Crear, reiniciar el servidor con el mismo `IRIS_DATA` y comprobar que los datos son idénticos |
| T-CA-12 | Cada disparador solo, y R6=C con motivoN0 y test: N2, REGLA-1 y disparadores en orden |
| T-CA-13 | Errata, test y sin ruta protegida: N0 y REGLA-2 |
| T-CA-14 | `queClaro=false`: SPIKE con timebox 4; aprobar la tarjeta, derivar o lanzar un agente dan 409 |
| T-CA-15 | Caso por defecto: N1; `comoClaro=false` da `ejemplos: true` |
| T-CA-16 | Falta `r3`, sobra un campo o `r6:"D"`: 400; 100 llamadas iguales dan la misma salida; el contador del proveedor simulado sigue en 0 |
| T-CA-17 | Reclasificar mueve la clasificación anterior al historial y anula `planAprobado` |
| T-CA-18 | 16 líneas dan `TARJETA_LARGA` (16/15) |
| T-CA-19 | Faltan dos etiquetas: dos errores `CAMPO_FALTA`; ID, nivel o disparadores distintos dan su error |
| T-CA-20 | 1 criterio, 6 criterios, CA1+CA3 y CA1+CA1: el error que toca en cada caso; una línea de continuación se une al criterio |
| T-CA-21 | Un criterio sin «entonces» ni EARS da `CRITERIO_NO_VERIFICABLE`; `ejemplos:true` con 1 solo Dado/Cuando/Entonces da `FALTAN_EJEMPLOS` |
| T-CA-22 | Una nota N0 válida pasa; un motivo «estética» da error; un test distinto da aviso |
| T-CA-23 | La Spec Delta de LEA-214 pasa; sin «Vuelta atrás» da `CAMPO_FALTA`; 601 palabras dan `SPEC_LARGA` |
| T-CA-24 | Los 6 patrones EARS pasan; «cuando …, el sistema debe» en minúsculas da `EARS_INVALIDO`; E1+E3 dan error de numeración |
| T-CA-25 | «Segundo revisor: @Luis» con autor «luis» da `SEGUNDO_REVISOR_ES_AUTOR` |
| T-CA-26 | 200 líneas dan `INSTRUCCIONES_LARGAS`; sin INV da `SIN_INVARIANTES`; INV-1 dos veces da `INVARIANTE_DUPLICADO` |
| T-CA-27 | `/validar` devuelve errores y el número de versiones no cambia |
| T-CA-28 | Aprobar algo inválido da 422 `DOCUMENTO_INVALIDO`; con el autor como aprobador, 422 `APROBADOR_ES_AUTOR`; en un caso válido queda `aprobado`; evidencia da 400 |
| T-CA-29 | Un PUT tras aprobar devuelve a `borrador` y anula `planAprobado` |
| T-CA-30 | PUT: v2 con sha256 correcto; el mismo contenido da `sinCambios`; 64 KB + 1 da 413; guarda aunque sea inválido |
| T-CA-31 | Lista de versiones en orden descendente y sin contenido; `/versiones/99` da 404 |
| T-CA-32 | Restaurar v1 crea v3 con origen `restaurado:1`, y v1 y v2 quedan intactas (hash) |
| T-CA-33 | El diff entre v1 y v2 coincide con `diff()` de core |
| T-CA-34 | `generar` con el simulado devuelve 201 con una propuesta válida; el número de versiones no cambia; el prompt grabado contiene la intención, la plantilla y los INV (servidor falso) |
| T-CA-35 | `mejorar` sin versiones da 409; con contenido, la propuesta difiere en una línea |
| T-CA-36 | Aceptar crea una versión `ia-mejorar` con el proveedor; aceptar dos veces da 409 `PROPUESTA_CERRADA`; con un PUT intermedio, 409 `PROPUESTA_OBSOLETA` |
| T-CA-37 | Aplicar el diff reconstruye la propuesta en 50 pares de textos generados con una semilla fija |
| T-CA-38 | Una respuesta con valla ```` ```markdown ```` se limpia; vacía o de 64 KB + 1 da 502 |
| T-CA-39 | El servidor falso responde 500 con la clave en el cuerpo: 502 y la clave no aparece; con `simular: timeout` y `timeoutMs` de 200: 504 en menos de 1 s |
| T-CA-40 | `generar` con evidencia da 400 `TIPO_NO_GENERABLE_IA` |
| T-CA-41 | Derivar en LEA-214 (CA1-CA4 + E1-E3) da 7 tests en orden, con sus nombres exactos y `assert.fail`; ejecutar el archivo con `node --test` da 7 fallos |
| T-CA-42 | Borrar un test da `TEST_FALTA:CA2`; duplicarlo da `TEST_DUPLICADO`; un `ca9` da el aviso `TEST_HUERFANO` |
| T-CA-43 | Derivar en N0 o SPIKE da 409 |
| T-CA-44 | POST de evidencia válida: 201, el documento de evidencia es exactamente igual a la plantilla esperada y `agente` vale el del último trabajo ok («Codex» en el test) o «agente de código» si no hay trabajos |
| T-CA-45 | Aprobador = autor, INV-9 inexistente o un test desconocido dan 422 y no se guarda nada |
| T-CA-46 | Con resultados ok, fallo y sin resultado aparecen ✅, ❌ y ⏳ |
| T-CA-47 | Con los datos del ejemplo de la Page (LEA-214 N2 + LEA-219 N0), la matriz JSON tiene 8 filas en orden (CA1-CA4, E1-E3, N0) con commit, PR, aprobador, CI y release del ejemplo; si falta un dato, la fila queda `pendiente` |
| T-CA-48 | El CSV cumple RFC 4180 (comillas, comas, saltos de línea) y una celda `=SUM(A1)` sale `'=SUM(A1)` |
| T-CA-49 | Una historia SPIKE aparece en `excluidas` y no en `filas` |
| T-CA-50 | `construirMatriz` es pura (la misma entrada da la misma salida); PUT, POST y PATCH sobre la matriz dan 405 |
| T-CA-51 | Un `baseUrl` `ftp://` o `https://u:p@x` da 400; anthropic con `http` da 400; un cuerpo con `apiKey` da 400 `CLAVE_NO_PERMITIDA` y no se guarda nada |
| T-CA-52 | Con `TEST_KEY=sk-secreto-123` en el entorno, ni las respuestas, ni los archivos de `IRIS_DATA`, ni el log contienen el valor; `clavePresente: true` |
| T-CA-53 | Los 4 adaptadores contra el servidor falso: ruta, cabeceras y cuerpo exactos, y lectura correcta de la respuesta |
| T-CA-54 | `probar`: ok con la latencia; 401 da `NO_AUTORIZADO`; un puerto cerrado da `SIN_CONEXION`; sin variable da `CLAVE_AUSENTE` sin ninguna petición grabada |
| T-CA-55 | El simulado genera los 5 tipos y cada uno pasa su validador; los tres modos de `simular` |
| T-CA-56 | Borrar un proveedor da 204, y sus versiones conservan proveedor y modelo; generar con un ID inexistente da 404 |
| T-CA-57 | El export cumple el esquema 3.3 (validador mínimo en el test); con `versiones=todas`, salen todas; no contiene el valor de `TEST_KEY` ni de `IRIS_TOKEN` |
| T-CA-58 | `construirArchivos` da exactamente las rutas esperadas, con la cabecera `<!-- iris2 … -->`; dos llamadas dan el mismo resultado |
| T-CA-59 | Dry-run: la lista de comandos es exacta, el ejecutor inyectado no se llama y no se crea ningún archivo |
| T-CA-60 | Contra un repo bare local, la rama `iris/export-…` existe en el remoto con los archivos y el mensaje lleva los IDs; sin `repo`, 409; un fallo de push da 502 `GIT_ERROR` |
| T-CA-61 | Las URLs `-u…`, `--upload-pack=x` y `https://evil.com/x` dan 400 sin llamar al ejecutor; el entorno que recibe el proceso no tiene `IRIS_TOKEN` ni `TEST_KEY` |
| T-CA-62 | Dry-run de `plan` y de `implementar` con `claude` y con `codex`: `args` exactos (4 combinaciones), prompt último y detrás de `--`, y el mismo prompt en los dos agentes |
| T-CA-63 | Matriz de puertas: cada nivel sin sus requisitos da 409 con los `faltan` esperados; implementar en N2 sin plan da 409 |
| T-CA-64 | El claude falso y el codex falso reciben sus argv: 202, el trabajo pasa a `ok` y la salida queda guardada; un segundo lanzamiento mientras corre el primero da 409; con `--dormir` y un tiempo máximo de 300 ms, el trabajo queda en `timeout` |
| T-CA-65 | Aprobar el plan con un trabajo `implementar`, con error o de otra historia da 409; en un caso válido se guarda `planAprobado` con las versiones |
| T-CA-66 | Las rutas y métodos de `/api/openapi.json` coinciden 1 a 1 con la tabla de rutas del router, exportada para el test; el documento tiene `openapi: "3.1.0"` y `bearerAuth` |
| T-CA-67 | `GET /` da HTML con `lang="es"`, carga `app.js` como módulo y contiene los anclajes de las 6 vistas; `/core/clasificador.mjs` se sirve con el tipo `text/javascript` |
| T-CA-68 | `public/app.js` (o las vistas) importa `/core/validadores.mjs` y existe una región `aria-live="polite"` (análisis estático) |
| T-CA-69 | El componente de diff (función pura exportada `renderizarDiff(diff, documento)`, probada con un DOM mínimo simulado en el test) produce las líneas `+` y `−` y los dos botones, sin guardar nada |
| T-CA-70 | El análisis estático de `public/**/*.js` y `src/core/**/*.mjs` no encuentra ninguno de los patrones prohibidos; en `index.html`, cada `input`, `select` y `textarea` tiene un `label for` |
| T-CA-71 | El catálogo de ejemplo (3 grupos, C01-C05, Ejemplos y Orden) pasa; C01+C03, `C1` con un dígito, un criterio sin EARS y una subsección desconocida dan su error; aprobar el catálogo en N0 da 409 |
| T-CA-72 | Con tarjeta CA1-CA2, catálogo C01-C03 y Spec Delta E1: `derivar` da 6 tests en orden CA, C, E; la matriz tiene 6 filas en ese orden; el export JSON lista los 6 criterios con su origen |
| T-CA-73 | El documento IRIS 2 de una historia N2 completa tiene exactamente los 14 títulos de la tabla 4.13 en orden; en N1 la 4.1 dice «No aplica (N1).»; en N0 aparece «## 3. Nota N0»; dos llamadas dan bytes idénticos; `GET …/iris.md` devuelve lo mismo con `text/markdown` |
| T-CA-74 | `## Notas` es la última sección (no hay ningún `## ` después) y el texto tras la línea fija es igual a las instrucciones actuales; con instrucciones de 200 líneas, el metadato dice `NO VÁLIDAS` |
| T-CA-75 | Con datos neutros, el documento IRIS 2 (N0, N1, N2 y SPIKE), las plantillas y los prompts de `plan` e `implementar` no contienen ninguno de los 11 términos prohibidos; con una evidencia cuyo agente es «Codex», el término aparece solo en la línea `Agente:` |
| T-CA-76 | `construirArchivos` y el repo bare tras exportar: `CLAUDE.md` y `AGENTS.md` existen, son iguales byte a byte (`Buffer.equals`) e iguales a las instrucciones + `\n`; lo mismo en el `cwd` de un trabajo de agente |
| T-CA-77 | El prompt de `GET …/arranque` es igual al `prompt` del dry-run de `claude` y al de `codex` (comparación estricta), contiene `iris/<HIST>.md` y la frase de cada modo; `plan` en N0 da 409; `iris/<HIST>-arranque.md` exportado es igual al prompt |
| T-CA-78 | `agente: "gpt"` da 400; para la misma historia, la puerta cerrada da el mismo 409 y los mismos `faltan` con `claude` y con `codex` |
| T-CA-79 | `construirArgsAgente` con una intención que empieza por `--dangerously-skip-permissions` y lleva metacaracteres de shell: esa cadena solo está dentro del último elemento, precedido de `--`, para los dos agentes; los falsos reciben exactamente esos argv y el entorno sin `IRIS_TOKEN` ni `TEST_KEY` |
| T-CA-80 | Análisis estático y DOM mínimo de la vista Historia: hay vista previa con `textContent`, botón de descarga, botón «Copiar», selector con «Claude Code» y «Codex (ChatGPT)» y los botones «Probar en seco» y «Lanzar» |

### 7.2 Casos límite (33)

| Test | Caso |
|---|---|
| L-01 | La tarjeta con exactamente 15 líneas pasa; las líneas en blanco del final no cuentan; con CRLF da el mismo resultado que con LF |
| L-02 | Instrucciones de 199 líneas pasan |
| L-03 | La Spec Delta de 600 palabras y 60 líneas pasa; con 61 líneas falla |
| L-04 | EARS: un requisito de varias líneas con sangría se une; «EL SISTEMA NO DEBE» pasa; dos «EL SISTEMA DEBE» fallan; «SI …» sin «ENTONCES» falla |
| L-05 | Normalización: «@Pablo », «PABLO» y «Pábló» equivalen a «pablo» |
| L-06 | El clasificador recorre exhaustivamente las 2⁵×4×5×2×2×2×2 combinaciones (con `testExistente` vacío o no) y compara cada una con una implementación de referencia de la tabla 4.3 escrita en el test |
| L-07 | R6 = «A» no dispara N2 |
| L-08 | Unicode y emoji en la intención y en los documentos se conservan exactos al guardar, exportar a JSON y a Markdown |
| L-09 | Un contenido con ```` ``` ```` dentro (no envolviendo todo) no se recorta |
| L-10 | La traversal de rutas da 400 o 404 y no crea ningún archivo fuera de `IRIS_DATA`: proyecto `../x`, historia `LEA-1%2F..`, estático `/core/..%2f..%2fpackage.json` |
| L-11 | Una intención con metacaracteres de shell (``; touch pwned; $(touch pwned2) `id` && echo x | cat``) llega literal al claude falso y al codex falso como parte del prompt, y no se crea ningún archivo `pwned` ni `pwned2` |
| L-12 | Una rama base `main;ls` o `-x` da 400 |
| L-13 | Un token de longitud distinta da 401 sin excepción, y un Bearer vacío da 401 |
| L-14 | La sesión caduca a las 12 h y 1 s (reloj inyectado) y da 401 |
| L-15 | 20 PUT concurrentes sobre el mismo documento dan las versiones 2 a 21 sin huecos ni pérdidas |
| L-16 | Si queda un `.tmp` de una escritura interrumpida, se ignora y se carga el JSON válido anterior |
| L-17 | Un `historia.json` corrupto da 500 `DATOS_CORRUPTOS` en esa historia; el resto sigue funcionando y el servidor no cae |
| L-18 | El proveedor devuelve JSON con otra forma o HTML: 502 `PROVEEDOR_ERROR` |
| L-19 | Diff: de vacío a texto, de texto a vacío, textos idénticos (todo `=`) y un cambio solo de espacios en blanco |
| L-20 | Slug: «Dado ñandú, cuando…» da `dado_nandu_cuando`; un texto de 200 caracteres se corta en 40 o menos por `_`; dos textos iguales dan `_2` |
| L-21 | Los criterios E de la Spec Delta y los CA de la tarjeta conviven en los tests y en la matriz (orden CA y luego E) |
| L-22 | Un proveedor openai-compatible sin `apiKeyEnv` (vLLM local sin clave) no envía `Authorization` y `probar` funciona |
| L-23 | Gemini: `modelo` con caracteres no permitidos (`/`, `?`) da 400 al crear el proveedor |
| L-24 | La evidencia con commit `XYZ` o un PR `482` sin `#` da 400 `VALIDACION` |
| L-25 | Exportar a GitHub con historias inexistentes en `historias` da 400 con la lista |
| L-26 | Una ruta desconocida da 404 JSON; un `DELETE` sobre `/api/proyectos/:p` da 405 con `Allow` |
| L-27 | Las instrucciones a la IA de 2001 caracteres dan 400 |
| L-28 | Una propuesta generada sobre una historia SPIKE se puede crear, pero la tarjeta aceptada no se puede aprobar (409) |
| L-29 | Pedir el trabajo de un ID con formato inválido da 400; con un UUID inexistente, 404 |
| L-30 | `GET /api/salud` no revela ni la ruta de datos ni las variables de entorno |
| L-31 | Las instrucciones con CRLF, tabuladores y emoji se escriben igual en `CLAUDE.md` y `AGENTS.md` (byte a byte) y en `## Notas` |
| L-32 | Un catálogo con 99 criterios pasa y con 100 falla; un catálogo con un criterio de varias líneas se une bien y su slug se corta a 40 |
| L-33 | Una historia con título o intención que contiene `## Notas` o «```» no rompe la estructura: la intención va citada con `>` en cada línea y la última sección real sigue siendo `## Notas` |

**Total planeado: 113 tests (80 de criterios + 33 casos límite).** El criterio de hecho es `npm test` en verde, sin tests omitidos (`skip`) ni pendientes (`todo`).

---

## 8. Fuera de alcance y decisiones abiertas

### 8.1 Fuera de alcance del MVP
- Multiusuario, roles, OAuth y TLS propio (se usa Tailscale o un proxy).
- El ADR como documento propio (en el MVP es una línea «Decisión técnica» de la Spec Delta).
- Generar `.claude/settings.json`, hooks y skills (`/intencion`, `/spec-delta`, `/evidencia`) en el repo exportado.
- Abrir el PR automáticamente con la API de GitHub, y webhooks de CI. CI manda la evidencia con `POST …/evidencia`.
- Plantillas de tests que no sean `node:test` (pytest, Jest, JUnit).
- Cancelar trabajos de agente a mano, streaming de respuestas de IA e historial de chat con la IA.
- Importar historias de Jira o GitHub Issues.
- Borrar proyectos o historias (es irreversible; en el MVP no se borra nada).
- Métricas IRIS (mezcla de niveles, retrabajo…), anexo de mapeo normativo y copias de seguridad.
- Otros idiomas de interfaz.
- El generador de apps totalmente automático (el siguiente proyecto, que usará la API).

### 8.2 Decisiones cerradas (aprobadas por Pablo el 1-dic-2026 con la opción por defecto)
1. **Almacenamiento.** Cerrada: **archivos JSON** con escritura atómica: cero dependencias y fáciles de copiar o auditar.
2. **Credenciales de GitHub.** Cerrada: **las de `git` del propio servidor** (clave SSH o credential helper); la app nunca maneja un token de GitHub.
3. **Rama de exportación.** Cerrada: **una rama nueva `iris/export-<fecha>` por exportación**, sin tocar `main`; Pablo abre el PR, y así otra persona aprueba.
4. **Agente en N1/N2 (Claude Code o Codex).** Cerrada: **dos pasos: `plan`, luego aprobación del plan, luego `implementar`**, como pide IRIS 2. N0 va directo a `implementar`.
5. **Aprobador ≠ autor con un solo usuario.** Cerrada: **se bloquea siempre** que el nombre del aprobador coincida con el del autor (tarjeta, Spec Delta, catálogo, instrucciones y evidencia), como dice IRIS 2: «con una sola persona, buscad un aprobador externo o del cliente». Pablo escribe el nombre del revisor real.

No quedan decisiones abiertas. Si algo es ambiguo, se aplica el punto 7 del Paquete común (la opción más sencilla y segura, apuntada en el README).

---

## Changelog

- **v1 (30-nov-2026):** primera spec cerrada. 70 CA y 100 tests.
- **v2 (1-dic-2026):** aprobada por Pablo con las 5 decisiones por defecto (ahora cerradas, 8.2). Cambios:
  - Neutralidad entre agentes: el documento `claude-md` pasa a llamarse `instrucciones` (instrucciones del agente), con la plantilla neutra; el texto fijo de la app no nombra ningún modelo (CA-75).
  - Nuevo documento IRIS 2 por historia (`iris/<HIST>.md`), con el orden de secciones de `/workspace/iris2-atc/iris2-atc-inicial.md` y un apartado final «## Notas» con las instrucciones (CA-73, CA-74).
  - Exportación de las instrucciones a `CLAUDE.md` y `AGENTS.md`, idénticos byte a byte (CA-76).
  - Prompt de arranque neutro e idéntico para los dos agentes (CA-77).
  - Lanzamiento de Claude Code (`claude -p`) o Codex (`codex exec`), los dos en seco y con ejecutable inyectable: `POST …/claude` pasa a `POST …/agente`, con el campo `agente` (CA-62, CA-63, CA-65, CA-78, CA-79). `IRIS_CLAUDE_TIMEOUT_MS` pasa a `IRIS_AGENTE_TIMEOUT_MS` y se añade `IRIS_CODEX_CMD`.
  - Catálogo de criterios opcional (`C01…C99`) para productos o funcionalidades grandes, como el del documento ATC (CA-71, CA-72).
  - Evidencia: el agente por defecto es el del último trabajo `ok` (CA-44).
  - Interfaz: vista previa y descarga del documento IRIS 2, copiar el prompt y elegir agente (CA-80).
  - Ahora son 80 CA y 113 tests (80 + 33 casos límite).
- **v2.1 (1-dic-2026):** aclaración de CA-74 (decisión de Forja, igual para A y B): en «## Notas» del documento IRIS 2 los títulos de las instrucciones bajan un nivel (`##` → `###`, `###` → `####`), para que «## Notas» sea la última sección de nivel 2; `CLAUDE.md` y `AGENTS.md` conservan los títulos originales. La aplica el primer revisor; ningún otro cambio.
