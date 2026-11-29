import { useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Heart,
  LayoutGrid,
  List,
  Play,
  Plus,
  ScanLine,
} from 'lucide-react'
import { platformIds, type Game, type Platform } from '../shared/contracts'
import { Artwork, IconButton, PlatformMark, platforms } from './ui'
import type { Copy, Translate } from './i18n'
export type Collection =
  'Home' | 'Game library' | 'Installed games' | 'Install games' | 'Favorites' | 'Recently played'
interface Actions {
  t: Translate
  details: (id: string) => void
  launch: (id: string) => void
  favorite: (g: Game) => void
}
export function Spotlight({
  games,
  t,
  details,
  launch,
  add,
  refresh,
}: Omit<Actions, 'favorite'> & {
  games: Game[]
  add: () => void
  refresh: () => void
}) {
  const [index, setIndex] = useState(0)
  const picks = [...games]
    .filter((g) => g.installed && !g.hiddenFromHome)
    .sort(
      (a, b) =>
        Number(!!b.hero) - Number(!!a.hero) ||
        Number(b.favorite) - Number(a.favorite) ||
        b.lastPlayed - a.lastPlayed,
    )
    .slice(0, 5)
  const current = picks.length ? index % picks.length : 0
  const game = picks[current]
  return (
    <section
      className={'spotlight ' + (!game ? 'welcome' : '')}
      aria-label={t('Library spotlight')}
    >
      {game ? (
        <Artwork game={game} hero />
      ) : (
        <div className="empty-emblem" aria-hidden="true">
          <Gamepad2 />
        </div>
      )}
      <div className="hero-scrim" />
      <div className="spotlight-copy">
        <div className="eyebrow">
          <span className="accent-rule" />
          {t(game ? 'Library spotlight' : 'Local library')}
        </div>
        <h1 key={game?.id}>
          {game?.title ?? t('All your games. One launcher.')}
        </h1>
        {game ? (
          <div className="hero-meta">
            <span>
              <PlatformMark platform={game.platform} />
              {t(platforms[game.platform])}
            </span>
            <i />
            <span>
              <b className="status-dot" />
              {t('Installed')}
            </span>
          </div>
        ) : (
          <p>
            {t(
              'Scan this PC for Steam and Epic games, or choose a game executable to start your library.',
            )}
          </p>
        )}
        <div className="hero-actions">
          <button
            className="primary-btn"
            disabled={game?.running || game?.session === 'starting' || (game && ['battlenet', 'rockstar'].includes(game.platform))}
            onClick={() => (game ? launch(game.id) : add())}
          >
            {game ? <Play size={15} fill="currentColor" /> : <Plus size={16} />}{' '}
            {t(game ? (game.session === 'starting' ? 'Starting…' : game.running ? 'Running' : 'Play game') : 'Add game')}
          </button>
          <button
            className="glass-btn"
            onClick={() => (game ? details(game.id) : refresh())}
          >
            {t(game ? 'Game details' : 'Scan for games')}
            {game && <ArrowRight size={15} />}
          </button>
        </div>
      </div>
      {picks.length > 1 && (
        <div className="hero-pager">
          <span>
            <strong>{String(current + 1).padStart(2, '0')}</strong> /{' '}
            {String(picks.length).padStart(2, '0')}
          </span>
          <IconButton
            label={t('Previous game')}
            click={() => setIndex((current + picks.length - 1) % picks.length)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label={t('Next game')}
            click={() => setIndex((current + 1) % picks.length)}
          >
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </section>
  )
}
function GameCard({
  game,
  t,
  details,
  favorite,
}: Omit<Actions, 'launch'> & { game: Game }) {
  return (
    <article className="game-card">
      <button
        className="card-link"
        onClick={() => details(game.id)}
        aria-label={game.title}
      >
        <div className="card-art">
          <Artwork game={game} />
          <span className="platform-corner">
            <PlatformMark platform={game.platform} />
          </span>
        </div>
        <div className="card-caption">
          <h3>{game.title}</h3>
          <div className="card-meta">
            <span>{t(platforms[game.platform])}</span>
            <i />
            <span className={game.installed ? 'installed-meta' : ''}>
              <b className={'status-dot ' + (game.installed ? '' : 'off')} />
              {t(game.installed ? 'Installed' : 'Unavailable')}
            </span>
          </div>
        </div>
      </button>
      <IconButton
        label={
          t(game.favorite ? 'Remove from favorites' : 'Add to favorites') +
          ' · ' +
          game.title
        }
        active={game.favorite}
        extra="card-heart"
        click={() => favorite(game)}
      >
        <Heart size={15} fill={game.favorite ? 'currentColor' : 'none'} />
      </IconButton>
    </article>
  )
}
export function LibraryView({
  page,
  games,
  query,
  clearSearch,
  navigate,
  add,
  refresh,
  t,
  details,
  favorite,
}: Omit<Actions, 'launch'> & {
  page: Collection
  games: Game[]
  query: string
  clearSearch: () => void
  navigate: () => void
  add: () => void
  refresh: () => void
}) {
  const [filter, setFilter] = useState<Platform | 'all'>('all')
  const [sort, setSort] = useState('recent')
  const [view, setView] = useState<'grid' | 'list'>(() =>
    localStorage.getItem('nexora-view') === 'list' ? 'list' : 'grid',
  )
  const changeView = (v: 'grid' | 'list') => {
    setView(v)
    localStorage.setItem('nexora-view', v)
  }
  const base = games.filter((g) =>
    page === 'Home'
      ? !g.hiddenFromHome
      : page === 'Favorites'
      ? g.favorite
      : page === 'Installed games'
        ? g.installed
        : page === 'Install games'
          ? !g.installed && (g.platform === 'steam' || g.platform === 'epic')
        : page === 'Recently played'
          ? g.lastPlayed > 0
          : true,
  )
  const filtered = base.filter(
    (g) =>
      (filter === 'all' || filter === g.platform) &&
      g.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  )
  filtered.sort(
    (a, b) =>
      (sort === 'recent'
        ? b.lastPlayed - a.lastPlayed
        : sort === 'time'
          ? b.seconds - a.seconds
          : 0) ||
      (sort === 'za'
        ? b.title.localeCompare(a.title)
        : a.title.localeCompare(b.title)),
  )
  const home = page === 'Home'
  const narrowed = Boolean(query || filter !== 'all')
  const heading: Copy = query ? 'Search results' : home ? 'Your library' : page
  const empty: [Copy, Copy] = narrowed
    ? ['No games found', 'Try another title or platform.']
    : page === 'Favorites'
      ? ['No favorites yet', 'Use the heart on a game to keep it here.']
      : page === 'Recently played'
        ? ['No recent games', 'Games you launch from Revonilo Launcher appear here.']
        : page === 'Installed games'
          ? [
              'No installed games',
              'Refresh to find games installed on this PC.',
            ]
          : [
              'Build your library',
              'Scan this PC for Steam and Epic games, or choose a game executable to start your library.',
            ]
  return (
    <section className={'library-section ' + (home ? '' : 'full-library')}>
      <div className="section-heading">
        <div>
          <h2>{t(heading)}</h2>
          <span className="count">{filtered.length}</span>
        </div>
        {home && (
          <button className="text-btn" onClick={navigate}>
            {t('View library')} <ArrowRight size={14} />
          </button>
        )}
      </div>
      {page === 'Install games' && <p className="intro">{t('Available games depend on the data saved by each platform. Steam history may include games you no longer own.')}</p>}
      <div className="library-tools">
        <div className="filters" aria-label={t('Platform filters')}>
          {(['all', ...platformIds.filter((p) => games.some((game) => game.platform === p))] as const).map((p) => (
            <button
              key={p}
              aria-pressed={filter === p}
              className={filter === p ? 'selected' : ''}
              onClick={() => setFilter(p)}
            >
              {p === 'all' ? (
                <LayoutGrid size={13} />
              ) : (
                <PlatformMark platform={p} />
              )}{' '}
              {t(p === 'all' ? 'All games' : platforms[p])}
            </button>
          ))}
        </div>
        <div className="display-tools">
          <label className="sort-select" title={t('Sort games')}>
            <ArrowDownWideNarrow size={16} />
            <select
              aria-label={t('Sort games')}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              {[
                ['recent', 'Recently played first'],
                ['az', 'Title A–Z'],
                ['za', 'Title Z–A'],
                ['time', 'Most playtime'],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l as Copy)}
                </option>
              ))}
            </select>
            <ChevronDown size={10} />
          </label>
          <div className="view-switch">
            <IconButton
              label={t('Grid view')}
              active={view === 'grid'}
              click={() => changeView('grid')}
            >
              <LayoutGrid size={15} />
            </IconButton>
            <IconButton
              label={t('List view')}
              active={view === 'list'}
              click={() => changeView('list')}
            >
              <List size={17} />
            </IconButton>
          </div>
        </div>
      </div>
      {filtered.length ? (
        <div className={'game-collection ' + view}>
          {(home ? filtered.slice(0, 8) : filtered).map((g) => (
            <GameCard
              key={g.id}
              game={g}
              t={t}
              details={details}
              favorite={favorite}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          {page === 'Favorites' ? (
            <Heart />
          ) : narrowed ? (
            <ScanLine />
          ) : (
            <Gamepad2 />
          )}
          <h3>{t(empty[0])}</h3>
          <p>{t(empty[1])}</p>
          <button
            className="secondary-btn"
            onClick={
              narrowed
                ? () => {
                    clearSearch()
                    setFilter('all')
                  }
                : page === 'Installed games'
                  ? refresh
                  : ['Favorites', 'Recently played'].includes(page)
                    ? navigate
                    : add
            }
          >
            {t(
              narrowed
                ? 'Reset filters'
                : page === 'Installed games'
                  ? 'Scan for games'
                  : ['Favorites', 'Recently played'].includes(page)
                    ? 'Browse library'
                    : 'Add game',
            )}
          </button>
        </div>
      )}
    </section>
  )
}

