import { changeLocale, locale, translate } from '../i18n/locale'
import { onlineEnabled } from '../pages/Online/feature'
import { puzzlesEnabled } from '../pages/Puzzles/feature'

const links = [
  {
    page: 'play',
    href: './',
    label: translate('เล่นกับบอท', 'Play Bot'),
    enabled: true,
  },
  {
    page: 'review',
    href: '?view=review',
    label: translate('รีวิวเกม', 'Game Review'),
    enabled: true,
  },
  {
    page: 'puzzles',
    href: '?view=puzzles',
    label: translate('โจทย์หมากรุก', 'Puzzles'),
    enabled: puzzlesEnabled,
  },
  {
    page: 'online',
    href: '?view=online',
    label: translate('เล่นกับเพื่อน', 'Play a Friend'),
    enabled: onlineEnabled,
  },
  {
    page: 'account',
    href: '?view=account',
    label: translate('บัญชี', 'Account'),
    enabled: true,
  },
] as const

function withLanguage(href: string) {
  const requested = new URLSearchParams(window.location.search).get('lang')
  if (requested !== 'en' && requested !== 'th') return href
  return href + (href.includes('?') ? '&' : '?') + 'lang=' + requested
}

export function SiteNav({
  current,
}: {
  current: (typeof links)[number]['page'] | 'smoke'
}) {
  return (
    <header className="site-header mx-auto w-full px-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <a
          href={withLanguage('./')}
          className="flex items-center gap-2.5 text-2xl font-bold text-foreground"
        >
          <img src={import.meta.env.BASE_URL + "icons/chesslens-192.png"} alt="" className="size-11 rounded-xl" />
          ChessLens
        </a>
        <label className="ml-auto md:order-3 md:ml-0">
          <span className="sr-only">{translate('ภาษา', 'Language')}</span>
          <select
            className="control min-h-10"
            value={locale}
            onChange={(event) =>
              changeLocale(event.target.value === 'en' ? 'en' : 'th')
            }
          >
            <option value="th" lang="th">
              ไทย
            </option>
            <option value="en" lang="en">
              English
            </option>
          </select>
        </label>
        <nav
          aria-label={translate('เมนูหลัก', 'Main navigation')}
          className="site-navigation order-2 flex w-full min-w-0 flex-wrap items-center justify-center gap-1 md:w-auto"
        >
          {links
            .filter(({ enabled }) => enabled)
            .map(({ page, href, label }) => (
              <a
                key={page}
                href={withLanguage(href)}
                aria-current={page === current ? 'page' : undefined}
                className="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-muted hover:bg-raised hover:text-accent aria-[current=page]:bg-accent aria-[current=page]:text-canvas aria-[current=page]:hover:bg-accent aria-[current=page]:hover:text-canvas"
              >
                {label}
              </a>
            ))}
        </nav>
      </div>
    </header>
  )
}
