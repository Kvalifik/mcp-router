import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';
import { Router } from '../src/router.js';
import confirmations from '../src/action-confirmation.cjs';
import { CATALOG, PERMISSIONS, GROUPS, operation, prepareArguments } from '../src/permissions.js';
const envelope=(action,result)=>({content:[{type:'text',text:JSON.stringify({action,result})}]});
function fixture(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'router-families-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=new Store(dir),calls=[];let intercept=()=>undefined;
 const router=new Router(store,{provider:(id,interactive,channel)=>({id,channel})},{open:async()=>({guide:{content:[]},listSites:async()=>{await intercept('listSites',null,{});return [{id:'site'}];},close:async()=>{},call:async(tool,args)=>{
  const action=Object.keys(args.actions[0]).find(k=>k!=='label');const params=args.actions[0][action];calls.push({tool,action,params,args});
  const custom=await intercept(tool,action,params);if(custom!==undefined)return custom;
  const responses={
   search_instructions:{instructions:[],pagination:{total:0}},
   get_site:{id:params.site_id,workspaceId:params.site_id==='foreign-site'?'other-workspace':'workspace'},
   list_pages:{pages:[{id:'page'}],pagination:{total:1}},
   list_assets:{assets:[{id:'asset'}],pagination:{total:1}},
   list_apps:{apps:[{id:'app',siteId:'site',siteAttached:true}],nextCursor:null},
   list_environments:{environments:[{id:'environment'}],nextCursor:null},
   list_deployments:{deployments:[{id:'deployment'}],nextCursor:null},
   get_campaign:{id:'campaign',siteId:'site',landingPage:{pageId:'page'}},
   get_page_variations:{variations:[{pageVariationId:'variation'}],fields:[{fieldSlug:'headline'}],hasMore:false,nextOffset:null},
   get_page_variation_suggestions:{suggestions:[{pageVariationSuggestionId:'suggestion'}]},
   list_campaign_hub_sites:{campaignSites:[{id:'site',name:'Example'},{id:'foreign-site',name:'Private sibling'}]},
   list_site_members:{members:[{id:'member'}],pagination:{nextCursor:null}},
   list_workspace_members:{members:[{id:'member'}],invites:[{id:'invite'}],pagination:{nextCursor:null}},
   list_site_roles:{roles:[]},
   list_optimize_resources:{references:[{optimizeId:'optimize',resource:{type:'webflow-site',siteId:'site'}},{optimizeId:'other',resource:{type:'webflow-site',siteId:'foreign-site'}}]},
   list_optimizations:{optimizations:[{optimizationId:'optimization'}],nextCursor:null}
  };
  return envelope(action,responses[action]||{ok:true});
 }})});
 const connectionId=router.createConnection('Synthetic');const c=store.connection(connectionId);c.tokens={access_token:'synthetic'};c.sites=[{id:'site',name:'Example',workspaceId:'workspace'}];
 router.saveProject({id:'project',name:'Example',connectionId,siteId:'site',enabled:true});
 const grant=keys=>router.edit('projects','project',{permissions:{'site:read':true,'agent_instructions:read':true,...Object.fromEntries(keys.map(k=>[k,true]))}});
 const workspace=grants=>router.edit('connections',connectionId,{workspacePermissions:{workspace:grants}});
 const read=(action,params={})=>router.call('read_webflow',{projectId:'project',operationId:action,params});
 const write=async(action,params={})=>{const {preparationId}=await router.call('prepare_project',{projectId:'project'});return router.call('write_webflow',{projectId:'project',operationId:action,params,preparationId});};
 return {router,store,c,calls,grant,workspace,read,write,setIntercept:fn=>intercept=fn};
}

function betaFixture(t) {
 const f=fixture(t);
 f.router.setDefaultChannel('beta');
 f.c.beta={tokens:{access_token:'synthetic-beta'},sites:f.c.sites};
 return f;
}

test('desktop confirmation defaults to Cancel, shows a single verified target and refuses expired approval',async t=>{
 const {confirmAction}=confirmations;
 const requests=[];
 const dialog={showMessageBox:async options=>{requests.push(options);return {response:0};}};
 const backup={action:'restore_site_backup',siteId:'example-site',project:'Example\nProject',backupId:'example-backup'};
 const topic={action:'archive_topic',topicId:'topic-id',topicName:'Topic\nName',workspaceId:'workspace-id',brandId:'brand-id'};
 for(const target of [backup,topic])assert.equal(await confirmAction(dialog,target),false);
 for(const request of requests){
   assert.equal(request.type,'warning');
   assert.equal(request.buttons[0],'Cancel');assert.equal(request.defaultId,0);assert.equal(request.cancelId,0);
   assert.ok(request.signal instanceof AbortSignal);
 }
 assert.match(requests[0].detail,/Example Project.*example-site.*example-backup/s);
 assert.match(requests[1].detail,/Topic Name.*topic-id.*brand-id.*workspace-id/s);
 dialog.showMessageBox=async()=>({response:1});
 assert.equal(await confirmAction(dialog,backup),true);
 assert.equal(await confirmAction(dialog,{action:'unrecognized'}),false);
 t.mock.method(AbortSignal,'timeout',()=>AbortSignal.abort());
 assert.equal(await confirmAction(dialog,topic),false);
});

test('backups are site-pinned and each restore needs a verified backup and fresh desktop approval', async t=>{
 const f=fixture(t);
 const read='data_site_backups_tool.get_site_backup', create='data_site_backups_tool.create_site_backup';
 const restore='data_site_restore_tool.restore_site_backup', params={backup_id:'owned'};
 const restores=()=>f.calls.filter(call=>call.action==='restore_site_backup');
 f.grant(['backups:read','backups:write','backups:restore']);
 await assert.rejects(f.read(read,params),/selected MCP channel/);
 f.c.beta={tokens:{access_token:'synthetic'},sites:f.c.sites};
 f.router.setDefaultChannel('beta');
 f.setIntercept((tool,action,p)=>{
   if(action==='list_site_backups'){
     assert.equal(p.site_id,'site');
     return envelope(action,{backups:[{id:p.offset===0?'newest':'owned',createdOn:'2026-01-02T10:00:00Z'}],pagination:{offset:p.offset,total:2,limit:1}});
   }
 });
 f.grant(['pages:write','site:publish']);
 await assert.rejects(f.read(read,params),/Missing project permissions/);
 f.grant(['backups:read']);
 await f.read(read,params);
 await assert.rejects(f.write(create),/Missing project permissions/);
 for(const [family,action] of [['backups','backup'],['restore','restore']]){
   const task='data_site_'+family+'_tool.get_site_'+action+'_task';
   await f.read(task,{task_id:'task'});
   assert.equal(f.calls.at(-1).params.site_id,'site');
   await assert.rejects(f.read(task,{task_id:'task',site_id:'other'}),/Cross-project/);
   await assert.rejects(f.read(task,{task_id:''}));
 }
 f.grant(['backups:read','backups:write']);
 await f.write(create,{description:'Before edit'});
 await assert.rejects(f.write(restore,params),/Missing project permissions/);
 f.grant(['backups:read','backups:restore']);
 await assert.rejects(f.write(restore,params),e=>e.feedback.code==='confirmation_required');
 let count=0;
 f.router.confirmAction=async target=>{
   assert.equal(target.backupId,'owned');assert.equal(target.siteId,'site');
   assert.equal(target.backupCreatedOn,'2026-01-02T10:00:00Z');
   return ++count===2;
 };
 await assert.rejects(f.write(restore,{backup_id:'foreign'}),/does not belong/);
 await assert.rejects(f.write(restore,{...params,confirmed:true}),/schema/);
 assert.equal(count,0);
 await assert.rejects(f.write(restore,params),e=>e.feedback.code==='confirmation_declined');
 assert.equal(restores().length,0);
 await f.write(restore,params);
 assert.deepEqual(restores()[0].params,{site_id:'site',backup_id:'owned'});
 await assert.rejects(f.write(restore,params),e=>e.feedback.code==='confirmation_declined');
 f.router.confirmAction=async()=>{f.router.preparations.clear();return true;};
 await assert.rejects(f.write(restore,params),/prepare_project/);
 f.router.confirmAction=async()=>{f.grant([]);return true;};
 await assert.rejects(f.write(restore,params),/policy changed/);
 assert.equal(restores().length,1);
});

test('Release reviews require independent grants, the right Release and an existing reviewer for email reminders', async t=>{
 const f=betaFixture(t);
 const review='data_releases_read_tool.get_site_branch_review', events='data_releases_read_tool.list_site_branch_review_events';
 const write='data_releases_write_tool.', branch={site_branch_id:'owned'}, params={...branch,review_id:'current'}, email='approver@example.test';
 f.setIntercept((tool,action)=>{
   if(action==='list_site_branches')return envelope(action,{branches:[{id:'owned'}]});
   if(action==='get_site_branch_review')return envelope(action,{review:{id:'current',reviewers:[{email}]}});
 });
 f.grant(['pages:read','pages:write','release_merge:publish']);
 await assert.rejects(f.read(review,branch),/Missing project permissions/);
 f.grant(['release_reviews:read']);
 await assert.rejects(f.read(review,branch),/Missing project permissions/);
 f.grant(['pages:read','release_reviews:read']);
 await f.read(review,branch);
 await f.read(events,params);
 await assert.rejects(f.read(events,{...params,review_id:'foreign'}),/does not belong/);
 await assert.rejects(f.write(write+'request_site_branch_review',{...branch,reviewer_emails:[email]}),/Missing project permissions/);
 f.grant(['pages:read','release_reviews:read','release_reviews:write']);
 const request={...branch,reviewer_emails:[email]};
 await assert.rejects(f.write(write+'request_site_branch_review',{...request,site_branch_id:'foreign'}),/does not belong/);
 await assert.rejects(f.write(write+'request_site_branch_review',{...request,optional_reviewer_emails:[email.toUpperCase()]}));
 await f.write(write+'request_site_branch_review',request);
 await assert.rejects(f.write(write+'resend_site_branch_review',{...params,email:'wrong@example.test'}),/does not belong/);
 await f.write(write+'resend_site_branch_review',{...params,email});
 await assert.rejects(f.write(write+'cancel_site_branch_review',{...params,review_id:'foreign'}),/does not belong/);
 await f.write(write+'cancel_site_branch_review',params);
 for(const action of ['request','resend','cancel'])assert.equal(f.calls.filter(c=>c.action===action+'_site_branch_review').length,1);
});

test('workspace AEO moves validate the whole batch and topic archival requires its own confirmation', async t=>{
 const f=betaFixture(t);
 const workspace='a'.repeat(24),brand='b'.repeat(24),topic='c'.repeat(24),foreign='d'.repeat(24);
 const scope={workspace_id:workspace,brand_presence_id:brand}, archiveParams={...scope,topic_id:topic};
 const prompts=Array.from({length:100},(_,i)=>({id:i.toString(16).padStart(24,'0'),topicId:topic}));
 const move='data_aeo_brand_presences_tool.move_prompts', archive='data_aeo_brand_presences_tool.archive_topic';
 f.c.sites[0].workspaceId=workspace;
 f.grant([]);
 const allow=key=>f.router.edit('connections',f.c.id,{workspacePermissions:{[workspace]:{['workspace_aeo:'+key]:true}}});
 f.setIntercept((tool,action,p)=>{
   if(action==='get_site')return envelope(action,{id:'site',workspaceId:workspace});
   if(action==='get_brand_presence')return envelope(action,{id:brand,workspaceId:workspace});
   if(action==='get_topic')return envelope(action,{id:topic,name:'Synthetic topic'});
   if(action==='list_topics'||action==='list_prompts'){
     assert.equal(tool,'data_aeo_brand_presences_read_tool');assert.deepEqual(p,scope);
     return envelope(action,{topics:[{id:topic}],prompts});
   }
 });
 allow('write');
 await assert.rejects(f.write(move,{...scope,prompts}),/Connection permissions/);
 await assert.rejects(f.write(archive,archiveParams),/Connection permissions/);
 allow('move');
 await f.write(move,{...scope,prompts});
 assert.equal(f.calls.at(-1).tool,'data_aeo_brand_presences_write_tool');
 for(const action of ['list_topics','list_prompts'])assert.equal(f.calls.filter(c=>c.action===action).length,1);
 for(const bad of [{workspace_id:foreign},{brand_presence_id:foreign},{prompts:[prompts[0],prompts[0]]},
   {prompts:[{id:foreign,topicId:topic}]},{prompts:[{id:prompts[0].id,topicId:foreign}]}]){
   await assert.rejects(f.write(move,{...scope,prompts,...bad}));
 }
 assert.equal(f.calls.filter(c=>c.action==='move_prompts').length,1);
 await assert.rejects(f.write(archive,archiveParams),/Connection permissions/);
 allow('archive');
 let confirmations=0;
 f.router.confirmAction=async target=>{
   assert.equal(target.topicName,'Synthetic topic');assert.equal(target.workspaceId,workspace);
   assert.equal(target.brandId,brand);assert.equal(target.topicId,topic);return ++confirmations===2;
 };
 await assert.rejects(f.write(archive,{...archiveParams,topic_id:foreign}),/does not belong/);
 assert.equal(confirmations,0);
 await assert.rejects(f.write(archive,archiveParams),e=>e.feedback.code==='confirmation_declined');
 await f.write(archive,archiveParams);
 assert.equal(f.calls.filter(c=>c.action==='archive_topic').length,1);
 assert.equal(f.calls.at(-1).tool,'data_aeo_brand_presences_write_tool');
});

test('all 60 reviewed actions are classified on both channels, and workspace grants stay out of project presets',()=>{
 const tools=['data_apps_tool','data_campaigns_tool','data_members_tool','data_optimize_tool'];
 const ops=CATALOG.filter(op=>tools.includes(op.tool)&&!op.upstreamAlias&&op.action!=='bulk_remove_workspace_members');assert.equal(ops.length,60);
 assert(ops.every(op=>op.channels.includes('stable')&&op.channels.includes('beta')));
 assert(!PERMISSIONS.some(k=>k.startsWith('workspace_members:')));assert(!GROUPS.some(g=>g.area==='workspace_members'));
 assert(ops.filter(op=>op.mode!=='read').every(op=>op.extraPermissions.includes('agent_instructions:read')));
 assert.equal(operation('data_apps_tool.redeploy').mode,'publish');
 assert(operation('data_apps_tool.create_app').extraPermissions.includes('apps:publish'));
 assert(operation('data_apps_tool.delete_app').extraPermissions.includes('apps:publish'));
 assert.equal(operation('data_apps_tool.get_runtime_logs').permission,'app_data:read');
 assert.equal(operation('data_members_tool.revoke_site_access').mode,'delete');
 assert.equal(operation('data_members_tool.remove_workspace_member').scope,'workspace');
});

test('Cloud Apps pin creation/listing to the project and enforce environment/deployment chains',async t=>{
 const f=fixture(t);f.grant(['apps:read','apps:write','apps:publish','scripts:write']);
 await f.write('data_apps_tool.create_app',{name:'Example app',source_url:'https://github.com/example/synthetic',branch:'main'});
 assert.equal(f.calls.at(-1).params.site_id,'site');
 await f.read('data_apps_tool.list_apps');assert.equal(f.calls.at(-1).params.site_id,'site');
 await f.read('data_apps_tool.get_deployment',{app_id:'app',env_id:'environment',deployment_id:'deployment'});
 for(const params of [{app_id:'foreign',env_id:'environment',deployment_id:'deployment'},{app_id:'app',env_id:'foreign',deployment_id:'deployment'},{app_id:'app',env_id:'environment',deployment_id:'foreign'}]) {
  const before=f.calls.filter(c=>c.action==='get_deployment').length;
  await assert.rejects(f.read('data_apps_tool.get_deployment',params));
  assert.equal(f.calls.filter(c=>c.action==='get_deployment').length,before);
 }
 await assert.rejects(f.read('data_apps_tool.list_apps',{site_id:'foreign-site'}));
});

test('Cloud logs, deployment and destructive capabilities cannot be obtained with ordinary app read/write',async t=>{
 const f=fixture(t);f.grant(['apps:read','apps:write','scripts:write']);
 await assert.rejects(f.read('data_apps_tool.get_runtime_logs',{app_id:'app',env_id:'environment'}),/Missing project permissions/);
 await assert.rejects(f.write('data_apps_tool.trigger_deployment',{app_id:'app',env_id:'environment'}),/Missing project permissions/);
 await assert.rejects(f.write('data_apps_tool.delete_app',{app_id:'app'}),/Missing project permissions/);
 f.grant(['app_data:read']);await f.read('data_apps_tool.get_runtime_logs',{app_id:'app',env_id:'environment'});
 f.grant(['apps:publish','scripts:write']);await f.write('data_apps_tool.redeploy',{app_id:'app',env_id:'environment',deployment_id:'deployment',dry_run:true});
});

test('Cloud ownership exhausts cursors, rejects repeated/malformed pages and foreign filtered results',async t=>{
 const f=fixture(t);f.grant(['apps:read']);
 f.setIntercept((tool,action,params)=>action==='list_apps'?envelope(action,params.cursor?{apps:[{id:'app',siteId:'site'}],nextCursor:null}:{apps:[],nextCursor:'next'}):undefined);
 await f.read('data_apps_tool.get_app',{app_id:'app'});
 assert.equal(f.calls.filter(c=>c.action==='list_apps').length,2);
 for(const response of [{apps:[],nextCursor:'repeat'},{apps:[],nextCursor:5},{unexpected:[]}]){
  f.setIntercept((tool,action)=>action==='list_apps'?envelope(action,response):undefined);
  await assert.rejects(f.read('data_apps_tool.get_app',{app_id:'app'}));
 }
 f.setIntercept((tool,action)=>action==='list_apps'?envelope(action,{apps:[{id:'app',siteId:'foreign-site'}]}):undefined);
 await assert.rejects(f.read('data_apps_tool.list_apps'));
});

test('campaign hub discovery verifies workspace and strips sibling data from every response channel',async t=>{
 const f=fixture(t);f.grant(['campaigns:read']);
 const result=await f.read('data_campaigns_tool.list_campaign_hub_sites',{workspace_id:'workspace'});
 assert(!JSON.stringify(result).includes('Private sibling'));assert(!JSON.stringify(result).includes('foreign-site'));
 await assert.rejects(f.read('data_campaigns_tool.list_campaign_hub_sites',{workspace_id:'other-workspace'}));
 f.setIntercept((tool,action)=>action==='list_campaign_hub_sites'?{...envelope(action,{campaignSites:[{id:'site'}]}),structuredContent:{secret:'foreign'},content:[{type:'text',text:'foreign'},...envelope(action,{campaignSites:[{id:'site'}]}).content]}:undefined);
 assert(!JSON.stringify(await f.read('data_campaigns_tool.list_campaign_hub_sites',{workspace_id:'workspace'})).includes('foreign'));
});

test('campaign mutations verify campaign, variation, suggestions, fields and landing page targets',async t=>{
 const f=fixture(t);f.grant(['campaigns:write','campaigns:delete','scripts:write']);
 await f.write('data_campaigns_tool.update_campaign',{campaign_id:'campaign',name:'Example'});
 assert.equal(f.calls.at(-1).params.site_id,'site');
 const update=variation=>f.write('data_campaigns_tool.bulk_update_page_variations',{campaign_id:'campaign',variations:[{page_variation_id:variation,name:'Variant'}]});
 await update('variation');await assert.rejects(update('foreign'));
 await f.write('data_campaigns_tool.update_personalized_field',{campaign_id:'campaign',field_slug:'headline',name:'Headline'});
 await assert.rejects(f.write('data_campaigns_tool.update_personalized_field',{campaign_id:'campaign',field_slug:'foreign',name:'Headline'}));
 const personalize=component=>f.write('data_campaigns_tool.personalize_element',{campaign_id:'campaign',element_id:{component,element:'element'},field:{name:'Headline',type:'PlainText'},key:'textContent'});
 await personalize('page');await assert.rejects(personalize('foreign-page'));
 f.setIntercept((tool,action)=>action==='get_campaign'?envelope(action,{id:'campaign',siteId:'foreign-site'}):undefined);
 await assert.rejects(update('variation'));
});

test('campaign variation ownership follows nextOffset and fails on missing or stalled pagination',async t=>{
 const f=fixture(t);f.grant(['campaigns:delete']);
 f.setIntercept((tool,action,params)=>action==='get_page_variations'?envelope(action,params.offset?{variations:[{pageVariationId:'variation'}],fields:[],hasMore:false}:{variations:[{pageVariationId:'first'}],fields:[],hasMore:true,nextOffset:1}):undefined);
 await f.write('data_campaigns_tool.delete_page_variation',{campaign_id:'campaign',page_variation_id:'variation'});
 for(const result of [{variations:[]},{variations:[],hasMore:true,nextOffset:1},{variations:[{pageVariationId:'variation'}],hasMore:true,nextOffset:0}]) {
  f.setIntercept((tool,action)=>action==='get_page_variations'?envelope(action,result):undefined);
  await assert.rejects(f.write('data_campaigns_tool.delete_page_variation',{campaign_id:'campaign',page_variation_id:'variation'}));
 }
});

test('Optimize discovery is filtered and ambiguous, external and foreign resource IDs fail closed',async t=>{
 const f=fixture(t);f.grant(['optimize:read']);
 const result=await f.read('data_optimize_tool.list_optimize_resources');assert(!JSON.stringify(result).includes('foreign-site'));
 await f.read('data_optimize_tool.list_optimizations',{optimizeId:'optimize'});
 await assert.rejects(f.read('data_optimize_tool.list_optimizations',{optimizeId:'other'}));
 f.setIntercept((tool,action)=>action==='list_optimize_resources'?envelope(action,{references:[{optimizeId:'optimize',resource:{siteId:'site',type:'webflow-site'}},{optimizeId:'optimize',resource:{siteId:'foreign-site',type:'webflow-site'}}]}):undefined);
 await assert.rejects(f.read('data_optimize_tool.list_optimizations',{optimizeId:'optimize'}));
 assert.deepEqual(JSON.parse((await f.read('data_optimize_tool.list_optimize_resources')).content[0].text).result.references,[]);
 f.setIntercept((tool,action)=>action==='list_optimize_resources'?envelope(action,{references:[{optimizeId:'optimize',resource:{siteId:'site',type:'optimize-site'}}]}):undefined);
 await assert.rejects(f.read('data_optimize_tool.list_optimizations',{optimizeId:'optimize'}));
});

test('Optimize reports verify optimization membership, including archived optimizations',async t=>{
 const f=fixture(t);f.grant(['optimize:read']);
 const params={optimizeId:'optimize',optimizationId:'optimization',intervalStart:'2026-10-01T00:00:00Z',intervalEnd:'2026-10-02T00:00:00Z'};
 await f.read('data_optimize_tool.get_optimization_summary',params);
 assert(f.calls.find(c=>c.action==='list_optimizations').params.status.includes('archived'));
 await assert.rejects(f.read('data_optimize_tool.get_optimization_summary',{...params,optimizationId:'foreign'}));
});

test('Optimize membership follows cursors and rejects incomplete or malformed listings before reading reports',async t=>{
 const f=fixture(t);f.grant(['optimize:read']);
 const params={optimizeId:'optimize',optimizationId:'optimization',intervalStart:'2026-10-01T00:00:00Z',intervalEnd:'2026-10-02T00:00:00Z'};
 f.setIntercept((tool,action,p)=>action==='list_optimizations'?envelope(action,p.cursor?{optimizations:[{optimizationId:'optimization'}],nextCursor:null}:{optimizations:[],nextCursor:'next'}):undefined);
 await f.read('data_optimize_tool.get_optimization_summary',params);
 assert.deepEqual(f.calls.filter(c=>c.action==='list_optimizations').map(c=>c.params.cursor),[undefined,'next']);
 for(const result of [{optimizations:[],nextCursor:'repeat'},{optimizations:[],nextCursor:42},{unexpected:[]}]) {
  f.setIntercept((tool,action)=>action==='list_optimizations'?envelope(action,result):undefined);
  const before=f.calls.filter(c=>c.action==='get_optimization_summary').length;
  await assert.rejects(f.read('data_optimize_tool.get_optimization_summary',params));
  assert.equal(f.calls.filter(c=>c.action==='get_optimization_summary').length,before);
 }
});

test('Optimize discovery filters the final response and strips alternative response channels',async t=>{
 const f=fixture(t);f.grant(['optimize:read']);let reads=0;
 f.setIntercept((tool,action)=>{
  if(action!=='list_optimize_resources')return;
  reads++;
  const references=reads===1?[{optimizeId:'optimize',resource:{type:'webflow-site',siteId:'site'}}]:[
   {optimizeId:'optimize',resource:{type:'webflow-site',siteId:'foreign-site'}},
   {optimizeId:'owned',resource:{type:'webflow-site',siteId:'site'}}
  ];
  return {...envelope(action,{references}),structuredContent:{private:'foreign-site'},content:[{type:'text',text:'foreign-site'},...envelope(action,{references}).content]};
 });
 const result=await f.read('data_optimize_tool.list_optimize_resources');
 assert.equal(reads,2);
 assert(!JSON.stringify(result).includes('foreign-site'));
 assert.deepEqual(JSON.parse(result.content[0].text).result.references,[{optimizeId:'owned',resource:{type:'webflow-site',siteId:'site'}}]);
 assert.equal(result.structuredContent,undefined);
});

test('Optimize requires its own read grant on both channels and withholds results after revocation',async t=>{
 for(const channel of ['stable','beta']) {
  const f=fixture(t);f.c.beta={tokens:{access_token:'synthetic-beta'},sites:f.c.sites};f.store.data.projects.project.channel=channel;
  f.grant(['analyze:read']);
  await assert.rejects(f.read('data_optimize_tool.list_optimize_resources'),/Optimize/);
  assert.equal(f.calls.length,0);
  f.grant(['optimize:read']);
  await f.read('data_optimize_tool.list_optimizations',{optimizeId:'optimize'});
  f.setIntercept((tool,action)=>{
   if(action==='list_optimizations') {f.grant([]);return envelope(action,{optimizations:[],nextCursor:null});}
  });
  await assert.rejects(f.read('data_optimize_tool.list_optimizations',{optimizeId:'optimize'}),/policy changed/);
 }
});

test('workspace grants are owner-managed, separate from projects, and bound to a verified workspace',async t=>{
 const f=fixture(t);f.grant(PERMISSIONS);
 const op='data_members_tool.list_workspace_members';
 assert(!(await f.router.call('get_project_operations',{projectId:'project'})).some(o=>o.id===op));
 await assert.rejects(f.read(op,{workspace_id:'workspace'}),/Workspace Members/);
 assert.throws(()=>f.router.edit('projects','project',{permissions:{'workspace_members:read':true}}));
 assert.throws(()=>f.workspace({'site:read':true}));
 assert.throws(()=>f.router.edit('connections',f.c.id,{workspacePermissions:{foreign:{'workspace_members:read':true}}}));
 f.workspace({'workspace_members:read':true});
 await f.read(op,{workspace_id:'workspace'});
 await assert.rejects(f.read(op,{workspace_id:'other-workspace'}));
 const listed=(await f.router.call('get_project_operations',{projectId:'project'})).find(o=>o.id===op);
 assert.equal(listed.scope,'workspace');assert.equal(listed.workspaceId,'workspace');
 f.setIntercept((tool,action)=>action==='get_site'?envelope(action,{id:'site',workspaceId:'other-workspace'}):undefined);
 await assert.rejects(f.read(op,{workspace_id:'workspace'}));
});

test('workspace membership writes verify IDs, scope and preparation; project grants cannot grant deletion',async t=>{
 const f=fixture(t);f.grant([]);f.workspace({'workspace_members:write':true});
 const update=id=>f.write('data_members_tool.update_workspace_role',{workspace_id:'workspace',member_id:id,role:'member',default_site_role:'reviewer'});
 await update('member');await assert.rejects(update('foreign'));
 await assert.rejects(f.write('data_members_tool.remove_workspace_member',{workspace_id:'workspace',member_id:'member'}),/Workspace Members/);
 await f.write('data_members_tool.bulk_update_workspace_roles',{workspace_id:'workspace',member_ids:['member'],invite_ids:['invite'],role:'member',default_site_role:'reviewer'});
 await assert.rejects(f.write('data_members_tool.bulk_update_workspace_roles',{workspace_id:'workspace',invite_ids:['foreign'],role:'member',default_site_role:'reviewer'}));
 const invite=site=>f.write('data_members_tool.invite_workspace_member',{workspace_id:'workspace',email:'person@example.invalid',workspace_role:'client',site_access:[{site_id:site,site_role:'reviewer'}]});
 await invite('sibling-site');await assert.rejects(invite('foreign-site'));
 const {preparationId}=await f.router.call('prepare_project',{projectId:'project'});f.workspace({'workspace_members:write':true,'workspace_members:read':true});
 await assert.rejects(f.router.call('write_webflow',{projectId:'project',operationId:'data_members_tool.update_workspace_role',params:{workspace_id:'workspace',member_id:'member',role:'member',default_site_role:'reviewer'},preparationId}),/prepare_project/);
});

test('site member access stays site-scoped and workspace revocation during preflight prevents dispatch',async t=>{
 const f=fixture(t);f.grant(['site_access:read','site_access:write','site_access:delete']);
 await f.write('data_members_tool.grant_site_access',{member_id:'member',site_role:'reviewer'});assert.equal(f.calls.at(-1).params.site_id,'site');
 await assert.rejects(f.write('data_members_tool.update_site_role',{member_id:'foreign',site_role:'reviewer'}));
 await assert.rejects(f.write('data_members_tool.grant_site_access',{site_id:'foreign-site',email:'person@example.invalid',site_role:'reviewer'}));
 f.workspace({'workspace_members:delete':true});
 f.setIntercept((tool,action)=>{if(action==='list_workspace_members')f.workspace({});});
 await assert.rejects(f.write('data_members_tool.remove_workspace_member',{workspace_id:'workspace',member_id:'member'}),/policy changed/);
 assert(!f.calls.some(c=>c.action==='remove_workspace_member'));
});

test('new families are discoverable on Beta using its own grant',async t=>{
 const f=fixture(t);f.grant(PERMISSIONS);f.workspace({'workspace_members:read':true});f.c.beta={tokens:{access_token:'synthetic-beta'},sites:f.c.sites};f.store.data.projects.project.channel='beta';
 for(const operationId of ['data_apps_tool.list_apps','data_campaigns_tool.list_campaigns','data_members_tool.list_workspace_members','data_optimize_tool.list_optimize_resources'])assert.equal((await f.router.call('get_project_operations',{projectId:'project',operationId})).id,operationId);
 await f.read('data_apps_tool.list_apps');
});

test('refreshed Modal schemas apply on Stable and Beta and retain existing canvas code grants',()=>{
 const stable=operation('data_element_builder.build','stable'),beta=operation('data_element_builder.build','beta');
 assert(stable.schema.properties.element_schema.properties.type.enum.includes('Modal'));
 assert(beta.schema.properties.element_schema.properties.type.enum.includes('Modal'));
 for(const action of ['create_prop','update_prop']) {
  const op=operation('data_component_props_tool.'+action);
  assert(op.schema.properties.props.items.properties.default_link.properties.mode.enum.includes('modal'));
  assert.deepEqual(op.schema.properties.props.items.properties.default_link.properties.modal_action.enum,['show','hide']);
  assert(op.extraPermissions.includes('scripts:write'));
 }
 const op=operation('data_component_props_tool.set_component_instance_prop_values');
 assert(op.schema.properties.values.items.properties.link_mode.enum.includes('modal'));
 assert.throws(()=>prepareArguments(op,{values:[]},'site','page'));
});


test('a single authorized site keeps site access with or without workspace metadata and respects Webflow denials', async t => {
 const f = fixture(t);
 f.grant(PERMISSIONS);
 const workspaceRead = 'data_members_tool.list_workspace_members';
 const siteRead = 'data_members_tool.list_site_members';
 f.c.sites = [{id:'site', name:'Example'}];
 assert((await f.router.call('get_project_operations', {projectId:'project'})).some(op => op.id === siteRead));
 await f.read(siteRead);
 await assert.rejects(f.read(workspaceRead, {workspace_id:'workspace'}), /has not identified a workspace/);
 f.c.sites[0].workspaceId = 'workspace';
 await assert.rejects(f.read(workspaceRead, {workspace_id:'workspace'}), /Workspace actions/);
 f.workspace({'workspace_members:read':true});
 f.setIntercept((tool, action) => {
   if (action === 'list_workspace_members') throw Object.assign(new Error('Forbidden'), {status:403});
 });
 await assert.rejects(f.read(workspaceRead, {workspace_id:'workspace'}), error => error.feedback?.code === 'upstream_access_denied');
 assert.equal(f.calls.filter(call => call.action === 'list_workspace_members').length, 1);
 await f.read(siteRead);
});

test('editing visible connection switches preserves other grants and rejects an edit if its workspace disappeared', t => {
 const f = fixture(t);
 const save = permissionEdits => f.router.edit('connections', f.c.id, {permissionEdits});
 f.c.workspacePermissions = {earlier:{'workspace_members:read':true},workspace:{'workspace_members:write':true}};
 save({workspaces:{workspace:{'workspace_members:read':true}}});
 assert.deepEqual(f.c.workspacePermissions.workspace, {'workspace_members:read':true,'workspace_members:write':true});
 f.c.sites = [{id:'site'}];
 save({connection:{'workspace_discovery:read':true}});
 assert.equal(f.c.workspacePermissions.earlier['workspace_members:read'], true);
 assert.throws(() => save({connection:{'workspace_discovery:read':false},workspaces:{workspace:{'workspace_members:read':false}}}), /Invalid workspace/);
 assert.equal(f.c.connectionPermissions['workspace_discovery:read'], true);
 assert.equal(f.c.workspacePermissions.workspace['workspace_members:read'], true);
 assert.throws(() => f.router.edit('projects', 'project', {permissionEdits:{}}));
});

test('connection-wide Beta grants are explicit, revoked in flight, and never supplied by project permissions',async t=>{
 const f=fixture(t);f.grant(PERMISSIONS);f.c.beta={tokens:{access_token:'synthetic-beta'},sites:f.c.sites};f.store.data.projects.project.channel='beta';
 const op='data_apps_tool.create_standalone_app',params={name:'Example app',source_url:'https://github.com/example/synthetic',branch:'main',folder_id:'workspace-folder',site_specific_access:'restricted',dry_run:true};
 await assert.rejects(f.write(op,params),/Connection permissions/);
 assert.throws(()=>f.router.edit('projects','project',{permissions:{'standalone_apps:write':true}}));
 const enable=grants=>f.router.edit('connections',f.c.id,{connectionPermissions:grants});
 assert.throws(()=>enable({'site:read':true}));
 enable({'standalone_apps:write':true,'workspace_discovery:read':true});
 await f.write(op,params);assert.equal(f.calls.at(-1).action,'create_app');assert.equal(f.calls.at(-1).params.site_id,undefined);
 assert.equal(f.calls.at(-1).params.folder_id,'workspace-folder');
 await assert.rejects(f.write(op,{...params,site_id:'site'}));
 await assert.rejects(f.write('data_apps_tool.create_app',params),/standalone/);
 await f.read('data_workspaces_tool.list_workspaces');
 f.grant(['apps:publish']);await assert.rejects(f.write(op,params),/Custom code/);
 f.grant(PERMISSIONS);
 const {preparationId}=await f.router.call('prepare_project',{projectId:'project'});enable({});
 await assert.rejects(f.router.call('write_webflow',{projectId:'project',operationId:op,params,preparationId}));
 enable({'standalone_apps:write':true,'workspace_discovery:read':true});
 const before=f.calls.length;f.setIntercept(tool=>{if(tool==='listSites')enable({});});
 await assert.rejects(f.read('data_workspaces_tool.list_workspaces'),/policy changed/);assert.equal(f.calls.length,before);
 f.setIntercept(()=>undefined);enable({'standalone_apps:write':true});f.store.data.projects.project.channel='stable';
 await assert.rejects(f.write(op,params),/unavailable/);
});

test('AEO settings writes require their own grant and remain site-pinned and Beta-only',async t=>{
 const f=fixture(t);f.grant(['analyze:read']);f.c.beta={tokens:{access_token:'synthetic-beta'},sites:f.c.sites};f.store.data.projects.project.channel='beta';
 const op='data_recommendations_tool.update_recommendation_settings';
 await assert.rejects(f.write(op,{recurringAuditsEnabled:false}),/Missing project permissions/);
 f.grant(['recommendations:write']);await f.write(op,{recurringAuditsEnabled:false});assert.equal(f.calls.at(-1).params.site_id,'site');
 await assert.rejects(f.write(op,{site_id:'foreign-site',recurringAuditsEnabled:true}));
 f.store.data.projects.project.channel='stable';await assert.rejects(f.write(op,{recurringAuditsEnabled:true}),/unavailable/);
});

test('campaign publishing needs its own default-off grant and stays on the selected site',async t=>{
 const f=fixture(t);
 for(const action of ['publish_campaign','unpublish_campaign','publish_page_variations','unpublish_page_variations']){
  const op=operation('data_campaigns_tool.'+action);
  assert.equal(op.permission,'campaigns:publish');assert.deepEqual(op.channels,['stable','beta']);
  for(const key of ['agent_instructions:read','scripts:write','pages:publish'])assert(op.extraPermissions.includes(key),action+' '+key);
 }
 f.grant(['campaigns:read','campaigns:write','campaigns:delete','scripts:write','pages:publish']);
 await assert.rejects(f.write('data_campaigns_tool.publish_campaign',{campaign_id:'campaign',publish_to_webflow_subdomain:true}));
 f.grant(['campaigns:publish','scripts:write','pages:publish']);
 f.setIntercept((tool,action,params)=>action==='get_site'?envelope(action,{id:params.site_id,workspaceId:'workspace',customDomains:[{id:'domain'}]}):undefined);
 await f.write('data_campaigns_tool.publish_campaign',{campaign_id:'campaign',custom_domain:'domain'});
 assert.equal(f.calls.at(-1).action,'publish_campaign');assert.equal(f.calls.at(-1).params.site_id,'site');
 await assert.rejects(f.write('data_campaigns_tool.unpublish_campaign',{campaign_id:'campaign',custom_domain:'foreign-domain'}));
 await f.write('data_campaigns_tool.publish_page_variations',{campaign_id:'campaign',page_variation_ids:['variation']});
 await assert.rejects(f.write('data_campaigns_tool.unpublish_page_variations',{campaign_id:'campaign',page_variation_ids:['variation','foreign']}));
 f.setIntercept((tool,action)=>action==='get_campaign'?envelope(action,{id:'campaign',siteId:'foreign-site'}):undefined);
 await assert.rejects(f.write('data_campaigns_tool.publish_campaign',{campaign_id:'campaign',publish_to_webflow_subdomain:true}));
});

test('Beta split tools keep operation IDs and grants while calling the renamed upstream tools',async t=>{
 const f=fixture(t);f.c.beta={tokens:{access_token:'synthetic-beta'},sites:[{id:'site',name:'Example',workspaceId:'workspace'}]};
 f.router.edit('projects','project',{channel:'beta'});
 f.grant(['forms:read','forms:write','analyze:read','recommendations:write']);
 f.setIntercept((tool,action)=>action==='list_forms'?envelope(action,{forms:[{id:'form'}],pagination:{total:1}}):undefined);
 await f.read('data_forms_tool.list_forms',{});assert.equal(f.calls.at(-1).tool,'data_forms_read_tool');
 await f.write('data_forms_tool.update_form_submission',{form_submission_id:'submission',form_id:'form',fieldData:{}}).catch(()=>{});
 const ownership=f.calls.filter(c=>c.action==='list_forms');assert(ownership.length&&ownership.every(c=>c.tool==='data_forms_read_tool'));
 await f.read('data_aeo_tool.get_query_guide',{});assert.equal(f.calls.at(-1).tool,'data_aeo_read_tool');
 await f.write('data_recommendations_tool.update_recommendation_settings',{ruleConfig:{}}).catch(()=>{});
 assert(f.calls.some(c=>c.tool==='data_recommendations_write_tool'&&c.action==='update_recommendation_settings'));
 assert(!f.calls.some(c=>['data_forms_tool','data_aeo_tool','data_recommendations_tool'].includes(c.tool)));
 assert.equal(operation('asset_tool.upload_image_by_url').channels.join(),'stable');
 f.grant(['assets:write']);
 await f.write('data_assets_tool.import_image_from_url',{page_id:'page',url:'https://example.test/image.png'});assert.equal(f.calls.at(-1).tool,'data_assets_tool');
 await assert.rejects(f.write('data_assets_tool.import_image_from_url',{page_id:'foreign-page',url:'https://example.test/image.png'}));
});

test('Beta Release page deletion accepts only working pages from this site’s open Releases',async t=>{
 const f=fixture(t);f.c.beta={tokens:{access_token:'synthetic-beta'},sites:[{id:'site',name:'Example',workspaceId:'workspace'}]};
 f.router.edit('projects','project',{channel:'beta'});f.grant(['pages:delete']);
 f.setIntercept((tool,action,params)=>{
  if(action==='list_site_branches')return envelope(action,{branches:[{id:'release'}],pagination:{hasMore:false}});
  if(action==='list_pages')return envelope(action,params.site_branch_id==='release'?{pages:[{id:'release-page'}],pagination:{total:1}}:{pages:[{id:'page'}],pagination:{total:1}});
 });
 await f.write('data_releases_write_tool.delete_site_branch_page',{page_id:'release-page'});
 assert.equal(f.calls.at(-1).action,'delete_site_branch_page');assert.equal(f.calls.at(-1).params.site_id,'site');
 await assert.rejects(f.write('data_releases_write_tool.delete_site_branch_page',{page_id:'page'}));
 await assert.rejects(f.write('data_releases_write_tool.delete_site_branch_page',{page_id:'foreign-page'}));
 f.router.edit('projects','project',{channel:'stable'});
 await assert.rejects(f.write('data_releases_write_tool.delete_site_branch_page',{page_id:'release-page'}));
});

for (const channel of ['stable','beta']) test('Shared Libraries on '+channel+' keep read, management and destination grants separate',async t=>{
 const f=fixture(t);
 f.router.setDefaultChannel(channel);
 if(channel==='beta') f.c.beta={tokens:{access_token:'synthetic'},sites:f.c.sites};
 const library=action=>'data_libraries_tool.'+action;
 const ops=CATALOG.filter(op=>op.area==='libraries');
 assert.equal(ops.length,20);
 assert(ops.every(op=>op.channels.includes(channel)));
 await assert.rejects(f.read(library('list_libraries')));
 f.grant(['libraries:read']);
 f.setIntercept((tool,action)=>{
   if(action==='list_installed_libraries'||action==='list_libraries') return envelope(action,{libraries:[{id:'lib'}]});
 });
 await f.read(library('list_installed_libraries'));
 await assert.rejects(f.write(library('share_library')));
 await assert.rejects(f.read(library('get_site_library'),{site_id:'foreign'}));
 f.grant(['libraries:write']);
 await assert.rejects(f.read(library('list_libraries')));
 await f.write(library('install_library'),{library_id:'lib'});
 await assert.rejects(f.write(library('install_library'),{library_id:'foreign'}));
 await f.write(library('import_library_resources'),{asset_ids:['library:lib:asset']});
 await assert.rejects(f.write(library('import_library_resources'),{component_ids:['library:foreign:x']}));
 await assert.rejects(f.write(library('import_library_resources'),{}));
 await assert.rejects(f.read(library('uninstall_library'),{library_id:'lib'}));
 await assert.rejects(f.write(library('push_library_updates'),{}));
 f.c.sites.push({id:'second',name:'Second',workspaceId:'workspace'});
 f.router.saveProject({id:'target',name:'Second',connectionId:f.c.id,siteId:'second',enabled:true});
 const open=f.router.open;
 f.router.open=async provider=>({...await open(provider),listSites:async()=>f.c.sites});
 const push=()=>f.write(library('push_library_updates'),{site_ids:['second']});
 await assert.rejects(push());
 f.router.edit('projects','target',{permissions:{'libraries:write':true}});
 await push();
 f.router.edit('projects','target',{channel:channel==='stable'?'beta':'stable'});
 await assert.rejects(push());
 assert.equal(f.calls.filter(call=>call.action==='push_library_updates').length,1);
});

for (const channel of ['stable','beta']) test('library style ordering and localized images stay site-bound on '+channel,async t=>{
 const f=channel==='beta'?betaFixture(t):fixture(t);
 const order='data_libraries_tool.update_library_tag_styles', libraries=[{id:'one',active:true},{id:'two',active:false}];
 f.setIntercept((tool,action)=>{
   if(action==='get_library_tag_styles')return envelope(action,{libraries});
   if(action==='get_site')return envelope(action,{id:'site',locales:{secondary:[{id:'locale',tag:'da-DK'}]}});
 });
 for(const action of ['get_library_push_status','push_library_updates','update_library_settings']){
   assert.throws(()=>prepareArguments(operation('data_libraries_tool.'+action,channel),{profile_id:'override'},'site'),/schema/);
 }
 f.grant(['libraries:read','libraries:write']);
 await assert.rejects(f.read('data_libraries_tool.get_library_tag_styles'),/Missing project permissions/);
 await assert.rejects(f.write(order,{libraries}),/Missing project permissions/);
 f.grant(['libraries:read','libraries:write','style:read','style:write']);
 await f.write(order,{libraries:[...libraries].reverse()});
 assert.equal(f.calls.at(-1).params.site_id,'site');
 for(const invalid of [[libraries[0]],[libraries[0],libraries[0]],[libraries[0],{id:'other',active:true}]]){
   await assert.rejects(f.write(order,{libraries:invalid}),/does not belong/);
 }
 const base=['element:write','scripts:write'];
 const image=async locale=>{
   const {preparationId}=await f.router.call('prepare_project',{projectId:'project'});
   return f.router.call('write_webflow',{projectId:'project',preparationId,operationId:'data_element_tool.set_image_asset',
     pageId:'page',params:{id:{component:'component',element:'element'},image_asset_id:'asset',...locale}});
 };
 f.grant(base);
 await image({});
 await assert.rejects(image({locale_tag:'da-DK'}),/Localization/);
 f.grant([...base,'localization:write']);
 await image({locale_tag:'da-DK'});
 await image({locale_id:'locale'});
 await assert.rejects(image({locale_id:'foreign'}),/does not belong/);
 await assert.rejects(image({locale_id:'locale',locale_tag:'da-DK'}));
 assert.equal(f.calls.filter(c=>c.action==='set_image_asset').length,3);
});

test('Beta audits require the matching project reads, including page and locale checks', async t=>{
 const f=fixture(t);
 const audits=CATALOG.filter(o=>o.tool==='audit_tools');
 assert.equal(audits.length,5);
 f.grant(['analyze:read']);
 for(const op of audits)await assert.rejects(f.read(op.id),/selected MCP channel/);
 f.c.beta={tokens:{access_token:'synthetic'},sites:f.c.sites};
 f.router.setDefaultChannel('beta');
 for(const op of audits)await assert.rejects(f.read(op.id),/Missing project permissions/);
 const reads=['analyze:read','assets:read','pages:read','element:read','style:read'];
 f.grant(reads);
 for(const op of audits){
   const params=op.action==='audit_asset_alt_text'?{}:{page_id:'page'};
   await f.read(op.id,params);
   assert.equal(f.calls.at(-1).params.site_id,'site');
   await assert.rejects(f.write(op.id,params),/Wrong execution tool/);
   if(params.page_id)await assert.rejects(f.read(op.id,{page_id:'other'}),/does not belong/);
 }
 const alt='audit_tools.audit_asset_alt_text';
 await assert.rejects(f.read(alt,{locale_id:'locale'}),/Localization/);
 f.grant([...reads,'localization:read']);
 f.setIntercept((tool,action)=>action==='get_site'?envelope(action,{id:'site',locales:{secondary:[{id:'locale'}]}}):undefined);
 await f.read(alt,{locale_id:'locale'});
 await assert.rejects(f.read(alt,{locale_id:'other'}),/does not belong/);
});

test('Beta publishing uses the new upstream tool with the same site and publish grant',async t=>{
 const f=betaFixture(t);
 f.grant(['pages:write']);
 const publish='data_sites_tool.publish_site';
 await assert.rejects(f.write(publish),/Missing project permissions/);
 f.grant(['site:publish']);
 await f.write(publish,{publishToWebflowSubdomain:true});
 assert.equal(f.calls.at(-1).tool,'data_publish_tool');
 assert.equal(f.calls.at(-1).params.site_id,'site');
});

test('project preparation returns the selected channel’s library guide and requested categories', async t => {
 const f=fixture(t), fetched=[];
 const open=f.router.open;
 f.router.open=async provider=>({...await open(provider),categoryGuide:async category=>{
   fetched.push([provider.channel,category]);return envelope('guide',{category});
 }});
 f.grant(['libraries:read']);
 const prepared=await f.router.call('prepare_project',{projectId:'project',categories:['components','libraries']});
 assert.deepEqual(fetched,[['stable','components'],['stable','libraries']]);
 assert.deepEqual(Object.keys(prepared.upstream.categoryGuides),['components','libraries']);
 f.grant([]);
 fetched.length=0;
 await f.router.call('get_project_guidance',{projectId:'project'});
 assert.deepEqual(fetched,[]);
});
