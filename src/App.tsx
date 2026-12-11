import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import {
  AlertCircle,
  Check,
  CircleHelp,
  Clock3,
  Download,
  FolderHeart,
  HardDrive,
  Heart,
  Home,
  LibraryBig,
  LoaderCircle,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Plug,
  RefreshCw,
  Search,
  Settings as Cog,
  ShoppingBag,
  Square,
  X,
} from 'lucide-react'
import type { Game, HubAPI, Snapshot, StoreGame } from '../shared/contracts'
import { type Copy, translator } from './i18n'
import { BrandMark, IconButton, Modal } from './ui'
import { LibraryView, Spotlight, type Collection } from './LibraryView'
import { Store } from './Store'
import { Collections, Wishlist } from './UserPages'
import {
  About,
  Downloads,
  GameDetails,
  Integrations,
  SettingsPage,
} from './Pages'
declare global {
  interface Window {
    hub?: HubAPI
  }
}
const workspace = {
  Home: Home,
  'Game library': LibraryBig,
  'Installed games': HardDrive,
  'Install games': Download,
  Favorites: Heart,
  'Recently played': Clock3,
}
const manage = { Store: ShoppingBag, Wishlist: Heart, Collections: FolderHeart, Integrations: Plug, Downloads: Download }
const more = { Settings: Cog, About: CircleHelp }
const nav = { ...workspace, ...manage, ...more }
type Page = keyof typeof nav
const errors: [string, Copy][] = [
  ['cannot-close-game', 'This game could not be closed. Exit it from the game window.'],
  ['missing-game', 'The game is no longer available. Refresh the library.'],
  ['invalid-exe', 'Choose a local executable game.'],
  ['already-running', 'This game is already running.'],
  ['invalid-image', 'Choose a PNG or JPEG under 12 MB.'],
  ['file-size', 'Choose a PNG or JPEG under 12 MB.'],
  ['invalid-directory', 'Choose a folder on a local drive.'],
  ['wishlist-limit', 'Wishlist is full (maximum 25 games).'],
  ['invalid-collection', 'Enter a valid collection name; names must be unique.'],
]
export default function App() {
  const api = window.hub
  const [data, setData] = useState<Snapshot>()
  const [failed, setFailed] = useState(!api)
  const [page, setPage] = useState<Page>('Home')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<string | null>(null)
  const [storeInitial, setStoreInitial] = useState<StoreGame | null>(null)
  const [pricesBusy, setPricesBusy] = useState(false)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [collapsed, setCollapsed] = useState(
    localStorage.getItem('nexora-sidebar') === 'closed',
  )
  const [toast, setToast] = useState<{
    message: Copy
    error: boolean
    serial: number
  } | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const content = useRef<HTMLElement>(null)
  const sequence = useRef(0)
  const lang = data?.settings.language ?? 'en'
  const t = translator(lang)
  const loadAchievements = useCallback((id: string) => api!.achievements(id), [api])
  const message = (msg: Copy, error = false) =>
    setToast({ message: msg, error, serial: Date.now() })
  const read = useCallback(async () => {
    if (!api) return
    const request = ++sequence.current
    try {
      const snap = await api.snapshot()
      if (sequence.current === request) {
        setData(snap)
        setFailed(false)
      }
    } catch {
      if (sequence.current === request) setFailed(true)
    }
  }, [api])
  useEffect(() => {
    void read()
    return api?.onChange(() => void read())
  }, [api, read])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    if (data?.update === 'current' || data?.update === 'unconfigured') setUpdateDismissed(false)
  }, [data?.update])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.ctrlKey && e.key.toLowerCase() === 'k' && !detail) {
        e.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [detail])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4300)
      return () => clearTimeout(timer)
    }
  }, [toast])
  useEffect(() => {
    content.current?.scrollTo(0, 0)
  }, [page])
  const run = async (
    fn: () => Promise<unknown>,
    fallback: Copy = 'The operation could not be completed.',
  ) => {
    try {
      await fn()
    } catch (err) {
      const code = String(err)
      message(errors.find(([k]) => code.includes(k))?.[1] ?? fallback, true)
    }
  }
  const go = (next: Page) => {
    setPage(next)
    setStoreInitial(null)
    setQuery('')
    setDetail(null)
  }
  const add = () =>
    void run(async () => {
      const id = await api!.importGame()
      if (id) {
        await read()
        setDetail(id)
        message('Game opened in library')
      }
    })
  const refresh = () =>
    void run(async () => {
      await api!.refresh()
      message('Library refreshed')
    })
  const favorite = (game: Game) =>
    void run(() => api!.favorite(game.id, !game.favorite))
  const launch = (id: string) =>
    void run(async () => {
      await api!.launch(id)
      message(
        data?.games.find((g) => g.id === id)?.platform === 'manual'
          ? 'Game started'
          : 'Launch requested',
      )
    }, 'The platform client could not open this game.')
  const doWindow = (action: 'minimize' | 'maximize' | 'close') =>
    void run(async () => {
      await api?.window(action)
    })
  const selected = data?.games.find((g) => g.id === detail)
  const CurrentIcon = nav[page]
  const navItem = (item: string) => {
    const name = item as Page
    const Icon = nav[name]
    return (
      <button
        key={name}
        className={'nav-item ' + (page === name ? 'current' : '')}
        aria-current={page === name ? 'page' : undefined}
        onClick={() => go(name)}
        title={t(name)}
      >
        <Icon size={18} />
        <span>{t(name)}</span>
        {name === 'Game library' && !!data?.games.length && (
          <small>{data.games.length}</small>
        )}
      </button>
    )
  }
  const color = data?.settings.accent ?? '#7c3aed'
  const channels = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const lightAccent =
    channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179
  return (
    <div
      className={
        'app-shell ' +
        (collapsed ? 'collapsed ' : '') +
        (data?.settings.theme ?? 'dark')
      }
      style={
        {
          '--accent': color,
          '--on-accent': lightAccent ? '#090b10' : '#fff',
        } as CSSProperties
      }
    >
      <div className="titlebar">
        <span>
          <BrandMark />
          Revonilo Launcher
        </span>
        <div>
          <IconButton label={t('Minimize')} click={() => doWindow('minimize')}>
            <Minus size={13} />
          </IconButton>
          <IconButton
            label={t('Maximize or restore')}
            click={() => doWindow('maximize')}
          >
            <Square size={10} />
          </IconButton>
          <IconButton
            label={t('Close')}
            extra="close-window"
            click={() => doWindow('close')}
          >
            <X size={14} />
          </IconButton>
        </div>
      </div>
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => go('Home')}
          aria-label="Revonilo Launcher"
        >
          <BrandMark />
          <span>
            REVONILO<span className="brand-hub">LAUNCHER</span>
          </span>
        </button>
        <nav className="main-nav">
          <div className="nav-heading">{t('Workspace')}</div>
          {Object.keys(workspace).map(navItem)}
          <div className="nav-heading second">{t('Manage')}</div>
          {Object.keys(manage).map(navItem)}
        </nav>
        <div className="sidebar-bottom">
          {Object.keys(more).map(navItem)}
          <div className="profile"><strong>Made by 100jko</strong></div>
        </div>
      </aside>
      <div className="workarea">
        <header className="toolbar">
          <IconButton
            label={t(collapsed ? 'Expand sidebar' : 'Collapse sidebar')}
            click={() => {
              setCollapsed(!collapsed)
              localStorage.setItem(
                'nexora-sidebar',
                collapsed ? 'open' : 'closed',
              )
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </IconButton>
          <i className="toolbar-divider" />
          <span className="breadcrumb">
            <CurrentIcon size={15} />
            {t(page)}
          </span>
          <div className="toolbar-actions">
            {data && ['downloading', 'ready'].includes(data.update) && <button className="secondary-btn update-indicator" onClick={() => setUpdateDismissed(false)}><Download size={15}/>{t('View update')}</button>}
            <label className="search">
              <Search size={15} />
              <input
                ref={search}
                placeholder={t('Search games')}
                aria-label={t('Search games')}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  if (e.target.value) setPage('Game library')
                }}
              />
              {query ? (
                <button
                  aria-label={t('Clear search')}
                  onClick={() => setQuery('')}
                >
                  <X size={13} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
            </label>
            <IconButton
              label={t('Refresh library')}
              disabled={!data || data.scanning}
              extra="refresh-button"
              click={refresh}
            >
              <RefreshCw className={data?.scanning ? 'spin' : ''} size={16} />
            </IconButton>
            <button
              className="primary-btn add-button"
              onClick={add}
              disabled={!data}
            >
              <Plus size={16} />
              {t('Add game')}
            </button>
          </div>
        </header>
        <main ref={content} className="main-content">
          {!data || failed ? (
            <div className="empty-state">
              {failed ? <AlertCircle /> : <LoaderCircle className="spin" />}
              <h2>
                {t(failed ? 'Connection unavailable' : 'Loading your library…')}
              </h2>
              {failed && (
                <>
                  <p>
                    {t(
                      'Open Revonilo Launcher in its desktop window to access your local games.',
                    )}
                  </p>
                  <button className="secondary-btn" onClick={read}>
                    {t('Retry')}
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {!!data.warnings.length && (
                <div className="scan-warning">
                  <AlertCircle size={16} />
                  {t(
                    'Some manifests could not be read. Previous entries were kept.',
                  )}
                </div>
              )}
              {page === 'Home' && (
                <Spotlight
                  games={data.games}
                  t={t}
                  details={setDetail}
                  launch={launch}
                  add={add}
                  refresh={refresh}
                />
              )}
              {page === 'Home' && <div className="playtime-summary"><strong>{t('Total known playtime')}</strong><span>{new Intl.NumberFormat(lang, { style: 'unit', unit: 'hour', maximumFractionDigits: 1 }).format(data.totalSeconds / 3600)}</span><small>{t('Includes Steam and games tracked by Revonilo Launcher.')}</small></div>}
              {page in workspace && (
                <LibraryView
                  key={page}
                  page={page as Collection}
                  games={data.games}
                  query={query}
                  clearSearch={() => setQuery('')}
                  navigate={() => go('Game library')}
                  add={add}
                  refresh={refresh}
                  t={t}
                  details={setDetail}
                  favorite={favorite}
                />
              )}
              {page === 'Settings' && (
                <SettingsPage
                  s={data.settings}
                  os={data.os}
                  t={t}
                  pref={(k, v) => void run(() => api!.preference(k, v))}
                  addDir={() => void run(() => api!.addDirectory())}
                  removeDir={(i) => void run(() => api!.removeDirectory(i))}
                />
              )}
              {page === 'Integrations' && (
                <Integrations data={data} t={t} add={add} refresh={refresh} />
              )}
              {page === 'Store' && <Store api={api!} t={t} lang={lang} wishlist={data.wishlist ?? []} initialGame={storeInitial} toggleWishlist={(game, saved) => void run(() => saved ? api!.wishlistRemove(game.id) : api!.wishlistAdd(game.id))} />}
              {page === 'Wishlist' && <Wishlist items={data.wishlist ?? []} t={t} lang={lang} busy={pricesBusy} refresh={() => void run(async () => { setPricesBusy(true); try { const result = await api!.wishlistRefresh(); message(result.failed ? 'Some prices could not be checked.' : 'Prices checked.', result.failed > 0) } finally { setPricesBusy(false) } })} remove={id => void run(() => api!.wishlistRemove(id))} target={(id, value) => void run(() => api!.wishlistTarget(id, value))} compare={game => { setStoreInitial(game); setPage('Store') }} />}
              {page === 'Collections' && <Collections collections={data.collections ?? []} games={data.games} t={t} create={name => void run(() => api!.collectionCreate(name))} remove={id => void run(() => api!.collectionDelete(id))} membership={(id, gameId, included) => void run(() => api!.collectionGame(id, gameId, included))} details={setDetail} />}
              {page === 'Downloads' && (
                <Downloads t={t} data={data} refresh={refresh} />
              )}
              {page === 'About' && <About t={t} data={data} check={() => void run(() => api!.checkUpdate())} install={() => void run(() => api!.installUpdate())} />}
            </>
          )}
        </main>
        <footer className="statusbar">
          <span>
            <b className={'status-dot ' + (failed ? 'off' : '')} />
            {t(data?.scanning ? 'Scanning…' : 'Local library')}
          </span>
          <span>
            {data?.lastScan
              ? t('Last refreshed') +
                ' ' +
                new Date(data.lastScan).toLocaleTimeString(lang, {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''}
            <i />
            v{data?.version ?? '1.0.4'}
          </span>
        </footer>
      </div>
      {selected && (
        <GameDetails
          key={selected.id}
          game={selected}
          lang={lang}
          close={() => setDetail(null)}
          t={t}
          launch={() => launch(selected.id)}
          exit={() => void run(() => api!.exitGame(selected.id))}
          install={() => void run(() => api!.install(selected.id))}
          favorite={() => favorite(selected)}
          cover={() => void run(() => api!.cover(selected.id))}
          resetCover={() => void run(() => api!.resetCover(selected.id))}
          loadAchievements={loadAchievements}
          remove={() => void run(async () => { await api!.removeGame(selected.id); setDetail(null) })}
          toggleHome={() => void run(() => api!.hideFromHome(selected.id, !selected.hiddenFromHome))}
          uninstall={() => void run(() => api!.uninstallGame(selected.id))}
          rename={value => void run(() => api!.setGameTitle(selected.id, value))}
          note={data?.notes?.[selected.id] ?? ''}
          saveNote={value => void run(async () => { await api!.setGameNote(selected.id, value); message('Note saved') })}
        />
      )}
      {data && ['downloading', 'ready'].includes(data.update) && !updateDismissed && <Modal title={t('New update available')} close={() => setUpdateDismissed(true)} t={t}>
        <div className="update-dialog">
          <Download size={26}/>
          <h2>{t('New update available')}</h2>
          <p>{t(data.update === 'ready' ? 'The update is ready. Restart Revonilo Launcher to install it.' : 'The update is downloading. You can install it when it is ready.')}</p>
          <small>{t('You can install this update later in About → Updates.')}</small>
          <div><button className="secondary-btn" onClick={() => setUpdateDismissed(true)}>{t('Later')}</button><button className="primary-btn" disabled={data.update !== 'ready'} onClick={() => void run(() => api!.installUpdate())}>{t('Update now')}</button></div>
        </div>
      </Modal>}
      {toast && (
        <div className={'toast ' + (toast.error ? 'error' : '')} role="status">
          {toast.error ? <AlertCircle size={17} /> : <Check size={17} />}{' '}
          {t(toast.message)}
          <IconButton label={t('Close')} click={() => setToast(null)}>
            <X size={13} />
          </IconButton>
        </div>
      )}
    </div>
  )
}


