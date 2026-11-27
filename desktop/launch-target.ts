import { epicPart } from './integrations/epic'
import type { Entry } from './model'
import { storeTarget } from './integrations/windows-stores'
export function protocolFor(game: Pick<Entry, 'platform' | 'target'>) {
  if (game.platform === 'steam' && /^\d{1,16}$/.test(game.target))
    return 'steam://rungameid/' + game.target
  if (game.platform === 'ubisoft' && storeTarget('ubisoft', game.target)) return 'uplay://launch/' + game.target
  if (game.platform === 'ea' && storeTarget('ea', game.target)) return 'origin2://game/launch/?offerIds=' + encodeURIComponent(game.target)
  if (game.platform === 'gog' && storeTarget('gog', game.target)) return 'goggalaxy://openGameView/' + game.target
  const parts = game.target.split(':')
  if (
    game.platform === 'epic' &&
    [1, 3].includes(parts.length) &&
    parts.every((part) => epicPart.test(part))
  )
    return (
      'com.epicgames.launcher://apps/' +
      encodeURIComponent(game.target) +
      '?action=launch&silent=true'
    )
  throw new Error('invalid-target')
}
