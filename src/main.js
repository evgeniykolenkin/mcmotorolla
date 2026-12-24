import { createApp } from 'vue'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import Tooltip from 'primevue/tooltip'
import ru from 'primelocale/ru.json'

import 'primeicons/primeicons.css'
import './styles/base.css'

import App from './App.vue'
import router from './router'
import { applyInitialTheme } from './composables/useTheme'
import { initAuth } from './composables/useAuth'
import { useSiteContent } from './composables/useSiteContent'
import { initMetrics } from './services/metrika'
import {
  applyThemeDom,
  getInitialThemeId,
  initSiteTheme
} from './composables/useSiteTheme'
import { buildPrimePreset } from './theme/presets'

applyInitialTheme()

// До загрузки site_settings красим сайт в тему из кэша: без мигания фиолетовым
const initialThemeId = getInitialThemeId()
applyThemeDom(initialThemeId)
const AppPreset = buildPrimePreset(initialThemeId)

/**
 * Сначала восстанавливаем сессию Supabase (если он настроен), потом монтируем
 * приложение — так /admin сразу знает, вошёл ли владелец.
 */
async function bootstrap() {
  // Яндекс Метрика: только прод-домен, иначе молчит (см. services/metrika.js).
  // Запускаем до ожидания сессии — tag.js успеет загрузиться параллельно.
  initMetrics()

  await initAuth()

  // Тексты шапки и главной грузим в фоне: дефолты из config/content.js видны сразу
  useSiteContent().ensureLoaded()

  const app = createApp(App)

  app
    .use(router)
    .use(PrimeVue, {
      theme: {
        preset: AppPreset,
        options: {
          darkModeSelector: '.p-dark',
          cssLayer: false
        }
      },
      ripple: true,
      locale: ru
    })
    .use(ToastService)
    .use(ConfirmationService)
    .directive('tooltip', Tooltip)

  // После установки PrimeVue можно менять preset без перезагрузки страницы
  initSiteTheme()

  app.mount('#app')
}

bootstrap()

