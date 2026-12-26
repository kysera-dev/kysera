import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import { buildProgram } from '@/cli.js'

// These files are consumer assets. Derive expected names from the public
// Commander tree without parsing argv, loading .env or executing an action.
function asset(shell: string) {
  return readFileSync(
    new URL('../../scripts/completions/kysera.' + shell, import.meta.url),
    'utf8'
  ).replaceAll('\r\n', '\n')
}
const bash = asset('bash')
const zsh = asset('zsh')
const fish = asset('fish')

function section(source: string, start: string, end: string) {
  const offset = source.indexOf(start)
  assert.ok(offset >= 0, 'Missing ' + start)
  const from = offset + start.length
  const to = source.indexOf(end, from)
  assert.ok(to >= 0, 'Incomplete ' + start)
  return source.slice(from, to)
}

function same(label: string, actual: string[], expected: string[]) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), label)
}

test('completion assets cover the registered commands and their own options', () => {
  const program = buildProgram()
  const help = program.createHelp()
  const names = help.visibleCommands(program).map(cmd => cmd.name())
  const flags = help.visibleOptions(program).map(option => option.long!)
  same('commands', section(bash, 'local commands="', '"').split(' '), names)
  same('global options', section(bash, 'local global_opts="', '"').split(' '), flags)
  const globalZsh = section(zsh, 'global_opts=(\n', '\n    )')
  const globalFish = section(fish, '# Global options', '# Main commands')
  for (const option of flags) {
    assert.ok(globalZsh.includes(option), option)
    assert.ok(globalFish.includes(' -l ' + option.slice(2) + ' '), option)
  }
  assert.doesNotMatch(globalZsh, /-(v|q) --(version|quiet)/)
  assert.doesNotMatch(globalFish, / -s (v|q) -l (version|quiet) /)

  for (const cmd of program.commands) {
    const group = cmd.name()
    const nested = cmd.commands.length > 0
    if (nested) {
      same(
        group,
        section(bash, group + ') subcommands="', '"').split(' '),
        cmd.commands.map(sub => sub.name())
      )
    }
    const z = section(zsh, nested ? '_kysera_' + group + '() {' : '_kysera() {', '\n}')
    for (const leaf of nested ? cmd.commands : [cmd]) {
      const path = nested ? group + ' ' + leaf.name() : group
      const options = leaf.options.map(option => option.long!)
      const match = (nested ? '"' + path + '"' : path) + ') opts="'
      const words =
        options.length || bash.includes(match) ? section(bash, match, '"').split(' ') : []
      same('bash ' + path, words, options)
      const specs = section(z, ' ' + leaf.name() + ')\n', ';;')
      const zFlags = Array.from(specs.matchAll(/(--[\w-]+)(?:\}'|)\[/g), m => m[1]!)
      same(
        'zsh ' + path,
        zFlags.filter(flag => flag !== '--help'),
        options
      )
      const selector =
        '__fish_seen_subcommand_from ' +
        [group, ...cmd.aliases()].join(' ') +
        (nested ? '; and __fish_seen_subcommand_from ' + leaf.name() : '')
      const fFlags = fish
        .split('\n')
        .filter(line => line.includes('-n "' + selector + '"'))
        .map(line => '--' + section(line, ' -l ', ' '))
      same('fish ' + path, fFlags, options)
    }
  }
})

test('shell-specific completions keep aliases, enum choices and paths', () => {
  assert.ok(bash.includes('== "g" ]] && cmd="generate"'))
  assert.ok(zsh.includes('generate|g)'))
  assert.ok(fish.includes('__fish_seen_subcommand_from generate g'))
  for (const source of [bash, zsh, fish]) assert.ok(source.includes('postgres mysql sqlite'))
  assert.ok(bash.includes('_filedir'))
  assert.ok(zsh.includes('dump file:_files'))
  assert.ok(fish.includes('-l config -r -F'))
})
