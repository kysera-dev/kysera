---
title: "Publicación de Kysera"
description: "Prepara un lote etiquetado de Kysera, exige la ejecución de CI y verifica el registro y el lanzamiento en GitHub mediante Xec."
slug: "/es/docs/guides/releasing"
locale: "es"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Publicación de Kysera {#releasing-kysera}

Kysera publica sus bibliotecas y `@kysera/cli` de manera conjunta. Una versión,
un commit y un conjunto de archivos identifican el lanzamiento. Conserva esos
archivos hasta que Xec confirme tanto el registro como GitHub.

## Requisitos previos {#private-registry-release}

Trabaja desde una copia de trabajo limpia de `main` con el historial completo de Git, Node.js
22.18 o superior, la versión de pnpm fijada en `package.json`, npm y `tar`.
Comprueba que `origin` apunte al repositorio de Kysera y que puedas hacer push
de la rama y la etiqueta. Autentica `gh` con permiso para leer ejecuciones de flujos de trabajo
y crear lanzamientos.

Define `VERSION` con la versión estable en formato `MAJOR.MINOR.PATCH` sin
prefijo `v`. Usa el controlador local de Omnitron para la publicación, fuera de
CI. La [instalación de paquetes](/es/docs/getting-started#prerequisites) y la
verificación del registro utilizan acceso público.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Comprueba el inventario de las 13 bibliotecas y la CLI. Revisa cada
`--dry-run` antes de usar `--yes`. La vista previa solo verifica el plan local.
No realiza cambios y no puede confirmar etiquetas remotas, CI, el contenido del registro
ni un lanzamiento en GitHub.

## Publicación con cambios remotos en Git {#release-with-remote-git-changes}

**1. Prepara localmente.** Haz commit de los cambios previstos y las notas de lanzamiento
antes de comenzar. Xec hace commit de los cambios de versión, valida una instantánea limpia
y crea la etiqueta de lanzamiento local después de que los archivos pasen la verificación.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Revisa el commit, la etiqueta `v$VERSION` y `release.json` en
`.release-artifacts/<version>/<commit>/`. Haz una copia de seguridad de ese directorio junto con
los archivos. Mantén la copia de trabajo limpia y situada en el commit de lanzamiento.

**2. Haz push del commit revisado y la etiqueta.** Permanece en `main`. Xec hace push de la
rama y de la etiqueta seleccionada a `origin` de forma atómica. Este paso no publica
paquetes ni crea un lanzamiento en GitHub.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Espera a que la última ejecución `push` de `.github/workflows/ci.yml` en `main`
para ese commit exacto finalice con éxito. Una verificación de pull request, una compilación de etiqueta o
una ejecución exitosa en un commit distinto no cumplen este requisito.

**3. Publica y verifica ambos destinos.** Usa la copia de trabajo original
y los archivos guardados.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Comprueba en el JSON final la versión y el commit revisados, la cantidad esperada
de paquetes, que `sources` incluya `registry` y `github`, y la URL del
lanzamiento en GitHub. Un push de etiqueta exitoso por sí solo deja el lanzamiento
incompleto.

## Límites del lanzamiento {#release-boundaries}

- **Preparación.** El comando compartido `workspaceRelease` actualiza las versiones de los
  paquetes públicos y finaliza las entradas aplicables del registro de cambios. Utiliza
  el lockfile congelado del espacio de trabajo y una copia aislada del
  commit. El comando `xec run release:check` de Kysera ejecuta
  `pnpm -r --include-workspace-root rebuild --pending`, compila con Turbo,
  audita las versiones fijadas, verifica los ejemplos de README y ejecuta las pruebas de los paquetes
  con un máximo de dos tareas de Turbo en paralelo.
  La auditoría consulta OSV. La opción `--offline` en `--prepare`
  limita la instalación de pnpm al almacenamiento local.
- **Aceptación de la CLI.** Xec verifica los archivos empaquetados. Un consumidor aislado
  desempaqueta la CLI candidata, ejecuta su binario con `--version`,
  importa la API pública y comprueba la configuración y los tipos de datos semilla frente a
  las declaraciones empaquetadas. Un fallo bloquea la etiqueta local.
- **Publicación.** Xec compara los objetos de etiqueta locales, remotos y de GitHub,
  verifica el repositorio y cualquier lanzamiento existente y luego exige que CI haya pasado
  con éxito. Solo las subidas faltantes requieren una sesión de publicador. Xec verifica los
  metadatos, el canal de distribución y el SHA-512 de las descargas públicas recientes
  de todo el lote. Se conserva una etiqueta `latest` más reciente.
- **GitHub.** Tras verificar el registro, Xec crea el lanzamiento si falta
  y lo vuelve a leer para comprobar su etiqueta, URL, estado de publicación, tipo de lanzamiento
  y notas. Un borrador existente o un cuerpo distinto requieren revisión.
  Xec lo deja intacto.

Las notas de GitHub incluyen la lista de paquetes y el historial con commits. Para describir
únicamente los cambios desde un ancestro publicado y verificado, añade `--notes-from`
con su ID de commit completo en minúsculas a ambos comandos de envío. Usa la misma
base en cada reintento y recuperación en GitHub.

El último lanzamiento estable en GitHub solicita un despliegue independiente de Pages.
Confirma el trabajo **verify** en la ejecución de **Deploy Documentation** en `main`
y abre su URL de Pages. Para reintentar o incluir cambios de documentación, sigue la
[guía de publicación del sitio web](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Para compilar una imagen de la CLI, ejecuta manualmente `cli-image.yml`
sobre la etiqueta de lanzamiento estable `v$VERSION`. Comprueba el lanzamiento
publicado y el manifiesto de la CLI, y luego publica `ghcr.io/kysera-dev/cli:$VERSION`
sin crear otro lanzamiento en GitHub.

## Recuperar un lanzamiento parcial {#recover-a-partial-release}

Primero determina qué paso se completó. Conserva `release.json`, los archivos
exactos y cualquier recibo `publication.jsonl`. Nunca muevas una etiqueta publicada
ni reemplaces una versión ya publicada.

| Último resultado conocido | Siguiente acción |
| --- | --- |
| La preparación falló antes del etiquetado | Inspecciona el commit local y la primera verificación fallida. Corrige la causa y revisa la preparación de nuevo. |
| El resultado del push no está claro | Compara la rama y la etiqueta con `origin`. Repite `--push` sobre el mismo commit si es necesario. |
| CI está pendiente o falló | Espera a que pase con éxito una ejecución push en el commit exacto. Un cambio de código fuente requiere un nuevo candidato. |
| Una subida o petición a GitHub perdió su respuesta | Repite la misma operación `--ship --managed-registry`. `--resume --managed-registry` sigue la misma ruta. |
| Falta un archivo guardado o su resumen criptográfico difiere | Restaura el lote original desde la copia de seguridad. Si los bytes publicados entran en conflicto, detente e investiga antes de elegir una nueva versión. |

Las subidas son visibles de forma individual. En un reintento, Xec comprueba los paquetes existentes
y las subidas registradas antes de enviar los que faltan. Si el registro aún
está indexando una subida, conserva su recibo y reintenta la verificación más tarde.

**Recuperación exclusiva de GitHub.** Úsala cuando la etiqueta remota ya exista y ya se haya
publicado todo el conjunto de paquetes. Revisa primero el plan local.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

El comando confirmado puede crear un lanzamiento de GitHub faltante. Vuelve a comprobar
el lote publicado de forma anónima sin subir paquetes, solicitar una sesión de
publicador, mover etiquetas ni exigir una nueva ejecución de CI. Si falta algún paquete, se bloquea
la recuperación. Usa la ruta de envío normal para completar una subida incompleta.

Para recuperar un lanzamiento anterior desde herramientas más recientes, añade
`--workspace /path/to/clean-tagged-checkout` a ambos comandos exclusivos de GitHub.
La copia de trabajo histórica debe contener la etiqueta original, el commit y el lote
guardado. Esta opción solo aplica a `--github-only`.

## Verificar las herramientas {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Las comprobaciones locales cubren los comandos del proyecto y los ejemplos de README. El
grupo de pruebas también ejecuta la suite del espacio de trabajo. Para el entorno de integración
separado, consulta [pruebas entre bases de datos](/es/docs/guides/multi-database#testing-across-databases).
