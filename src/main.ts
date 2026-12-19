import { createApp } from 'vue'
import { createPinia } from 'pinia'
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

async function start() {
  if (import.meta.env.DEV && preview) {
    Object.assign(catalog, (await import('./fixtures/catalog')).samples)
  }
  createApp(App).use(createPinia()).use(router).mount('#app')
}

void start()
