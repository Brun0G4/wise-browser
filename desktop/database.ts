import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { nextBrowserNumber, type Group, type Label, type Profile, type ProfileInput, type Settings } from './types'

const profileColumns = 'id,name,groupId AS "group",notes,home,proxy,created,last,directory,browser,screen,user_agent AS userAgent,imported_profile AS importedProfile,clear_cache_on_close AS clearCacheOnClose'
type ProfileRow = Omit<Profile,'tags'|'clearCacheOnClose'> & {clearCacheOnClose:number}
const toProfile = (row:ProfileRow,tags:string[]):Profile=>({...row,clearCacheOnClose:row.clearCacheOnClose===1,tags})

export class Store {
  private db: DatabaseSync
  constructor(file: string, defaults: Settings) {
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL')
    const version = Number(this.db.prepare('PRAGMA user_version').get()?.user_version)
    if (version > 11) throw new Error('Banco criado por uma versão mais recente do Wise Browser.')
    if (version === 0) this.transaction(() => {
      this.db.exec(`
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE);
        CREATE TABLE labels (id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, color TEXT NOT NULL);
        CREATE TABLE profiles (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, groupId TEXT REFERENCES groups(id) ON DELETE SET NULL,
          notes TEXT NOT NULL, home TEXT NOT NULL, proxy TEXT NOT NULL, created TEXT NOT NULL, last TEXT,
          directory TEXT NOT NULL COLLATE NOCASE UNIQUE
        );
        CREATE TABLE profile_labels (
          profile TEXT REFERENCES profiles(id) ON DELETE CASCADE,
          label TEXT REFERENCES labels(id) ON DELETE CASCADE, PRIMARY KEY(profile,label)
        );
        PRAGMA user_version=1;
      `)
      this.setSettings(defaults)
    })
    if (version < 2) this.transaction(() => this.db.exec(`
      ALTER TABLE profiles ADD COLUMN browser TEXT NOT NULL DEFAULT 'chrome' CHECK(browser IN ('chrome','edge'));
      ALTER TABLE profiles ADD COLUMN screen TEXT NOT NULL DEFAULT 'desktop' CHECK(screen IN ('desktop','mobile'));
      PRAGMA user_version=2;
    `))
    if (version < 3) this.transaction(() => this.db.exec(`
      CREATE TABLE proxy_pool(id TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, value TEXT NOT NULL);
      PRAGMA user_version=3;
    `))
    if (version < 4) this.transaction(() => this.db.exec(`
      ALTER TABLE proxy_pool ADD COLUMN latency_ms INTEGER CHECK(latency_ms >= 0);
      ALTER TABLE proxy_pool ADD COLUMN test_ok INTEGER CHECK(test_ok IN (0,1));
      PRAGMA user_version=4;
    `))
    if (version < 5) this.transaction(() => this.db.exec(`
      ALTER TABLE profiles ADD COLUMN user_agent TEXT NOT NULL DEFAULT '';
      PRAGMA user_version=5;
    `))
    if (version < 6) this.transaction(() => this.db.exec(`
      ALTER TABLE profiles ADD COLUMN imported_profile TEXT;
      PRAGMA user_version=6;
    `))
    if (version < 7) this.transaction(() => this.db.exec(`
      CREATE TABLE hidden_profiles (directory TEXT PRIMARY KEY COLLATE NOCASE);
      PRAGMA user_version=7;
    `))
    if (version < 8) this.transaction(() => this.db.exec(`
      CREATE TABLE extension_guides (profile TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE, signature TEXT NOT NULL);
      PRAGMA user_version=8;
    `))
    if (version < 9) this.transaction(() => this.db.exec(`
      ALTER TABLE extension_guides ADD COLUMN portable_path TEXT;
      PRAGMA user_version=9;
    `))
    if (version < 10) this.transaction(() => this.db.exec(`
      ALTER TABLE profiles ADD COLUMN clear_cache_on_close INTEGER NOT NULL DEFAULT 0 CHECK(clear_cache_on_close IN (0,1));
      PRAGMA user_version=10;
    `))
    if (version < 11) this.transaction(() => this.db.exec(`
      CREATE TABLE user_agent_catalog (value TEXT NOT NULL UNIQUE);
      PRAGMA user_version=11;
    `))

  }
  transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  settings(): Settings { return JSON.parse(String(this.db.prepare("SELECT value FROM settings WHERE key='config'").get()?.value)) }
  setSettings(value: Settings) {
    this.db.prepare("INSERT INTO settings VALUES ('config',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(value))
  }
  groups(): Group[] { return this.db.prepare('SELECT * FROM groups ORDER BY name').all() as Group[] }
  labels(): Label[] { return this.db.prepare('SELECT * FROM labels ORDER BY name').all() as Label[] }
  profiles(): Profile[] {
    const byProfile = new Map<string, string[]>()
    for (const {profile, label} of this.db.prepare('SELECT profile,label FROM profile_labels').all() as {profile:string;label:string}[]) {
      const tags = byProfile.get(profile) ?? []
      tags.push(label)
      byProfile.set(profile,tags)
    }
    const rows = this.db.prepare('SELECT '+profileColumns+' FROM profiles ORDER BY created DESC, id').all() as ProfileRow[]
    return rows.map(row=>toProfile(row,byProfile.get(row.id)??[]))
  }
  profile(id:string):Profile|undefined {
    const row = this.db.prepare('SELECT '+profileColumns+' FROM profiles WHERE id=?').get(id) as ProfileRow|undefined
    if (!row) return undefined
    const tags = this.db.prepare('SELECT label FROM profile_labels WHERE profile=?').all(id) as {label:string}[]
    return toProfile(row,tags.map(tag=>tag.label))
  }
  saveProfile(id: string|null, p: ProfileInput): string {
    return this.transaction(() => this.writeProfile(id,p))
  }
  userAgents():string[] {
    return (this.db.prepare('SELECT value FROM user_agent_catalog ORDER BY rowid').all() as {value:string}[]).map(row=>row.value)
  }
  addUserAgents(values:readonly string[]):number {
    return this.transaction(()=>{
      const insert = this.db.prepare('INSERT INTO user_agent_catalog(value) VALUES (?) ON CONFLICT(value) DO NOTHING')
      return values.reduce((count,value)=>count+Number(insert.run(value).changes),0)
    })
  }
  removeUserAgent(value:string) {
    this.db.prepare('DELETE FROM user_agent_catalog WHERE value=?').run(value)
  }
  proxies() {
    return this.db.prepare('SELECT id,endpoint,value,latency_ms AS latencyMs,test_ok AS testOk FROM proxy_pool ORDER BY rowid').all() as {id:string;endpoint:string;value:string;latencyMs:number|null;testOk:0|1|null}[]
  }
  addProxies(entries:{endpoint:string;value:string;latencyMs?:number|null}[]) {
    return this.transaction(()=>{
      const insert = this.db.prepare('INSERT INTO proxy_pool(id,endpoint,value,latency_ms,test_ok) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO NOTHING')
      return entries.reduce((total,{endpoint,value,latencyMs})=>total+Number(insert.run(randomUUID(),endpoint,value,latencyMs??null,latencyMs == null ? null : 1).changes),0)
    })
  }
  recordProxyTests(results:readonly {id:string;ok:boolean;latencyMs:number|null}[]) {
    this.transaction(()=>{
      const update = this.db.prepare('UPDATE proxy_pool SET latency_ms=?,test_ok=? WHERE id=?')
      for (const result of results) update.run(result.ok?result.latencyMs:null,result.ok?1:0,result.id)
    })
  }
  removeProxy(key:string) { this.db.prepare('DELETE FROM proxy_pool WHERE id=?').run(key) }
  createProfiles(input:ProfileInput, count:number, automaticName:boolean, proxies?:readonly string[], userAgents?:readonly string[], directories?:readonly string[]) {
    this.transaction(()=>{
      const names = this.db.prepare('SELECT name FROM profiles').all() as {name:string}[]
      const first = nextBrowserNumber(names)
      for (let position=0;position<count;position++) {
        this.writeProfile(null,{...input,proxy:proxies?.[position]??input.proxy,userAgent:userAgents?.[position]??input.userAgent,name:count>1||automaticName?'Browser '+(first+position):input.name},undefined,directories?.[position])
      }
    })
  }
  hiddenDirectories():string[] {
    return (this.db.prepare('SELECT directory FROM hidden_profiles').all() as {directory:string}[]).map(row=>row.directory)
  }
  registerProfile(name:string,browser:Profile['browser'],directory:string,importedProfile:string) {
    return this.transaction(()=>this.writeProfile(null,{name,browser,screen:'desktop',group:null,tags:[],notes:'',home:'',proxy:''},{directory,importedProfile}))
  }
  writeProfile(id: string|null, p: ProfileInput, source?:{directory:string;importedProfile:string},directory?:string): string {
    const key = id ?? randomUUID()
    if (id) {
      const edit = this.db.prepare('UPDATE profiles SET name=?,groupId=?,notes=?,home=?,proxy=?,screen=?,user_agent=?,clear_cache_on_close=?,browser=CASE WHEN imported_profile IS NOT NULL THEN ? ELSE browser END WHERE id=?')
      if (!edit.run(p.name,p.group,p.notes,p.home,p.proxy,p.screen??'desktop',p.userAgent??'',Number(p.clearCacheOnClose===true),p.browser??'chrome',id).changes) throw new Error('Browser não encontrado.')
      this.db.prepare('DELETE FROM profile_labels WHERE profile=?').run(id)
    } else {
      this.db.prepare('INSERT INTO profiles(id,name,groupId,notes,home,proxy,created,directory,browser,screen,user_agent,imported_profile,clear_cache_on_close) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        key,p.name,p.group,p.notes,p.home,p.proxy,new Date().toISOString(),source?.directory??directory??join(this.settings().root,key),p.browser??'chrome',p.screen??'desktop',p.userAgent??'',source?.importedProfile??null,Number(p.clearCacheOnClose===true))
    }
    const tag = this.db.prepare('INSERT INTO profile_labels VALUES (?,?)')
    for (const label of p.tags) tag.run(key,label)
    return key
  }
  hasExtensionGuide(id:string,signature:string):boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM extension_guides WHERE profile=? AND signature=?').get(id,signature))
  }
  rememberExtensionGuide(id:string,signature:string) {
    this.db.prepare('INSERT INTO extension_guides(profile,signature) VALUES (?,?) ON CONFLICT(profile) DO UPDATE SET signature=excluded.signature').run(id,signature)
  }
  hasPortableApproval(id:string,path:string):boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM extension_guides WHERE profile=? AND portable_path=?').get(id,path))
  }
  rememberPortableApproval(id:string,path:string) {
    this.db.prepare("INSERT INTO extension_guides(profile,signature,portable_path) VALUES (?,'',?) ON CONFLICT(profile) DO UPDATE SET portable_path=excluded.portable_path").run(id,path)
  }
  used(id: string) { this.db.prepare('UPDATE profiles SET last=? WHERE id=?').run(new Date().toISOString(),id) }
  removeProfile(id: string) {
    this.transaction(()=>{
      this.db.prepare("INSERT OR IGNORE INTO hidden_profiles SELECT directory FROM profiles WHERE id=? AND imported_profile <> ''").run(id)
      this.db.prepare('DELETE FROM profiles WHERE id=?').run(id)
    })
  }
  group(id: string|null, name: string): string {
    if (id) {
      if (!this.db.prepare('UPDATE groups SET name=? WHERE id=?').run(name,id).changes) throw new Error('Grupo não encontrado.')
      return id
    }
    const key = randomUUID()
    this.db.prepare('INSERT INTO groups VALUES (?,?)').run(key,name)
    return key
  }
  removeGroup(id: string) { this.db.prepare('DELETE FROM groups WHERE id=?').run(id) }
  label(id: string|null, name: string, color: string): string {
    if (id) {
      if (!this.db.prepare('UPDATE labels SET name=?,color=? WHERE id=?').run(name,color,id).changes) throw new Error('Etiqueta não encontrada.')
      return id
    }
    const key = randomUUID()
    this.db.prepare('INSERT INTO labels VALUES (?,?,?)').run(key,name,color)
    return key
  }
  removeLabel(id: string) { this.db.prepare('DELETE FROM labels WHERE id=?').run(id) }
}
