import type { Command } from 'commander'
import { runRelease, type Request } from '../lib/release.ts'

export function command(program: Command): void {
  program
    .command('release [version]')
    .description('Preview a Kysera release. Only --apply permits release actions')
    .allowExcessArguments(false)
    .option('--dry-run', 'Preview the selected release (default)')
    .option('--apply', 'Execute the reviewed release')
    .option('--registry-only', 'Keep the branch and tag local')
    .option('--managed-registry', 'Use the local Omnitron publisher with --registry-only --resume-from .')
    .option('--skip-publish', 'Prepare sealed archives without uploading packages')
    .option(
      '--resume-from <checkout>',
      'Reuse sealed archives at the exact tagged checkout',
      (value: string, previous: unknown): string => {
        if (previous !== undefined) throw new Error('Specify --resume-from once')
        return value
      }
    )
    .option('--github-release', 'Create the GitHub Release after a successful push and publication')
    .option('--github-only', 'Finish a GitHub Release for an existing remote tag')
    .option('--list-packages', 'List packages without running a release')
    .option('--yes', 'Accept release prompts, still requires --apply for changes')
    .action(async (version: string | undefined, options: Request) => {
      await runRelease(version, options)
    })
}
