import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  minify: true,
  treeshake: true,
  removeNodeProtocol: false, // Keep node: imports valid in Deno.
  external: ['kysely', 'node:async_hooks'],
  target: 'esnext',
  platform: 'neutral',
  tsconfig: './tsconfig.build.json'
})
