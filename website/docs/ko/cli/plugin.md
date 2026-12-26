---
title: "plugin"
description: "플러그인 관리 및 설정 도구"
slug: "/ko/docs/cli/plugin"
locale: "ko"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Kysera 플러그인을 탐색, 활성화 및 설정하기 위한 플러그인 관리 및 설정 도구입니다.

## 명령어 {#commands}

| 명령어 | 설명 |
| ------ | ---- |
| `list` | 사용 가능하거나 설치된 플러그인 목록 표시 |
| `enable` | 플러그인 활성화 |
| `disable` | 플러그인 비활성화 |
| `config` | 플러그인 설정 구성 |

## list {#list}

기본 목록 조회는 `node_modules/@kysera` 아래에 설치된 패키지와 로컬 `plugins/` 항목을 검사합니다. `--available`은 내장 카탈로그를 표시하며, 여기에 포함된 예제 버전은 레지스트리 버전과 다를 수 있습니다. 두 플래그를 모두 지정하면 `--installed`가 우선 적용됩니다.

```bash
kysera plugin list [options]
```

### 옵션 {#options}

| 옵션 | 설명 |
| ---- | ---- |
| `--installed` | 설치된 플러그인만 표시 |
| `--available` | 내장 카탈로그 표시 |
| `--enabled` | 활성화된 플러그인만 표시 |
| `--disabled` | 비활성화된 플러그인만 표시 |
| `-c, --category <type>` | 카테고리별 필터링 |
| `-s, --search <query>` | 이름 또는 설명으로 플러그인 검색 |
| `--show-details` | 상세 플러그인 정보 표시 |
| `--json` | JSON 형식으로 출력 |
| `--config <path>` | 설정 파일 경로 |

### 플러그인 카테고리 {#plugin-categories}

| 카테고리 | 설명 |
| -------- | ---- |
| `database` | 데이터베이스 수준 플러그인 |
| `schema` | 스키마 수정 플러그인 |
| `query` | 쿼리 향상 플러그인 |
| `audit` | 감사 및 로깅 플러그인 |
| `cache` | 캐싱 플러그인 |
| `validation` | 유효성 검사 플러그인 |

### 예제 {#examples}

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

### 출력 {#output}

로컬 목록은 패키지 매니페스트에서 이름과 버전을 가져옵니다. 추가 메타데이터를 확인하려면 가능한 경우 `--show-details`를 사용하세요. 표시되는 활성화 상태는 로드된 설정을 반영합니다. 런타임 동작을 확인하려면 애플리케이션의 executor 설정을 확인하세요.

### 플러그인 상태 {#plugin-status}

| 상태 | 표시 기호 | 설명 |
| ---- | --------- | ---- |
| Enabled | ● | 설정에서 활성화됨 |
| Disabled | ● | 플러그인이 설치되어 있으나 비활성 상태임 |
| Installed | ● | 플러그인이 설치되어 있으나 상태를 알 수 없음 |
| Available | ◯ | 내장 카탈로그에 나열됨 |

## enable {#enable}

설치된 플러그인을 활성화합니다.

```bash
kysera plugin enable [name] [options]
```

### 인자 {#arguments}

| 인자 | 설명 |
| ---- | ---- |
| `name` | 플러그인 이름 (예: @kysera/audit); `--all` 사용 시 선택 사항 |

### 옵션 {#options-1}

| 옵션 | 설명 |
| ---- | ---- |
| `--all` | 설치된 모든 플러그인 활성화 |
| `-f, --force` | 검사 없이 강제 활성화 |
| `--configure` | 활성화 후 플러그인 설정 |
| `--restart` | 재시작 안내 메시지 표시 |
| `--json` | JSON 형식으로 출력 |
| `--config <path>` | 설정 파일 경로 |

### 예제 {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### 동작 효과 {#effect}

CLI가 플러그인의 유효성을 검사하고 선택한 설정 파일에 활성화 상태를 저장합니다. `--restart`는 안내 메시지를 출력합니다. 필요한 경우 애플리케이션에 새 설정을 적용하고 별도로 재시작하세요.

## disable {#disable}

패키지를 제거하지 않고 활성화된 플러그인을 비활성화합니다.

```bash
kysera plugin disable [name] [options]
```

### 인자 {#arguments-1}

| 인자 | 설명 |
| ---- | ---- |
| `name` | 플러그인 이름 (예: @kysera/audit); `--all` 사용 시 선택 사항 |

### 옵션 {#options-2}

| 옵션 | 설명 |
| ---- | ---- |
| `--all` | 활성화된 모든 플러그인 비활성화 |
| `-f, --force` | 종속성 검사 없이 강제 비활성화 |
| `--keep-config` | 플러그인 설정 유지 |
| `--restart` | 재시작 안내 메시지 표시 |
| `--json` | JSON 형식으로 출력 |
| `--config <path>` | 설정 파일 경로 |

### 예제 {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### 동작 효과 {#effect-1}

CLI는 `enabled: false`를 저장하고 패키지는 설치된 상태로 유지합니다. 설정을 유지하려면 `--keep-config`를 사용하세요. 실행 중인 애플리케이션은 설정을 다시 로드할 때까지 기존 플러그인을 계속 사용합니다.

## config {#config}

플러그인 설정을 구성합니다.

```bash
kysera plugin config [name] [options]
```

### 인자 {#arguments-2}

| 인자 | 설명 |
| ---- | ---- |
| `name` | 플러그인 이름 (예: @kysera/soft-delete) |

### 옵션 {#options-3}

| 옵션 | 설명 |
| ---- | ---- |
| `-g, --get <key>` | 설정 값 조회 |
| `-s, --set <key>` | 설정 키 지정 |
| `--value <value>` | `--set`으로 지정한 키에 대한 값 |
| `--reset` | 기본 설정으로 초기화 |
| `--force` | 확인 프롬프트 없이 초기화 승인 |
| `--show` | 현재 설정 표시 |
| `--edit` | 대화형으로 설정 편집 |
| `--validate` | 설정 유효성 검사 |
| `--export <file>` | 파일로 설정 내보내기 |
| `--import <file>` | 파일에서 설정 가져오기 |
| `--json` | JSON 형식으로 출력 |
| `--config <path>` | 설정 파일 경로 |

값을 설정할 때는 `--set <key> --value <value>` 쌍을 사용합니다. 한 번의 호출당 하나의 키만 설정할 수 있으므로 추가 키를 설정하려면 명령을 다시 실행하세요.

### 예제 {#examples-3}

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

### kysera.config.ts에서의 설정 {#configuration-in-kyseraconfigts}

플러그인 설정은 설정 파일 내의 `softDelete`, `timestamps`, `audit`, `rls` 키 아래에 저장됩니다:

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

## 공식 플러그인 {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

자동 필터링이 포함된 소프트 삭제(soft delete) 지원 플러그인입니다.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

자동 `created_at` 및 `updated_at` 타임스탬프 관리 플러그인입니다.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

포괄적인 감사 로깅 플러그인입니다.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

멀티테넌트 애플리케이션을 위한 행 수준 보안(Row-Level Security) 플러그인입니다.

```bash
kysera plugin enable @kysera/rls
```

## 커스텀 플러그인 {#custom-plugins}

`plugins/` 디렉터리에 커스텀 플러그인을 생성할 수 있습니다:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

커스텀 플러그인은 `kysera plugin list`에 의해 자동으로 검색됩니다.

## 관련 문서 {#see-also}

- [플러그인 개요](/ko/docs/plugins/overview) - 플러그인 아키텍처
- [@kysera/soft-delete](/ko/docs/plugins/soft-delete) - 소프트 삭제 플러그인
- [@kysera/audit](/ko/docs/plugins/audit) - 감사 로깅 플러그인
- [@kysera/timestamps](/ko/docs/plugins/timestamps) - 타임스탬프 플러그인
- [플러그인 작성 가이드](/ko/docs/plugins/authoring-guide) - 커스텀 플러그인 생성

## 비대화형 사용 및 취소 {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` 및 `plugin config --reset`은
명시적인 확인을 요구합니다. CI, 파이프 또는 `--json` 모드에서는 `--force`를
명시적으로 추가하세요. enable/disable의 경우 `--force`는 단순한 표시 옵션이
아니며 문서화된 플러그인 검사도 우회합니다. 플러그인을 선택하고 필드를 편집하려면
대화형 터미널이 필요합니다. 자동화 환경에서는 명시적인 이름과 `--set --value`를
사용하세요. 선택 또는 편집 중인 필드를 취소하면 부분적인 설정을 저장하지 않고
중단됩니다.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
