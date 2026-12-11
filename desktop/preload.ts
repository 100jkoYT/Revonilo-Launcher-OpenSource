import { contextBridge, ipcRenderer } from 'electron'
import type { HubAPI } from '../shared/contracts'
const api: HubAPI = {
  snapshot: () => ipcRenderer.invoke('library:snapshot'),
  refresh: () => ipcRenderer.invoke('library:refresh'),
  importGame: () => ipcRenderer.invoke('game:import'),
  removeGame: (id) => ipcRenderer.invoke('game:remove', id),
  hideFromHome: (id, hidden) => ipcRenderer.invoke('game:home-visibility', id, hidden),
  uninstallGame: (id) => ipcRenderer.invoke('game:uninstall', id),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  searchStore: (query) => ipcRenderer.invoke('store:search', query),
  featuredStoreDeals: () => ipcRenderer.invoke('store:featured'),
  storeOffers: (id) => ipcRenderer.invoke('store:offers', id),
  openStoreOffer: (gameId, offerId) => ipcRenderer.invoke('store:open', gameId, offerId),
  wishlistAdd: (id) => ipcRenderer.invoke('wishlist:add', id),
  wishlistRemove: (id) => ipcRenderer.invoke('wishlist:remove', id),
  wishlistTarget: (id, target) => ipcRenderer.invoke('wishlist:target', id, target),
  wishlistRefresh: () => ipcRenderer.invoke('wishlist:refresh'),
  collectionCreate: (name) => ipcRenderer.invoke('collection:create', name),
  collectionDelete: (id) => ipcRenderer.invoke('collection:delete', id),
  collectionGame: (id, gameId, included) => ipcRenderer.invoke('collection:game', id, gameId, included),
  setGameNote: (id, note) => ipcRenderer.invoke('game:note', id, note),
  setGameTitle: (id, title) => ipcRenderer.invoke('game:title', id, title),
  favorite: (id, value) => ipcRenderer.invoke('game:favorite', id, value),
  launch: (id) => ipcRenderer.invoke('game:launch', id),
  exitGame: (id) => ipcRenderer.invoke('game:exit', id),
  install: (id) => ipcRenderer.invoke('game:install', id),
  cover: (id) => ipcRenderer.invoke('game:cover', id),
  resetCover: (id) => ipcRenderer.invoke('game:reset-cover', id),
  achievements: (id) => ipcRenderer.invoke('game:achievements', id),
  preference: (key, value) =>
    ipcRenderer.invoke('settings:preference', key, value),
  addDirectory: () => ipcRenderer.invoke('settings:add-directory'),
  removeDirectory: (index) =>
    ipcRenderer.invoke('settings:remove-directory', index),
  window: (action) => ipcRenderer.invoke('window:action', action),
  onChange: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('library:changed', handler)
    return () => {
      ipcRenderer.removeListener('library:changed', handler)
    }
  },
}
contextBridge.exposeInMainWorld('hub', api)
