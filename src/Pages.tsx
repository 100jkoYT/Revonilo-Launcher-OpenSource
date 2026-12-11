import { type ReactNode, useEffect, useState } from 'react'
import {
  Check,
  Download,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Heart,
  ImagePlus,
  Play,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react'
import type { AchievementData, Game, Preference, Settings, Snapshot } from '../shared/contracts'
import type { Copy, Translate } from './i18n'
import {
  Artwork,
  BrandMark,
  IconButton,
  Modal,
  PlatformMark,
  platforms,
} from './ui'
export function GameDetails({
  game,
  close,
  t,
  launch,
  exit,
  install,
  favorite,
  cover,
  resetCover,
  loadAchievements,
  remove,
  toggleHome,
  uninstall,
  rename,
  lang,
  note,
  saveNote,
}: {
  game: Game
  close: () => void
  t: Translate
  launch: () => void
  exit: () => void
  install: () => void
  favorite: () => void
  cover: () => void
  resetCover: () => void
  loadAchievements: (id: string) => Promise<AchievementData | null>
  remove: () => void
  toggleHome: () => void
  uninstall: () => void
  rename: (value: string | null) => void
  lang: string
  note: string
  saveNote: (value: string) => void
}) {
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(game.title)
  const [noteDraft, setNoteDraft] = useState(note)
  const [achievements, setAchievements] = useState<AchievementData | null>(null)
  const [loadingAchievements, setLoadingAchievements] = useState(true)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [confirmUninstall, setConfirmUninstall] = useState(false)
  useEffect(() => {
    let active = true
    setLoadingAchievements(true)
    setAchievements(null)
    void loadAchievements(game.id).then(result => { if (active) setAchievements(result) }).catch(() => {}).finally(() => { if (active) setLoadingAchievements(false) })
    return () => { active = false }
  }, [game.id, loadAchievements])
  const seconds = game.platform === 'steam' ? game.steamSeconds : ['manual', 'epic'].includes(game.platform) ? game.seconds : null
  const time = new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: (seconds ?? 0) >= 3600 ? 'hour' : 'minute',
    maximumFractionDigits: 1,
  }).format((seconds ?? 0) >= 3600 ? (seconds ?? 0) / 3600 : (seconds ?? 0) / 60)
  return (
    <Modal title={game.title} close={close} t={t}>
      <div className="detail-art">
        <Artwork game={game} hero />
      </div>
      <div className="detail-content">
        <div className="eyebrow">
          <PlatformMark platform={game.platform} />
          {t(platforms[game.platform])}
        </div>
        <h2>{game.title}</h2>
        {!editingTitle ? <button className="secondary-btn" onClick={() => { setTitleDraft(game.title); setEditingTitle(true) }}>{t('Rename game')}</button> : <form className="rename-game" onSubmit={event => { event.preventDefault(); const title = titleDraft.trim(); if (title && title.length <= 120 && ![...title].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) { rename(title); setEditingTitle(false) } }}>
          <label htmlFor="game-title">{t('Game name')}</label>
          <input id="game-title" value={titleDraft} onChange={event => setTitleDraft(event.target.value)} maxLength={120} autoFocus />
          <button type="submit" className="primary-btn" disabled={!titleDraft.trim()}>{t('Save name')}</button>
          <button type="button" className="secondary-btn" onClick={() => setEditingTitle(false)}>{t('Cancel')}</button>
          {game.customTitle && <button type="button" className="secondary-btn" onClick={() => { rename(null); setEditingTitle(false) }}>{t('Restore original name')}</button>}
        </form>}
        {!game.installed && game.platform === 'steam' && game.lastPlayed > 0 && <p>{t('Previously played on Steam')}</p>}
        <div className="detail-actions">
          <button
            disabled={game.session === 'starting' || (!game.installed && !['steam', 'epic'].includes(game.platform)) || (game.installed && ['battlenet', 'rockstar'].includes(game.platform))}
            className="primary-btn"
            onClick={game.running ? exit : game.installed ? launch : install}
          >
            <Play size={15} fill="currentColor" />
            {t(game.session === 'starting' ? 'Starting…' : game.running ? 'Exit game' : game.installed ? 'Play game' : 'Install')}
          </button>
          <IconButton
            label={t(
              game.favorite ? 'Remove from favorites' : 'Add to favorites',
            )}
            active={game.favorite}
            click={favorite}
          >
            <Heart size={17} fill={game.favorite ? 'currentColor' : 'none'} />
          </IconButton>
          <button className="secondary-btn artwork-btn" onClick={cover}>
            <ImagePlus size={16} />
            {t('Choose artwork')}
          </button>
          {game.customCover && <button className="secondary-btn" onClick={resetCover}>{t('Reset artwork')}</button>}
          <button className="secondary-btn" onClick={toggleHome}>{t(game.hiddenFromHome ? 'Show on Home' : 'Hide from Home')}</button>
          {game.platform === 'steam' && game.installed && <button className="secondary-btn" disabled={game.running || game.session !== 'idle'} onClick={() => setConfirmUninstall(true)}><Trash2 size={15}/>{t('Uninstall via Steam')}</button>}
          {game.platform === 'manual' && <button className="secondary-btn" disabled={game.running || game.session === 'starting'} onClick={() => setConfirmRemove(true)}><Trash2 size={15}/>{t('Remove game')}</button>}
        </div>
        {game.installed && game.platform !== 'steam' && <p>{t('To uninstall this game from your computer, use its platform or the system uninstaller. Removing a manual entry only removes it from Revonilo.')}</p>}
        {confirmUninstall && <div className="remove-confirm"><p>{t('Steam will open its uninstall flow. Confirm there to remove the installed game files. Saved data may be kept by Steam.')}</p><button className="secondary-btn" onClick={() => setConfirmUninstall(false)}>{t('Cancel')}</button><button className="secondary-btn" onClick={() => { setConfirmUninstall(false); uninstall() }}>{t('Open Steam uninstall')}</button></div>}
        {confirmRemove && <div className="remove-confirm"><p>{t('Remove this manually added game from your library?')}</p><button className="secondary-btn" onClick={() => setConfirmRemove(false)}>{t('Cancel')}</button><button className="secondary-btn" onClick={remove}>{t('Remove')}</button></div>}
        <dl className="detail-facts">
          {(
            [
              ['Status', t(game.installed ? 'Installed' : 'Unavailable')],
              [
                'Last played',
                game.lastPlayed
                  ? new Date(game.lastPlayed).toLocaleDateString(lang)
                  : t('Never'),
              ],
              [
                game.platform === 'steam' ? 'Steam playtime' : game.platform === 'epic' ? 'Epic playtime tracked by Revonilo Launcher' : 'Tracked playtime',
                seconds !== null ? time : t('Managed by platform'),
              ],
              [
                'Install size',
                game.size
                  ? new Intl.NumberFormat(lang, {
                      style: 'unit',
                      unit: 'gigabyte',
                      maximumFractionDigits: 2,
                    }).format(game.size / 1e9)
                  : t('Unknown'),
              ],
            ] as [Copy, string][]
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{t(k)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <section className="achievement-section">
          <h3>{t('Achievements')}{achievements && <span> {achievements.unlocked} / {achievements.total}</span>}</h3>
          {achievements && <p>{t('Steam achievement details come from the local cache and may be incomplete.')}</p>}
          {loadingAchievements ? <p>{t('Loading your library…')}</p> : !achievements ? <p>{t('Achievements are unavailable for this game.')}</p> : achievements.items.map(item => <div className="achievement-row" key={item.id}>
            <div><strong>{item.name}</strong><p>{item.description}</p></div>
            <span>{t(item.unlocked ? 'Unlocked' : 'Locked')}{item.percent !== null && <> · {new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(item.percent)}% {t('Players unlocked')}</>}</span>
          </div>)}
        </section>
        <section className="game-note"><label htmlFor="game-note">{t('Personal notes')}</label><p>{t('Notes are stored locally for this game.')}</p><textarea id="game-note" value={noteDraft} maxLength={2000} onChange={event => setNoteDraft(event.target.value)} placeholder={t('Add a note about this game…')}/><button className="secondary-btn" disabled={noteDraft === note} onClick={() => saveNote(noteDraft)}>{t('Save note')}</button></section>
        <div className="location">
          <HardDrive size={17} />
          <div>
            <strong>{t('Installation folder')}</strong>
            <p>{game.location}</p>
          </div>
        </div>
      </div>
    </Modal>
  )
}
function Row({
  title,
  help,
  children,
}: {
  title: string
  help?: string
  children: ReactNode
}) {
  return (
    <div className="setting-row">
      <div>
        <strong>{title}</strong>
        {help && <p>{help}</p>}
      </div>
      {children}
    </div>
  )
}
export function SettingsPage({
  s,
  os,
  pref,
  addDir,
  removeDir,
  t,
}: {
  s: Settings
  os: Snapshot['os']
  pref: (key: Preference, value: string | boolean) => void
  addDir: () => void
  removeDir: (i: number) => void
  t: Translate
}) {
  const [color, setColor] = useState(s.accent)
  useEffect(() => setColor(s.accent), [s.accent])
  const toggle = (key: 'startup' | 'tray', label: Copy) => (
    <button
      className={'switch ' + (s[key] ? 'on' : '')}
      role="switch"
      aria-checked={s[key]}
      aria-label={t(label)}
      onClick={() => pref(key, !s[key])}
    >
      <i />
    </button>
  )
  return (
    <section className="page">
      <h1>{t('Settings')}</h1>
      <h3 className="group-title">{t('Appearance')}</h3>
      <div className="panel">
        <Row title={t('Language')}>
          <select
            aria-label={t('Language')}
            value={s.language}
            onChange={(e) => pref('language', e.target.value)}
          >
            <option value="en">English</option>
            <option value="sl">Slovenščina</option>
          </select>
        </Row>
        <Row title={t('Theme')}>
          <select
            aria-label={t('Theme')}
            value={s.theme}
            onChange={(e) => pref('theme', e.target.value)}
          >
            <option value="dark">{t('Dark')}</option>
            <option value="light">{t('Light')}</option>
          </select>
        </Row>
        <Row title={t('Accent color')}>
          <div className="swatches">
            {['#7c3aed', '#2563eb', '#087e86', '#c24168'].map((c) => (
              <button
                style={{ background: c }}
                aria-label={c}
                aria-pressed={s.accent === c}
                key={c}
                onClick={() => pref('accent', c)}
              >
                {s.accent === c && <Check size={13} />}
              </button>
            ))}
            <label className="custom-color" title={t('Custom accent')}>
              <input
                aria-label={t('Custom accent')}
                type="color"
                value={color}
                onChange={(e) => {
                  setColor(e.target.value)
                  pref('accent', e.target.value)
                }}
              />
              <Settings2 size={15} />
            </label>
          </div>
        </Row>
      </div>
      <h3 className="group-title">{t('Desktop')}</h3>
      <div className="panel">
        <Row title={t(os === 'linux' ? 'Start with Linux' : 'Start with Windows')}>
          {toggle('startup', os === 'linux' ? 'Start with Linux' : 'Start with Windows')}
        </Row>
        <Row
          title={t('Minimize to system tray')}
          help={t(
            'Keep Revonilo Launcher running when the window is minimized or closed.',
          )}
        >
          {toggle('tray', 'Minimize to system tray')}
        </Row>
      </div>
      <h3 className="group-title">{t('Library settings')}</h3>
      <div className="panel">
        <Row title={t('Library refresh')}>
          <select
            aria-label={t('Library refresh')}
            value={s.refresh}
            onChange={(e) => pref('refresh', e.target.value)}
          >
            {(
              [
                ['startup', 'At startup'],
                ['periodic', 'Every 15 minutes'],
                ['manual', 'On demand'],
              ] as const
            ).map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </select>
        </Row>
        <Row
          title={t('Scan folders')}
          help={t(
            'Add a Steam library folder or a folder containing Epic .item manifests.',
          )}
        >
          <button className="secondary-btn" onClick={addDir}>
            <FolderPlus size={16} />
            {t('Add folder')}
          </button>
        </Row>
        {s.directories.map((d, i) => (
          <Row key={d} title={d}>
            <IconButton
              label={t('Remove folder') + ' ' + d}
              click={() => removeDir(i)}
            >
              <Trash2 size={16} />
            </IconButton>
          </Row>
        ))}
      </div>
    </section>
  )
}
export function Integrations({
  data,
  t,
  refresh,
  add,
}: {
  data: Snapshot
  t: Translate
  refresh: () => void
  add: () => void
}) {
  return (
    <section className="page">
      <h1>{t('Integrations')}</h1>
      <p className="intro">
        {t(
          data.os === 'linux' ? 'Steam is detected locally on Linux. Epic integration is available on Windows; other integrations are coming soon.' : 'Revonilo Launcher reads installed games from local manifests. Your platform client handles sign-in and launching.',
        )}
      </p>
      <h3 className="group-title">{t('Available integrations')}</h3>
      <div className="source-grid">
        {(data.os === 'linux' ? (['steam', 'manual'] as const) : (['steam', 'epic', 'manual'] as const)).map((p) => (
          <div className="source" key={p}>
            <span className={'source-symbol ' + p}>
              <PlatformMark platform={p} />
            </span>
            <h3>{t(platforms[p])}</h3>
            <p>{t(p === 'manual' ? 'Game executables' : 'Local manifests')}</p>
            <div className="source-count">
              <span>{t('Detected games')}</span>
              <b>
                {
                  data.games.filter((g) => g.platform === p && g.installed)
                    .length
                }
              </b>
            </div>
            <button
              className="secondary-btn"
              disabled={p !== 'manual' && data.scanning}
              onClick={p === 'manual' ? add : refresh}
            >
              {p === 'manual' ? (
                <Gamepad2 size={15} />
              ) : (
                <RefreshCw size={14} />
              )}{' '}
              {t(p === 'manual' ? 'Add game' : 'Refresh library')}
            </button>
          </div>
        ))}
      </div>
      <h3 className="group-title">{t('Coming soon')}</h3>
      <div className="panel">
        {[
          'Ubisoft Connect',
          'EA App',
          'Battle.net',
          'Rockstar Games',
          'GOG Galaxy',
          'Xbox / Microsoft Store',
        ].map((name) => (
          <Row key={name} title={name}>
            <span className="muted-pill">{t('Coming soon')}</span>
          </Row>
        ))}
      </div>
    </section>
  )
}
export function Downloads({
  refresh,
  data,
  t,
}: {
  refresh: () => void
  data: Snapshot
  t: Translate
}) {
  const stateLabels = {
    downloading: 'Downloading',
    paused: 'Paused',
    staging: 'Staging files',
  } as const
  return (
    <section className="page">
      <h1>{t('Downloads')}</h1>
      {data.transfers.length > 0 && (
        <>
          <h3 className="group-title">
            {t('Steam transfers at last refresh')}
          </h3>
          <div className="panel">
            {data.transfers.map((item) => (
              <Row
                key={item.id}
                title={item.title}
                help={t(stateLabels[item.state])}
              >
                <div className="transfer-progress">
                  {item.total > 0 && (
                    <>
                      <progress
                        value={item.completed}
                        max={item.total}
                        aria-label={item.title}
                      />
                      <span>
                        {Math.min(
                          100,
                          Math.floor((item.completed / item.total) * 100),
                        )}
                        %
                      </span>
                    </>
                  )}
                </div>
              </Row>
            ))}
          </div>
        </>
      )}
      <div className="empty-state download-empty">
        <Download />
        <h3>{t('Downloads stay with your platform')}</h3>
        <p>
          {t(
            'Open your platform client to install games and check download progress. Refresh your library when an installation finishes.',
          )}
        </p>
        <button
          className="secondary-btn"
          disabled={data.scanning}
          onClick={refresh}
        >
          <RefreshCw size={15} />
          {t('Refresh library')}
        </button>
      </div>
    </section>
  )
}
export function About({ t, data, check, install }: { t: Translate; data: Snapshot; check: () => void; install: () => void }) {
  const labels = {
    unconfigured: 'Updates are not configured',
    checking: 'Checking for updates…',
    current: 'You have the latest version',
    downloading: 'Downloading update…',
    ready: 'Update ready to install',
    error: 'Update check failed',
  } as const
  return (
    <section className="page">
      <h1>{t('About')}</h1>
      <div className="about-banner">
        <BrandMark />
        <h2>Revonilo Launcher</h2>
        <p>{t('All your games. One launcher.')}</p>
      </div>
      <div className="panel">
        <Row title={t('Version')}>{data.version}</Row>
        <Row title={t('Updates')} help={t(labels[data.update])}>
          {data.update === 'ready' ? <button className="primary-btn" onClick={install}>{t('Restart and install')}</button> :
            data.update !== 'unconfigured' && <button className="secondary-btn" disabled={data.update === 'checking' || data.update === 'downloading'} onClick={check}>{t('Check for updates')}</button>}
        </Row>
        <Row title={t('Platform')}>{data.os === 'linux' ? 'Linux · x64' : 'Windows 10 / 11 · x64'}</Row>
        <Row title={t('Storage')}>{t('Local SQLite database')}</Row>
      </div>
    </section>
  )
}

