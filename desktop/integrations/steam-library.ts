import path from 'node:path'
import { smallFile } from '../files'
import { parseVdf, type Vdf } from './vdf'
import { catalogGame } from './windows-stores'
export interface OwnedGame { appid: number; name: string }
export function steamExport(input: unknown): OwnedGame[] {
  if(!input || typeof input!=='object') throw new Error('invalid-export')
  const data=input as {rgOwnedApps?: unknown;response?:{games?:unknown}}
  const items=data.rgOwnedApps ?? data.response?.games
  if(!Array.isArray(items) || items.length>100000) throw new Error('invalid-export')
  const result=new Map<number,OwnedGame>()
  for(const item of items){
    const appid=typeof item==='number'?item:item?.appid
    if(!Number.isSafeInteger(appid)||appid<=0||appid>0xffffffff) throw new Error('invalid-export')
    result.set(appid,{appid,name:typeof item?.name==='string'?item.name.trim().slice(0,250):''})
  }
  return [...result.values()]
}
// AppInfo 39–41 have sized records. Read only common.name and common.type.
export function steamNames(buf: Buffer, wanted: Set<string>) {
  const names=new Map<string,string>()
  const magic=buf.readUInt32LE(0), version=magic & 255
  if((magic>>>8)!==0x075644 || ![39,40,41].includes(version)) throw new Error('steam-cache-version')
  let pos=8, end=buf.length
  const u32=()=>{if(pos+4>end)throw new Error('steam-cache');const n=buf.readUInt32LE(pos);pos+=4;return n}
  const str=()=>{const n=buf.indexOf(0,pos);if(n<pos||n>=end)throw new Error('steam-cache');const s=buf.toString('utf8',pos,n);pos=n+1;return s}
  const keys:string[]=[]
  if(version===41){
    pos=Number(buf.readBigUInt64LE(8))
    const count=u32()
    if(count>200000)throw new Error('steam-cache')
    for(let i=0;i<count;i++)keys.push(str())
    end=Number(buf.readBigUInt64LE(8));pos=16
  }
  const recordsEnd=end
  while(pos+4<=recordsEnd){
    end=recordsEnd
    const id=String(u32())
    if(id==='0')break
    const size=u32(), next=pos+size
    if(next>recordsEnd||size<40)throw new Error('steam-cache')
    if(wanted.has(id)){
      end=next;pos+=version>=40?60:40
      const stack:string[]=[]
      let name='',kind=''
      while(pos<end){
        const tag=buf[pos++]
        if(tag===8){if(stack.pop()==='common')break;continue}
        const key=version===41?keys[u32()]:str()
        if(tag===0){stack.push(key);if(stack.length>64)break}
        else if(tag===1){const v=str();if(stack.at(-1)==='common'){if(key==='name')name=v;if(key==='type')kind=v.toLowerCase()}}
        else if([2,3,4,6].includes(tag))pos+=4
        else if(tag===7||tag===10)pos+=8
        else break
      }
      if(name && ['game','demo','application'].includes(kind))names.set(id,name)
    }
    pos=next
  }
  return names
}
const object=(v: string | Vdf | undefined): Vdf => v && typeof v==='object'?v:{}
export async function steamHistory(root: string) {
  const users=object(parseVdf((await smallFile(path.join(root,'config/loginusers.vdf'))).toString()).users)
  const recent=Object.entries(users).filter(([id])=>/^\d{17}$/.test(id)).sort((a,b) =>
    Number(object(b[1]).mostrecent === '1') - Number(object(a[1]).mostrecent === '1') ||
    Number(object(b[1]).timestamp || 0) - Number(object(a[1]).timestamp || 0),
  )[0]
  if(!recent)return new Map<string,number>()
  const account=String(BigInt(recent[0]) & 0xffffffffn)
  const config=parseVdf((await smallFile(path.join(root,'userdata',account,'config/localconfig.vdf'),16<<20)).toString())
  const store=object(config.userlocalconfigstore)
  const apps=object(object(object(object(store.software).valve).steam).apps)
  const history=new Map<string,number>()
  for(const [id,data] of Object.entries(apps)){
    const app=object(data)
    if(/^\d+$/.test(id) && (Number(app.lastplayed)>0||Number(app.playtime)>0))history.set(id,(Number(app.lastplayed)||0)*1000)
  }
  return history
}
export async function cachedSteam(root:string, owned:OwnedGame[], artwork:(id:string)=>Promise<{cover:string|null;hero:string|null}>) {
  const history=await steamHistory(root).catch(error=>{if(error.code==='ENOENT')return new Map<string,number>();throw error})
  const ids=new Set([...history.keys(),...owned.map(x=>String(x.appid))])
  if(!ids.size)return []
  const names=await smallFile(path.join(root,'appcache/appinfo.vdf'),192<<20).then(b=>steamNames(b,ids)).catch(error=>{if(error.code==='ENOENT')return new Map<string,string>();throw error})
  const explicit=new Map(owned.map(g=>[String(g.appid),g.name]))
  const result=[]
  for(const id of ids){
    const name=names.get(id)||explicit.get(id)||(explicit.has(id)?'Steam #'+id:'')
    if(!name || id==='228980')continue
    result.push({...catalogGame('steam',id,name),lastPlayed:history.get(id)??0,...await artwork(id)})
  }
  return result
}
