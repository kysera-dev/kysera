import type { Command } from 'commander'
import { verificationLevels, verificationPlan, verify, type VerifyOptions } from '../lib/verify.ts'

export function command(program: Command): void {
  program
    .command('verify')
    .description('Check Kysera locally or run the CI gates in order')
    .option('--ci', 'Run quality, documentation and test gates')
    .option(
      '--level <level>',
      'Run one group from ' + verificationLevels,
      (value: string, previous: unknown): string => {
        if (previous !== undefined) throw new Error('Specify --level once')
        return value
      }
    )
    .option('--dry-run', 'Print the JSON plan without starting a check')
    .allowExcessArguments(false)
    .action(async (options: VerifyOptions) => {
      const plan = verificationPlan(options)
      if (options.dryRun) {
        process.stdout.write(JSON.stringify(plan, null, 2) + '\n')
        return
      }
      await verify(plan)
    })
}
