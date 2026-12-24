import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const normalize=id=>String(id||'').replace(/^session-/,'');
const home=()=>process.env.DSH_HOME||path.join(os.homedir(),'.dsh');
const file=()=>path.join(home(),'censhu-inner-life','isolation.json');
let stamp='',ids=new Set();
function load(){
  // Stat detects pre-creation registrations made by another module instance/process.
  const f=file();let key='';try{const st=fs.statSync(f);key=f+':'+st.mtimeMs+':'+st.size;}catch{}
  if(key===stamp&&key)return;
  const rows=[];try{rows.push(...JSON.parse(fs.readFileSync(f,'utf8')).sessions);}catch{}
  try{const s=JSON.parse(fs.readFileSync(path.join(home(),'censhu-inner-life/state.json'),'utf8'));rows.push(s.worker?.sessionId,...(s.workers||[]).map(x=>x.sessionId));}catch{}
  ids=new Set(rows.filter(Boolean).map(normalize));stamp=key;
}
const testIds=new Set();
// 2026-11-28 (user: "再创建第二个测试工作区，然后先不绑定目前的窗口设置，其他和第一个测试工作区一致"): test-workspace.json keeps
// the first test workspace at the top (path, workspaceId, mode) and further ones under "others", each with the same
// fields plus a title and windowScope. Every one of them is a test workspace in the same way (read-only tools, no memory
// writes, isolated); windowScope: false only keeps that one out of window management's "测试工作区" scope (it can be added
// there later as a workspace of its own on the settings page).
function testWorkspaceList(){
  let v=null;try{v=JSON.parse(fs.readFileSync(path.join(home(),'runtime-recovery/test-workspace.json'),'utf8'));}catch{return [];}
  const rows=[];if(v?.path)rows.push({path:v.path,workspaceId:v.workspaceId||null,mode:v.mode||null,title:v.title||null,windowScope:v.windowScope!==false,first:true});
  for(const o of Array.isArray(v?.others)?v.others:[])if(o?.path)rows.push({path:o.path,workspaceId:o.workspaceId||null,mode:o.mode||v.mode||null,title:o.title||null,windowScope:o.windowScope!==false,first:false});
  return rows;
}
const inside=(root,cwd)=>{const rel=path.relative(path.resolve(root),path.resolve(cwd));return !rel||(!rel.startsWith('..')&&!path.isAbsolute(rel));};
/** The configured test workspace a working directory belongs to, or {probe:true, windowScope:true} for an unlisted
 *  qq-bridge probe folder, or null when it is not a test workspace at all. */
export function testWorkspaceOf(cwd){
  if(typeof cwd!=='string'||!cwd)return null;
  for(const w of testWorkspaceList())if(inside(w.path,cwd))return w;
  return path.relative(os.tmpdir(),path.dirname(path.resolve(cwd)))==='' && /^qq-bridge-(?:probe-[a-z0-9-]+|self-test)$/i.test(path.basename(path.resolve(cwd)))?{probe:true,windowScope:true}:null;
}
export function isProbeWorkspace(cwd){try{return testWorkspaceOf(cwd)!==null;}catch{return false;}}
export function isPrivateSession(value){load();const session=value?.session||value;const sid=typeof value==='string'?value:session?.id||session?.header?.id; if(isProbeWorkspace(session?.header?.cwd||session?.cwd)){if(sid)testIds.add(normalize(sid));return true;} if(testIds.has(normalize(sid)))return true;const id=typeof value==='string'?value:value?.session?.id||value?.id||value?.header?.id;return ids.has(normalize(id));}
// 2026-11-07: probe/test-workspace sessions only (not the private life display session); used for read-only tool access.
export function isTestSession(value){const session=value?.session||value;const sid=typeof value==='string'?value:session?.id||session?.header?.id;if(isProbeWorkspace(session?.header?.cwd||session?.cwd)){if(sid)testIds.add(normalize(sid));return true;}return Boolean(sid)&&testIds.has(normalize(sid));}
export function registerPrivateSession(id){load();if(ids.has(normalize(id)))return;ids.add(normalize(id));const f=file();fs.mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.tmp';fs.writeFileSync(tmp,JSON.stringify({version:1,sessions:[...ids]}));fs.renameSync(tmp,f);stamp='';}
export function isInternalMessage(message){const text=Array.isArray(message?.content)?message.content.filter(x=>x?.type==='text').map(x=>x.text).join(''):String(message?.content||'');if(text.includes('【生物钟】')&&text.includes('按以下夜间流程走一遍')&&text.includes('node bili.mjs'))return true;const source=message?.source?.kind;return String(source||'').startsWith('plugin:')||['dsh-censhu-agency','plugin:dsh-censhu-agency','plugin:dsh-censhu-inner-life','censhu-inner-life','censhu-inner-life-notice','plugin:censhu-inner-life'].includes(source);}

// The common life binding list includes verified desktop role conversations.
// Fail closed on damaged configuration; do not silently enable automatic writes.
// 2026-11-21 (user): her work sessions (Douyin / B站 watching and social, browser browsing, the X workspace) are
// "reviewed only" too, so the memory plugins (OpenViking, Engram, 灵枢, Mnemon, Memory Evolve) stop capturing what
// strangers say there on their own; anything worth keeping still reaches memory through the reviewed paths.
// The agency's execution session is the inner-life display session, already registered, so it needs nothing here.
// Matched by the session-name prefix (memory plugins often pass only the id) and by the workspace registry.
export const WORK_SESSION=/^(?:douyin-(?:censhu|dm|revisit)|bili-(?:whale|watch|social|revisit)|browser-browse|twitter-work)(?:-|$)/;
export function isWorkSession(id){
 const sid=normalize(id);if(!sid)return false;
 if(WORK_SESSION.test(sid))return true;
 try{for(const w of globalThis[Symbol.for('dsh.censhu.workspaces.v1')]?.values?.()||[])if(w?.ownsSession?.(sid)||w?.ownsSession?.('session-'+sid))return true;}catch{}
 return false;
}
const sessionIdOf=value=>{const session=value?.session||value;return normalize(typeof value==='string'?value:session?.id||session?.header?.id);};
/** Her own role conversations: the bound session and the life binding list. Fails closed on damaged configuration. */
export function isHerSession(value,strict=false){
 const id=sessionIdOf(value);
 if(!id)return false;
 const read=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT'&&!strict)return {};throw e;}};
 const binding=read(path.join(home(),'characters/censhu/integration.json'));
 const life=read(path.join(home(),'cen-shu-life/config.json'));
 if(strict&&(typeof binding?.sessionId!=='string'||!binding.sessionId||!Array.isArray(life?.sessionIds)))throw Error('角色绑定配置不完整');
 return [binding.sessionId,...(life.sessionIds||[])].some(s=>s&&normalize(s)===id);
}
/** Sessions where the memory snapshot carries only the session identity (Memory Evolve): hers and her work sessions. */
export function identityOnlySnapshot(value){
 try{return isWorkSession(sessionIdOf(value))||isHerSession(value,true);}
 catch{return true;} // Unreadable bindings must not expose global or project notes.
}
// 2026-11-21 (user, same day): automation sessions and the user's own development sessions are reviewed-only too.
// They used to be auto-captured into the same shared user space 岑舒 reads (OpenViking, Engram, 灵枢, Mnemon).
// So every session is reviewed-only now: nothing reaches the shared memory without going through a reviewed path.
// Memory Evolve keeps injecting its stored notes in development sessions (identityOnlySnapshot above): those notes
// never reach her sessions, and hiding them would only take the project memory away from the user's own work.
export function requiresReviewedCapture(value){
 return !!sessionIdOf(value);
}
