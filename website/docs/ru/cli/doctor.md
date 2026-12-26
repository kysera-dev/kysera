---
title: "doctor"
description: "Диагностика окружения, конфигурации, драйвера и состояния базы данных"
slug: "/ru/docs/cli/doctor"
locale: "ru"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Разовая проверка работоспособности окружения. Запускайте `kysera doctor`, когда что-то работает не так — CLI не находит конфигурацию, драйвер не загружается, миграции ведут себя неожиданно — или как первый шаг в CI-конвейере, чтобы быстро выявить проблемы до запуска миграций. Команда проверяет среду выполнения, поиск и валидацию конфигурации, драйвер базы данных, подключение к базе данных, состояние миграций и установленные версии пакетов `@kysera/*`, после чего выводит отчёт со статусами pass/warn/fail.

```bash
kysera doctor
```

## Опции {#options}

| Опция                 | Описание                         |
| --------------------- | -------------------------------- |
| `--json`              | Вывод в формате JSON             |
| `-c, --config <path>` | Путь к файлу конфигурации        |

## Что проверяется {#what-gets-checked}

Проверки имеют пространство имён `<section>.<name>` и сгруппированы в пять разделов:

| Раздел     | Проверки                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `runtime`  | Версия Node относительно ограничения `engines` CLI (`>=22.18.0`); платформа/архитектура (сообщает о Bun при запуске под Bun)                     |
| `config`   | Какой файл конфигурации победил при поиске (`--config` > `KYSERA_CONFIG` > поиск вверх); видимые переменные окружения (`DATABASE_URL`, `.env`); валидация |
| `drivers`  | Импортируется ли драйвер для настроенного диалекта (`pg`, `mysql2` или `better-sqlite3`) и какая версия разрешается                                |
| `database` | Подключение с измерением задержки (`SELECT 1`); состояние миграций (наличие таблицы отслеживания, количество выполненных и ожидающих миграций)     |
| `versions` | Собственная версия CLI и все пакеты `@kysera/*`, найденные в `node_modules`, с предупреждением при расхождении версий относительно CLI           |

Каждая проверка возвращает статус, не прерывая выполнение: сломанное окружение — ожидаемый сценарий для этой команды, поэтому неудачная проверка получает статус `fail`, а остальные разделы продолжают выполняться. Проверки, зависящие от отсутствующего предварительного условия (база данных не настроена, база данных недоступна), отображаются как пропущенные предупреждения, а не ошибки.

## Код возврата {#exit-code}

`kysera doctor` завершается с кодом `0`, если ни одна проверка не завершилась со статусом `fail` — предупреждения допускаются — и с кодом `1` в противном случае. Благодаря этому команду можно напрямую использовать как проверку в CI.

## Пример {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## Вывод в формате JSON {#json-output}

С флагом `--json` отчёт представляет собой единый объект — `checks` содержит массив `{ id, status, detail }`, а `summary` агрегирует счётчики, где `summary.status` соответствует наихудшему статусу среди отдельных проверок:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## Рецепты для CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Предупреждения носят информационный характер"}
Ожидающие миграции, отсутствие файла конфигурации (используются значения по умолчанию) или расхождение версий `@kysera/*` отображаются со статусом `warn`, а не `fail` — код возврата остаётся `0`. Используйте более строгий вариант `jq -e '.summary.status == "pass"'`, если хотите, чтобы предупреждения также завершали сборку с ошибкой.
:::

## Смотрите также {#see-also}

- [health](/ru/docs/cli/health) — периодические проверки работоспособности и метрики, когда окружение уже настроено корректно
- [migrate](/ru/docs/cli/migrate) — обработка предупреждения об ожидающих миграциях
- [Конфигурация](/ru/docs/cli/configuration) — как работает поиск и приоритет конфигурации
