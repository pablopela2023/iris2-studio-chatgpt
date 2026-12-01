# Criterios de aceptación

CA-01 ✔ — Rechaza el arranque sin token válido y omite su valor del error
CA-02 ✔ — Protege rutas privadas con cookie o Bearer de comparación constante
CA-03 ✔ — Crea y revoca sesiones con cookie segura y caducidad en memoria
CA-04 ✔ — Comprueba el Origin en operaciones autenticadas por cookie
CA-05 ✔ — Aplica las cabeceras de seguridad y escucha por defecto en loopback
CA-06 ✔ — Limita cuerpos y accesos fallidos y valida el formato JSON
CA-07 ✔ — Crea instrucciones v1 de plantilla y rechaza duplicados
CA-08 ✔ — Devuelve todos los campos inválidos antes de escribir
CA-09 ✔ — Asigna y verifica IDs con prefijo y secuencia del proyecto
CA-10 ✔ — Permite editar los campos base de historias inicialmente vacías
CA-11 ✔ — Persiste JSON con renombrado atómico y mutex por proyecto
CA-12 ✔ — Aplica REGLA-1 y ordena los disparadores R1 a R6
CA-13 ✔ — Aplica REGLA-2 para los cambios cubiertos elegibles
CA-14 ✔ — Calcula el timebox del SPIKE y cierra las operaciones del nivel
CA-15 ✔ — Aplica REGLA-4 y marca si hacen falta ejemplos
CA-16 ✔ — Valida el esquema y clasifica sin consultar proveedores
CA-17 ✔ — Conserva clasificaciones previas e invalida el plan al cambiar de nivel
CA-18 ✔ — Limita la tarjeta a 15 líneas útiles
CA-19 ✔ — Comprueba etiquetas, ID, nivel y disparadores de la tarjeta
CA-20 ✔ — Valida cantidad, numeración y continuaciones de criterios
CA-21 ✔ — Comprueba que los criterios son verificables y los ejemplos suficientes
CA-22 ✔ — Valida las cuatro líneas de Nota N0 y avisa si el test difiere
CA-23 ✔ — Comprueba la cabecera, campos y límites de la Spec Delta
CA-24 ✔ — Admite los seis patrones EARS y comprueba la numeración
CA-25 ✔ — Normaliza el nombre del segundo revisor y lo compara con el autor
CA-26 ✔ — Limita instrucciones y exige invariantes únicos
CA-27 ✔ — Valida mediante el núcleo compartido sin cambiar las versiones
CA-28 ✔ — Exige documento válido, tipo aprobable y aprobador independiente
CA-29 ✔ — Devuelve a borrador la nueva versión y conserva la aprobación previa
CA-30 ✔ — Calcula SHA-256, limita el tamaño y detecta contenido idéntico
CA-31 ✔ — Enumera versiones sin contenido y recupera una versión concreta
CA-32 ✔ — Restaura una versión como nueva y conserva sus predecesoras
CA-33 ✔ — Sirve el diff entre versiones guardadas
CA-34 ✔ — Construye el prompt y persiste una propuesta sin versionar el documento
CA-35 ✔ — Mejora el contenido actual y exige una versión previa
CA-36 ✔ — Acepta o rechaza propuestas y comprueba obsolescencia y cierre
CA-37 ✔ — Calcula el diff LCS y permite reconstruir la propuesta
CA-38 ✔ — Elimina la valla exterior y rechaza respuestas vacías o grandes
CA-39 ✔ — Aplica timeout, aborta la petición y excluye claves de los errores
CA-40 ✔ — Rechaza solicitudes de IA para evidencia
CA-41 ✔ — Deriva pruebas node:test pendientes con comentarios e IDs
CA-42 ✔ — Detecta tests ausentes, duplicados y huérfanos
CA-43 ✔ — Cierra la derivación en N0, SPIKE y sin clasificación
CA-44 ✔ — Registra evidencia, genera su Markdown y deduce el agente
CA-45 ✔ — Valida el revisor, los invariantes y los resultados de la evidencia
CA-46 ✔ — Refleja el último resultado conocido de cada criterio
CA-47 ✔ — Genera filas ordenadas con trazabilidad y estado
CA-48 ✔ — Escapa CSV y neutraliza celdas que podrían interpretarse como fórmulas
CA-49 ✔ — Enumera historias excluidas de la matriz
CA-50 ✔ — Construye la matriz desde los datos guardados y rechaza su edición
CA-51 ✔ — Valida proveedores y rechaza campos de clave
CA-52 ✔ — Expone presencia de clave sin revelar su valor
CA-53 ✔ — Implementa los cuatro adaptadores HTTP y sus formatos
CA-54 ✔ — Prueba conexiones y clasifica errores de proveedor
CA-55 ✔ — Simula generación y mejora con resultados controlables sin red
CA-56 ✔ — Borra proveedores sin perder su procedencia en versiones
CA-57 ✔ — Exporta iris2-export/1 con el historial opcional
CA-58 ✔ — Construye rutas, metadatos y archivos en orden estable
CA-59 ✔ — Simula los comandos de exportación sin escribir ni ejecutar
CA-60 ✔ — Exporta a una rama nueva y comunica el paso fallido
CA-61 ✔ — Ejecuta con spawn sin shell, valida Git y filtra claves del entorno
CA-62 ✔ — Construye argumentos exactos de agente y modo con el prompt final
CA-63 ✔ — Aplica las puertas de cada nivel también en seco
CA-64 ✔ — Prepara archivos, ejecuta en segundo plano y controla la concurrencia y el timeout
CA-65 ✔ — Aprueba planes exitosos de la historia y guarda versiones
CA-66 ✔ — Sirve OpenAPI 3.1 a partir de las rutas y documenta ejemplos curl
CA-67 ✔ — Sirve una SPA en español con navegación por hash
CA-68 ✔ — Valida en vivo con los módulos comunes y anuncia errores y recuentos
CA-69 ✔ — Presenta un diálogo accesible de propuestas con diff y dos acciones
CA-70 ✔ — Construye contenido dinámico como texto y etiqueta los controles
CA-71 ✔ — Valida el catálogo y comprueba su puerta de aprobación
CA-72 ✔ — Integra criterios CA, C y E en el orden de trazabilidad
CA-73 ✔ — Construye el Markdown determinista con las secciones IRIS 2
CA-74 ✔ — Notas baja un nivel los títulos de las instrucciones (`#` → `###`, nivel 6 se queda; ningún `## ` ni `# ` tras Notas) y marca instrucciones inválidas; la exportación conserva los bytes originales.
CA-75 ✔ — Mantiene neutros el texto fijo, las plantillas y el prompt
CA-76 ✔ — Escribe CLAUDE.md y AGENTS.md con idéntico contenido
CA-77 ✔ — Comparte el prompt neutro entre la API, la exportación y los agentes
CA-78 ✔ — Valida el agente y comparte puertas y preparación de archivos
CA-79 ✔ — Pasa la intención en un único argumento y filtra secretos del entorno
CA-80 ✔ — Presenta la descarga, el prompt copiable y los controles de agente
