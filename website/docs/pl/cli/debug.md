---
title: "debug"
description: "Narzędzia do debugowania i analizy wydajności"
slug: "/pl/docs/cli/debug"
locale: "pl"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Narzędzia do debugowania i analizy wydajności zapytań SQL oraz operacji bazodanowych.

:::warning{title="Przekazuj zapytania przez --query, a nie -q"}
Krótka flaga `-q` jest przechwytywana przez globalną flagę trybu cichego, dlatego polecenie `kysera debug profile -q "SELECT 1"` kończy się błędem „too many arguments”. Zawsze używaj pełnej formy `--query` (tak jak w poniższych przykładach).
:::

## Polecenia {#commands}

| Polecenie         | Opis                                                             |
| ----------------- | ---------------------------------------------------------------- |
| `sql`             | Monitorowanie i debugowanie zapytań SQL w czasie rzeczywistym    |
| `profile`         | Profilowanie zapytań i analiza wydajności                        |
| `errors`          | Analiza błędów i diagnostyka                                     |
| `circuit-breaker` | Status i zarządzanie wyłącznikiem obwodu (circuit breaker)       |
| `analyzer`        | Analizator wzorców zapytań                                       |

## sql {#sql}

Monitorowanie i debugowanie zapytań SQL w czasie rzeczywistym.

```bash
kysera debug sql [options]
```

### Opcje {#options}

| Opcja                       | Opis                                                             |
| --------------------------- | ---------------------------------------------------------------- |
| `-w, --watch`               | Tryb obserwacji — monitorowanie zapytań w czasie rzeczywistym    |
| `-f, --filter <pattern>`    | Filtrowanie zapytań według wzorca (wyrażenie regularne)          |
| `-h, --highlight <keyword>` | Podświetlanie określonych słów kluczowych                        |
| `--show-params`             | Wyświetlanie parametrów zapytania                                |
| `--show-duration`           | Wyświetlanie czasu wykonania zapytania                           |
| `-l, --limit <n>`           | Limit liczby wyświetlanych zapytań (domyślnie: 50)               |
| `-c, --config <path>`       | Ścieżka do pliku konfiguracyjnego                                |

### Przykłady {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Wynik {#output}

W trybie obserwacji każde zapytanie jest wyświetlane wraz z:

- Znacznikiem czasu
- Identyfikatorem zapytania i statusem (✓ sukces / ✗ błąd)
- Czasem wykonania (jeśli podano `--show-duration`)
- Liczbą wierszy
- Zapytaniem SQL z podświetlaniem składni
- Parametrami (jeśli podano `--show-params`)

Polecenie wyświetla również statystyki podsumowujące:

- Najczęstsze wzorce zapytań według częstotliwości
- Wolne zapytania (>1s)
- Nieudane zapytania wraz z błędami
- Wskaźnik powodzenia, średni czas wykonania, czas wykonania P95

## profile {#profile}

Profilowanie zapytań i analiza wydajności za pomocą metryk statystycznych.

```bash
kysera debug profile [options]
```

### Opcje {#options-1}

| Opcja                    | Opis                                                           |
| ------------------------ | -------------------------------------------------------------- |
| `-q, --query <sql>`      | Zapytanie SQL do sprofilowania                                 |
| `-t, --table <name>`     | Profilowanie zapytań dla konkretnej tabeli                     |
| `-o, --operation <type>` | Typ operacji: select, insert, update, delete                   |
| `-i, --iterations <n>`   | Liczba iteracji (domyślnie: 100)                               |
| `-w, --warmup <n>`       | Liczba przebiegów rozgrzewających (domyślnie: 10)              |
| `--show-plan`            | Wyświetlenie planu wykonania zapytania                         |
| `--compare <query>`      | Porównanie z innym zapytaniem                                  |
| `--json`                 | Wynik w formacie JSON                                          |
| `-c, --config <path>`    | Ścieżka do pliku konfiguracyjnego                                |

### Przykłady {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Wynik {#output-1}

Wyniki profilowania obejmują:

**Metryki wydajności:**

- Średni czas wykonania
- Minimalny/maksymalny czas wykonania
- Percentyle P50 (mediana), P95, P99
- Odchylenie standardowe

**Rozkład czasu odpowiedzi:**

- Histogram przedstawiający rozkład czasów

**Plan wykonania** (z `--show-plan`):

- PostgreSQL: wynik EXPLAIN ANALYZE
- MySQL: wynik EXPLAIN
- SQLite: wynik EXPLAIN QUERY PLAN

**Analiza:**

- Ocena wydajności (doskonała/dobra/umiarkowana/słaba)
- Ocena spójności na podstawie odchylenia standardowego

## errors {#errors}

Analiza błędów i diagnostyka.

```bash
kysera debug errors [options]
```

### Opcje {#options-2}

| Opcja                    | Opis                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `-s, --since <datetime>` | Wyświetlenie błędów od podanej daty i czasu (ISO 8601)                |
| `--until <datetime>`     | Wyświetlenie błędów do podanej daty i czasu (ISO 8601)                |
| `-l, --limit <n>`        | Limit liczby wyników (domyślnie: 100)                                 |
| `-p, --pattern <regex>`  | Filtrowanie błędów według wzorca                                      |
| `-g, --group-by <field>` | Grupowanie według: error, table, operation, user (domyślnie: error)   |
| `--show-queries`         | Wyświetlanie zapytań kończących się błędem                            |
| `--json`                 | Wynik w formacie JSON                                                 |
| `-c, --config <path>`    | Ścieżka do pliku konfiguracyjnego                                       |

### Przykłady {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Status i zarządzanie wyłącznikiem obwodu (circuit breaker).

```bash
kysera debug circuit-breaker [options]
```

### Opcje {#options-3}

| Opcja                  | Opis                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `-a, --action <type>`  | Akcja: status, reset, open, close (domyślnie: status)            |
| `-s, --service <name>` | Nazwa usługi: database, cache, api                               |
| `-w, --watch`          | Tryb obserwacji — monitorowanie w czasie rzeczywistym            |
| `--force`              | Potwierdzenie resetu bez pytania użytkownika                     |
| `--json`               | Wynik w formacie JSON                                            |
| `-c, --config <path>`  | Ścieżka do pliku konfiguracyjnego                                |

### Przykłady {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Stany wyłącznika obwodu {#circuit-breaker-states}

| Stan        | Opis                                                                         |
| ----------- | ---------------------------------------------------------------------------- |
| `CLOSED`    | Normalne działanie, żądania są przepuszczane                                 |
| `OPEN`      | Obwód otwarty, żądania kończą się natychmiastowym błędem (fail fast)         |
| `HALF_OPEN` | Sprawdzanie, czy usługa odzyskała sprawność                                  |

Resetowanie wymaga jawnego użycia `--force` w trybie nieinteraktywnym lub JSON.
Odczyty i zapisy korzystają z tej samej bazy danych z pliku `--config`; modyfikowane
są tylko wybrane usługi. Sukces jest raportowany po zakończeniu zapisu. Brak stanu
jest zgłaszany jako pusta obserwacja, a błędy połączenia lub zapisu kończą polecenie
niepowodzeniem zamiast generować domyślnych zdrowych wartości.

Tryb `--watch` to interaktywny widok statusu. Ponownie odczytuje wybraną bazę danych
sekundę po każdym zakończonym odświeżeniu, dzięki czemu zapytania nigdy nie nakładają
się na siebie, a wolny lub nieudany odczyt nie może zostać wyświetlony jako świeża,
poprawna migawka. Sygnał Ctrl+C lub SIGTERM zatrzymuje widok po wyczyszczeniu
wszystkich trwających odczytów. Automatyzacja JSON korzysta z pojedynczych migawek
`--json`; łączenie opcji JSON lub mutacji z `--watch` jest odrzucane przed
nawiązaniem połączenia. Progi błędów i interwały ponawiania są odczytywane z
utrwalonego stanu środowiska uruchomieniowego; to polecenie ich nie konfiguruje.

## analyzer {#analyzer}

Analizator zapytań do identyfikowania możliwości optymalizacji, użycia indeksów oraz szczegółów wydajności.

```bash
kysera debug analyzer [options]
```

### Opcje {#options-4}

| Opcja                 | Opis                                                         |
| --------------------- | ------------------------------------------------------------ |
| `-q, --query <sql>`   | Zapytanie SQL do analizy                                     |
| `-t, --table <name>`  | Analiza zapytań dla konkretnej tabeli                        |
| `-e, --explain`       | Wyświetlenie planu wykonania                                 |
| `-s, --suggestions`   | Wyświetlanie sugestii optymalizacji (domyślnie: true)        |
| `-i, --indexes`       | Analiza użycia indeksów                                      |
| `--statistics`        | Wyświetlanie statystyk tabeli                                |
| `--json`              | Wynik w formacie JSON                                        |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                            |

### Przykłady {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Wynik {#output-2}

**Analiza zapytania:**

- Szacowany koszt i liczba wierszy
- Rekomendacje indeksów
- Wykrywanie brakujących indeksów
- Ocena złożoności zapytania

**Analiza indeksów (z `--indexes`):**

- Statystyki użycia indeksów
- Nieużywane indeksy
- Zduplikowane indeksy
- Zalecane indeksy

**Statystyki tabeli (z `--statistics`):**

- Liczba wierszy
- Rozmiar tabeli
- Rozmiar indeksów
- Średni rozmiar wiersza

## Konfiguracja {#configuration}

Polecenia debugowania korzystają z konfiguracji bazy danych z pliku `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Wymagania {#requirements}

Niektóre funkcje debugowania wymagają dodatkowej konfiguracji:

### Tabela logowania zapytań {#query-logging-table}

Dla `debug sql` bez trybu obserwacji:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Wtyczka Kysera Debug {#kysera-debug-plugin}

Aby włączyć automatyczne logowanie zapytań, owiń bazę danych za pomocą `withDebug` z pakietu `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Można również podać własny `logger`, aby kierować logi do własnego systemu logowania.

## Zobacz też {#see-also}

- [Polecenia Health](/pl/docs/cli/health) - Monitorowanie stanu bazy danych
- [@kysera/debug](/pl/docs/api/debug) - API wtyczki debugowania
- [@kysera/infra](/pl/docs/api/infra) - Wyłącznik obwodu (circuit breaker) i odporność
