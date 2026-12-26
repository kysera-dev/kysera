---
title: "Kysera 릴리스"
description: "태그가 지정된 Kysera 릴리스 배치를 준비하고, CI를 필수로 거친 뒤, Xec를 통해 레지스트리와 GitHub Release를 검증하는 방법입니다."
slug: "/ko/docs/guides/releasing"
locale: "ko"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Kysera 릴리스 {#releasing-kysera}

Kysera는 라이브러리와 `@kysera/cli`를 함께 배포합니다. 하나의 버전,
하나의 커밋, 그리고 하나의 아카이브 세트가 릴리스를 식별합니다. Xec가
레지스트리와 GitHub 모두를 확인할 때까지 해당 아카이브를 보관하세요.

## 사전 요구 사항 {#private-registry-release}

전체 Git 히스토리가 있는 깨끗한 `main` 체크아웃, Node.js 22.18 이상,
`package.json`에 고정된 pnpm 버전, npm 및 `tar`가 준비된 환경에서 작업하세요.
`origin`이 Kysera 저장소를 가리키고 있으며 브랜치와 태그를 푸시할 수 있는지
확인하세요. 또한 워크플로 실행을 조회하고 릴리스를 생성할 수 있는 권한으로
`gh`를 인증하세요.

`VERSION`에는 `v` 접두사 없이 `MAJOR.MINOR.PATCH` 형식의 안정 버전을
설정합니다. CI 외부에서 배포할 때는 로컬 Omnitron 컨트롤러를 사용하세요.
[패키지 설치](/ko/docs/getting-started#prerequisites)와 레지스트리 검증에는
퍼블릭 액세스를 사용합니다.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

13개 라이브러리 전체와 CLI의 인벤토리를 확인하세요. `--yes`를 사용하기 전에
각 `--dry-run` 출력을 검토해야 합니다. 미리보기는 로컬 계획만 검사하므로
변경 사항을 적용하지 않으며 원격 태그, CI, 레지스트리 내용 또는 GitHub Release를
확인할 수 없습니다.

## 원격 Git 변경 사항과 함께 릴리스하기 {#release-with-remote-git-changes}

**1. 로컬에서 준비합니다.** 시작하기 전에 의도한 변경 사항과 릴리스 노트를
커밋하세요. Xec는 버전 변경 사항을 커밋하고, 깨끗한 스냅샷을 검증한 뒤,
아카이브가 검증을 통과하면 로컬 릴리스 태그를 생성합니다.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

`.release-artifacts/<version>/<commit>/`에 있는 커밋, `v$VERSION` 태그 및
`release.json`을 검토하세요. 아카이브와 함께 해당 디렉터리를 백업하세요.
체크아웃은 깨끗한 상태를 유지하고 릴리스 커밋에 두어야 합니다.

**2. 검토된 커밋과 태그를 푸시합니다.** `main` 브랜치에 머무르세요. Xec는
브랜치와 선택한 태그를 `origin`에 원자적으로 푸시합니다. 이 단계에서는
패키지를 배포하거나 GitHub Release를 생성하지 않습니다.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

해당 정확한 커밋에서 `main` 브랜치의 `.github/workflows/ci.yml`에 대한 최신
`push` 실행이 성공할 때까지 기다리세요. 풀 리퀘스트 검사, 태그 빌드 또는
다른 커밋에서의 성공적인 실행은 이 요구 사항을 충족하지 못합니다.

**3. 두 대상에 모두 배포하고 검증합니다.** 원래의 체크아웃과 저장된
아카이브를 사용하세요.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

최종 JSON에서 검토한 버전과 커밋, 예상 패키지 수, `registry`와 `github`가
포함된 `sources`, 그리고 GitHub Release URL을 확인하세요. 태그 푸시만
성공한 상태에서는 릴리스가 완료되지 않은 것입니다.

## 릴리스 경계 및 단계별 동작 {#release-boundaries}

- **준비(Preparation).** 공유 `workspaceRelease` 명령은 퍼블릭 패키지 버전을
  업데이트하고 해당 체인지로그 항목을 확정합니다. 워크스페이스의 고정된
  lockfile과 커밋의 격리된 복사본을 사용합니다. Kysera의
  `xec run release:check`는 `pnpm -r --include-workspace-root rebuild --pending`을
  실행하고, Turbo로 빌드하며, 고정된 버전을 감사(audit)하고, README 예제를
  검사한 뒤 최대 두 개의 Turbo 작업을 병렬로 실행하여 패키지 테스트를 수행합니다.
  감사(audit) 단계는 OSV에 요청을 보냅니다. `--prepare`의 선택적 `--offline`
  플래그는 pnpm 설치를 로컬 스토어로 제한합니다.
- **CLI 인수 테스트(CLI acceptance).** Xec는 패키징된 파일을 검사합니다.
  격리된 컨슈머가 후보 CLI의 압축을 풀고, `--version`으로 실행 파일을 실행하며,
  퍼블릭 API를 임포트하고, 패키징된 선언 파일에 대해 설정 및 시드 타입을
  검사합니다. 검사에 실패하면 로컬 태그 생성이 차단됩니다.
- **배포(Publication).** Xec는 로컬, 원격 및 GitHub 태그 객체를 비교하고,
  저장소와 기존 릴리스를 확인한 다음, 성공적인 CI 실행을 요구합니다. 누락된
  업로드에만 퍼블리셔 세션이 필요합니다. Xec는 전체 배치에 대해 새로 퍼블릭
  다운로드한 패키지의 메타데이터, 배포 채널 및 SHA-512를 검증합니다. 더 최신의
  `latest` 태그는 그대로 유지됩니다.
- **GitHub.** 레지스트리 검증 후 Xec는 누락된 릴리스를 생성하고 이를 다시
  읽어 태그, URL, 배포 상태, 릴리스 유형 및 노트를 확인합니다. 기존 초안이나
  본문이 다른 경우에는 검토가 필요하며, Xec는 이를 수정하지 않고 그대로 둡니다.

GitHub 릴리스 노트에는 패키지 목록과 커밋 히스토리가 포함됩니다. 검증되어
이미 배포된 상위 커밋 이후의 변경 사항만 설명하려면, 두 배포 명령 모두에
해당 전체 소문자 커밋 ID와 함께 `--notes-from`을 추가하세요. 모든 재시도와
GitHub 복구 작업에서 동일한 기준 커밋을 사용해야 합니다.

최신 안정 GitHub Release는 별도의 Pages 배포를 요청합니다. `main`의
**Deploy Documentation** 실행에서 **verify** 작업을 확인하고 해당 Pages
URL을 열어 확인하세요. 재시도하거나 문서 변경 사항을 포함하려면
[웹사이트 배포 가이드](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish)를 따르세요.

CLI 이미지를 빌드하려면 안정 릴리스 태그 `v$VERSION`에서 `cli-image.yml`을
수동으로 디스패치하세요. 이 워크플로는 배포된 릴리스와 CLI 매니페스트를
확인한 후 추가 GitHub Release를 생성하지 않고 `ghcr.io/kysera-dev/cli:$VERSION`을
푸시합니다.

## 부분 릴리스 복구 {#recover-a-partial-release}

먼저 어느 단계까지 완료되었는지 파악하세요. `release.json`, 정확한 아카이브,
그리고 모든 `publication.jsonl` 영수증을 보존하세요. 이미 배포된 태그를
이동하거나 배포된 버전을 덮어쓰지 마세요.

| 마지막으로 확인된 결과 | 다음 조치 |
| --- | --- |
| 태깅 전에 준비 단계 실패 | 로컬 커밋과 첫 번째로 실패한 검사를 확인하세요. 원인을 수정하고 준비 단계를 다시 검토하세요. |
| 푸시 결과가 불확실함 | `origin`과 브랜치 및 태그를 비교하세요. 필요하면 동일한 커밋에서 `--push`를 반복하세요. |
| CI가 대기 중이거나 실패함 | 정확한 커밋에서 push 실행이 성공할 때까지 기다리세요. 소스가 변경되면 새 후보를 만들어야 합니다. |
| 업로드 또는 GitHub 요청의 응답이 손실됨 | 동일한 `--ship --managed-registry` 작업을 반복하세요. `--resume --managed-registry`도 동일한 경로를 선택합니다. |
| 저장된 아카이브가 없거나 다이제스트가 다름 | 백업에서 원래 배치를 복원하세요. 배포된 바이트가 충돌하면 작업을 중단하고 새 버전을 선택하기 전에 조사하세요. |

업로드는 개별적으로 가시성을 갖습니다. 재시도 시 Xec는 누락된 패키지를
전송하기 전에 기존 패키지와 기록된 업로드를 먼저 확인합니다. 레지스트리가
아직 업로드를 인덱싱 중이라면 영수증을 보관하고 나중에 검증을 다시 시도하세요.

**GitHub 전용 복구.** 원격 태그는 존재하고 전체 패키지 세트가 이미 배포된
경우에 사용합니다. 먼저 로컬 계획을 검토하세요.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

확인된 명령은 누락된 GitHub Release를 생성할 수 있습니다. 업로드, 퍼블리셔
세션 요청, 태그 이동 또는 새 CI 실행 없이도 배포된 배치를 익명으로 다시
검사합니다. 누락된 패키지가 있으면 복구가 차단됩니다. 불완전한 업로드를
마무리하려면 일반 배포 경로를 사용하세요.

최신 도구에서 이전 릴리스를 복구하려면 두 GitHub 전용 명령 모두에
`--workspace /path/to/clean-tagged-checkout`을 추가하세요. 이 과거
체크아웃에는 원래 태그, 커밋 및 저장된 배치가 포함되어 있어야 합니다.
이 옵션은 `--github-only`에만 적용됩니다.

## 도구 검증 {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

로컬 검사는 프로젝트 명령과 README 예제를 다룹니다. 테스트 그룹은 워크스페이스
스위트도 실행합니다. 별도의 통합 환경에 대해서는
[여러 데이터베이스 간 테스트](/ko/docs/guides/multi-database#testing-across-databases)를 참조하세요.
