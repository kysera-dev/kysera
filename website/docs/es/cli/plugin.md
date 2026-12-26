---
title: "plugin"
description: "Gestión y configuración de plugins"
slug: "/es/docs/cli/plugin"
locale: "es"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Herramientas de gestión y configuración de plugins para descubrir, habilitar y configurar plugins de Kysera.

## Comandos {#commands}

| Comando   | Descripción                                    |
| --------- | ---------------------------------------------- |
| `list`    | Lista los plugins disponibles e instalados     |
| `enable`  | Habilita un plugin                             |
| `disable` | Deshabilita un plugin                          |
| `config`  | Configura los ajustes de un plugin             |

## list {#list}

El listado predeterminado inspecciona los paquetes instalados en `node_modules/@kysera` y las entradas locales en `plugins/`. `--available` muestra un catálogo integrado cuyas versiones de ejemplo no reflejan el registro. Si se especifican ambas opciones, `--installed` tiene prioridad.

```bash
kysera plugin list [options]
```

### Opciones {#options}

| Opción                  | Descripción                                      |
| ----------------------- | ------------------------------------------------ |
| `--installed`           | Muestra solo los plugins instalados              |
| `--available`           | Muestra el catálogo integrado                    |
| `--enabled`             | Muestra solo los plugins habilitados             |
| `--disabled`            | Muestra solo los plugins deshabilitados          |
| `-c, --category <type>` | Filtra por categoría                             |
| `-s, --search <query>`  | Busca plugins por nombre o descripción           |
| `--show-details`        | Muestra información detallada del plugin         |
| `--json`                | Genera la salida en formato JSON                 |
| `--config <path>`       | Ruta al archivo de configuración                 |

### Categorías de plugins {#plugin-categories}

| Categoría    | Descripción                                |
| ------------ | ------------------------------------------ |
| `database`   | Plugins a nivel de base de datos           |
| `schema`     | Plugins de modificación de esquemas        |
| `query`      | Plugins de mejora de consultas             |
| `audit`      | Plugins de auditoría y registro            |
| `cache`      | Plugins de caché                           |
| `validation` | Plugins de validación                      |

### Ejemplos {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Salida {#output}

El listado local obtiene los nombres y las versiones a partir de los manifiestos de los paquetes. Usa `--show-details` para ver metadatos adicionales cuando estén disponibles. El estado habilitado indicado refleja la configuración cargada. Revisa la configuración del ejecutor de la aplicación para verificar el comportamiento en tiempo de ejecución.

### Estado de los plugins {#plugin-status}

| Estado        | Indicador | Descripción                                |
| ------------- | --------- | ------------------------------------------ |
| Habilitado    | ●         | Habilitado en la configuración             |
| Deshabilitado | ●         | El plugin está instalado pero no activo    |
| Instalado     | ●         | El plugin está instalado, estado desconocido |
| Disponible    | ◯         | Listado en el catálogo integrado           |

## enable {#enable}

Habilita un plugin instalado.

```bash
kysera plugin enable [name] [options]
```

### Argumentos {#arguments}

| Argumento | Descripción                                                     |
| --------- | --------------------------------------------------------------- |
| `name`    | Nombre del plugin (p. ej., @kysera/audit); opcional con `--all` |

### Opciones {#options-1}

| Opción            | Descripción                                      |
| ----------------- | ------------------------------------------------ |
| `--all`           | Habilita todos los plugins instalados            |
| `-f, --force`     | Fuerza la habilitación sin comprobaciones        |
| `--configure`     | Configura el plugin después de habilitarlo       |
| `--restart`       | Muestra un recordatorio de reinicio              |
| `--json`          | Genera la salida en formato JSON                 |
| `--config <path>` | Ruta al archivo de configuración                 |

### Ejemplos {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Efecto {#effect}

La CLI valida el plugin y guarda su estado habilitado en la configuración seleccionada. `--restart` imprime un recordatorio. Aplica la nueva configuración en tu aplicación y reiníciala por separado cuando sea necesario.

## disable {#disable}

Deshabilita un plugin habilitado sin desinstalarlo.

```bash
kysera plugin disable [name] [options]
```

### Argumentos {#arguments-1}

| Argumento | Descripción                                                     |
| --------- | --------------------------------------------------------------- |
| `name`    | Nombre del plugin (p. ej., @kysera/audit); opcional con `--all` |

### Opciones {#options-2}

| Opción            | Descripción                                            |
| ----------------- | ------------------------------------------------------ |
| `--all`           | Deshabilita todos los plugins habilitados              |
| `-f, --force`     | Fuerza la deshabilitación sin comprobar dependencias   |
| `--keep-config`   | Conserva la configuración del plugin                   |
| `--restart`       | Muestra un recordatorio de reinicio                    |
| `--json`          | Genera la salida en formato JSON                       |
| `--config <path>` | Ruta al archivo de configuración                       |

### Ejemplos {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Efecto {#effect-1}

La CLI guarda `enabled: false` y deja el paquete instalado. Usa `--keep-config` para conservar los ajustes. Una aplicación en ejecución sigue usando sus plugins actuales hasta que recarga la configuración.

## config {#config}

Configura los ajustes de un plugin.

```bash
kysera plugin config [name] [options]
```

### Argumentos {#arguments-2}

| Argumento | Descripción                                    |
| --------- | ---------------------------------------------- |
| `name`    | Nombre del plugin (p. ej., @kysera/soft-delete) |

### Opciones {#options-3}

| Opción            | Descripción                                         |
| ----------------- | --------------------------------------------------- |
| `-g, --get <key>` | Obtiene un valor de configuración                   |
| `-s, --set <key>` | Establece una clave de configuración                |
| `--value <value>` | Valor para la clave indicada mediante `--set`       |
| `--reset`         | Restablece a la configuración predeterminada        |
| `--force`         | Confirma el restablecimiento sin solicitar confirmación |
| `--show`          | Muestra la configuración actual                     |
| `--edit`          | Edita la configuración de forma interactiva         |
| `--validate`      | Valida la configuración                             |
| `--export <file>` | Exporta la configuración a un archivo               |
| `--import <file>` | Importa la configuración desde un archivo           |
| `--json`          | Genera la salida en formato JSON                    |
| `--config <path>` | Ruta al archivo de configuración                    |

Para establecer un valor se usa el par `--set <key> --value <value>` — una clave por invocación; vuelve a ejecutar el comando para cada clave adicional.

### Ejemplos {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Configuración en kysera.config.ts {#configuration-in-kyseraconfigts}

La configuración de los plugins se almacena en el archivo de configuración bajo las claves `softDelete`, `timestamps`, `audit` y `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Plugins oficiales {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Soporte de borrado lógico con filtrado automático.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Marcas de tiempo automáticas `created_at` y `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Registro de auditoría completo.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Seguridad a nivel de fila (Row-Level Security) para aplicaciones multiinquilino.

```bash
kysera plugin enable @kysera/rls
```

## Plugins personalizados {#custom-plugins}

Puedes crear plugins personalizados en un directorio `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Los plugins personalizados son detectados automáticamente por `kysera plugin list`.

## Véase también {#see-also}

- [Descripción general de plugins](/es/docs/plugins/overview) - Arquitectura de plugins
- [@kysera/soft-delete](/es/docs/plugins/soft-delete) - Plugin de borrado lógico
- [@kysera/audit](/es/docs/plugins/audit) - Plugin de auditoría
- [@kysera/timestamps](/es/docs/plugins/timestamps) - Plugin de marcas de tiempo
- [Guía de creación de plugins](/es/docs/plugins/authoring-guide) - Crea plugins personalizados

## Uso no interactivo y cancelación {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` y `plugin config --reset`
requieren una confirmación explícita. En CI, tuberías o modo `--json`, añade `--force`
de forma explícita. Para habilitar/deshabilitar, `--force` también omite las comprobaciones
de plugins documentadas; no es simplemente una opción de visualización. Elegir un plugin
y editar sus campos requiere un terminal interactivo. Usa un nombre explícito y `--set --value`
en automatizaciones. Cancelar cualquier selección o campo editado detiene el proceso sin guardar
una configuración parcial.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
