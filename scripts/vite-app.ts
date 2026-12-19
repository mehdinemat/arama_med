import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  publicDir: '../../packages/theme/public',
  plugins: [viteSingleFile()],
  base: './',
  build: { target: 'es2020', assetsInlineLimit: 10000000 },
})
