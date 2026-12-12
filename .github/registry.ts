// Node runs this before dependencies are available. Only the Actions login sees
// the read-only password. Later steps receive a short-lived scoped session.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { appendFile, readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const registry = 'https://registry.omnitron.dev/';

async function installManager(location: string, token: string) {
  const version = JSON.parse(await readFile('package.json', 'utf8')).packageManager.match(/^pnpm@(\d+\.\d+\.\d+)$/)?.[1];
  if (!version) throw new Error('Expected an exact pnpm version');
  const lock = (await readFile('pnpm-lock.yaml', 'utf8')).replaceAll('\r\n', '\n').split('\n---\n')[0];
  if (!lock) throw new Error('Missing package manager lock');
  const name = '@pnpm/exe.' + process.platform + '-' + process.arch;
  const relative = name + '/-/' + name.split('/').at(-1) + '-' + version + '.tgz';
  const id = name + '@' + version;
  const key = "'" + id + "'";
  const integrity = lock.split('\n  ' + key + ':\n    resolution: {integrity: ')[1]?.split('}')[0];
  if (!integrity?.startsWith('sha512-')) throw new Error('Missing lock integrity for ' + id);
  const response = await fetch(registry + relative, {
    headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error('Package manager download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if ('sha512-' + createHash('sha512').update(bytes).digest('base64') !== integrity) throw new Error('Manager integrity mismatch');
  const archive = join(location, 'pnpm.tgz');
  await writeFile(archive, bytes, { flag: 'wx', mode: 0o600 });
  const bin = join(location, 'bin');
  const executable = process.platform === 'win32' ? 'pnpm.exe' : 'pnpm';
  await mkdir(bin, { mode: 0o700 });
  execFileSync('tar', ['-xzf', 'pnpm.tgz', '-C', 'bin', '--strip-components=1', 'package/' + executable], { cwd: location, timeout: 30000 });
  if (execFileSync(join(bin, executable), ['--version'], { cwd: location, encoding: 'utf8', timeout: 30000 }).trim() !== version)
    throw new Error('Package manager version mismatch');
  return bin;
}

if (process.argv[2] === '--docker') {
  const config = await readFile('/run/secrets/npmrc', 'utf8');
  const tokens = config.split(/\r?\n/).filter(line => line.startsWith('//registry.omnitron.dev/:_authToken='));
  const token = tokens.length === 1 ? tokens[0]?.slice('//registry.omnitron.dev/:_authToken='.length) : undefined;
  if (!token || !/^[A-Za-z0-9._-]{24,8192}$/.test(token)) throw new Error('Expected one registry read token');
  const location = '/opt/manager';
  await mkdir(location, { mode: 0o700 });
  await installManager(location, token);
} else {
  const { RUNNER_TEMP, GITHUB_PATH, GITHUB_ENV } = process.env;
  if (!RUNNER_TEMP || !GITHUB_PATH || !GITHUB_ENV) throw new Error('Expected a GitHub Actions runner');
  const user = 'kysera_ci';
  const password = process.env['OMNITRON_REGISTRY_READ_PASSWORD'];
  delete process.env['OMNITRON_REGISTRY_READ_PASSWORD'];
  if (!password) {
    throw new Error('The CI registry reader is required. Run untrusted contributions only after review.');
  }
  const npm = join(dirname(process.execPath), process.platform === 'win32' ? '' : '../lib', 'node_modules/npm');
  const profile = createRequire(join(npm, 'package.json'))('npm-profile');
  const { token } = await profile.loginCouch(user, password, {
    registry, cache: false, retry: { retries: 1 }, timeout: 30000,
  }).catch(() => { throw new Error('CI registry login failed'); });
  if (typeof token !== 'string' || !/^[A-Za-z0-9._-]{24,8192}$/.test(token)) throw new Error('Invalid registry session');
  console.log('::add-mask::' + token);
  const location = join(RUNNER_TEMP, 'registry-session');
  await mkdir(location, { mode: 0o700 });
  const file = join(location, 'auth.ini');
  await writeFile(file, 'registry=' + registry + '\n//registry.omnitron.dev/:_authToken=' + token + '\n',
    { flag: 'wx', mode: 0o600 });
  const bin = await installManager(location, token);
  await appendFile(GITHUB_PATH, bin + '\n');
  await appendFile(GITHUB_ENV, 'NPM_CONFIG_USERCONFIG=' + file + '\nPNPM_CONFIG_HOME=' + location +
    '\nNPM_CONFIG_REGISTRY=' + registry + '\n');
}
