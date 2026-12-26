import { parseArgs as parse } from 'node:util'
import semver from 'semver'

export interface ReleaseOptions {
  version: string | undefined
  resumeFrom: string | undefined
  registryOnly: boolean
  managedRegistry: boolean
  githubRelease: boolean
  githubOnly: boolean
  skipPublish: boolean
  listPackages: boolean
  dryRun: boolean
  yes: boolean
}

/** One policy for the Xec command and its isolated release worker. */
export function parseArgs(args: string[]): ReleaseOptions {
  const { values, tokens } = parse({
    args,
    strict: true,
    allowPositionals: false,
    tokens: true,
    options: {
      version: { type: 'string' },
      'resume-from': { type: 'string' },
      'list-packages': { type: 'boolean' },
      'skip-publish': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      apply: { type: 'boolean' },
      yes: { type: 'boolean' },
      'github-only': { type: 'boolean' },
      'github-release': { type: 'boolean' },
      'registry-only': { type: 'boolean' },
      'managed-registry': { type: 'boolean' }
    }
  })
  const seen = new Set<string>()
  for (const token of tokens) {
    if (token.kind !== 'option') throw new Error('Unexpected release argument')
    if (seen.has(token.name)) throw new Error('Specify --' + token.name + ' once')
    seen.add(token.name)
  }
  if (values.apply && values['dry-run'])
    throw new Error('--dry-run and --apply are mutually exclusive')
  const { version } = values
  const resumeFrom = values['resume-from']
  const registryOnly = values['registry-only'] === true
  const managedRegistry = values['managed-registry'] === true
  const githubRelease = values['github-release'] === true
  const githubOnly = values['github-only'] === true
  const skipPublish = values['skip-publish'] === true
  const listPackages = values['list-packages'] === true
  if (listPackages) {
    if ([...seen].some(flag => flag !== 'list-packages' && flag !== 'dry-run'))
      throw new Error('--list-packages is read-only')
  } else if (!version || semver.valid(version) !== version)
    throw new Error('Expected an exact canonical release version')
  if (
    resumeFrom !== undefined &&
    (!resumeFrom.trim() || resumeFrom.startsWith('-') || skipPublish || githubOnly)
  )
    throw new Error('--resume-from requires one checkout and cannot skip publication')
  if (managedRegistry && (!registryOnly || resumeFrom !== '.' || !version || semver.prerelease(version)))
    throw new Error('--managed-registry requires a stable version and --registry-only --resume-from .')
  if (registryOnly && (githubRelease || githubOnly))
    throw new Error('--registry-only excludes GitHub changes')
  if (registryOnly && values.apply && !skipPublish && !resumeFrom)
    throw new Error('Prepare with --skip-publish or publish sealed archives with --resume-from')
  if ((githubOnly && githubRelease) || ((githubRelease || githubOnly) && skipPublish))
    throw new Error('Conflicting GitHub release options')
  return {
    version,
    resumeFrom,
    registryOnly,
    managedRegistry,
    githubRelease,
    githubOnly,
    skipPublish,
    listPackages,
    dryRun: values.apply !== true,
    yes: values.yes === true
  }
}
