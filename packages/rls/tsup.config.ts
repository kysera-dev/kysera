import { defineConfig } from 'tsup'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'))

export default defineConfig({
  entry: ['src/index.ts', 'src/schema.ts', 'src/native/index.ts'],
  format: ['esm'],
  dts: {
    resolve: true,
    compilerOptions: {
      composite: false
    }
  },
  clean: true,
  sourcemap: true,
  splitting: false,
  minify: true,
  treeshake: true,
  removeNodeProtocol: false, // Keep node: imports valid in Deno and preserve source maps.
  tsconfig: './tsconfig.build.json',
  external: [
    'kysely',
    '@kysera/core',
    '@kysera/executor',
    '@kysera/repository',
    'node:async_hooks',
    'zod'
  ],
  define: {
    __VERSION__: JSON.stringify(pkg.version)
  },
})
