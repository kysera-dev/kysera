import { fileURLToPath } from 'node:url'
import { workspaceRelease } from '@xec-sh/cli/release'
import { omnitronRegistry } from '@xec-sh/ops/release'
import { verifyCliArchive } from '../lib/cli-archive.ts'

export const command = workspaceRelease({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  repository: 'kysera-dev/kysera',
  scope: '@kysera',
  requiredPackages: ['@kysera/core', '@kysera/cli'],
  registry: omnitronRegistry,
  requiredCI: { workflow: 'ci.yml', branch: 'main' },
  build: {
    executable: 'pnpm',
    args: ['exec', 'xec', 'run', 'release:check'],
    timeoutMs: 3_600_000
  },
  verifyArtifact: verifyCliArchive
})
