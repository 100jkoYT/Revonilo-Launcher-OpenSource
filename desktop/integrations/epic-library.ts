import path from 'node:path'
import { stat,readdir } from 'node:fs/promises'
import { smallFile } from '../files'
import { catalogGame } from './windows-stores'
import { epicPart } from './epic'
interface Item { id?:string; namespace?:string; title?:string;categories?:{path:string}[]; releaseInfo?:{appId:string;platform:string[]}[]; keyImages?:{type:string;url:string}[] }
function imageFor(item: Item, priorities: string[]) {
  for (const type of priorities) {
    const value = item.keyImages?.find(image => image.type === type)?.url
    if (!value || value.length > 2048) continue
    try {
      const url = new URL(value)
      if (url.protocol === 'https:' && url.hostname === 'cdn1.epicgames.com' && !url.username && !url.password && !url.port) return url.href
    } catch { /* Ignore invalid catalog artwork. */ }
  }
  return null
}
export function epicLibrary(catalog:Buffer,owned:Buffer){
  const items=JSON.parse(Buffer.from(catalog.toString('ascii'),'base64').toString('utf8'))
  if(!Array.isArray(items)||items.length>100000)throw new Error('epic-catalog')
  // Membership comes from the account's ownership cache. The catalog alone also contains store listings.
  const ids=new Set(owned.toString('latin1').split(String.fromCharCode(0)).filter(value => /^[a-f0-9]{32}$/i.test(value)))
  return (items as Item[]).flatMap(item=>{
    if(!item || !item.id||!ids.has(item.id)||!item.namespace||!epicPart.test(item.namespace)||typeof item.title!=='string'||!item.title.trim()||!item.categories?.some(c=>c.path==='games'))return []
    const release=item.releaseInfo?.find(r=>r.platform?.includes('Windows') && typeof r.appId==='string' && epicPart.test(r.appId))
    if(!release)return []
    const cover = imageFor(item, ['DieselGameBox', 'OfferImageWide', 'Thumbnail', 'DieselGameBoxTall'])
    const hero = imageFor(item, ['DieselGameBox', 'OfferImageWide', 'Featured', 'DieselGameBoxTall'])
    return [{...catalogGame('epic',release.appId,item.title),target:[item.namespace,item.id,release.appId].join(':'),cover,hero}]
  })
}
export async function cachedEpic(){
  const dir=path.join(process.env.LOCALAPPDATA!,'EpicGamesLauncher/Saved/Data')
  const caches=(await readdir(dir)).filter(n=>/^OC_[0-9a-f]{32}\.dat$/i.test(n))
  const sorted=await Promise.all(caches.map(async n=>({n,time:(await stat(path.join(dir,n))).mtimeMs})))
  const latest=sorted.sort((a,b)=>b.time-a.time)[0]
  if(!latest)return []
  const catalog=path.join(process.env.ProgramData!,'Epic/EpicGamesLauncher/Data/Catalog/catcache.bin')
  return epicLibrary(...await Promise.all([smallFile(catalog,64<<20),smallFile(path.join(dir,latest.n),16<<20)]))
}
