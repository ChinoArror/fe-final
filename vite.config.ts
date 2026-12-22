import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const DEFAULT_API_BASE_URL = 'https://forum.tiaozhan.com'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const mock = mode === 'mock'
  const mobile = mode === 'mobile'
  const apiBase = mock ? '' : (env.VITE_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL)
  const useFixtures = mock ? 'true' : (env.VITE_USE_FIXTURES?.trim() || 'false')
  const viewport = mobile ? 'mobile' : (env.VITE_VIEWPORT?.trim() || 'desktop')
  const prefix = apiBase.replace(/\/+$/, '')
  const target = env.DEV_PROXY_ORIGIN?.trim()
  const proxy = !mock && target && prefix && /^\/(?!\/)[\w./-]+$/.test(prefix)
    ? { [prefix]: { target, changeOrigin: true } }
    : undefined

  return {
    base: env.VITE_APP_BASE?.trim() || '/',
    plugins: [vue()],
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBase),
      'import.meta.env.VITE_USE_FIXTURES': JSON.stringify(useFixtures),
      'import.meta.env.VITE_VIEWPORT': JSON.stringify(viewport),
    },
    server: {
      host: mobile ? true : undefined,
      proxy,
    },
  }
})
