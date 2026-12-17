"""Build a pinned action catalog from a reviewed Webflow tools/list snapshot."""
import json,sys,copy
from pathlib import Path
if sys.argv[1]=='--refresh-0130':
 # MCP 2.4: Stable gains the reviewed Beta tools and deprecates the combined
 # Sites, Pages, Forms and CMS publishing tools. IDs and grants do not change.
 import hashlib
 if len(sys.argv)!=4:raise ValueError('Supply full Stable and Beta snapshots')
 catalog=json.loads(Path('src/catalog.json').read_text())
 stable,beta=[{t['name']:t for t in json.load(open(f))} for f in sys.argv[2:4]]
 for tools,expected in [(stable,'a9d55a671df3e52fb16a0a88b688a2cc282e340d58a6f2dcf2e9b73c1fd0ca0b'),(beta,'b112deabd7c1ed8acddfff62f46acf5ab9d82c64864130ffd6fd48cc1ba3ff9c')]:
  if hashlib.sha256(json.dumps(tools,sort_keys=True).encode()).hexdigest()!=expected:
   raise ValueError('Review changed Webflow definitions before refreshing 0.13.0')
 def entries(tools,name):
  items=tools[name]['inputSchema']['properties'].get('actions',{}).get('items',{})
  return {k:v for variant in items.get('anyOf',items.get('oneOf',[items])) for k,v in variant.get('properties',{}).items() if k!='label'}
 def targets(tools,name):
  props=tools[name]['inputSchema']['properties']
  return ('siteId' if 'siteId' in props else None,'pageId' in props)
 retired={'data_sites_tool','data_pages_tool','data_forms_tool'}
 retired_ids={'data_cms_tool.publish_collection_items','data_cms_tool.unpublish_collection_items'}
 # These two definitions intentionally differ from the upstream export.
 corrected={'data_cms_tool.create_collection_items','data_libraries_tool.get_library_push_status',
            'data_libraries_tool.push_library_updates','data_libraries_tool.update_library_settings'}
 promoted=0
 for op in catalog:
  if op.get('upstreamAlias') or op['builder'] or op['direct']:continue
  names=op.get('channelTools',{})
  beta_tool=names.get('beta',op['tool'])
  if op['tool'] in retired or op['id'] in retired_ids:
   if entries(stable,op['tool'])[op['action']]!=entries(stable,beta_tool)[op['action']]:raise ValueError('Review replacement: '+op['id'])
   names={**names,'stable':beta_tool};op['channelTools']=names
  stable_tool=names.get('stable',op['tool'])
  on_stable=stable_tool in stable and op['action'] in entries(stable,stable_tool)
  on_beta=beta_tool in beta and op['action'] in entries(beta,beta_tool)
  channels=op.get('channels',['stable','beta'])
  if on_stable and 'stable' not in channels:
   if entries(stable,stable_tool)[op['action']]!=entries(beta,beta_tool)[op['action']]:
    raise ValueError('Review channel differences: '+op['id'])
   op['channels']=channels=['stable','beta'];promoted+=1
  if on_stable!=('stable' in channels) or on_beta!=('beta' in channels):raise ValueError('Review availability: '+op['id'])
  for present,tools,name in [(on_stable,stable,stable_tool),(on_beta,beta,beta_tool)]:
   if present and targets(tools,name)!=(op['topSite'],op['page']):raise ValueError('Review targeting: '+op['id'])
  if op['id'] in corrected:
   if op['id']=='data_cms_tool.create_collection_items':
    def corrected_cms(tools):
     schema=copy.deepcopy(entries(tools,op['tool'])[op['action']])
     request=schema['properties']['request']['properties']
     for field in [request['items']['items']['properties']['fieldData'],request['fieldData']['items']]:
      record,required=field['allOf']
      if record.get('additionalProperties')!={} or set(required.get('properties',{}))!={'name','slug'} or required.get('additionalProperties') is not False:
       raise ValueError('Review the CMS fieldData correction')
      del required['additionalProperties']
     return schema
    op['schema']=corrected_cms(stable);op['channelSchemas']={'beta':corrected_cms(beta)}
   continue
  available=[entries(tools,name)[op['action']] for present,tools,name in [(on_stable,stable,stable_tool),(on_beta,beta,beta_tool)] if present]
  op['schema']=available[0]
  op.pop('channelSchemas',None)
  if len(available)==2 and available[0]!=available[1]:op['channelSchemas']={'beta':available[1]}
 if promoted not in (0,19):raise ValueError('Review promoted Stable actions')
 # The standalone alias omits site_id; its definition must still derive from create_app.
 create=next(op for op in catalog if op['id']=='data_apps_tool.create_app')
 alias=next(op for op in catalog if op['id']=='data_apps_tool.create_standalone_app')
 expected=copy.deepcopy(create['schema']);del expected['properties']['site_id']
 if 'channelSchemas' in create or alias['schema']!=expected:raise ValueError('Review standalone app alias')
 alias['channels']=['stable','beta']
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
if sys.argv[1]=='--refresh-0122':
 import hashlib
 if len(sys.argv)!=4:raise ValueError('Supply full Stable and Beta snapshots')
 catalog=json.loads(Path('src/catalog.json').read_text())
 stable,beta=[{t['name']:t for t in json.load(open(f))} for f in sys.argv[2:4]]
 shared=['data_libraries_tool','data_members_tool','data_element_tool','data_campaigns_tool']
 extra=['audit_tools','data_publish_tool','data_site_backups_tool','data_site_restore_tool',
        'data_releases_read_tool','data_releases_write_tool','data_aeo_brand_presences_write_tool']
 # Pin the complete reviewed envelopes, including optional targets and descriptions.
 for tools,names,expected in [
  (stable,shared,'5bd695e4f2a958c24c4f05fdc3af4132ac15f0d03706cfe781233949226b6c55'),
  (beta,shared+extra,'cf82f06817118544a490f4d5c4034015d4ea4f4ff61bf9beb66d2254079435b0')]:
  if hashlib.sha256(json.dumps({name:tools[name] for name in names},sort_keys=True).encode()).hexdigest()!=expected:
   raise ValueError('Review changed Webflow definitions before refreshing 0.12.2')
 def action_schema(tools,name,action):
  variants=tools[name]['inputSchema']['properties']['actions']['items']['anyOf']
  return next(v['properties'][action] for v in variants if action in v['properties'])
 publish={'data_sites_tool.publish_site','data_pages_tool.publish_branch',
          'data_cms_tool.publish_collection_items','data_cms_tool.unpublish_collection_items'}
 refresh={'data_campaigns_tool.get_page_variations','data_element_tool.set_image_asset',
          'data_libraries_tool.share_library','data_members_tool.bulk_remove_workspace_members'}
 for op in catalog:
  if op['id'] in publish:
   if action_schema(beta,'data_publish_tool',op['action'])!=op.get('channelSchemas',{}).get('beta',op['schema']):
    raise ValueError('Review changed publishing arguments')
   op['channelTools']={'beta':'data_publish_tool'}
  if op['id'] in refresh:
   schema=action_schema(stable,op['tool'],op['action'])
   if schema!=action_schema(beta,op['tool'],op['action']):raise ValueError('Review channel differences')
   if op['action']=='bulk_remove_workspace_members':
    if schema!=op['schema']:raise ValueError('Review workspace targeting')
    op['channels']=['stable','beta']
   op['schema']=schema
   op.pop('channelSchemas',None)
 # Keep the existing site-only library settings/push definitions. The new
 # profile_id would override the site supplied by the router.
 additions=[]
 def add(tool,action,area,title,mode,extras,channels=['beta'],workspace_action=None):
  upstream='data_aeo_brand_presences_write_tool' if workspace_action else tool
  schema=action_schema(beta,upstream,action)
  target='workspace_id' if workspace_action else 'site_id'
  if target not in schema['required']:raise ValueError('Review targeting')
  if 'stable' in channels and schema!=action_schema(stable,tool,action):raise ValueError('Review channel differences')
  op=dict(id=tool+'.'+action,tool=tool,action=action,area=area,title=title,mode=mode,
    permission=area+':'+(workspace_action or mode),extraPermissions=extras,topSite=None,page=False,builder=False,direct=False,
    channels=channels,schema=schema)
  if workspace_action:op.update(scope='workspace',channelTools={'beta':upstream})
  additions.append(op)
 add('data_libraries_tool','get_library_tag_styles','libraries','Shared Libraries','read',['style:read'],['stable','beta'])
 add('data_libraries_tool','update_library_tag_styles','libraries','Shared Libraries','write',
     ['libraries:read','style:read','style:write','agent_instructions:read'],['stable','beta'])
 for action,grants in {
  'audit_accessibility':['pages:read','element:read'],
  'audit_asset_alt_text':['assets:read'],
  'audit_checkout':['pages:read','element:read'],
  'audit_invalid_styles':['pages:read','style:read','element:read'],
  'audit_page_settings':['pages:read']
 }.items():add('audit_tools',action,'analyze','Analytics','read',grants)
 for action in ['list_site_backups','get_site_backup','get_site_backup_task']:
  add('data_site_backups_tool',action,'backups','Site backups','read',[])
 add('data_site_restore_tool','get_site_restore_task','backups','Site backups','read',[])
 add('data_site_backups_tool','create_site_backup','backups','Site backups','write',['backups:read','agent_instructions:read'])
 add('data_site_restore_tool','restore_site_backup','backups','Site backups','restore',['backups:read','agent_instructions:read'])
 for action in ['get_site_branch_review','list_site_branch_review_events']:
  add('data_releases_read_tool',action,'release_reviews','Release reviews','read',['pages:read'])
 for action in ['request_site_branch_review','resend_site_branch_review','cancel_site_branch_review']:
  add('data_releases_write_tool',action,'release_reviews','Release reviews','write',
      ['pages:read','release_reviews:read','agent_instructions:read'])
 for action,mode,grant in [('move_prompts','write','move'),('archive_topic','delete','archive')]:
  add('data_aeo_brand_presences_tool',action,'workspace_aeo','Workspace AEO',mode,
      ['agent_instructions:read'],workspace_action=grant)
 ids={op['id'] for op in additions}
 catalog=[op for op in catalog if op['id'] not in ids]+additions
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 sys.exit(0)
if sys.argv[1]=='--refresh-0121':
 # Reviewed Beta tool split. Retain the public operation IDs and permission checks.
 catalog=json.loads(Path('src/catalog.json').read_text())
 stable,beta=[{t['name']:t for t in json.load(open(f))} for f in sys.argv[2:4]]
 def entries(tool):
  items=tool['inputSchema']['properties']['actions']['items']
  return {k:s for v in items.get('anyOf',items.get('oneOf',[items])) for k,s in v['properties'].items() if k!='label'}
 def shape(value):
  if isinstance(value,dict):return {k:shape(v) for k,v in value.items() if k!='description'}
  if isinstance(value,list):return [shape(v) for v in value]
  return value
 audit='performance_audits_tool'
 if stable[audit]!=beta[audit]:raise ValueError('Review different Stable audit definition')
 for op in catalog:
  tool,action=op['tool'],op['action']
  if tool==audit:op['channels']=['stable','beta']
  if 'beta' not in op.get('channels',['stable','beta']):continue
  if tool in ('data_pages_tool','data_sites_tool'):
   suffix='read' if op['mode']=='read' else 'write'
   op['channelTools']={'beta':tool[:-5]+'_'+suffix+'_tool'}
  if tool in ('data_releases_read_tool','data_releases_write_tool') and action=='get_branch_task_status':
   op['channelTools']={'beta':'data_pages_read_tool'}
   op['upstreamAlias']=True
  name=op.get('channelTools',{}).get('beta',tool)
  if name not in beta or 'actions' not in beta[name]['inputSchema']['properties']:continue
  live=entries(beta[name]).get(action)
  if live is None:continue
  schema=copy.deepcopy(live)
  if op['id']=='data_cms_tool.create_collection_items':
   request=schema['properties']['request']['properties']
   for field in [request['items']['items']['properties']['fieldData'],request['fieldData']['items']]:
    if field['allOf'][1].pop('additionalProperties') is not False:raise ValueError('Review CMS export')
  if op.get('upstreamAlias') and action=='create_app':del schema['properties']['site_id']
  pinned=op.get('channelSchemas',{}).get('beta',op['schema'])
  if shape(schema)!=shape(pinned):raise ValueError('Review changed input or targeting: '+op['id'])
  if schema==pinned:continue
  if op.get('channels')==['beta']:op['schema']=schema;op.pop('channelSchemas',None)
  else:op.setdefault('channelSchemas',{})['beta']=schema
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 sys.exit(0)
if sys.argv[1]=='--refresh-0120':
 import hashlib
 if len(sys.argv)!=4:raise ValueError('Supply both Stable and Beta snapshots')
 catalog=json.loads(Path('src/catalog.json').read_text())
 reads=set('list_libraries list_installed_libraries get_site_library get_library_share_status get_library_share_changelog_status get_library_install_status get_library_install_changelog_status get_library_uninstall_status get_library_push_status get_library_import_status'.split())
 writes=set('install_library start_library_install_changelog uninstall_library share_library start_library_share_changelog update_library_settings push_library_updates import_library_resources'.split())
 descriptions={'data_component_tool':{'get_all_components','get_component','insert_component_instance','query_components'},'data_campaigns_tool':{'create_campaign'},'performance_audits_tool':{'audit_site_performance'}}
 def shape(value):
  if isinstance(value,list):return [shape(v) for v in value]
  if isinstance(value,dict):return {k:shape(v) for k,v in value.items() if k!='description'}
  return value
 libraries=None
 for channel,filename in zip(['stable','beta'],sys.argv[2:4]):
  tools={t['name']:t for t in json.load(open(filename))}
  family=tools['data_libraries_tool']
  if hashlib.sha256(json.dumps(family,sort_keys=True).encode()).hexdigest()!='a884838cf38d06ccab4b72cee012312938fc175eed9c4e8e702f0628c4186828':raise ValueError('Review changed library definition before granting access')
  if libraries and libraries!=family:raise ValueError('Review channel-specific library schema')
  libraries=family
  for op in catalog:
   if op['action'] not in descriptions.get(op['tool'],set()) or op['tool'] not in tools:continue
   items=tools[op['tool']]['inputSchema']['properties']['actions']['items']
   schema=next(v['properties'][op['action']] for v in items.get('anyOf',items.get('oneOf',[items])) if op['action'] in v['properties'])
   if shape(schema)!=shape(op['schema']):raise ValueError('Review arguments: '+op['id'])
   if channel=='stable' or op.get('channels')==['beta']:op['schema']=schema
   elif schema!=op['schema']:op.setdefault('channelSchemas',{})['beta']=schema
   else:op.pop('channelSchemas',None)
 entries={k:s for v in libraries['inputSchema']['properties']['actions']['items']['anyOf'] for k,s in v['properties'].items() if k!='label'}
 if set(entries)!=reads|writes or set(libraries['inputSchema']['properties'])!={'actions','session_id','agent_id','context'}:raise ValueError('Review library actions and envelope')
 catalog=[o for o in catalog if o['tool']!='data_libraries_tool']
 for action,schema in entries.items():
  if 'site_id' not in schema['required']:raise ValueError('Review library targeting')
  mode='read' if action in reads else 'write'
  catalog.append(dict(id='data_libraries_tool.'+action,tool='data_libraries_tool',action=action,area='libraries',title='Shared Libraries',mode=mode,permission='libraries:'+mode,extraPermissions=['agent_instructions:read'] if mode=='write' else [],topSite=None,page=False,builder=False,direct=False,channels=['stable','beta'],schema=schema))
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 sys.exit(0)
# November compatibility refresh: explicit reviewed additions and schema IDs.
# Unknown operations, removals and targeting changes still require a code review.
if sys.argv[1]=='--refresh-november':
 sources=[json.load(open(f)) for f in sys.argv[2:4]]
 catalog=json.loads(Path('src/catalog.json').read_text())
 reviewed={
  'data_apps_tool.create_app',
  'data_apps_tool.create_environment',
  'data_apps_tool.redeploy',
  'data_apps_tool.trigger_deployment',
  'data_apps_tool.update_app',
  'data_apps_tool.update_environment',
  'data_cms_tool.create_collection_items',
  'data_cms_tool.list_collection_items',
  'data_cms_tool.update_collection_items',
  'data_component_builder.build',
  'data_component_props_tool.set_component_instance_prop_values',
  'data_component_tool.get_all_components',
  'data_component_tool.get_component',
  'data_component_tool.query_components',
  'data_element_builder.build',
  'data_element_settings_tool.set_settings',
  'data_element_tool.get_all_elements',
  'data_element_tool.query_elements',
  'data_interactions_tool.create_interaction',
  'data_interactions_tool.list_interactions',
  'data_interactions_tool.update_interaction',
  'data_pages_tool.get_branch_task_status',
  'data_pages_tool.merge_branch',
  'data_pages_tool.update_branch',
  'data_variable_tool.create_color_variable',
  'data_variable_tool.create_font_family_variable',
  'data_variable_tool.create_number_variable',
  'data_variable_tool.create_percentage_variable',
  'data_variable_tool.create_size_variable',
  'data_variable_tool.update_color_variable',
  'data_variable_tool.update_font_family_variable',
  'data_variable_tool.update_number_variable',
  'data_variable_tool.update_percentage_variable',
  'data_variable_tool.update_size_variable',
 }
 moved={'create_site_branch','discard_site_branch','get_site_branch_freshness','list_site_branch_changes','list_site_branches','stage_site_branch','update_site_branch_details'}
 catalog=[o for o in catalog if not (o['tool']=='data_pages_tool' and o['action'] in moved)]
 additions={
  'data_enterprise_tool':('firewall','Live firewall',None,{'read':['get_waf_rules','suggest_waf_changes','validate_waf_rule','test_waf_rules','test_waf_settings'],'write':['update_waf_rule','update_waf_settings'],'delete':['delete_waf_rule']}),
  'data_aeo_brand_presences_tool':('workspace_aeo','Workspace AEO','workspace',{'read':['get_brand_presence','get_prompt','get_topic','list_brand_presences','list_prompts','list_topics'],'write':['bulk_create_prompts','create_prompt','create_topic']}),
  'performance_audits_tool':('analyze','Analytics',None,{'read':['audit_site_performance']}),
  'data_releases_read_tool':('pages','Pages',None,{'read':['get_branch_task_status','get_site_branch','get_site_branch_freshness','list_site_branch_changes','list_site_branches','preview_site_branch_update']}),
  'data_releases_write_tool':('pages','Pages',None,{'read':['get_branch_task_status'],'write':['create_site_branch','update_site_branch_details','update_site_branch_from_main'],'publish':['stage_site_branch','merge_site_branch'],'delete':['discard_site_branch']}),
  'data_members_tool':('workspace_members','Workspace Members','workspace',{'delete':['bulk_remove_workspace_members']}),
  'data_pages_tool':('pages','Pages',None,{'read':['list_folders']})}
 maps=[]
 for channel,source in zip(['stable','beta'],sources):
  entries={}
  for tool in source:
   props=tool['inputSchema'].get('properties',{});items=props.get('actions',{}).get('items')
   if not items:continue
   actions={'build':items} if tool['name'] in ['data_element_builder','data_component_builder','data_whtml_builder'] else {k:v for variant in items.get('anyOf',items.get('oneOf',[items])) for k,v in variant['properties'].items() if k!='label'}
   for action,schema in actions.items():entries[tool['name']+'.'+action]=(schema,props,tool['inputSchema'].get('required',[]))
  maps.append(entries)
 for op in catalog:
  if op['id'] not in reviewed:continue
  schemas={}
  for channel,entries in zip(['stable','beta'],maps):
   if op.get('channels') and channel not in op['channels']:continue
   schema,props,required=entries[op['id']]
   if op['topSite']!=('siteId' if 'siteId' in props else None) or op['page']!=('pageId' in props):raise ValueError('Review changed targeting: '+op['id'])
   schema=copy.deepcopy(schema)
   if op['id']=='data_cms_tool.create_collection_items':
    request=schema['properties']['request']['properties']
    for field in [request['items']['items']['properties']['fieldData'],request['fieldData']['items']]:
     record,closed=field['allOf']
     if record.get('additionalProperties')!={} or set(closed.get('properties',{}))!={'name','slug'} or closed.get('additionalProperties') is not False:raise ValueError('CMS correction changed')
     del closed['additionalProperties']
   schemas[channel]=schema
  op['schema']=schemas.get('stable',schemas.get('beta'));op.pop('channelSchemas',None)
  if 'beta' in schemas and schemas['beta']!=op['schema']:op['channelSchemas']={'beta':schemas['beta']}
 for tool,(area,title,scope,modes) in additions.items():
  for mode,names in modes.items():
   for action in names:
    key=tool+'.'+action;schemas={}
    for channel,entries in zip(['stable','beta'],maps):
     if key not in entries:continue
     schema,props,required=entries[key]
     target='workspace_id' if scope=='workspace' else 'site_id'
     if set(required)!={'actions','session_id','agent_id','context'} or 'siteId' in props or 'pageId' in props or target not in schema.get('required',[]):raise ValueError('Review new targeting: '+key)
     schemas[channel]=schema
    expected=['stable','beta'] if area=='firewall' else ['beta']
    if list(schemas)!=expected:raise ValueError('Review channel availability: '+key)
    extra=[] if mode=='read' else ['agent_instructions:read']
    op={'id':key,'tool':tool,'action':action,'area':area,'title':title,'mode':mode,'permission':area+':'+mode,'extraPermissions':extra,'topSite':None,'page':False,'builder':False,'direct':False,'channels':expected,'schema':schemas[expected[0]]}
    if tool=='performance_audits_tool':op['extraPermissions']=['scripts:read']
    if action=='merge_site_branch':
     op.update(area='release_merge',title='Release merging',permission='release_merge:publish')
     op['extraPermissions']+=['pages:publish']
    if scope:op['scope']=scope
    if 'stable' in schemas and schemas['beta']!=op['schema']:op['channelSchemas']={'beta':schemas['beta']}
    catalog=[o for o in catalog if o['id']!=key];catalog.append(op)
 # Keep the explicitly account-wide alias in sync with Beta's reviewed app schema.
 alias=next(o for o in catalog if o.get('upstreamAlias') and o['action']=='create_app')
 alias['schema']=copy.deepcopy(maps[1]['data_apps_tool.create_app'][0]);del alias['schema']['properties']['site_id']
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
# 0.11.2 compatibility refresh. Beta split Forms, AEO and Recommendations into
# read/write tools; operation IDs and grants stay the same, with the Beta upstream
# tool recorded in channelTools. Reviewed schema changes are listed explicitly.
if sys.argv[1]=='--refresh-0112':
 sources=[json.load(open(f)) for f in sys.argv[2:4]]
 catalog=json.loads(Path('src/catalog.json').read_text())
 splits={'data_forms_tool':'data_forms','data_aeo_tool':'data_aeo','data_aeo_brand_presences_tool':'data_aeo_brand_presences','data_recommendations_tool':'data_recommendations'}
 refreshed={'data_agent_instructions_tool.generate_instruction','data_cms_tool.create_collection_items','data_releases_read_tool.list_site_branch_changes',
  *['data_campaigns_tool.'+a for a in ['bulk_update_page_variations','create_campaign','create_page_variation','delete_campaign','delete_page_variation','get_campaign','get_campaign_task_status','get_engaged_accounts','get_form_submissions_count','get_opportunity_summary','get_page_variation_suggestions','get_page_variations','get_time_series','list_campaigns','personalize_element','personalize_property','unlink_delete_personalized_field','update_campaign','update_personalized_field']],
  *['data_enterprise_tool.'+a for a in ['delete_robots_txt','replace_robots_txt','update_robots_txt','update_301_redirect','delete_waf_rule','get_waf_rules','suggest_waf_changes','test_waf_rules','test_waf_settings','update_waf_rule','update_waf_settings','validate_waf_rule']]}
 # Description-only Beta changes that point at Shared Libraries stay deferred with that family.
 deferred={'data_component_tool.'+a for a in ['get_all_components','get_component','insert_component_instance','query_components']}
 maps=[]
 for source in sources:
  entries={}
  for tool in source:
   props=tool['inputSchema'].get('properties',{});items=props.get('actions',{}).get('items')
   if not items or tool['name'] in ['data_element_builder','data_component_builder','data_whtml_builder']:continue
   for variant in items.get('anyOf',items.get('oneOf',[items])):
    for action,schema in variant['properties'].items():
     if action!='label':entries[tool['name']+'.'+action]=(schema,props,tool['inputSchema'].get('required',[]))
  maps.append(entries)
 def corrected(op,schema):
  schema=copy.deepcopy(schema)
  if op['id']=='data_cms_tool.create_collection_items':
   request=schema['properties']['request']['properties']
   for field in [request['items']['items']['properties']['fieldData'],request['fieldData']['items']]:
    record,closed=field['allOf']
    if record.get('additionalProperties')!={} or set(closed.get('properties',{}))!={'name','slug'} or closed.get('additionalProperties') is not False:raise ValueError('CMS correction changed')
    del closed['additionalProperties']
  return schema
 for op in catalog:
  if op.get('upstreamAlias'):continue # Derived from data_apps_tool.create_app, checked below.
  if op['tool']=='asset_tool':
   if 'asset_tool.'+op['action'] in maps[1]:raise ValueError('Review restored Beta asset_tool')
   op['channels']=['stable'];continue
  if op['tool'] in splits and (not op.get('channels') or 'beta' in op['channels']):
   tool=splits[op['tool']]+('_read_tool' if op['mode']=='read' else '_write_tool')
   if tool+'.'+op['action'] not in maps[1]:raise ValueError('Review Beta split: '+op['id'])
   op['channelTools']={'beta':tool}
  schemas={}
  for channel,entries in zip(['stable','beta'],maps):
   if op.get('channels') and channel not in op['channels']:continue
   key=op.get('channelTools',{}).get(channel,op['tool'])+'.'+op['action']
   if key not in entries:continue
   schema,props,required=entries[key]
   if op['topSite']!=('siteId' if 'siteId' in props else None) or op['page']!=('pageId' in props):raise ValueError('Review changed targeting: '+op['id'])
   pinned=op.get('channelSchemas',{}).get(channel,op['schema'])
   live=corrected(op,schema)
   split_description=op['tool'] in splits and channel=='beta'
   if live!=pinned and op['id'] not in refreshed and not split_description:
    if op['id'] in deferred and channel=='beta':live=pinned
    else:raise ValueError('Unreviewed schema change: '+channel+' '+op['id'])
   schemas[channel]=live
  if not schemas:continue
  base=schemas.get('stable',schemas.get('beta'))
  op['schema']=base;op.pop('channelSchemas',None)
  if 'beta' in schemas and schemas['beta']!=base:op['channelSchemas']={'beta':schemas['beta']}
 def add(key,area,title,mode,extra,channels):
  tool,action=key.split('.');schemas={}
  for channel,entries in zip(['stable','beta'],maps):
   if key not in entries:continue
   schema,props,required=entries[key]
   if set(required)!={'actions','session_id','agent_id','context'} or 'siteId' in props or 'pageId' in props or 'site_id' not in schema.get('required',[]):raise ValueError('Review new targeting: '+key)
   schemas[channel]=schema
  if list(schemas)!=channels:raise ValueError('Review channel availability: '+key)
  op={'id':key,'tool':tool,'action':action,'area':area,'title':title,'mode':mode,'permission':area+':'+mode,'extraPermissions':extra,'topSite':None,'page':False,'builder':False,'direct':False,'channels':channels,'schema':schemas[channels[0]]}
  if 'beta' in schemas and schemas['beta']!=op['schema']:op['channelSchemas']={'beta':schemas['beta']}
  catalog[:]=[o for o in catalog if o['id']!=key];catalog.append(op)
 alias=next(o for o in catalog if o.get('upstreamAlias') and o['action']=='create_app')
 expected=copy.deepcopy(maps[1]['data_apps_tool.create_app'][0]);del expected['properties']['site_id']
 if alias['schema']!=expected:raise ValueError('Review standalone app alias')
 for action in ['publish_campaign','unpublish_campaign','publish_page_variations','unpublish_page_variations']:
  add('data_campaigns_tool.'+action,'campaigns','Campaigns','publish',['agent_instructions:read','scripts:write','pages:publish'],['stable','beta'])
 add('data_assets_tool.import_image_from_url','assets','Assets','write',['agent_instructions:read'],['beta'])
 add('data_releases_write_tool.delete_site_branch_page','pages','Pages','delete',['agent_instructions:read'],['beta'])
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
if sys.argv[1]=='--refresh-beta-tools':
 stable,beta=[json.load(open(f)) for f in sys.argv[2:4]]
 tools={t['name']:t for t in beta};shared={t['name']:t for t in stable}
 catalog=json.loads(Path('src/catalog.json').read_text())
 families={'data_apps_tool','data_campaigns_tool','data_members_tool','data_optimize_tool','data_interactions_tool'}
 modal={'data_component_props_tool.create_prop','data_component_props_tool.update_prop','data_component_props_tool.set_component_instance_prop_values','data_element_settings_tool.set_settings','data_element_builder.build'}
 def actions(tool):
  items=tool['inputSchema']['properties']['actions']['items']
  return {'build':items} if tool['name']=='data_element_builder' else {k:v for variant in items.get('anyOf',[items]) for k,v in variant['properties'].items() if k!='label'}
 for name in families:
  old,new=shared[name]['inputSchema'],tools[name]['inputSchema']
  # Only the two reviewed standalone-create fields may differ from Stable.
  normalized=copy.deepcopy(new)
  if name=='data_apps_tool':
   create=actions({'name':name,'inputSchema':normalized})['create_app']
   for key in ['folder_id','site_specific_access']:del create['properties'][key]
  if normalized!=old:raise ValueError('Review new Beta family differences: '+name)
 for op in catalog:
  if op['tool'] in families:
   op['channels']=['stable','beta']
   schema=actions(tools[op['tool']])[op['action']]
   if schema!=op['schema']:op.setdefault('channelSchemas',{})['beta']=schema
   else:op.pop('channelSchemas',None)
  if op['id'] in modal:
   schema=actions(tools[op['tool']])[op['action']]
   if schema!=op.get('channelSchemas',{}).get('stable',op['schema']):raise ValueError('Review new Modal differences')
   op['schema']=schema;op.pop('channelSchemas',None)
 def add(tool,action,area,title,mode,scope=None,schema=None,alias=None,extra=None):
  schema=schema or actions(tools[tool])[action]
  op={'id':tool+'.'+(alias or action),'tool':tool,'action':action,'area':area,'title':title,'mode':mode,'permission':area+':'+mode,'extraPermissions':extra or ([] if mode=='read' else ['agent_instructions:read']),'topSite':None,'page':False,'builder':False,'direct':False,'channels':['beta'],'schema':schema}
  if scope:op['scope']=scope
  if alias:op['upstreamAlias']=True
  catalog[:]=[o for o in catalog if o['id']!=op['id']];catalog.append(op)
 add('data_workspaces_tool','list_workspaces','workspace_discovery','Workspace discovery','read','connection')
 add('data_recommendations_tool','update_recommendation_settings','recommendations','AEO recommendation settings','write')
 schema=copy.deepcopy(actions(tools['data_apps_tool'])['create_app']);del schema['properties']['site_id']
 add('data_apps_tool','create_app','standalone_apps','Standalone Cloud Apps','write','connection',schema,'create_standalone_app',['agent_instructions:read','scripts:write','apps:publish'])
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
if sys.argv[1]=='--refresh-project-tools':
 source=json.load(open(sys.argv[2]));catalog=json.loads(Path('src/catalog.json').read_text())
 tools={t['name']:t for t in source}
 def action_map(tool):
  items=tool['inputSchema']['properties']['actions']['items']
  if tool['name']=='data_element_builder':return {'build':items}
  return {k:v for variant in items.get('anyOf',[items]) for k,v in variant['properties'].items() if k!='label'}
 reviewed={
  'data_apps_tool':{'read':['get_app','get_app_domains','get_deployment','list_apps','list_deployments','list_environments','get_build_logs','get_runtime_logs','list_variables'],'write':['create_app','create_environment','update_app','update_environment'],'delete':['delete_app','delete_environment','delete_variable'],'publish':['redeploy','trigger_deployment']},
  'data_campaigns_tool':{'read':['get_campaign','get_campaign_task_status','get_engaged_accounts','get_form_submissions_count','get_opportunity_summary','get_page_variation_suggestions','get_page_variations','get_time_series','list_campaign_hub_sites','list_campaigns'],'write':['bulk_update_page_variations','create_campaign','create_page_variation','personalize_element','personalize_property','update_campaign','update_personalized_field'],'delete':['delete_campaign','delete_page_variation','unlink_delete_personalized_field']},
  'data_members_tool':{'read':['list_site_members','list_site_roles','list_workspace_members'],'write':['bulk_update_workspace_roles','grant_site_access','invite_workspace_member','update_site_role','update_workspace_role'],'delete':['remove_workspace_member','revoke_site_access']},
  'data_optimize_tool':{'read':['get_optimization_audience_insights','get_optimization_summary','get_optimization_trend','list_dimension_values','list_optimization_dimensions','list_optimization_goals','list_optimizations','list_optimize_resources']}}
 titles={'apps':'Cloud Apps','app_data':'Cloud logs & variables','campaigns':'Campaigns','site_access':'Site Access','workspace_members':'Workspace Members','optimize':'Optimize'}
 for name,modes in reviewed.items():
  tool=tools[name];props=tool['inputSchema']['properties'];entries=action_map(tool)
  if set(tool['inputSchema']['required'])!={'actions','session_id','agent_id','context'} or 'siteId' in props or 'pageId' in props:raise ValueError('Review tool envelope: '+name)
  if set(entries)!={a for names in modes.values() for a in names}:raise ValueError('Review changed actions: '+name)
  for mode,names in modes.items():
   for action in names:
    schema=entries[action];area={'data_apps_tool':'apps','data_campaigns_tool':'campaigns','data_members_tool':'site_access','data_optimize_tool':'optimize'}[name];scope='project'
    if name=='data_members_tool' and 'workspace_id' in schema['properties']:area='workspace_members';scope='workspace'
    if action in ['get_build_logs','get_runtime_logs','list_variables']:area='app_data'
    extra=[] if mode=='read' else ['agent_instructions:read']
    if name=='data_apps_tool' and mode in ['write','publish']:extra+=['scripts:write']
    if action in ['create_app','create_environment','update_environment','delete_app','delete_environment']:extra+=['apps:publish']
    if name=='data_campaigns_tool' and mode=='write':extra+=['scripts:write']
    if name=='data_campaigns_tool' and action=='create_campaign':extra+=['pages:write','assets:write']
    if name=='data_campaigns_tool' and action=='delete_campaign':extra+=['pages:delete','assets:delete']
    key=name+'.'+action
    op={'id':key,'tool':name,'action':action,'area':area,'title':titles[area],'mode':mode,'permission':area+':'+mode,'extraPermissions':extra,'topSite':None,'page':False,'builder':False,'direct':False,'channels':['stable'],'schema':schema}
    if scope=='workspace':op['scope']='workspace'
    catalog=[o for o in catalog if o['id']!=key];catalog.append(op)
 # Keep the previous Beta schemas: that grant was unavailable for this review.
 for key in ['data_component_props_tool.create_prop','data_component_props_tool.update_prop','data_component_props_tool.set_component_instance_prop_values','data_element_settings_tool.set_settings','data_element_builder.build']:
  name,action=key.split('.');tool=tools[name];op=next(o for o in catalog if o['id']==key)
  if op['topSite']!=('siteId' if 'siteId' in tool['inputSchema']['properties'] else None) or op['page']!=('pageId' in tool['inputSchema']['properties']):raise ValueError('Review changed targeting: '+key)
  op.setdefault('channelSchemas',{})['stable']=action_map(tool)[action]
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
if sys.argv[1]=='--refresh-interactions':
 source=json.load(open(sys.argv[2]))
 tool=next(t for t in source if t['name']=='data_interactions_tool')
 props=tool['inputSchema']['properties']
 if set(tool['inputSchema']['required'])!={'siteId','pageId','actions','session_id','agent_id','context'}:raise ValueError('Review interaction envelope')
 entries={k:v for variant in props['actions']['items']['anyOf'] for k,v in variant['properties'].items() if k!='label'}
 modes={'guide':'read','list_interactions':'read','get_interaction':'read','create_interaction':'write','update_interaction':'write','delete_interaction':'delete'}
 if set(entries)!=set(modes):raise ValueError('Review changed interaction actions')
 catalog=json.loads(Path('src/catalog.json').read_text())
 for action,mode in modes.items():
  key='data_interactions_tool.'+action
  op={'id':key,'tool':'data_interactions_tool','action':action,'area':'interactions','title':'Interactions (GSAP)','mode':mode,'permission':'interactions:'+mode,'extraPermissions':(['scripts:write'] if mode=='write' else [])+(['agent_instructions:read'] if mode!='read' else []),'topSite':'siteId','page':True,'builder':False,'direct':False,'channels':['stable'],'schema':entries[action]}
  catalog=[existing for existing in catalog if existing['id']!=key];catalog.append(op)
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
# Incremental refresh preserves reviewed permission policy and excludes unrelated
# new families. Both channel snapshots must agree for shared schema updates.
if sys.argv[1] in ['--refresh-compatible','--refresh-site-branches','--refresh-site-reads']:
 stable, beta = [json.load(open(filename)) for filename in sys.argv[2:4]]
 def actions(tools):
  result={}
  for tool in tools:
   props=tool['inputSchema'].get('properties',{});items=props.get('actions',{}).get('items')
   if not items:continue
   entries=[('build',items)] if tool['name'] in ['data_element_builder','data_component_builder','data_whtml_builder'] else [(k,v) for variant in items.get('anyOf',items.get('oneOf',[items])) for k,v in variant.get('properties',{}).items() if k!='label']
   for action,schema in entries:result[tool['name']+'.'+action]=(schema,props)
  return result
 shared=actions(stable);preview=actions(beta)
 catalog=json.loads(Path('src/catalog.json').read_text())
 if sys.argv[1]=='--refresh-site-reads':
  reviewed_reads={
   'data_aeo_tool':['get_bot_traffic','get_bot_traffic_pages','get_citation_rate','get_citations','get_cited_domain_paths','get_competitor_citations','get_page_citation_share','get_prompt_execution','get_query_guide','get_top_cited_domains','get_visibility','get_visibility_breakdown','list_prompt_executions','list_prompts'],
   'data_recommendations_tool':['get_recommendation','get_recommendation_settings','get_recommendations_guide','get_recommendations_summary','list_recommendations']}
  for tool, names in reviewed_reads.items():
   for action in names:
    key=tool+'.'+action;schema,props=preview[key]
    beta_only=tool=='data_recommendations_tool'
    if beta_only and key in shared:raise ValueError('Review new Stable availability: '+key)
    if not beta_only and shared.get(key)!=(schema,props):raise ValueError('Channel schema or targeting differs: '+key)
    guide=action in ['get_query_guide','get_recommendations_guide']
    if 'siteId' in props or 'pageId' in props or (not guide and 'site_id' not in schema.get('required',[])) or (guide and schema.get('properties')):raise ValueError('Review site read targeting: '+key)
    op={'id':key,'tool':tool,'action':action,'area':'analyze','title':'Analytics','mode':'read','permission':'analyze:read','extraPermissions':[],'topSite':None,'page':False,'builder':False,'direct':False,'schema':schema}
    if beta_only:op['channels']=['beta']
    catalog=[existing for existing in catalog if existing['id']!=key];catalog.append(op)
  Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
  print(len(catalog),'reviewed operations');sys.exit(0)
 if sys.argv[1]=='--refresh-site-branches':
  for action,mode in [('list_site_branches','read'),('create_site_branch','write'),('stage_site_branch','publish'),('discard_site_branch','delete'),('get_site_branch_freshness','read'),('update_site_branch_details','write'),('list_site_branch_changes','read')]:
   key='data_pages_tool.'+action;schema,props=preview[key]
   if key in shared or 'siteId' in props or 'pageId' in props or 'site_id' not in schema.get('required',[]):raise ValueError('Review branch targeting/channel: '+key)
   op={'id':key,'tool':'data_pages_tool','action':action,'area':'pages','title':'Pages','mode':mode,'permission':'pages:'+mode,'extraPermissions':[] if mode=='read' else ['agent_instructions:read'],'topSite':None,'page':False,'builder':False,'direct':False,'channels':['beta'],'schema':schema}
   catalog=[existing for existing in catalog if existing['id']!=key];catalog.append(op)
  for op in catalog:
   if op['id'] in ['data_pages_tool.create_page','data_pages_tool.list_pages']:
    key=op['id']
    if op['schema']!=shared[key][0]:raise ValueError('Review Stable page creation schema')
    op['channelSchemas']={'beta':preview[key][0]}
  for action,mode in [('get_slot_default','read'),('add_to_slot_default','write'),('remove_from_slot_default','delete'),('reset_slot_to_default','write'),('clear_slot','delete')]:
   key='data_component_props_tool.'+action;schema,props=preview[key]
   if key in shared or not {'siteId','pageId'}.issubset(props):raise ValueError('Review slot targeting/channel: '+key)
   extra=[] if mode=='read' else ['agent_instructions:read','scripts:write']
   if action=='reset_slot_to_default':extra.append('component_props:delete')
   op={'id':key,'tool':'data_component_props_tool','action':action,'area':'component_props','title':'Component properties','mode':mode,'permission':'component_props:'+mode,'extraPermissions':extra,'topSite':'siteId','page':True,'builder':False,'direct':False,'channels':['beta'],'schema':schema}
   catalog=[existing for existing in catalog if existing['id']!=key];catalog.append(op)
  Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
  print(len(catalog),'reviewed operations');sys.exit(0)
 reviewed={
  'data_cms_tool.create_collection_items','data_cms_tool.list_collection_items','data_cms_tool.publish_collection_items',
  'data_component_props_tool.create_prop','data_component_props_tool.update_prop','data_component_props_tool.set_component_instance_prop_values',
  'data_component_tool.get_all_components','data_component_tool.query_components','data_element_builder.build',
  'data_element_settings_tool.get_bindable_sources','data_element_settings_tool.get_settings','data_element_settings_tool.set_settings','data_sites_tool.publish_site'}
 for op in catalog:
  if op['id'] not in reviewed:continue
  schema,props=shared[op['id']]
  if schema != preview[op['id']][0]:raise ValueError('Channel schemas differ: '+op['id'])
  if op['topSite'] != ('siteId' if 'siteId' in props else None) or op['page'] != ('pageId' in props):raise ValueError('Targeting changed: '+op['id'])
  schema=copy.deepcopy(schema)
  if op['id']=='data_cms_tool.create_collection_items':
   # The upstream output-schema export closes the object half of a record /
   # object intersection. Only these fieldData maps accept custom CMS slugs.
   request=schema['properties']['request']['properties']
   for field in [request['items']['items']['properties']['fieldData'],request['fieldData']['items']]:
    record,required=field['allOf']
    if record.get('additionalProperties')!={} or set(required.get('properties',{}))!={'name','slug'} or required.get('additionalProperties') is not False:
     raise ValueError('CMS fieldData export changed; review compatibility correction')
    del required['additionalProperties']
  op['schema']=schema
 for action in ['get_browser_window_height_report','get_goal_performance','get_page_flow_report','get_scroll_depth_report','list_goals']:
  key='data_analyze_tool.'+action;schema,props=preview[key]
  if key not in shared or (schema,props)!=shared[key]:raise ValueError('Channel schema or targeting differs: '+key)
  op={'id':key,'tool':'data_analyze_tool','action':action,'area':'analyze','title':'Analytics','mode':'read','permission':'analyze:read','extraPermissions':[],'topSite':None,'page':False,'builder':False,'direct':False,'schema':schema}
  catalog=[existing for existing in catalog if existing['id']!=key];catalog.append(op)
 Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
 print(len(catalog),'reviewed operations');sys.exit(0)
source=json.load(open(sys.argv[1]))
groups={'agent_instructions':'Instructions','analyze':'Analytics','cms':'CMS','localization':'Localization','pages':'Pages','scripts':'Custom code','site':'Site','comments':'Comments','enterprise':'Enterprise settings','forms':'Forms','fonts':'Fonts','webhook':'Webhooks','sitemap':'Sitemap','assets':'Assets','style':'Styles','component':'Components','component_props':'Component properties','component_variants':'Component variants','variable':'Variables','element':'Elements','element_settings':'Element settings','element_builder':'Element builder','whtml_builder':'HTML builder','component_builder':'Component builder','designer':'Designer session','asset':'Designer uploads','snapshot':'Snapshots'}
catalog=[]
for t in source:
 name=t['name'];top=t['inputSchema']; props=top.get('properties',{})
 if name in ['ask_webflow_ai','get_more_tools','webflow_guide_tool']:continue
 area=name.removeprefix('data_').removesuffix('_tool')
 if name=='data_sites_tool':area='site'
 if name=='get_asset_preview':area='assets'
 if name=='element_snapshot_tool':area='snapshot'
 items=props.get('actions',{}).get('items')
 builder=name in ['data_element_builder','data_component_builder','data_whtml_builder']
 if items:
  variants=items.get('anyOf',items.get('oneOf',[items])); entries=[('build',items)] if builder else [(k,v) for item in variants for k,v in item.get('properties',{}).items() if k!='label']
 else:entries=[('preview' if name=='get_asset_preview' else 'snapshot',{'type':'object','properties':{k:v for k,v in props.items() if k not in ['siteId','agent_id','session_id','context']},'required':[k for k in top.get('required',[]) if k not in ['siteId','agent_id','session_id','context']],'additionalProperties':False})]
 for action,schema in entries:
  if action=='list_sites':continue # owner dashboard only
  mode='read' if action.startswith(('get_','list_','query_','search_','check_','read_')) or action in ['preview','snapshot'] else 'write'
  if action.startswith(('delete_','remove_','clear_','unregister_')):mode='delete'
  if action.startswith(('publish_','unpublish_')):mode='publish'
  if name=='designer_tool' and action in ['open_canvas','open_component_view','close_component_view','select_element','switch_page']:mode='write'
  # All canvas changes can introduce embedded code via element settings/bindings.
  extra=['scripts:write'] if mode!='read' and area in ['element','element_settings','element_builder','whtml_builder','component_builder','component_props','component'] else []
  if mode!='read':extra.append('agent_instructions:read')
  catalog.append({'id':name+'.'+action,'tool':name,'action':action,'area':area,'title':groups[area],'mode':mode,'permission':area+':'+mode,'extraPermissions':extra,'topSite':'siteId' if 'siteId' in props else None,'page': 'pageId' in props,'builder':builder,'direct':not bool(items),'schema':schema})
Path('src/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
print(len(catalog),'reviewed operations')
