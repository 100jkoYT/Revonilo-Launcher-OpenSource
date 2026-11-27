import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { directory, localPath, smallFile } from '../files'
import { powershell } from '../windows'
import type { Entry, Scan } from '../model'
import type { Platform } from '../../shared/contracts'
export const stores = ['ubisoft','ea','battlenet','rockstar','gog','xbox'] as const
type Store = typeof stores[number]
interface RecordRow { platform: Store; target: string; title: string; location: string }
const ids: Record<Store,RegExp> = {
  ubisoft: /^\d{1,12}$/, gog: /^\d{1,12}$/, ea: /^[\w:.-]{1,160}$/,
  rockstar: /^[a-zA-Z0-9_]{1,48}$/, battlenet: /^[a-zA-Z0-9_]{1,32}$/,
  xbox: /^[\w.-]+_[a-zA-Z0-9]{13}![\w.-]{1,96}$/
}
export function storeTarget(platform: Platform,target: string) {
  return Object.hasOwn(ids,platform) && ids[platform as Store].test(target)
}
export function catalogGame(platform: Platform,target: string,title: string, location = ''): Entry {
  return { id: platform+':'+target, platform,target,title:title.slice(0,250),location,installed:false,size:0,lastPlayed:0,cover:null,hero:null }
}
// Only fixed, read-only registry and package queries run here. Never execute an uninstall string.
const inventory = String.raw`
$rows = [Collections.Generic.List[object]]::new()
$bad = [Collections.Generic.List[string]]::new()
$eaDirs = [Collections.Generic.List[string]]::new()
function addGame($p,$id,$name,$dir) {
  if($id -and $name -and $dir) { $rows.Add(@{platform=$p; target=[string]$id; title=[string]$name; location=[string]$dir}) }
}
function keys($p) { if(Test-Path -LiteralPath $p){ Get-ChildItem -LiteralPath $p | ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath } } }
foreach($h in 'HKLM:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node','HKCU:\SOFTWARE'){
  try { foreach($g in (keys "$h\GOG.com\Games")){ addGame 'gog' $g.gameID $g.gameName $g.path } } catch { $bad.Add('gog') }
  try { foreach($g in (keys "$h\Ubisoft\Launcher\Installs")){ if($g.InstallDir){ $dir=$g.InstallDir.TrimEnd('\'); addGame 'ubisoft' $g.PSChildName (Split-Path $dir -Leaf) $dir } } } catch { $bad.Add('ubisoft') }
  try { foreach($g in (keys "$h\EA Games")){ if($g.'Install Dir'){ $eaDirs.Add($g.'Install Dir') } } } catch { $bad.Add('ea') }
  try { foreach($g in (keys "$h\Microsoft\Windows\CurrentVersion\Uninstall")){
    $dir=$g.InstallLocation
    if(!$dir){continue}
    if($g.PSChildName -match '^Uplay Install (\d+)$'){ addGame 'ubisoft' $Matches[1] $g.DisplayName $dir }
    if($g.UninstallString -match '(?i)Battle\.net.*?--uid="?([a-z0-9_]+)'){ addGame 'battlenet' $Matches[1] $g.DisplayName $dir }
    if($g.UninstallString -match '(?i)(?:Rockstar Games\\Launcher\\|Rockstar Games Launcher).*?-uninstall[= ]"?([a-z0-9_]+)'){ addGame 'rockstar' $Matches[1] $g.DisplayName $dir }
    if($g.Publisher -match 'Electronic Arts' -and $g.DisplayName -notmatch '^(EA app|EA Desktop|Origin)$'){ $eaDirs.Add($dir) }
  } } catch { foreach($p in 'battlenet','rockstar','ea','ubisoft'){ $bad.Add($p) } }
}
try {
  $apps=@{}; foreach($a in Get-StartApps){ $apps[$a.AppID]=$a.Name }
  foreach($p in Get-AppxPackage -PackageTypeFilter Main) {
    $dir=$p.InstallLocation
    if(!$dir){continue}
    $gdk=[IO.File]::Exists([IO.Path]::Combine($dir,'MicrosoftGame.config'))
    $manifest=Get-AppxPackageManifest $p -ErrorAction SilentlyContinue
    if(!$manifest){continue}
    if(!$gdk -and $manifest.OuterXml -notmatch 'windows\.gameExplorer|XboxLive\.TitleId|MicrosoftGame\.config'){continue}
    foreach($a in $manifest.Package.Applications.Application){
      $id=$p.PackageFamilyName+'!'+$a.Id
      if($apps.ContainsKey($id)){ addGame 'xbox' $id $apps[$id] $dir }
    }
  }
} catch { $bad.Add('xbox') }
@{ rows=$rows.ToArray(); eaDirs=$eaDirs.ToArray(); failed=$bad.ToArray() } | ConvertTo-Json -Depth 4 -Compress
`
export const battleCodes: Record<string,string> = {wow:'WoW',diablo3:'D3',s2:'S2',s1:'S1',hs_beta:'WTCG',heroes:'Hero',prometheus:'Pro',viper:'VIPR',odin:'ODIN',w3:'W3',lazarus:'LAZR',zeus:'ZEUS',wlby:'WLBY',osi:'OSI',rtro:'RTRO',fore:'FORE',anbs:'ANBS',auks:'AUKS',fen:'Fen',d1:'D1',w1r:'W1R',w2r:'W2R'}
export async function windowsEntries(rows: RecordRow[],eaDirs: string[],failed: string[] = []): Promise<Scan[]> {
  const scans: Scan[] = stores.map(platform=>({platform,entries:[],complete:!failed.includes(platform),warnings:failed.includes(platform)?[platform+'-scan']:[]}))
  for(const row of rows) {
    if(!stores.includes(row.platform) || !storeTarget(row.platform,row.target) || !localPath(row.location) || !row.title?.trim()) continue
    if(row.platform==='battlenet' && !Object.hasOwn(battleCodes,row.target.toLowerCase())) continue
    const e=catalogGame(row.platform,row.target,row.title,path.normalize(row.location))
    e.installed=await directory(e.location)
    scans.find(s=>s.platform===row.platform)!.entries.push(e)
  }
  const ea=scans.find(s=>s.platform==='ea')!
  for(const dir of new Set(eaDirs.filter(localPath))) {
    try {
      const xml=(await smallFile(path.join(dir,'__Installer','installerdata.xml'))).toString('utf8')
      const tag=(name:string)=>xml.match(new RegExp('<'+name+'(?:\\s[^>]*)?>\\s*([^<]+?)\\s*</'+name+'>','i'))?.[1]?.trim()
      const id=tag('contentID') ?? tag('offerId')
      if(!id || !storeTarget('ea',id)) continue
      const e=catalogGame('ea',id,tag('gameTitle') ?? path.basename(dir),dir)
      e.installed=true; ea.entries.push(e)
    } catch(error){ if((error as NodeJS.ErrnoException).code!=='ENOENT'){ea.complete=false;ea.warnings=['ea-scan']} }
  }
  return scans
}
export function galaxyLibrary(file: string) {
  const db=new DatabaseSync(file,{readOnly:true})
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF')
    const rows=db.prepare("SELECT DISTINCT p.releaseKey, p.value FROM GamePieces p JOIN ProductPurchaseDates d ON d.gameReleaseKey=p.releaseKey WHERE p.releaseKey GLOB 'gog_*' AND json_valid(p.value) AND json_type(p.value,'$.title')='text' LIMIT 50000").all()
    return rows.flatMap(row=>{
      const id=String(row.releaseKey).slice(4)
      const title=JSON.parse(String(row.value)).title
      return storeTarget('gog',id) && typeof title==='string' ? [catalogGame('gog',id,title)] : []
    })
  } finally { db.close() }
}
export async function detectWindowsStores(custom: string[]) {
  const raw: {rows:RecordRow[];eaDirs:string[];failed:string[]} = await powershell<{rows:RecordRow[];eaDirs:string[];failed:string[] }>(inventory).catch(()=>({rows:[],eaDirs:[],failed:[...stores]}))
  const roots=[path.join(process.env.ProgramFiles ?? 'C:\\Program Files','EA Games'), ...custom]
  for(const root of roots) {
    raw.eaDirs.push(root)
    const children=await readdir(root,{withFileTypes:true}).catch(()=>[])
    for(const item of children) if(item.isDirectory()) raw.eaDirs.push(path.join(root,item.name))
  }
  const scans=await windowsEntries(raw.rows,raw.eaDirs,raw.failed)
  const file=path.join(process.env.ProgramData ?? 'C:\\ProgramData','GOG.com/Galaxy/storage/galaxy-2.0.db')
  const gog=scans.find(s=>s.platform==='gog')!
  if(await stat(file).catch(()=>null)){
    try {gog.entries.unshift(...galaxyLibrary(file))} catch {gog.complete=false;gog.warnings=['gog-scan']}
  }
  return scans
}
