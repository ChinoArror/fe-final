import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const { VITE_APP_BASE, VITE_API_BASE_URL, DEV_PROXY_ORIGIN } = loadEnv(mode, process.cwd(), '')
  const prefix = VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  const target = DEV_PROXY_ORIGIN?.trim()
  const mock = mode === 'mock'
  const proxy = !mock && target && prefix && /^\/(?!\/)[\w./-]+$/.test(prefix)
    ? { [prefix]: { target, changeOrigin: true } }
    : undefined

  return {
    base: VITE_APP_BASE?.trim() || '/',
    plugins: [vue()],
    define: mock ? {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''),
      'import.meta.env.VITE_USE_FIXTURES': JSON.stringify('true'),
    } : undefined,
    server: { proxy },
  }
})
