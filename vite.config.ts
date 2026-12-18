import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const { VITE_APP_BASE, VITE_API_BASE_URL, DEV_PROXY_ORIGIN } = loadEnv(mode, process.cwd(), '')
  const prefix = VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  const target = DEV_PROXY_ORIGIN?.trim()
  const proxy = target && prefix && /^\/(?!\/)[\w./-]+$/.test(prefix)
    ? { [prefix]: { target, changeOrigin: true } }
    : undefined

  return {
    base: VITE_APP_BASE?.trim() || '/',
    plugins: [vue()],
    server: { proxy },
  }
})
