import { fileURLToPath } from 'node:url'
import { releaseCommand, type ReleaseCommand } from '@xec-sh/ops/release'
import { parseArgs } from '../../scripts/release-options.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
export interface Request {
  dryRun?: boolean
  apply?: boolean
  registryOnly?: boolean
  managedRegistry?: boolean
  skipPublish?: boolean
  resumeFrom?: string
  githubRelease?: boolean
  githubOnly?: boolean
  listPackages?: boolean
  yes?: boolean
}

function releaseArguments(version: string | undefined, request: Request): string[] {
  const args: string[] = []
  if (version !== undefined) args.push('--version', version)
  if (request.dryRun || !request.apply) args.push('--dry-run')
  if (request.apply) args.push('--apply')
  if (request.listPackages) args.push('--list-packages')
  if (request.registryOnly) args.push('--registry-only')
  if (request.managedRegistry) args.push('--managed-registry')
  if (request.skipPublish) args.push('--skip-publish')
  if (request.resumeFrom !== undefined) args.push('--resume-from', request.resumeFrom)
  if (request.githubRelease) args.push('--github-release')
  if (request.githubOnly) args.push('--github-only')
  if (request.yes) args.push('--yes')
  return args
}

export async function runRelease(
  version: string | undefined,
  request: Request,
  run: ReleaseCommand = releaseCommand
): Promise<void> {
  const args = releaseArguments(version, request)
  // Use the worker's parser both here and at the process boundary.
  const options = parseArgs(args)
  const interactive = !options.dryRun && process.stdin.isTTY
  const eventOptions: Parameters<ReleaseCommand>[3] = interactive
    ? { interactive: true }
    : {
        outputLimit: 64 * 1024,
        onEvent(event) {
          if (event.type === 'command-output') process[event.stream].write(event.text)
        }
      }
  await run(root, process.execPath, ['--import', 'tsx', 'scripts/release.ts', ...args], {
    ...eventOptions,
    timeoutMs: options.dryRun ? 15 * 60_000 : 12 * 60 * 60_000
  })
}
