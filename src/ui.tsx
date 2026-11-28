import { useEffect, useRef, type ReactNode } from 'react'
import { Gamepad2, Monitor, Orbit, Shield, X } from 'lucide-react'
import type { Game, Platform } from '../shared/contracts'
import type { Translate } from './i18n'
export { platformNames as platforms } from '../shared/contracts'
export function PlatformMark({ platform }: { platform: Platform }) {
  const Icon =
    platform === 'steam' ? Orbit : platform === 'epic' ? Shield : Monitor
  return <Icon size={14} aria-hidden="true" strokeWidth={1.9} />
}
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 36 36" aria-hidden="true">
      <path fill="currentColor" d="M7 4h15c6 0 9 3 9 8 0 4-2.5 7-6 8l5 12H20l-4-10h-3l-2 10H2L7 4zm8 7-1 5h6c2 0 3-1 3-3s-1-2-3-2h-5z" />
    </svg>
  )
}
export function IconButton({
  label,
  children,
  click,
  active,
  extra = '',
  disabled = false,
}: {
  label: string
  children: ReactNode
  click: () => void
  active?: boolean
  extra?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={'icon-btn ' + (active ? 'active ' : '') + extra}
      onClick={click}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function Artwork({
  game,
  hero = false,
}: {
  game: Game
  hero?: boolean
}) {
  const url = hero ? game.hero : game.cover
  return (
    <div
      className={'artwork art-' + (game.id.charCodeAt(game.id.length - 1) % 5)}
    >
      <Gamepad2 className="fallback-mark" aria-hidden="true" />
      {url && (
        <img
          key={url}
          alt=""
          loading={hero ? 'eager' : 'lazy'}
          src={url}
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
        />
      )}
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  t,
}: {
  title: string
  close: () => void
  children: ReactNode
  t: Translate
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="detail-modal"
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect()
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close()
        }
      }}
    >
      <IconButton label={t('Close')} click={close} extra="modal-x">
        <X size={18} />
      </IconButton>
      {children}
    </dialog>
  )
}
