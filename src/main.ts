import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { formKeys } from './app/formKeys'
import App from './App.vue'
import { router } from './app/router'
import { catalog, preview } from './app/catalog'
import './styles/tokens.css'
import './styles/base.css'
import './styles/layout.css'
import './styles/motion.css'
import './styles/forum.css'
import './styles/community.css'
import './styles/admin.css'

const mobilePreview = import.meta.env.VITE_VIEWPORT === 'mobile'

function mountMobileShell() {
  const root = document.getElementById('app')
  if (!root) return
  document.body.style.background = '#eef2f7'
  document.body.style.minHeight = '100dvh'
  document.body.style.display = 'grid'
  document.body.style.placeItems = 'center'
  document.body.style.padding = '16px'
  const wrap = document.createElement('div')
  wrap.style.cssText = 'display:grid;justify-items:center;gap:10px;max-width:100%'
  const label = document.createElement('div')
  label.textContent = 'Tenzor Forum · 手机版预览 (390×844)'
  label.style.cssText = 'font-size:13px;color:#526178;font-weight:600'
  const frame = document.createElement('iframe')
  frame.src = location.href
  frame.title = 'Tenzor Forum 手机版预览'
  frame.style.cssText = [
    'box-sizing:content-box',
    'width:min(390px, calc(100vw - 52px))',
    'height:min(844px, calc(100dvh - 84px))',
    'border:10px solid #152236',
    'border-radius:36px',
    'background:#fff',
    'box-shadow:0 24px 64px #0e254a2e',
    'display:block',
  ].join(';')
  wrap.append(label, frame)
  root.replaceChildren(wrap)
}

async function start() {
  if (mobilePreview && window.self === window.top && window.innerWidth > 699) {
    mountMobileShell()
    return
  }
  if (mobilePreview && window.self !== window.top) {
    router.afterEach((to, _from, failure) => {
      if (failure) return
      try {
        window.parent.history.replaceState(window.parent.history.state, '', router.resolve(to).href)
        window.parent.document.title = document.title
      } catch { /* Ignore cross-origin parent frames. */ }
    })
  }
  if (import.meta.env.DEV && preview) {
    Object.assign(catalog, (await import('./fixtures/catalog')).samples)
  }
  document.addEventListener('keydown', formKeys)
  createApp(App).use(createPinia()).use(router).mount('#app')
}

void start()
