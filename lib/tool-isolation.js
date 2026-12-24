import {isPrivateSession,isTestSession} from './isolation.js';
import {reviewRead} from '../../dsh-cen-shu-life/lib/review-read-scope.js';
import {isReadOnlyTool} from '../../dsh-cen-shu-life/lib/tool-semantics.js';

const ownTools=new Set(['censhu_agency_activity','censhu_agency_arrange','censhu_agency_contact','censhu_agency_diary','censhu_agency_method','censhu_agency_note','censhu_agency_context_page','censhu_agency_find_event','censhu_agency_event_history','censhu_question_recall','censhu_read_memory','censhu_correct_memory','censhu_dreams',
  // 2026-12-07: weighing her ways (one drawn as a reference); no outside effect.
  'censhu_agency_weigh',
  // 2026-11-16: her own notebook (岑舒笔记); writing it has no outside effect.
  'censhu_notes']);
const contextReads=new Set(['censhu_context_recall','censhu_question_recall']);
export const isContextRead=exec=>contextReads.has(exec?.name);

export const PRIVATE_TOOL_DENIAL = '独处会话禁止执行工具。请只输出待审核的日记、感受和打算；记忆及其他变更由审核流程处理。';

// 2026-11-07: test (probe) sessions may read memory and role state, but never write it.
// Platform and browser tools stay usable so outbound flows can still be tested.
export const TEST_WRITE_DENIAL = '测试会话只读：可以查记忆和角色状态，不能写入、更正或删除记忆，也不能改动生活、心情、性格等插件状态。';
const roleStateTool=/^(?:censhu_|engram_|mnemon_|mdcg_|lingshu_mdcg_|mcp__openviking__|mcp__snowluma__qq_memory_|memory(?:_|$))|^(?:douyin_remember|douyin_recall|learn_meme|meme_update|mcp__snowluma__qq_life_inspiration)$/;
const testReads=new Set([
  'censhu_find_files','censhu_time','censhu_twitter_read','censhu_twitter_catalog','censhu_twitter_public',
  'censhu_agency_context_page','censhu_agency_event_history','censhu_agency_find_event','censhu_context_recall','censhu_engram_record',
  'censhu_knowledge_recall','censhu_dreams','censhu_life_context','censhu_current_state',/* 2026-11-28: read-only, and test sessions were turned away from the time line */'censhu_timeline','censhu_her_past','censhu_help','censhu_mnemon_entries','censhu_question_recall','censhu_read_memory','censhu_tool_catalog','censhu_tool_result_read',
  'douyin_recall',
  'engram_assess','engram_audit_forgotten','engram_episode_timeline','engram_examine','engram_language_guide','engram_neighbors','engram_review','engram_review_queue','engram_search','engram_stats','engram_timeline','engram_tour',
  'mcp__openviking__find','mcp__openviking__glob','mcp__openviking__grep','mcp__openviking__health','mcp__openviking__list','mcp__openviking__read','mcp__openviking__search','mcp__openviking__tree',
  'mcp__openviking__download','mcp__openviking__get_acl','mcp__openviking__list_groups','mcp__openviking__list_users','mcp__openviking__list_watches',
  'mcp__snowluma__qq_memory_query',
  // lingshu_mdcg_* are deprecated aliases and are matched by their mdcg_* name.
  'mdcg_recall','mdcg_search','mdcg_get','mdcg_health','mdcg_review_list','mdcg_review_records','mdcg_service_info','mdcg_watermarks','mdcg_whoami',
  'mnemon_document_search','mnemon_memory_bodies','mnemon_recall','mnemon_related','mnemon_status',
  'memory_evolve_search_local_files',
]);
// Tools that both read and write: only these actions are reads.
const testReadActions={memory:['list','expand'],censhu_notes:['list','read'],engram_profile_edit:['view'],censhu_personality:['read'],censhu_self_develop:['read'],censhu_thoughts:['read'],censhu_inner_life:['read',undefined],censhu_agency_method:['recall'],censhu_private_archive:['list','search','read'],memory_review_status:['check']};
// 2026-11-11：测试会话里交给工作区（刷视频、私信）会被拒；拒绝时告诉她在测试会话里该怎么做，
//   免得她改用浏览器直控去逛 B 站（11-10 实机），或只读字幕就当看过。
export function testDenialFor(exec){
  if(String(exec?.name||'')!=='censhu_agency_workspace')return TEST_WRITE_DENIAL;
  const place=String((exec.arguments&&typeof exec.arguments==='object'?exec.arguments:{}).place||'');
  if(/^bili-(?:watch|revisit)$/.test(place))return TEST_WRITE_DENIAL+'测试会话里刷 B 站不走工作区：按 dsh-bili-whale-ops 技能，就在本会话的工作目录里用终端跑养鱼插件（先 rcmd 看推荐，再 view <BV> quick 或 detail 看视频，bili_view_frames 看分镜）；不要改用浏览器直控打开 bilibili.com，也不要只读字幕就当看过。';
  if(/^douyin-(?:watch|revisit)$/.test(place))return TEST_WRITE_DENIAL+'测试会话里刷抖音不走工作区：直接用 douyin_* 工具（douyin_watch_start、douyin_open、douyin_observe 等）；不要改用浏览器直控打开 douyin.com。';
  if(/-social$/.test(place))return TEST_WRITE_DENIAL+'测试会话里处理私信和评论不走工作区：直接用对应的 douyin_chat_*、bili_* 工具。';
  return TEST_WRITE_DENIAL;
}
export function testSessionWrite(exec){
  const name=String(exec?.name||'').replace(/^lingshu_(?=mdcg_)/,'');
  if(!name||!isTestSession(exec?.agent)||!roleStateTool.test(name))return false;
  // 2026-11-23: a read made by the sentence review, of a tool the life plugin classifies read-only for these arguments, is not a test-session write
  if(reviewRead()&&isReadOnlyTool({name:exec.name,arguments:exec.arguments&&typeof exec.arguments==='object'?exec.arguments:{}})===true)return false;
  const args=exec.arguments&&typeof exec.arguments==='object'?exec.arguments:{};
  if(Object.hasOwn(testReadActions,name))return !testReadActions[name].includes(args.action);
  if(name==='engram_facts')return Array.isArray(args.facts)&&args.facts.length>0;
  return !testReads.has(name);
}

// Keep protection for registered private identities beyond a single turn: a
// timeout, resumed session or late dispatch must not reopen tool access.
export function installToolIsolation(ctx, allowed = () => false, lifeSession = () => null) {
  if (typeof ctx.tools?.guard !== 'function')
    throw Error('DSH缺少tools.guard，无法保证独处工具隔离；停止加载独处插件');
  const privateExecution = exec => {
    if(!isPrivateSession(exec?.agent)||allowed()||isContextRead(exec))return false;
    const id=exec.agent?.session?.id||exec.agent?.id;
    // Turning autonomous tools off must not disable recovery or the reads
    // needed to revise a plan. This does not grant browser/file/QQ execution.
    const local=id&&id===lifeSession();
    return !(local&&(ownTools.has(exec.name)||ctx.cenShuLifeShared?.isReadOnlyTool?.(exec)===true||ctx.cenShuLifeShared?.isPlanControlTool?.(exec)===true));
  };
  // The test-session write ban applies even when autonomous tools are allowed.
  const denial = exec => testSessionWrite(exec) ? testDenialFor(exec) : privateExecution(exec) ? PRIVATE_TOOL_DENIAL : undefined;
  const offGate = ctx.on('tools/pre-execute', (exec, next) => {
    const reason=denial(exec);
    return reason ? {kind:'deny', reason} : next();
  }, {prepend:true});
  let offGuard;
  try {
    offGuard = ctx.tools.guard(denial);
  } catch (error) {
    offGate();
    throw error;
  }
  return () => { offGuard(); offGate(); };
}
