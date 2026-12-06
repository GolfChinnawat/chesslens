import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { openingTrainerEnabled } from './pages/Opening/feature'
import { puzzlesEnabled } from './pages/Puzzles/feature'
import { onlineEnabled } from './pages/Online/feature'
import { SiteNav } from './components/SiteNav'
import { registerOffline } from './pwa/register'
import { locale, translate } from './i18n/locale'
import './styles.css'

document.documentElement.lang = locale
document.title = translate(
  'ChessLens — เล่นและรีวิวหมากรุกด้วย Stockfish',
  'ChessLens — Play and review chess with Stockfish',
)

const PlayPage = lazy(() =>
  import('./pages/Play').then(({ PlayPage }) => ({ default: PlayPage })),
)
const SmokeTestPage = lazy(() =>
  import('./pages/smoke-test-page').then(({ SmokeTestPage }) => ({
    default: SmokeTestPage,
  })),
)
const AccountPage = lazy(() => import('./pages/Account'))
const OpeningPage = lazy(() => import('./pages/Opening'))
const PuzzlesPage = lazy(() => import('./pages/Puzzles'))
const OnlinePage = lazy(() => import('./pages/Online'))
const ReviewPage = lazy(() => import('./pages/Review'))
const view = new URLSearchParams(window.location.search).get('view')
const discordActivity =
  location.hostname === '1577623993525993523.discordsays.com'

const pages = {
  play: PlayPage,
  review: ReviewPage,
  smoke: SmokeTestPage,
  account: AccountPage,
  ...(openingTrainerEnabled && { opening: OpeningPage }),
  ...(puzzlesEnabled && { puzzles: PuzzlesPage }),
  ...(onlineEnabled && { online: OnlinePage }),
}
const current =
  view && Object.hasOwn(pages, view)
    ? (view as keyof typeof pages)
    : discordActivity && onlineEnabled
      ? 'online'
      : 'play'
const Page = pages[current] ?? PlayPage

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void registerOffline().catch(() => {
    // The site can still run online if the browser declines installation.
  })

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

createRoot(root).render(
  <StrictMode>
    <div className="site-shell">
      {(!discordActivity || current !== 'online') && (
        <SiteNav current={current} />
      )}
      <Suspense
        fallback={
          <p
            className="mx-auto max-w-6xl px-4 py-4 text-muted sm:px-8 sm:py-6"
            role="status"
          >
            {translate('กำลังโหลดหน้า…', 'Loading page…')}
          </p>
        }
      >
        <Page />
      </Suspense>
    </div>
  </StrictMode>,
)
