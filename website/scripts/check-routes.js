import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

import { sitemap } from './sitemap.js'

const root = resolve(import.meta.dirname, '..')
const output = resolve(root, process.env.LUMEN_OUT_DIR || 'dist')
const origin = 'https://kysera.dev'
const data = name => JSON.parse(readFileSync(join(root, 'src/data', name), 'utf8'))
const baseline = data('route-contract.json')
const sidebars = data('sidebars.json')
const failures = []
const pages = new Map()
const files = new Set()
const routes = new Set()
const docs = new Set()
let anchors = 0
let links = 0

function visit(items) {
  for (const item of items) {
    if (item.type === 'category') visit(item.items)
    if (item.type !== 'doc') continue
    if (docs.has(item.id)) failures.push('Repeated document in sidebar: ' + item.id)
    docs.add(item.id)
  }
}
visit(sidebars.docs)

function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isDirectory()) {
      collect(file)
      continue
    }
    if (!entry.isFile()) continue
    const path = '/' + relative(output, file).replaceAll('\\', '/')
    files.add(path)
    if (!path.endsWith('.html')) continue
    const route = path.replace(/\.html$/, '').replace(/\/index$/, '') || '/'
    if (pages.has(route)) failures.push('Multiple outputs for ' + route)
    const html = readFileSync(file, 'utf8')
    const ids = new Set()
    const references = []
    // Inspect rendered attributes only. Escaped snippets and script text are not links.
    for (const [tag] of html.matchAll(
      /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<[A-Za-z][^<>]*>/gi
    )) {
      if (tag.startsWith('<!--')) continue
      const opening = tag.slice(0, tag.indexOf('>') + 1)
      for (const [, attr, double, single, bare] of opening.matchAll(
        /\s(id|href|src)=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi
      )) {
        const value = (double ?? single ?? bare).replaceAll('&amp;', '&')
        if (attr.toLowerCase() === 'id') {
          if (ids.has(value)) failures.push(route + ': duplicate id ' + value)
          ids.add(value)
        } else if (value) references.push(value)
      }
    }
    pages.set(route, { ids, references })
  }
}
collect(output)

for (const { id, route, source, anchors: originals } of baseline) {
  if (routes.has(route)) failures.push('Duplicate baseline route: ' + route)
  routes.add(route)
  if (!docs.delete(id)) failures.push('Missing original sidebar entry: ' + id)
  if (source !== 'docs/' + id + '.md' || route !== '/docs/' + id)
    failures.push('Unexpected document mapping: ' + id)
  if (new Set(originals).size !== originals.length)
    failures.push('Duplicate baseline anchor: ' + id)
  const page = pages.get(route)
  if (!page) {
    failures.push('Missing original route: ' + route)
    continue
  }
  for (const anchor of originals) {
    anchors++
    if (!page.ids.has(anchor)) failures.push('Missing original section: ' + route + '#' + anchor)
  }
}
for (const id of docs) failures.push('Missing route contract for sidebar entry: ' + id)
for (const route of ['/', '/search', '/404']) if (!pages.has(route)) failures.push('Missing page: ' + route)

for (const [route, { references }] of pages) {
  for (const raw of references) {
    try {
      const url = new URL(raw, origin + route)
      if (url.origin !== origin) continue
      links++
      const path = decodeURIComponent(url.pathname).replace(/\/$/, '') || '/'
      const target = pages.get(path.replace(/\.html$/, '').replace(/\/index$/, '') || '/')
      if (target) {
        if (url.hash && !target.ids.has(decodeURIComponent(url.hash.slice(1))))
          failures.push(route + ': missing anchor ' + raw)
      } else if (!files.has(path)) failures.push(route + ': missing link or asset ' + raw)
    } catch {
      failures.push(route + ': invalid URL ' + raw)
    }
  }
}
const indexed = [...pages.keys()].filter(route => route !== '/404')
if (files.has('/sitemap.xml') && readFileSync(join(output, 'sitemap.xml'), 'utf8') !== sitemap(indexed)) {
  failures.push('Sitemap differs from rendered routes. Run pnpm --dir website sitemap and rebuild.')
}
for (const file of ['/pagefind/pagefind.js', '/llms.txt', '/CNAME', '/sitemap.xml', '/robots.txt']) {
  if (!files.has(file)) failures.push('Missing site artifact: ' + file)
}
if (files.has('/CNAME') && readFileSync(join(output, 'CNAME'), 'utf8').trim() !== 'kysera.dev') {
  failures.push('Custom domain must remain kysera.dev')
}
console.log(
  pages.size +
    ' pages, ' +
    routes.size +
    ' original routes, ' +
    anchors +
    ' anchors, ' +
    links +
    ' local links and assets checked'
)
for (const failure of failures) console.error(failure)
if (failures.length) process.exitCode = 1
