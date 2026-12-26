// Verify the public archive before running any package-manager code.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { devNull } from 'node:os';
import { join } from 'node:path';

const registry = 'https://registry.omnitron.dev/';

async function installManager(location: string) {
  const { packageManager } = JSON.parse(await readFile('package.json', 'utf8'));
  const version = typeof packageManager === 'string' && /^pnpm@(\d+\.\d+\.\d+)$/.exec(packageManager)?.[1];
  if (!version) throw new Error('Expected an exact pnpm version');
  const lock = (await readFile('pnpm-lock.yaml', 'utf8')).replaceAll('\r\n', '\n').split('\n---\n')[0];
  if (!lock?.includes('    packageManagerDependencies:\n      pnpm:\n        specifier: ' + version +
    '\n        version: ' + version + '\n')) throw new Error('Package manager lock mismatch');
  const name = '@pnpm/exe.' + process.platform + '-' + process.arch;
  const relative = name + '/-/' + name.split('/').at(-1) + '-' + version + '.tgz';
  const id = name + '@' + version;
  const entries = lock.split("\n  '" + id + "':\n    resolution: {integrity: ");
  const integrity = entries[1]?.split('}')[0];
  if (entries.length !== 2 || !integrity || !/^sha512-[a-zA-Z0-9+/]{86}==$/.test(integrity))
    throw new Error('Expected one lock integrity for ' + id);
  const response = await fetch(registry + relative, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error('Package manager download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if ('sha512-' + createHash('sha512').update(bytes).digest('base64') !== integrity)
    throw new Error('Manager integrity mismatch');
  await mkdir(location, { mode: 0o700 });
  await writeFile(join(location, 'pnpm.tgz'), bytes, { flag: 'wx', mode: 0o600 });
  const bin = join(location, 'bin');
  const executable = process.platform === 'win32' ? 'pnpm.exe' : 'pnpm';
  await mkdir(bin, { mode: 0o700 });
  execFileSync('tar', ['-xzf', 'pnpm.tgz', '-C', 'bin', '--strip-components=1', 'package/' + executable],
    { cwd: location, timeout: 30000 });
  if (execFileSync(join(bin, executable), ['--version'], { cwd: location, encoding: 'utf8', timeout: 30000 }).trim() !== version)
    throw new Error('Package manager version mismatch');
  return bin;
}

if (process.argv[2] === '--docker') {
  await installManager('/opt/manager');
} else {
  const { RUNNER_TEMP, GITHUB_PATH, GITHUB_ENV } = process.env;
  if (!RUNNER_TEMP || !GITHUB_PATH || !GITHUB_ENV) throw new Error('Expected a GitHub Actions runner');
  const location = join(RUNNER_TEMP, 'pnpm-manager');
  const bin = await installManager(location);
  await appendFile(GITHUB_PATH, bin + '\n');
  await appendFile(GITHUB_ENV, 'NPM_CONFIG_USERCONFIG=' + devNull + '\nPNPM_CONFIG_HOME=' + location +
    '\nNPM_CONFIG_REGISTRY=' + registry + '\n');
}
