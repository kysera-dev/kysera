---
title: "repository"
description: "리포지토리 인트로스펙션 및 관리"
slug: "/ko/docs/cli/repository"
locale: "ko"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

리포지토리 클래스를 분석하고 검증하기 위한 리포지토리 인트로스펙션 및 관리 도구입니다.

## 명령어 {#commands}

| 명령어     | 설명                                   |
| ---------- | -------------------------------------- |
| `list`     | 프로젝트의 모든 리포지토리 클래스 나열 |
| `inspect`  | 리포지토리 상세 검사                   |
| `validate` | 데이터베이스와 스키마 비교 검증        |
| `methods`  | 사용 가능한 리포지토리 메서드 표시     |

## list {#list}

프로젝트에서 찾은 모든 리포지토리 클래스를 나열합니다.

```bash
kysera repository list [options]
```

### 옵션 {#options}

| 옵션                     | 설명                                                   |
| ------------------------ | ------------------------------------------------------ |
| `-d, --directory <path>` | 스캔할 디렉터리 (기본값: src)                          |
| `-p, --pattern <glob>`   | 일치시킬 파일 패턴 (기본값: \**/*Repository.ts)        |
| `--show-methods`         | 리포지토리 메서드 표시                                 |
| `--show-schemas`         | 엔티티 스키마 표시                                     |
| `--json`                 | JSON으로 출력                                          |
| `--config <path>`        | 설정 파일 경로                                         |

### 예제 {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### 출력 {#output}

**테이블 보기 (기본값):**

| 리포지토리     | 테이블 | 경로                        | 메서드 | 기능  |
| -------------- | ------ | --------------------------- | ------ | ----- |
| UserRepository | users  | src/repos/UserRepository.ts | 12     | V P S |

기능 표시기:

- `V` - 유효성 검사 포함 (Zod/Valibot)
- `P` - 페이지네이션 포함
- `S` - 소프트 삭제 포함

**상세 보기 (`--show-methods` 또는 `--show-schemas` 사용 시):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### 요약 {#summary}

이 명령어는 다음 항목을 포함한 요약을 제공합니다:

- 발견된 총 리포지토리 수
- 유효성 검사가 포함된 비율
- 페이지네이션이 포함된 비율
- 소프트 삭제가 포함된 비율

## inspect {#inspect}

특정 리포지토리를 상세히 검사합니다.

```bash
kysera repository inspect [options]
```

리포지토리는 `-f/--file` 또는 `-c/--className`으로 선택하며, 위치 인자(positional argument)는 없습니다.

### 옵션 {#options-1}

| 옵션                     | 설명                           |
| ------------------------ | ------------------------------ |
| `-f, --file <path>`      | 검사할 리포지토리 파일         |
| `-c, --className <name>` | 리포지토리 클래스 이름         |
| `--show-ast`             | 추상 구문 트리(AST) 표시       |
| `--show-dependencies`    | 종속성 그래프 표시             |
| `--show-complexity`      | 복잡도 지표 표시               |
| `--show-database`        | 데이터베이스 테이블 정보 표시  |
| `--json`                 | JSON으로 출력                  |
| `--config <path>`        | 설정 파일 경로                 |

### 예제 {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### 출력 {#output-1}

검사 결과에는 다음이 포함됩니다:

- 파일 경로 및 위치
- 테이블 이름
- 엔티티 타입
- 시그니처를 포함한 모든 메서드
- 종속성
- 사용된 플러그인
- 유효성 검사 스키마 세부 정보

## validate {#validate}

리포지토리 스키마를 실제 데이터베이스 스키마와 비교하여 검증합니다.

```bash
kysera repository validate [options]
```

### 옵션 {#options-2}

| 옵션                     | 설명                                            |
| ------------------------ | ----------------------------------------------- |
| `-d, --directory <path>` | 스캔할 디렉터리 (기본값: src)                   |
| `-p, --pattern <glob>`   | 일치시킬 파일 패턴 (기본값: \**/*Repository.ts) |
| `--fix`                  | 문제 자동 수정 시도                             |
| `--force`                | 프롬프트 없이 자동 수정 확인                    |
| `--strict`               | 엄격한 검증 (경고 발생 시 실패)                 |
| `--show-details`         | 상세 검증 결과 표시                             |
| `--json`                 | JSON으로 출력                                   |
| `--config <path>`        | 설정 파일 경로                                  |

### 예제 {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### 검증 항목 {#validation-checks}

검증기는 다음 항목을 확인합니다:

| 검사 항목        | 설명                                                          |
| ---------------- | ------------------------------------------------------------- |
| 컬럼 존재 여부   | 스키마 프로퍼티가 데이터베이스 컬럼과 일치하는지 확인         |
| 타입 호환성      | TypeScript 타입이 SQL 타입과 일치하는지 확인                  |
| Nullable 필드    | 선택적(optional) 프로퍼티가 NULL 제약 조건과 일치하는지 확인  |
| 기본 키          | ID 필드가 기본 키(primary key) 정의와 일치하는지 확인         |
| 외래 키          | 참조가 외래 키(foreign key) 제약 조건과 일치하는지 확인       |

### 출력 {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

모든 리포지토리에서 사용 가능한 메서드를 표시합니다.

```bash
kysera repository methods [options]
```

### 옵션 {#options-3}

| 옵션                      | 설명                                                              |
| ------------------------- | ----------------------------------------------------------------- |
| `-r, --repository <name>` | 리포지토리 클래스 이름                                            |
| `-f, --file <path>`       | 리포지토리 파일 경로                                              |
| `-g, --group-by <type>`   | 그룹화 기준: visibility, type, category (기본값: visibility)      |
| `--filter <pattern>`      | 이름 패턴으로 메서드 필터링                                       |
| `--show-signatures`       | 전체 메서드 시그니처 표시                                         |
| `--show-examples`         | 사용 예제 표시                                                    |
| `--show-complexity`       | 복잡도 지표 표시                                                  |
| `--markdown`              | Markdown 문서 형식으로 출력                                       |
| `--json`                  | JSON으로 출력                                                     |
| `--config <path>`         | 설정 파일 경로                                                    |

### 예제 {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### 출력 {#output-3}

**기본 보기:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**시그니처 포함:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## 사용 사례 {#use-cases}

### 코드 리뷰 {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### 데이터베이스 동기화 {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### 문서화 {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### 온보딩 {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## 설정 {#configuration}

repository 명령어는 `-d/--directory`(기본값: `src`)로 지정된 디렉터리를 `-p/--pattern` glob(기본값: `**/*Repository.ts`)으로 스캔합니다. 생성된 코드의 출력 위치는 `kysera.config.ts`의 `generate` 섹션에서 가져옵니다:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## 참고 {#see-also}

- [Generate 명령어](/ko/docs/cli/generate) - 리포지토리 코드 생성
- [@kysera/repository](/ko/docs/api/repository) - 리포지토리 API
- [리포지토리 패턴](/ko/docs/core-concepts/repository-pattern) - 리포지토리 개념
