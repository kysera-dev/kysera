import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function sitemap(routes) {
  const entries = [...routes].sort().map(route => {
    if (!/^\/[\w./-]*$/.test(route) || new URL(route, 'https://kysera.dev').pathname !== route)
      throw new Error('Invalid sitemap path ' + route)
    return '  <url><loc>https://kysera.dev' + route + '</loc></url>'
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const contract = JSON.parse(readFileSync(new URL('../src/data/route-contract.json', import.meta.url), 'utf8'))
  const routes = ['/', '/search', ...contract.map(item => item.route)]
  writeFileSync(new URL('../static/sitemap.xml', import.meta.url), sitemap(routes))
}
