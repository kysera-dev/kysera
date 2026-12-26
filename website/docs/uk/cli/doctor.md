---
title: "doctor"
description: "Діагностика стану середовища, конфігурації, драйвера та бази даних"
slug: "/uk/docs/cli/doctor"
locale: "uk"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Одноразова перевірка справності середовища. Використовуйте `kysera doctor`, коли щось працює не так — CLI не знаходить конфігурацію, драйвер не завантажується або міграції поводяться непередбачувано — або як перший крок у CI-пайплайні для швидкого виявлення проблем перед запуском міграцій. Команда перевіряє середовище виконання, пошук і валідацію конфігурації, драйвер бази даних, підключення до бази даних, стан міграцій та встановлені версії пакетів `@kysera/*`, після чого виводить звіт зі статусами pass/warn/fail.

```bash
kysera doctor
```

## Параметри {#options}

| Параметр              | Опис                             |
| --------------------- | -------------------------------- |
| `--json`              | Вивести результат у форматі JSON |
| `-c, --config <path>` | Шлях до файлу конфігурації       |

## Що перевіряється {#what-gets-checked}

Перевірки мають простір імен `<section>.<name>` і згруповані у п'ять розділів:

| Розділ     | Перевірки                                                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Версія Node відповідно до обмеження `engines` у CLI (`>=22.18.0`); платформа/архітектура (повідомляє про Bun під час запуску через Bun)                              |
| `config`   | Який файл конфігурації було обрано під час пошуку (`--config` > `KYSERA_CONFIG` > пошук угору); видимі змінні середовища (`DATABASE_URL`, `.env`); валідація       |
| `drivers`  | Чи можна імпортувати драйвер для налаштованого діалекту (`pg`, `mysql2` або `better-sqlite3`) та яка версія використовується                                          |
| `database` | Підключення із заміром затримки (`SELECT 1`); стан міграцій (наявність таблиці відстеження, кількість виконаних та очікуваних міграцій)                              |
| `versions` | Власна версія CLI та кожен пакет `@kysera/*`, знайдений у `node_modules`, із попередженням у разі розбіжності версій із CLI                                           |

Кожна перевірка звітує про стан замість аварійного завершення: несправне середовище є очікуваними вхідними даними для цієї команди, тому невдала перевірка отримує статус `fail`, а решта розділів продовжують виконуватися. Перевірки, які залежать від відсутньої передумови (база даних не налаштована, база даних недоступна), позначаються як пропущені попередження, а не як помилки.

## Код виходу {#exit-code}

`kysera doctor` завершується з кодом `0`, якщо жодна перевірка не провалилася — попередження допускаються — і з кодом `1` в іншому разі. Завдяки цьому команду можна використовувати безпосередньо як перевірку (gate) у CI.

## Приклад {#example}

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

## Вивід у форматі JSON {#json-output}

З прапорцем `--json` звіт являє собою єдиний об'єкт — `checks` є масивом `{ id, status, detail }`, а `summary` агрегує підрахунки, де `summary.status` відображає найгірший окремий статус:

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

## Рецепти для CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Попередження мають інформаційний характер"}
Очікувані міграції, відсутній файл конфігурації (використовуються значення за замовчуванням) або розбіжність версій `@kysera/*` відображаються як `warn`, а не `fail` — код виходу залишається `0`. Використовуйте суворіший варіант `jq -e '.summary.status == "pass"'`, якщо хочете, щоб попередження також зупиняли збірку.
:::

## Див. також {#see-also}

- [health](/uk/docs/cli/health) — регулярні перевірки стану та метрики після підтвердження справності середовища
- [migrate](/uk/docs/cli/migrate) — дії у відповідь на попередження про очікувані міграції
- [Конфігурація](/uk/docs/cli/configuration) — як працюють пошук і пріоритет конфігурації
