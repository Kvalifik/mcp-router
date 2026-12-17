import { ActivityDialogBody, ActivityPulse } from './activity.jsx';
import { SettingsMenu, ActionMenu } from './settings-menu.jsx';
import { AppsMenu, AppSetupPrompt, useClientConnections } from './client-connections.jsx';
import React, { useEffect, useState, useRef } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { createRoot } from 'react-dom/client';
import { Unplug, TestTubeDiagonal, Maximize2, Plus, RotateCcw, Ellipsis, Pencil, Trash2, RefreshCw, Check, Monitor, Terminal, ChevronDown, Settings2, Paintbrush, ArrowUpRight, LoaderCircle, Copy, Pin, GripVertical, ArrowUp, ArrowDown, Server, TriangleAlert, ArrowDownUp, ShieldCheck, Activity, AppWindow, MessageSquare, Code2, Info, FileText, CheckCheck, CloudOff, Eye, Ban, ShieldEllipsis } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedSwap, AnimatedText, AnimatedReveal, AnimatedWords } from '@/components/ui/animated-content';
import { ClearableInput as Input } from '@/components/ui/clearable-input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTitleRow, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { NotificationStrip, notice } from './notifications.jsx';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Label } from '@/components/ui/label';
import { ThemeProvider, useTheme } from './theme';
import './style.css';
import { UpdateBanner, useUpdateBanner } from './update-banner.jsx';
import { projectAuthorized } from './channel-access.js';
import { presetGrants, accessLabel } from './permission-presets.js';
import { connectionTestUnavailable } from './permission-availability.js';
import appPackage from '../package.json';
import kvalifikLogo from '../assets/brand/kvalifik.svg';

const connectionPermissionTitle = 'Connection permissions';
const regionLabels = {us:'US (webflow.com)', eu:'EU (eu.webflow.com)'};

// Animate the native scrollbar gutter itself, so every descendant reflows together.
function useAnimatedScrollbars() {
  useEffect(() => {
    const surfaces = new Set();
    const selector = '.router-main, .project-list, .dialog-scroll, .dialog-shell';
    const update = () => {
      for (const surface of surfaces) {
        surface.toggleAttribute('data-scrollable', surface.scrollHeight > surface.clientHeight + 1);
      }
    };
    const observer = new ResizeObserver(update);
    const discover = () => {
      observer.disconnect();
      surfaces.clear();
      for (const surface of document.querySelectorAll(selector)) {
        surfaces.add(surface);
        observer.observe(surface);
        // Content can grow without changing the scroll container's outer size.
        for (const child of surface.children) observer.observe(child);
      }
      update();
    };
    const mutations = new MutationObserver(discover);
    mutations.observe(document.body, { childList: true, subtree: true, characterData: true });
    discover();
    return () => { mutations.disconnect(); observer.disconnect(); };
  }, []);
}

function AnimatedProjectRow({ row, order, enteringList }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return <motion.div className="project-row-motion" layout={reduced ? false : 'position'} layoutDependency={order}
    aria-hidden={!present || undefined} inert={!present || undefined}
    initial={reduced ? false : { opacity: 0, height: enteringList ? 'auto' : 0 }}
    animate={{ opacity: 1, height: 'auto' }}
    exit={{ opacity: 0, height: 0 }}
    style={{ overflow: 'hidden' }}
    transition={reduced ? { duration: 0 } : {
      duration: 0.22, ease: [0.2, 0, 0, 1],
      opacity: { duration: 0.16 },
      layout: { duration: 0.28, ease: [0.2, 0, 0, 1] },
    }}>{row}</motion.div>;
}

function AnimatedProjectList({ label, ids, children }) {
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; }, []);
  return <motion.div layoutScroll aria-label={label} className="project-list border-t">
    <AnimatePresence initial={true}>
      {React.Children.toArray(children).map(row =>
        <AnimatedProjectRow key={row.key} row={row} enteringList={!mounted.current} order={ids.join(':')} />)}
    </AnimatePresence>
  </motion.div>;
}

function connectionSummary(connection) {
  const grant = connection.channels?.[connection.channel || 'stable'];
  if (grant?.status === 'awaiting_authorization') return 'Continue in your browser to connect Webflow…';
  if (grant?.authorized && grant.inventoryPending) return 'Checking project access…';
  const {projects, accessMode, enabled} = connection;
  const access = accessMode === 'direct' ? 'Direct Webflow' : `${projects.filter(p => p.enabled).length} enabled`;
  return `${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · ${access}${connection.region === 'eu' ? ' · EU' : ''}${enabled ? '' : ' · Connection off'}`;
}

function AnimatedConnection({ children, ...props }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return <AccordionItem {...props} asChild><motion.div
    aria-hidden={!present || undefined} inert={!present || undefined}
    initial={reduced ? false : { opacity: 0, height: 0 }}
    animate={{ opacity: 1, height: 'auto' }}
    exit={{ opacity: 0, height: 0, marginTop: 0, borderTopWidth: 0, borderBottomWidth: 0 }}
    transition={{ duration: reduced ? 0 : 0.22, ease: [0.2, 0, 0, 1] }}>
    {children}
  </motion.div></AccordionItem>;
}

function PublisherLink({ className = '', large = false, children }) {
  return <a href="https://kvalifik.dk" target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`} onClick={async event => {
    if (!window.routerDesktop) return;
    event.preventDefault();
    try { await window.routerDesktop.openPublisher(); } catch { notice.error('Could not open kvalifik.dk.'); }
  }}>{children || <><img src={kvalifikLogo} alt="Kvalifik" className={`${large ? 'h-5' : 'h-[0.8em]'} w-auto dark:invert`} /><ArrowUpRight className="size-3.5" aria-hidden="true" /></>}</a>;
}
async function openGitHubIssues() {
  try {
    if(window.routerDesktop)await window.routerDesktop.openIssues();
    else window.open(`https://github.com/${appPackage.updateRepository}/issues`,'_blank','noopener,noreferrer');
  } catch {notice.error('Could not open GitHub Issues.');}
}
function AboutPanel({checkForUpdates}) {
  return <div className="dialog-scroll space-y-6">
    <div className="flex items-center gap-4 rounded-lg border bg-background p-5">
      <div><p className="text-xs text-muted-foreground">Created by</p><PublisherLink large className="mt-2" /></div>
    </div>
    <div className="space-y-2 text-sm"><p>Connect multiple Webflow workspaces to your AI tools through one MCP connection.</p><p className="text-muted-foreground">Independent software by <PublisherLink>Kvalifik ApS</PublisherLink>. Not affiliated with or endorsed by Webflow or connected AI providers.</p></div>
    <Button asChild variant="outline" className="w-full justify-between"><a href={`https://github.com/${appPackage.updateRepository}`} target="_blank" rel="noopener noreferrer" onClick={async event=>{
      if(!window.routerDesktop)return;
      event.preventDefault();
      try {await window.routerDesktop.openRepository();} catch {notice.error('Could not open GitHub.');}
    }}><span className="flex items-center gap-2"><svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297C5.37.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.043-1.61-4.043-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.084 1.838 1.237 1.838 1.237 1.07 1.835 2.809 1.305 3.495.998.108-.776.418-1.305.762-1.605-2.665-.3-5.467-1.334-5.467-5.931 0-1.31.469-2.381 1.236-3.221-.124-.303-.536-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.52 11.52 0 013.003-.404c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.655 1.652.243 2.873.12 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.628-5.479 5.925.43.372.823 1.102.823 2.222 0 1.606-.015 2.898-.015 3.293 0 .322.216.694.825.576C20.565 22.092 24 17.597 24 12.297c0-6.627-5.373-12-12-12" /></svg>View on GitHub</span><ArrowUpRight className="size-4" /></a></Button>
    <Button asChild variant="outline" className="w-full justify-between"><a href={`https://github.com/${appPackage.updateRepository}/issues`} target="_blank" rel="noopener noreferrer" onClick={event=>{if(window.routerDesktop){event.preventDefault();openGitHubIssues();}}}><span className="flex items-center gap-2"><MessageSquare className="size-4" />Report a bug or suggest a feature</span><ArrowUpRight className="size-4" /></a></Button>
    <Button variant="outline" className="w-full justify-between" onClick={async () => { try { await window.routerDesktop.openLicenses(); } catch { notice.error('Could not open third-party licenses.'); } }} disabled={!window.routerDesktop}><span className="flex items-center gap-2"><FileText className="size-4" />Third-party licenses</span><ArrowUpRight className="size-4" /></Button>
    <Button variant="outline" className="w-full" disabled={!window.routerDesktop} onClick={()=>checkForUpdates(true)}><RefreshCw className="size-4" />Check for updates</Button>
    <p className="text-xs text-muted-foreground">Version {appPackage.version} · © {new Date().getFullYear()} <PublisherLink>Kvalifik ApS</PublisherLink></p>
  </div>;
}
const MODES = ['read', 'write', 'delete', 'publish'];
const specialPermissions = {
  libraries: {
    labels: {read:'Read Library data', write:'Share, install and manage Libraries'},
    hint: 'Read includes the workspace library catalog. Manage includes sharing, removing libraries, pushing updates to enabled sites, and auto-install on future workspace sites.'
  },
  backups: {
    optIn:true,
    labels: {read:'View backups and task status', write:'Create backups', restore:'Restore the entire site'},
    hint: 'Creating and restoring require backup access and Instructions read access. Each restore asks for confirmation, then replaces and locks the site until Webflow finishes.'
  },
  release_reviews: {
    optIn:true,
    beta:true,
    labels: {read:'Read reviewer emails and history', write:'Request, resend or cancel reviews'},
    hint: 'Reviews require Pages read access. Changes also require review and Instructions read access. Requests and reminders send email.'
  }
};
function IconButton({ label, icon: Icon, onClick, disabled }) {
  return <Button variant="ghost" size="icon" title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon className="size-4" /></Button>;
}
function IssueAction({issue, busy, onResolve}) {
  const Icon=issue.action==='check'?RefreshCw:issue.action==='permissions'?Settings2:ShieldCheck;
  return <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy} onClick={()=>onResolve(issue)}><Icon className="size-3.5" />{issue.actionLabel}</Button>{issue.action==='check'&&!issue.pending&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>onResolve({...issue,action:'authorize'})}><ShieldCheck className="size-3.5" />Reconnect {issue.channel==='beta'?'Beta':'Stable'}</Button>}</div>;
}
function Toggle({ label, detail, checked, onChange, disabled }) {
  return <Label className="flex items-center justify-between gap-6 py-2"><span><span className="block text-sm font-medium">{label}</span>{detail && <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>}</span><Switch aria-label={label} checked={checked} onCheckedChange={onChange} disabled={disabled} /></Label>;
}
function AccessIssueBadge({ issues, name, onClick }) {
  if (!issues.length) return null;
  const warning = issues.some(issue => !issue.pending);
  const label = `${warning ? 'Access needs attention' : 'Checking access'} for ${name}`;
  return <Tooltip><TooltipTrigger asChild>
    <Badge asChild variant="outline" className={`access-issue-badge ${warning ? 'access-issue-warning' : ''}`}>
      <button type="button" aria-label={label} aria-haspopup="dialog" onClick={onClick}>
        {warning ? <TriangleAlert aria-hidden="true" /> : <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
      </button>
    </Badge>
  </TooltipTrigger><TooltipContent className="break-words" side="top" collisionPadding={{ top:72, right:12, bottom:12, left:12 }}>
    <div className="space-y-1">{issues.slice(0,3).map((issue,index)=><p key={index}>{issue.name!==name&&<span className="font-medium">{issue.name}: </span>}{issue.reason}</p>)}
      {issues.length>3&&<p>And {issues.length-3} more…</p>}<p className="opacity-75">Click to {warning?'review and fix':'view details'}.</p>
    </div>
  </TooltipContent></Tooltip>;
}
function AccessBadge({ project, connection, permissionKeys, onClick }) {
  const access = accessLabel(permissionKeys, project.permissions || {});
  const label = connection.accessMode === 'direct' ? (!connection.enabled ? 'Connection off' : 'Direct Webflow') : project.available === false ? 'Unavailable' : !connection.enabled ? 'Connection off' : !project.enabled ? 'Disabled' : access;
  const Icon = {'Direct Webflow':Unplug,'Full access':CheckCheck,'Standard access':CheckCheck,'No publishing':CloudOff,'Read & write':Pencil,'Read-only':Eye,'No permissions':Ban,'Custom access':ShieldEllipsis,'Unavailable':TriangleAlert,'Connection off':Ban,'Disabled':Ban}[label];
  return <Tooltip><TooltipTrigger asChild>
    <Badge asChild variant="secondary" className="project-access-badge hover:bg-accent hover:text-accent-foreground"><button type="button" onClick={onClick} aria-label={`${label} — settings for ${project.name}`}><AnimatedSwap icon value={Icon} className="size-3"><Icon className="size-3" /></AnimatedSwap></button></Badge>
  </TooltipTrigger><TooltipContent side="top" collisionPadding={{ top: 72, right: 12, bottom: 12, left: 12 }}><AnimatedText>{label}</AnimatedText></TooltipContent></Tooltip>;
}
function BetaBadge({ project, connection, onClick }) {
  const missing = !projectAuthorized(connection, 'beta', project.siteId);
  return <Tooltip>
    <TooltipTrigger asChild>
      <Badge asChild variant="outline" className="beta-badge">
        <button type="button" aria-label={missing ? `β Beta access missing for ${project.name}. Open settings to authorize.` : `β Beta settings for ${project.name}`} onClick={onClick}>
          <span className="text-xs leading-none">β</span>
        </button>
      </Badge>
    </TooltipTrigger>
    <TooltipContent side="top" collisionPadding={{ top: 72, right: 12, bottom: 12, left: 12 }}>
      {missing ? 'This project isn’t included in the current β Beta authorization. Click to open settings and authorize access.' : 'β Beta'}
    </TooltipContent>
  </Tooltip>;
}
function ProjectLinks({project, region}) {
  const slug=project.shortName;
  if(!slug)return null;
  const eu=region==='eu';
  const site=`${slug}.${eu?'eu.':''}webflow.io`;
  const open=destination=>async e=>{
    if(!window.routerDesktop)return;
    e.preventDefault();
    try { await window.routerDesktop.openProject(slug,destination,region); }
    catch { notice.error('Could not open the project link.'); }
  };
  return <div className="project-links flex shrink-0 items-center gap-0 text-xs text-muted-foreground">
    <Button asChild variant="ghost" size="icon-xs" className="project-site-link shrink-0 text-muted-foreground"><a href={`https://${site}/`} target="_blank" rel="noopener noreferrer" title={site} aria-label={`Open ${project.name} site (${site})`} onClick={open('site')}><span className="full-window-only truncate">{site}</span><ArrowUpRight className="size-3.5" aria-hidden="true" /></a></Button>
    <Button asChild variant="ghost" size="icon-xs" className="shrink-0 text-muted-foreground"><a href={`https://${eu?'eu.':''}webflow.com/design/${encodeURIComponent(slug)}`} target="_blank" rel="noopener noreferrer" title="Open in Designer" aria-label={`Open ${project.name} in Designer`} onClick={open('designer')}><Paintbrush className="size-3.5" /></a></Button>
  </div>;
}
function PermissionForm({ model, data, busy, perform, close, connect, refresh }) {
  const defaults = model.type === 'defaults';
  const item = model.item || {};
  const [name,setName] = useState(item.name || '');
  const [channel,setChannel]=useState(item.channel || 'inherit');
  const [requestedChannel,setRequestedChannel]=useState(null);
  const [authorizing,setAuthorizing]=useState(false);
  const [testing,setTesting]=useState(false);
  const [testResult,setTestResult]=useState(null);
  useEffect(()=>{if(!testResult)return;const timer=setTimeout(()=>setTestResult(null),1800);return()=>clearTimeout(timer);},[testResult]);
  const connection=data.connections.find(c=>c.id===item.connectionId);
  const defaultChannelLabel=`Default (Currently ${connection?.channel==='beta'?'β Beta':'Stable'})`;
  const selectedChannel=channel==='inherit'?(connection?.channel||'stable'):channel;
  const hasAccess=endpoint=>projectAuthorized(connection,endpoint,item.siteId);
  const requestedEndpoint=requestedChannel==='inherit'?(connection?.channel||'stable'):requestedChannel;
  function selectChannel(value) {
    const endpoint=value==='inherit'?(connection?.channel||'stable'):value;
    if(hasAccess(endpoint)){setChannel(value);setRequestedChannel(null);setAuthorizing(false);}
    else {setRequestedChannel(value);setAuthorizing(false);}
  }
  useEffect(()=>{
    if(requestedChannel===null)return;
    const state=connection?.channels?.[requestedEndpoint];
    if(!hasAccess(requestedEndpoint)){
      if(authorizing&&state?.authorized&&!state.inventoryPending&&state.status==='connected'){setAuthorizing(false);notice.error(`Webflow did not authorize ${item.name}. Try again and include this project.`);}
      return;
    }
    setChannel(requestedChannel);setRequestedChannel(null);setAuthorizing(false);
    notice.success(`${requestedEndpoint==='beta'?'β Beta':'Stable'} authorized. Save changes to use it for this project.`);
  },[requestedChannel,requestedEndpoint,connection?.channels?.[requestedEndpoint]?.authorized,connection?.channels?.[requestedEndpoint]?.inventoryPending,JSON.stringify(connection?.channels?.[requestedEndpoint]?.siteIds)]);
  useEffect(()=>{
    if(!authorizing)return;
    let active=true,running=false;
    const check=async()=>{if(running||!active)return;running=true;try{await refresh();}catch{}finally{running=false;}};
    const timer=setInterval(check,2000);window.addEventListener('focus',check);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',check);};
  },[authorizing]);
  async function authorizeRequested() {
    try {await connect(item.connectionId,requestedEndpoint);setAuthorizing(true);notice.info('Complete authorization in your browser. Your project settings will stay open.');}
    catch(e){setAuthorizing(false);notice.error(e.message);}
  }

  const [useDefault,setUseDefault] = useState(false);
  const testUnavailable = defaults ? null : connectionTestUnavailable(item, connection, selectedChannel);
  const [editingName,setEditingName] = useState(false);
  const [grants, setGrants] = useState(defaults ? data.settings.defaultPermissions : item.permissions || {});
  const [query, setQuery] = useState('');
  const keys = data.permissionGroups.flatMap(g => g.modes.map(m => `${g.area}:${m}`));
  const groups = data.permissionGroups.filter(g => {
    const options = specialPermissions[g.area];
    if (defaults && options?.optIn) return false;
    return [g.title, options?.beta ? 'Beta' : '', ...Object.values(options?.labels || {})].join(' ').toLowerCase().includes(query.toLowerCase());
  });
  const preset = type => setGrants(presetGrants(keys, type));
  async function submit(e) {
    e.preventDefault();
    if(requestedChannel!==null){notice.error('Complete or cancel authorization before saving.');return;}
    if(!defaults&&channel!==(item.channel||'inherit')&&!hasAccess(selectedChannel)){selectChannel(channel);return;}
    try {
      await perform(defaults ? '/api/settings/default-permissions' : `/api/projects/${item.id}/edit`, defaults ? { permissions:grants } : { permissions:grants, channel, ...(useDefault ? {useDefaultName:true} : name !== item.name ? {name} : {}) });
      notice.success(defaults ? 'Default permissions saved.' : 'Project settings saved.');
      close();
    } catch(e) { notice.error(e.message); }
  }
  return <form className="dialog-form" onSubmit={submit}>
    {!defaults && <DialogHeader className="shrink-0 text-left">
      <DialogTitleRow>
        {editingName ? <><DialogTitle className="sr-only">{name || item.name}</DialogTitle><Input className="min-w-0 flex-1" aria-label="Project name" value={name} onClear={()=>{setName('');setUseDefault(false);}} onChange={e=>{setName(e.target.value);setUseDefault(false);}} maxLength={80} autoFocus onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(name.trim())setEditingName(false);}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setName(item.name);setUseDefault(false);setEditingName(false);}}} /><Button type="button" variant="ghost" size="icon-sm" title={`Use Webflow name (${item.sourceName || item.name})`} aria-label={`Use Webflow name (${item.sourceName || item.name})`} onClick={()=>{setName(item.sourceName || item.name);setUseDefault(true);}}><RotateCcw className="size-4" /></Button><Button type="button" variant="ghost" size="icon-sm" title="Done editing name" aria-label="Done editing name" disabled={!name.trim()} onClick={()=>setEditingName(false)}><Check className="size-4" /></Button></> : <><DialogTitle className="min-w-0 truncate" title={name}><AnimatedText>{name}</AnimatedText></DialogTitle><Button type="button" variant="ghost" size="icon-sm" title="Rename project" aria-label="Rename project" onClick={()=>setEditingName(true)}><Pencil className="size-4" /></Button></>}
      </DialogTitleRow>
      <DialogDescription className="sr-only">Edit the project name and permissions.</DialogDescription>
    </DialogHeader>}
    {!defaults&&<div className="flex flex-wrap items-center gap-3"><Label htmlFor="project-mcp-version">MCP version</Label><ActionMenu trigger={<Button id="project-mcp-version" type="button" variant="outline" size="sm" disabled={busy}><AnimatedText>{channel==='inherit'?defaultChannelLabel:channel==='beta'?'β Beta':'Stable'}</AnimatedText><ChevronDown className="size-3.5" /></Button>} items={[['inherit',defaultChannelLabel],['stable','Stable'],['beta','β Beta']].map(([value,label])=>({id:value,label:label+(!hasAccess(value==='inherit'?(connection?.channel||'stable'):value)?' — Authorize':''),checked:channel===value,onSelect:()=>selectChannel(value)}))} /></div>}
    <AnimatedReveal show={!defaults&&requestedChannel!==null}><div role="status" className="rounded-md border bg-background p-3 space-y-2"><p className="text-sm font-medium"><AnimatedText>{authorizing?'Waiting for authorization…':`Authorize ${requestedEndpoint==='beta'?'β Beta':'Stable'} for ${item.name}`}</AnimatedText></p><p className="text-xs text-muted-foreground"><AnimatedText>{authorizing?'Complete the Webflow prompt in your browser, then return here. Your edits are kept.':'Select this project in Webflow’s authorization screen. Include any other projects that should keep access through this connection. Your current version stays unchanged until you save.'}</AnimatedText></p><div className="flex gap-2"><Button type="button" size="sm" disabled={busy||!connection} onClick={authorizeRequested}><AnimatedText>{authorizing?'Open authorization again':`Authorize ${requestedEndpoint==='beta'?'β Beta':'Stable'}`}</AnimatedText></Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>{setRequestedChannel(null);setAuthorizing(false);}}>Cancel</Button></div></div></AnimatedReveal>

    <div className="flex min-h-0 flex-col gap-3">
        <div className="flex shrink-0 items-center gap-2"><Input search className="min-w-0 flex-1" aria-label="Search permissions" placeholder="Search permissions…" value={query} onClear={()=>setQuery('')} onChange={e=>setQuery(e.target.value)} /><ActionMenu trigger={<Button type="button" variant="outline" disabled={busy}>Presets<ChevronDown className="size-4" /></Button>} items={[['all','All standard permissions','CheckCheck'],['no-publishing','No publishing','CloudOff'],['read-write','Read & write','Pencil'],['read','Read only','Eye'],['none','No permissions','Ban']].map(([key,label,icon])=>({id:key,label,icon,onSelect:()=>preset(key)}))} /></div>
        <div className="permission-frame"><Table containerClassName="permission-container" className="permission-table text-xs" aria-label="Permission areas"><TableHeader><TableRow><TableHead className="p-3 text-left">Area</TableHead>{MODES.map(m=><TableHead key={m} className="p-2 text-center capitalize">{m}</TableHead>)}</TableRow></TableHeader><TableBody className="permission-scroll">
          {groups.map(g=>specialPermissions[g.area] ? <TableRow key={g.area}><TableCell colSpan={5} className="p-3 whitespace-normal">
            <fieldset className="w-full min-w-0 space-y-2"><legend className="font-medium">{g.title}
              {specialPermissions[g.area].optIn && <Badge variant="outline" className="ml-2">{specialPermissions[g.area].beta ? 'β Beta · Opt in' : 'Opt in'}</Badge>}
            </legend>
              {Object.entries(specialPermissions[g.area].labels).map(([mode,label])=><label key={mode} className="flex items-center justify-between gap-3">{label}<Switch aria-label={label} checked={!!grants[g.area+':'+mode]} disabled={busy} onCheckedChange={value=>setGrants({...grants,[g.area+':'+mode]:value})} /></label>)}
              <p className="text-muted-foreground">{specialPermissions[g.area].hint}</p>
            </fieldset></TableCell></TableRow> : <TableRow key={g.area}><TableHead className="p-3 text-left font-medium">{g.title}</TableHead>{MODES.map(m=><TableCell key={m} className="p-2 text-center">{g.modes.includes(m)?<Switch aria-label={`${g.title}: ${m}`} checked={!!grants[`${g.area}:${m}`]} disabled={busy} onCheckedChange={value=>setGrants({...grants,[`${g.area}:${m}`]:value})} />:<span className="text-muted-foreground">—</span>}</TableCell>)}</TableRow>)}
          {!groups.length&&<TableRow><TableCell colSpan={5} className="p-5 text-center text-muted-foreground">No matching permission areas.</TableCell></TableRow>}
        </TableBody></Table></div>
        {defaults&&<p className="shrink-0 text-xs text-muted-foreground">Applies to new projects and disabled projects still using defaults. New projects always start disabled.</p>}
    </div>
    <DialogFooter className="shrink-0">{!defaults && <Button type="button" variant="outline" size="icon" aria-label={testing?'Testing connection…':testResult==='success'?'Connection test succeeded':testResult==='error'?'Connection test failed — retry':'Test connection'} aria-busy={testing} title={testing?'Testing connection…':testUnavailable || 'Test connection using saved permissions'} disabled={busy || testing || !!testUnavailable} onClick={async()=>{if(testing)return;setTestResult(null);setTesting(true);try{await perform('/api/read-project',{projectId:item.id});setTestResult('success');notice.success(`${item.name}: read succeeded.`);}catch(e){setTestResult('error');notice.error(e.message);}finally{setTesting(false);}}}><AnimatedSwap icon value={testing?'testing':testResult} className="size-4">{testing?<LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />:testResult==='success'?<Check className="size-4" />:testResult==='error'?<TriangleAlert className="size-4" />:<TestTubeDiagonal className="size-4" />}</AnimatedSwap></Button>}<Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button disabled={busy || requestedChannel!==null || !defaults && !name.trim()}><AnimatedText>{busy?'Saving…':'Save changes'}</AnimatedText></Button></DialogFooter>
  </form>;
}
function workspaceLabels(sites = []) {
  const groups = new Map();
  for (const site of sites) {
    const id = site.workspaceId;
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, {id, name: '', siteName: ''});
    const group = groups.get(id);
    const name = site.workspaceName?.trim();
    if (name && name !== id && !group.name) group.name = name;
    if (!group.siteName) group.siteName = site.name?.trim() || site.shortName?.trim() || '';
  }
  return Array.from(groups.values(), ({id, name, siteName}, index) => ({
    id,
    name: name || (siteName ? 'Includes ' + siteName : 'Workspace ' + (index + 1)),
  }));
}
function ConnectionPermissionRow({id, label, requiresBeta = false, ...switchProps}) {
  const hintId = requiresBeta ? id + '-beta-hint' : undefined;
  return <div className="flex items-center justify-between gap-3">
    <Label htmlFor={id}>{label}</Label>
    <span className="inline-flex shrink-0 items-center gap-2">
      {requiresBeta && <Tooltip disableHoverableContent>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="beta-badge cursor-help">
            <span aria-hidden="true" className="leading-none">β</span>
            <span id={hintId} className="sr-only">Requires Beta</span>
          </Badge>
        </TooltipTrigger>
        <TooltipContent style={{pointerEvents:'none'}} side="top" collisionPadding={{top:72,right:12,bottom:12,left:12}}>Requires Beta</TooltipContent>
      </Tooltip>}
      <Switch id={id} aria-label={label} aria-describedby={hintId} {...switchProps} />
    </span>
  </div>;
}
function ConnectionPermissionForm({connection,busy,perform,close}) {
  const workspaces = workspaceLabels(connection.sites);
  const multipleWorkspaces = workspaces.length > 1;
  const [connectionEdits, setConnectionEdits] = useState({});
  const [workspaceEdits, setWorkspaceEdits] = useState({});
  async function submit(event) {
    event.preventDefault();
    try {
      if (Object.keys(connectionEdits).length || Object.keys(workspaceEdits).length) {
        await perform(`/api/connections/${connection.id}/edit`, {permissionEdits:{connection:connectionEdits,workspaces:workspaceEdits}});
      }
      notice.success('Permissions saved.');
      close();
    } catch (error) { notice.error(error.message); }
  }
  return <form className="dialog-form" onSubmit={submit}>
    <div className="dialog-scroll space-y-4">
      <fieldset className="min-w-0 rounded-md border p-3"><legend className="px-1 text-sm font-medium">Discovery and app creation</legend>
        <p className="text-xs text-muted-foreground">Creating a standalone app can deploy code to a new site and set its folder and access.</p>
        <div className="space-y-3 pt-3">{[
          ['workspace_discovery:read','List accessible workspaces'],
          ['standalone_apps:write','Create and deploy standalone apps and set their access'],
        ].map(([key,label]) => <ConnectionPermissionRow key={key} id={key} label={label}
          disabled={busy} checked={connectionEdits[key] ?? connection.connectionPermissions?.[key] ?? false}
          onCheckedChange={value => setConnectionEdits(current => ({...current,[key]:value}))} />)}</div>
      </fieldset>
      <fieldset className="min-w-0 rounded-md border p-3"><legend className="px-1 text-sm font-medium">Workspace actions</legend>
        <p className="text-xs text-muted-foreground">{workspaces.length
          ? 'These actions can affect the whole workspace, including sites that are disabled in this router.'
          : 'Webflow hasn’t identified a workspace for this connection.'}</p>
        {workspaces.map(workspace => <div key={workspace.id} role={multipleWorkspaces ? 'group' : undefined} aria-label={multipleWorkspaces ? workspace.name : undefined} className="space-y-3 py-3 last:pb-0 [&+div]:border-t">
          {multipleWorkspaces && <p className="text-sm font-medium break-words">{workspace.name}</p>}
          {[
            ['workspace_members:read','Read members, invitations and site roles'],
            ['workspace_members:write','Invite members and change workspace roles'],
            ['workspace_members:delete','Remove members and cancel invitations, individually or in bulk'],
            ['workspace_aeo:read','Read workspace AEO brands, topics and prompts',true],
            ['workspace_aeo:write','Create workspace AEO topics and tracked prompts',true],
            ['workspace_aeo:move','Move tracked prompts between topics',true],
            ['workspace_aeo:archive','Archive a topic and all its prompts',true],
          ].map(([key,label,requiresBeta]) => <ConnectionPermissionRow key={key} id={`workspace-${workspace.id}-${key}`} label={label} requiresBeta={requiresBeta}
            disabled={busy} checked={workspaceEdits[workspace.id]?.[key] ?? connection.workspacePermissions?.[workspace.id]?.[key] ?? false}
            onCheckedChange={value => setWorkspaceEdits(current => ({...current, [workspace.id]: {...current[workspace.id], [key]: value}}))} />)}
          <p className="text-xs text-muted-foreground">Archiving asks for confirmation and stops all prompts in that topic. Webflow cannot undo it through MCP.</p>
        </div>)}
      </fieldset>
    </div>
    {!!workspaces.length && <p className="text-xs text-muted-foreground">Invitations and role changes can use paid seats. Removing a member ends their access across the workspace.</p>}
    <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button disabled={busy}>Save changes</Button></DialogFooter>
  </form>;
}
function AccessModeForm({connection,busy,perform,close}) {
  const [mode,setMode]=useState(connection.accessMode || 'managed');
  return <form className="dialog-form" onSubmit={async event=>{event.preventDefault();try{await perform(`/api/connections/${connection.id}/edit`,{accessMode:mode});notice.success(`${connection.name}: ${mode==='direct'?'Direct Webflow':'Managed'} access saved.`);close();}catch(error){notice.error(error.message);}}}>
    <div className="dialog-scroll space-y-4">
    <fieldset className="space-y-3" disabled={busy}><legend className="sr-only">Connection access mode</legend>
      {[['managed','Managed access','Recommended default. Router project switches, permissions and ownership checks apply.',ShieldCheck],['direct','Direct Webflow','Use live Webflow tools, including new tools not yet reviewed by the router.',Unplug]].map(([value,title,detail,Icon])=><label key={value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${mode===value?'border-foreground':''}`}><input type="radio" name="accessMode" value={value} checked={mode===value} onChange={()=>setMode(value)} className="mt-1 accent-router-accent" /><Icon className="mt-0.5 size-4 shrink-0" /><span><span className="block text-sm font-medium">{title}</span><span className="mt-1 block text-xs text-muted-foreground">{detail}</span></span></label>)}
    </fieldset>
    {mode==='direct'&&<div role="note" className="space-y-2 rounded-lg border p-3 text-sm"><p className="font-medium">Project permissions don’t apply in Direct mode.</p><p>Managed project switches and connection permissions are inactive. AI tools can access everything allowed by the selected Webflow authorization, including other projects or workspaces.</p><p className="text-xs text-muted-foreground">Stable and Beta remain separate. Turning off the connection blocks access. Saved settings return when you switch back to Managed.</p></div>}
    </div>
    <DialogFooter className="shrink-0"><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button disabled={busy}>{mode==='direct'&&connection.accessMode!=='direct'?'Enable Direct Webflow':'Save changes'}</Button></DialogFooter>
  </form>;
}

function ConnectionOrderForm({connections,busy,perform,close}) {
  const [items,setItems]=useState(connections);
  const [dragging,setDragging]=useState(null);
  const drag=useRef(null),list=useRef(null);
  const move=(from,to)=>setItems(current=>{const next=[...current];next.splice(to,0,next.splice(from,1)[0]);return next;});
  function start(e,id) {
    if(busy||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id,pointer:e.pointerId,original:items};setDragging(id);
  }
  function update(e) {
    if(!drag.current||e.pointerId!==drag.current.pointer)return;
    const rows=[...list.current.querySelectorAll('[data-connection-id]')];
    const from=rows.findIndex(row=>row.dataset.connectionId===drag.current.id);
    const to=rows.findIndex((row,index)=>{const r=row.getBoundingClientRect();return index!==from&&e.clientY>=r.top&&e.clientY<=r.bottom&&(index>from?e.clientY>r.top+r.height/2:e.clientY<r.top+r.height/2);});
    if(from>=0&&to>=0)move(from,to);
  }
  function finish(e,cancel=false) {
    if(!drag.current)return;
    if(cancel)setItems(drag.current.original);
    drag.current=null;setDragging(null);
    if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  }
  return <form className="dialog-form" onSubmit={async e=>{e.preventDefault();try{await perform('/api/settings/connection-order',{ids:items.map(c=>c.id)});notice.success('Connection order saved.');close();}catch(e){notice.error(e.message);}}}>
    <div ref={list} className="dialog-scroll space-y-2">{items.map((c,index)=><div key={c.id} data-connection-id={c.id} className={`flex items-center gap-2 rounded-md border p-2 ${dragging===c.id?'border-ring bg-accent shadow-sm':'bg-background'}`}><Button type="button" variant="ghost" size="icon-xs" disabled={busy} className="touch-none select-none cursor-grab active:cursor-grabbing text-muted-foreground" aria-label={`Drag ${c.name} to reorder`} title="Drag to reorder" onPointerDown={e=>start(e,c.id)} onPointerMove={update} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e)} onKeyDown={e=>{if(e.key==='ArrowUp'&&index>0){e.preventDefault();move(index,index-1);}if(e.key==='ArrowDown'&&index<items.length-1){e.preventDefault();move(index,index+1);}}}><GripVertical className="size-4 pointer-events-none" /></Button><span className="min-w-0 flex-1 truncate text-sm">{c.name}</span><Button type="button" variant="ghost" size="icon-xs" disabled={busy||index===0} aria-label={`Move ${c.name} up`} onClick={()=>move(index,index-1)}><ArrowUp className="size-4" /></Button><Button type="button" variant="ghost" size="icon-xs" disabled={busy||index===items.length-1} aria-label={`Move ${c.name} down`} onClick={()=>move(index,index+1)}><ArrowDown className="size-4" /></Button></div>)}</div>
    <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button disabled={busy||!!dragging}>Save order</Button></DialogFooter>
  </form>;
}
function hasGrantMismatch(connection) {
  const comparison = connection?.grantComparison;
  return Boolean(comparison?.missingProjects.length || comparison?.missingWorkspaceIds?.length);
}

function GrantComparison({connection,onReconnect,busy}) {
  const comparison=connection?.grantComparison;
  if(!hasGrantMismatch(connection))return null;
  const {missingProjects,missingWorkspaceIds}=comparison;
  return <div className="space-y-2 text-xs"><p className="font-medium text-sm">Stable and β Beta have access to different projects.</p>
    {!!missingProjects.length&&<><p>{missingProjects.length} {missingProjects.length===1?'project available':'projects available'} on Stable {missingProjects.length===1?'is':'are'} not available on β Beta.</p><div className="max-h-24 overflow-auto text-muted-foreground">{missingProjects.map(p=><div key={p.id}>{p.name}</div>)}</div></>}
    {missingWorkspaceIds===null&&<p className="text-muted-foreground">Workspace coverage could not be verified.</p>}
    {!!missingWorkspaceIds?.length&&<p>{missingWorkspaceIds.length} {missingWorkspaceIds.length===1?'workspace represented':'workspaces represented'} on Stable {missingWorkspaceIds.length===1?'has':'have'} no projects in β Beta.</p>}
    <p className="text-muted-foreground">That’s fine if intentional. To use those projects with β Beta, reconnect β Beta and include them.</p><Button type="button" size="sm" variant="outline" disabled={busy||!connection} onClick={onReconnect}>Reconnect β Beta</Button>
  </div>;
}
function NameForm({ model, busy, perform, close }) {
  const item = model.item;
  const [name,setName] = useState(model.suggestedName || item.name);
  const [useDefault,setUseDefault] = useState(false);
  async function submit(e) {
    e.preventDefault();
    try { await perform(`/api/${model.kind}/${item.id}/edit`, useDefault ? {useDefaultName:true} : {name}); if (!model.initialNaming) notice.success('Display name saved.'); close(true); }
    catch(e) { notice.error(e.message); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <div className="space-y-2"><Label htmlFor="item-name" className="text-sm font-medium">Display name</Label><Input id="item-name" value={name} onClear={()=>{setName('');setUseDefault(false);}} onChange={e => {setName(e.target.value);setUseDefault(false);}} maxLength={80} required /></div>
    {item.sourceName ? <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Webflow name: {item.sourceName}</p><Button type="button" variant="ghost" size="sm" onClick={()=>{setName(item.sourceName);setUseDefault(true);}}>Use default name</Button></div> : <p className="text-xs text-muted-foreground">Webflow hasn’t provided a workspace name. This is a local label.</p>}

    <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={close}><AnimatedText>{model.initialNaming?'Keep current name':'Cancel'}</AnimatedText></Button><Button disabled={busy||!name.trim()}>Save changes</Button></DialogFooter>
  </form>;
}
function dialogKey(view) {
  return [view.type, view.item?.id, view.connectionId, view.projectId].join('/');
}

function showDialog(views, next) {
  const key = dialogKey(next);
  const existing = views.find(view => dialogKey(view) === key);
  return [...views.filter(view => view !== existing), existing || next];
}

function App() {
  useAnimatedScrollbars();
  const apps = useClientConnections();
  const {notice:updateNotice, check:checkForUpdates, report, dismiss:dismissUpdate} = useUpdateBanner();
  const {theme,setTheme}=useTheme();
  const [toolbarDragging,setToolbarDragging]=useState(false);
  const revealConnection = useRef(null);
  const toolbarPointer=useRef(null);
  function beginToolbarDrag(e) {
    if (!e.currentTarget.contains(e.target) || !window.routerDesktop?.integratedTitleBar || e.button!==0 || e.target.closest('button,a,input') || !document.querySelector('[data-slot="dropdown-menu-content"]')) return;
    toolbarPointer.current=e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setToolbarDragging(true);
    window.routerDesktop.toolbarDrag('start');
  }
  function endToolbarDrag() {
    if(toolbarPointer.current===null)return;
    toolbarPointer.current=null;setToolbarDragging(false);window.routerDesktop.toolbarDrag('end');
  }

  const [data,setData] = useState(null), [busy,setBusy] = useState(false), [bootFailed,setBootFailed] = useState(false);
  const [startup,setStartup]=useState(null);
  useEffect(()=>{const refresh=()=>window.routerDesktop?.startupSettings?.().then(setStartup).catch(()=>setStartup(null));refresh();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  const [menuBar,setMenuBar]=useState('projects');
  useEffect(()=>{const refresh=()=>window.routerDesktop?.menuBarMode?.().then(setMenuBar).catch(()=>{});refresh();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  const activityTrigger = useRef(null);
  const [pinnedOnly,setPinnedOnly]=useState(false);
  const [dialogs, setDialogs] = useState([]);
  const [query,setQuery] = useState(''), [expanded,setExpanded] = useState({});
  const modal = dialogs.at(-1) || null;
  const modalRef = useRef(null);
  modalRef.current = modal;
  // Retain the final panel until its closing animation finishes.
  const [lastModal, setLastModal] = useState(null);
  if (modal && modal !== lastModal) setLastModal(modal);
  const mainRef = useRef(null);
  const dialogOpener = useRef(null);

  function setModal(next, trigger = document.activeElement) {
    if (next && !modalRef.current) dialogOpener.current = trigger;
    setDialogs(stack => {
      const previous = stack.slice(0, -1);
      return next ? showDialog(previous, next) : previous;
    });
  }
  function openToolbarDialog(type) {
    const current = modalRef.current;
    if (current?.type === type && !current.projectId && !current.connectionId) return;
    if (!modalRef.current) dialogOpener.current = type === 'activity' ? activityTrigger.current : document.querySelector('.app-settings-menu');
    setDialogs(stack => showDialog(stack, {type}));
  }
  function openIssues(scope = {}, trigger = document.activeElement) {
    setModal({type:'issues', ...scope}, trigger);
  }
  const [focusPopover,setFocusPopover] = useState(false);
  useEffect(()=>window.routerDesktop?.onPopoverOpen?.(()=>setFocusPopover(true)),[]);
  useEffect(()=>{if(!focusPopover||!data)return;const frame=requestAnimationFrame(()=>{if(!modal)document.querySelector('.router-main:not([hidden])')?.focus({preventScroll:true});setFocusPopover(false);});return()=>cancelAnimationFrame(frame);},[focusPopover,data,modal]);
  const csrf = useRef('');
  async function load() { const response=await fetch('/api/state'); if(!response.ok)throw new Error('Router unavailable');const result=await response.json();csrf.current=result.csrf;setData(result); }
  useEffect(()=>{
    const refresh=()=>{if(!modalRef.current||['channel','permissions','issues','activity'].includes(modalRef.current.type))load().catch(()=>{});};
    window.addEventListener('focus',refresh);
    return()=>window.removeEventListener('focus',refresh);
  },[]);
  useEffect(() => {load().catch(() => {setBootFailed(true);notice.error('Cannot connect to the router. Reopen the app.');});const timer=setInterval(() => {if(!document.hidden&&(!modalRef.current||['channel','permissions','issues','activity'].includes(modalRef.current.type)))load().catch(()=>{});},15000);return()=>clearInterval(timer);},[]);
  async function perform(path,body={}) {setBusy(true);try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Router-CSRF':csrf.current},body:JSON.stringify(body)});const result=await r.json();if(!r.ok)throw new Error(result.error);await load();return result;}finally{setBusy(false);}}
  async function action(work,success) {setBusy(true);try{await work();if(success)notice.success(success);}catch(e){notice.error(e.message);}finally{setBusy(false);}}
  useEffect(() => {
    if (modal || !revealConnection.current) return;
    const row = mainRef.current?.querySelector(`[data-connection-header="${CSS.escape(revealConnection.current)}"]`);
    if (row) {
      row.scrollIntoView({block:'nearest'});
      revealConnection.current = null;
    }
  }, [data, modal]);
  useEffect(()=>{
    if(modal || busy)return;
    const connection=data?.connections.find(c=>c.needsName);
    if(connection)setModal({type:'rename',kind:'connections',item:connection,initialNaming:true,suggestedName:connection.sites.length===1?connection.sites[0].name?.slice(0,80):connection.name});
  },[data,modal,busy]);
  async function closeModal(saved = false) {
    if(busy)return;
    if(modal?.initialNaming && saved !== true){try{await perform(`/api/connections/${modal.item.id}/edit`,{dismissNaming:true});}catch(e){notice.error(e.message);return;}}
    if (modal?.initialNaming) revealConnection.current = modal.item.id;
    setModal(null);
  }
  async function connect(id,channel) {const r=await perform(`/api/connections/${id}/authorize`,channel?{channel}:{});if(window.routerDesktop)await window.routerDesktop.openOAuth(r.url);else location.assign(r.url);}
  useEffect(() => window.routerDesktop?.onShowAbout(() => { if (!busy) openToolbarDialog('about'); }), [busy]);
  if(!data)return <><NotificationStrip /><div className="p-8 text-sm text-muted-foreground">{bootFailed ? <Button variant="outline" onClick={()=>{setBootFailed(false);load().catch(()=>{setBootFailed(true);notice.error('Cannot connect to the router. Reopen the app.');});}}>Retry connection</Button> : 'Opening connections…'}</div></>;
  const permissionKeys=data.permissionGroups.flatMap(g=>g.modes.map(m=>`${g.area}:${m}`));
  const readiness=data.accessStatus || {projects:0,enabledProjects:0,issues:[],readyProjectIds:[]};
  function resolveIssue(issue) {
    const connection=data.connections.find(c=>c.id===issue.connectionId);
    if(issue.action==='permissions') { setModal({type:'permissions',item:data.projects.find(p=>p.id===issue.projectId)}); return; }
    action(()=>issue.action==='authorize'?connect(connection.id,issue.channel):perform(`/api/connections/${connection.id}/check`,{channel:issue.channel}),issue.action==='authorize'?'Complete authorization in your browser and include the affected project.':undefined);
  }
  const search=query.trim().toLowerCase();
  const grouped=data.connections.map(c => ({...c,projects:data.projects.filter(p => p.connectionId===c.id).sort((a,b)=>Number(!!b.favourite)-Number(!!a.favourite)||(!a.favourite ? Number(b.enabled)-Number(a.enabled) : 0)||a.name.localeCompare(b.name))})).map(c=>({...c,visible:c.projects.filter(p=>(!pinnedOnly||p.favourite)&&(!search||`${p.name} ${p.sourceName} ${p.shortName} ${c.name}`.toLowerCase().includes(search)))})).filter(c=>pinnedOnly?c.visible.length:!search||c.visible.length||c.name.toLowerCase().includes(search));
  const settingsItems = [
    ...(readiness.issues.length?[{id:'access-issues',label:'Review access issues',icon:'TriangleAlert',onSelect:()=>openToolbarDialog('issues')},{separator:true}]:[]),
    // Three groups by what an item affects: AI access, this app, then help. An ellipsis marks commands that open a dialog for input.
    {id:'defaults',label:'Default permissions…',icon:'ShieldCheck',onSelect:()=>openToolbarDialog('defaults')},
    {label:'Default MCP version',icon:'Server',children:['stable','beta'].map(channel=>({id:`channel-${channel}`,label:channel==='beta'?'β Beta':'Stable',checked:(data.settings.defaultChannel||'stable')===channel,onSelect:()=>action(()=>perform('/api/settings/default-channel',{channel}),'Default MCP version updated.')}))},
    {id:'read-code',label:'Read-only code mode',icon:'Code2',checked:data.settings.readCodeEnabled!==false,onSelect:()=>action(()=>perform('/api/settings/read-code',{enabled:data.settings.readCodeEnabled===false}),'Read-only code mode setting saved.')},
    {id:'disabled-project-discovery',label:'Let AI discover disabled project names',icon:'Eye',checked:data.settings.discoverDisabledProjects!==false,onSelect:()=>action(()=>perform('/api/settings/disabled-project-discovery',{enabled:data.settings.discoverDisabledProjects===false}),'Project discovery setting saved.')},
    {separator:true},
    {label:'Appearance',icon:'SunMoon',children:['system','light','dark'].map(value=>({id:`theme-${value}`,label:value[0].toUpperCase()+value.slice(1),checked:theme===value,onSelect:()=>setTheme(value)}))},
    ...(window.routerDesktop?.titleBarPlatform==='darwin'?[{label:'Menu bar',icon:'PanelTop',children:[['off','Off'],['icon','Icon only'],['connections','Connections'],['projects','Projects'],['both','Connections and projects']].map(([value,label])=>({id:`menu-${value}`,label,checked:menuBar===value,onSelect:()=>action(async()=>setMenuBar(await window.routerDesktop.setMenuBarMode(value)))}))}]:[]),
    ...(startup?.supported?[{id:'launch-at-startup',label:'Launch at startup',icon:'Power',checked:startup.enabled,onSelect:()=>action(async()=>{
      const enabled=!startup.enabled;
      const next=await window.routerDesktop.setStartupSettings(enabled);
      setStartup(next);
      if(next.requiresApproval)notice.info('Allow MCP Router in System Settings → General → Login Items.');
      else if(next.enabled!==enabled)notice.error('Could not change launch at startup. Check your system login item settings.');
    })}]:[]),
    {id:'order',label:'Reorder connections…',icon:'ArrowDownUp',onSelect:()=>openToolbarDialog('order')},
    {separator:true},
    {id:'diagnostics',label:'Diagnostics',icon:'Activity',onSelect:()=>openToolbarDialog('diagnostics')},
    ...(window.routerDesktop?[{id:'updates',icon:'RefreshCw',label:'Check for updates',onSelect:()=>checkForUpdates(true)}]:[]),
    {id:'feedback',icon:'MessageSquare',label:'Report a bug or suggest a feature',onSelect:openGitHubIssues},
    {id:'about',icon:'Info',label:'About MCP Router',onSelect:()=>openToolbarDialog('about')},

  ];
  function renderDialog(displayedModal) {
    const visibleIssues=readiness.issues.filter(issue=>(!displayedModal?.connectionId||issue.connectionId===displayedModal.connectionId)&&(!displayedModal?.projectId||issue.projectId===displayedModal.projectId));
    const issueProjects=data.projects.filter(p=>p.enabled&&data.connections.some(c=>c.id===p.connectionId&&c.enabled)&&(!displayedModal?.connectionId||p.connectionId===displayedModal.connectionId));
    const issueDescription=displayedModal?.projectId
      ? data.connections.find(c=>c.id===displayedModal.connectionId)?.name
      : issueProjects.length&&visibleIssues.some(i=>!i.pending)?`${issueProjects.filter(p=>readiness.readyProjectIds.includes(p.id)).length} of ${issueProjects.length} enabled projects ready`:data.connections.find(c=>c.id===displayedModal?.connectionId)?.name || 'Review access below.';
    const titles={accessMode:'Connection access mode',workspace:connectionPermissionTitle,issues:visibleIssues.length?(visibleIssues.some(i=>!i.pending)?'Access needs attention':'Checking access'):'Access restored',connect:'Connect your Webflow projects',about:'About MCP Router',rename:'Rename',permissions:'Project settings',defaults:'Default permissions',delete:'Delete from router',diagnostics:'Diagnostics',order:'Reorder connections',channel:'Reconnect Webflow'};
    const descriptions = {
      about: 'Application information and third-party licenses.',
      accessMode: `Choose how AI tools access ${displayedModal?.item?.name}.`,
      channel: 'Review Stable and β Beta access and reconnect either version.',
      connect: 'Choose access in Webflow, then limit AI access here.',
      defaults: 'Starting permissions for automatically discovered projects.',
      delete: `Remove ${displayedModal?.item?.name} from this router?`,
      diagnostics: 'Connection checks and recent activity.',
      issues: visibleIssues.length ? issueDescription : 'Your enabled projects are ready to use.',
      order: 'Drag connections or use the arrows to change their order.',
      rename: displayedModal?.initialNaming ? 'Webflow is connected. What would you like to call this connection?' : 'Change the local display name.',
      workspace: `Choose what AI tools can do through ${displayedModal?.item?.name || 'this connection'}. Each action also needs access from Webflow.`,
    };
    return <Dialog modal={false} open={!!modal} onOpenChange={open => { if (!open) void closeModal(); }}>
      <DialogContent workspaceOpen={!!modal} showCloseButton={false}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (modalRef.current) return;
          const trigger = dialogOpener.current;
          (trigger?.isConnected && trigger !== document.body ? trigger : mainRef.current)?.focus({preventScroll:true});
        }}
        onOpenAutoFocus={event => {
          if (['permissions','rename','issues','activity'].includes(displayedModal.type)) {
            event.preventDefault();
            event.target.focus({preventScroll:true});
          }
        }}
        className={`dialog-shell ${['permissions','defaults'].includes(displayedModal.type) ? 'permission-dialog sm:max-w-2xl' : displayedModal.type === 'activity' ? 'activity-dialog sm:max-w-2xl' : 'sm:max-w-lg'}`}>
    {displayedModal?.type==='activity'&&<ActivityDialogBody inventory={data} />}
    {displayedModal && !['permissions','activity'].includes(displayedModal.type) && <DialogHeader className="shrink-0 text-left">
      <DialogTitleRow><DialogTitle>{displayedModal.initialNaming ? 'Name your connection' : titles[displayedModal.type]}</DialogTitle></DialogTitleRow>
      <DialogDescription className={displayedModal.type === 'about' ? 'sr-only' : undefined}>{descriptions[displayedModal.type]}</DialogDescription>
    </DialogHeader>}
      {displayedModal?.type==='issues'&&<>
        <div className="dialog-scroll divide-y">{visibleIssues.map(issue=><div key={`${issue.connectionId}:${issue.projectId||'connection'}:${issue.channel}`} className="space-y-3 py-4 first:pt-0 last:pb-0">
          <div><p className="text-sm font-medium">{issue.name}</p>{!displayedModal.connectionId&&issue.projectId&&<p className="mt-1 text-xs text-muted-foreground">{issue.connectionName}</p>}<p className="mt-1 text-sm text-muted-foreground">{issue.reason}</p></div>
          {issue.action==='authorize'&&<p className="text-sm">{issue.projectId?'Include this project when choosing access in Webflow.':'Choose the projects you want to authorize in Webflow.'}</p>}
          {issue.action==='permissions'&&<p className="text-sm">Choose the permissions you want this project to have.</p>}
          {issue.action==='check'&&!issue.pending&&<p className="text-sm">Try checking again. If access still fails, reconnect {issue.channel==='beta'?'Beta':'Stable'}.</p>}
          {issue.pending&&<p className="text-sm">This usually takes a moment. If it stays here, retry the check.</p>}
          <IssueAction issue={issue} busy={busy} onResolve={resolveIssue} />
        </div>)}</div>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>closeModal()}>Done</Button></DialogFooter>
      </>}
      {displayedModal?.type==='connect'&&<>
        <p className="text-sm">Select the projects you want to manage and allow the requested permissions so MCP Router can support its full feature set. You’ll control what your AI tools can actually do using per-project permissions here.</p>
        <p className="text-sm font-medium">New projects start disabled. Review their permissions before enabling them.</p>
        <p className="text-xs text-muted-foreground">You can choose fewer projects or permissions. Features requiring access you haven’t granted won’t be available. Router restrictions apply only to actions passing through MCP Router.</p>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3"><Label htmlFor="connection-region">Webflow hosting</Label>
            <ActionMenu trigger={<Button id="connection-region" type="button" variant="outline" size="sm" disabled={busy||!!displayedModal.connectionId}><AnimatedText>{regionLabels[displayedModal.region||'us']}</AnimatedText><ChevronDown className="size-3.5" /></Button>}
              items={Object.entries(regionLabels).map(([value,label])=>({id:`region-${value}`,label,checked:(displayedModal.region||'us')===value,onSelect:()=>setModal({type:'connect',region:value})}))} /></div>
          <p className="text-xs text-muted-foreground">{displayedModal.region==='eu'
            ? 'Sign in with your eu.webflow.com account. Analyze, Optimize and AEO aren’t available for EU workspaces. You can’t change hosting after connecting.'
            : 'Choose EU only if you sign in to Webflow at eu.webflow.com.'}</p>
        </div>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setModal(null)}>Cancel</Button><Button disabled={busy} onClick={()=>action(async()=>{
          const region=displayedModal.region||'us';
          const id=displayedModal.connectionId || (await perform('/api/connections',{region})).id;
          revealConnection.current = id;
          setQuery(''); setPinnedOnly(false);
          setModal({type:'connect',connectionId:id,region});
          setExpanded(prev=>({...prev,[id]:true}));
          await connect(id);setModal(null);
        })}><AnimatedText>{busy?'Opening…':'Continue to Webflow'}</AnimatedText></Button></DialogFooter>
      </>}
      {displayedModal&&['permissions','defaults'].includes(displayedModal.type)&&<PermissionForm key={`${displayedModal.type}-${displayedModal.item?.id||''}`} model={displayedModal} data={data} busy={busy} perform={perform} connect={connect} refresh={load} close={()=>setModal(null)} />}
      {displayedModal?.type==='channel'&&<div className="dialog-scroll space-y-4">
        <p className="text-xs text-muted-foreground">Authorize the projects and permissions you want this connection to use, then limit AI access in each project’s settings. Narrower authorization is supported. When reconnecting, include any projects that should keep access.</p>
        {data.connections.find(c=>c.id===displayedModal.item.id)?.region==='eu'&&<p className="text-xs text-muted-foreground">This connection uses EU hosting. Sign in with your eu.webflow.com account.</p>}
        {['stable','beta'].map(channel=>{const c=data.connections.find(c=>c.id===displayedModal.item.id),state=c?.channels?.[channel];return <div key={channel} className="rounded-md border bg-background p-3 space-y-3"><div className="flex items-center justify-between gap-3"><div><Label>{channel==='beta'?'β Beta':'Stable'}</Label><p className="text-xs text-muted-foreground"><AnimatedText>{state?.authorized?(state.inventoryPending?'Checking project access…':`${state.siteIds?.length||0} ${state.siteIds?.length===1?'project':'projects'} authorized`):'Authorization required'}</AnimatedText></p></div><Button variant="outline" size="sm" disabled={busy||!c} onClick={()=>action(async()=>{await connect(c.id,channel);},'Complete authorization in your browser.')}><AnimatedText>{`${state?.authorized?'Reconnect':'Authorize'} ${channel==='beta'?'β Beta':'Stable'}`}</AnimatedText></Button></div></div>;})}
        <GrantComparison connection={data.connections.find(c=>c.id===displayedModal.item.id)} busy={busy} onReconnect={()=>action(async()=>{await connect(displayedModal.item.id,'beta');},'Complete β Beta authorization in your browser.')} />
        <p className="text-xs text-muted-foreground">The default is set in Settings. β Beta uses the existing permission catalog; new or changed tools are not automatically enabled. Router limits do not change access in Webflow or other integrations.</p>
      </div>}
    {displayedModal?.type==='workspace'&&<ConnectionPermissionForm key={displayedModal.item.id} connection={data.connections.find(c=>c.id===displayedModal.item.id)||displayedModal.item} busy={busy} perform={perform} close={()=>setModal(null)} />}
    {displayedModal?.type==='accessMode'&&<AccessModeForm key={displayedModal.item.id} connection={data.connections.find(c=>c.id===displayedModal.item.id)||displayedModal.item} busy={busy} perform={perform} close={()=>setModal(null)} />}
    {displayedModal?.type==='order'&&<ConnectionOrderForm connections={data.connections} busy={busy} perform={perform} close={()=>setModal(null)} />}
      {displayedModal?.type==='rename'&&<NameForm key={displayedModal.item.id} model={displayedModal} busy={busy} perform={perform} close={closeModal} />}
      {displayedModal?.type==='delete'&&<><p className="text-sm">Permanently remove this connection, its local OAuth credentials and project settings?</p><p className="text-xs text-muted-foreground">This cannot be undone. Webflow sites are not deleted. You can authorize a new connection later.</p><DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setModal(null)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={()=>action(async()=>{await perform(`/api/${displayedModal.kind}/${displayedModal.item.id}/delete`);setModal(null);},'Connection permanently deleted.')}>Delete connection</Button></DialogFooter></>}
      {displayedModal?.type==='about'&&<AboutPanel checkForUpdates={checkForUpdates} />}
      {displayedModal?.type==='diagnostics'&&<div className="dialog-scroll space-y-4"><div className="flex flex-wrap gap-2">{data.connections.filter(c=>c.enabled&&c.hasRefreshToken).map(c=><Button key={c.id} size="sm" variant="outline" disabled={busy} onClick={()=>action(()=>perform(`/api/connections/${c.id}/refresh`),`${c.name}: OAuth refreshed.`)}>Refresh OAuth · {c.name}</Button>)}</div><div className="space-y-1 text-xs text-muted-foreground">{data.audit.map((a,i)=><div key={i}>{new Date(a.at).toLocaleTimeString()} · {a.event}</div>)}</div></div>}

      </DialogContent>
    </Dialog>;
  }
  const filterActive=!!search||pinnedOnly;
  const notifications = <><UpdateBanner notice={updateNotice} report={report} dismiss={dismissUpdate} /><NotificationStrip /></>;
  const activityOpen = modal?.type === 'activity';
  const pulse = <ActivityPulse open={activityOpen} disabled={busy} triggerRef={activityTrigger}
    onClick={() => activityOpen ? closeModal() : openToolbarDialog('activity')} />;
  return <div className="router-shell">
    <header data-dragging={toolbarDragging} onPointerDown={beginToolbarDrag} onPointerMove={()=>{if(toolbarPointer.current!==null)window.routerDesktop.toolbarDrag('move');}} onPointerUp={endToolbarDrag} onPointerCancel={endToolbarDrag} onLostPointerCapture={endToolbarDrag} className={`app-header ${window.routerDesktop?.integratedTitleBar ? `app-header-integrated ${window.routerDesktop.titleBarPlatform === 'win32' ? 'app-header-windows' : 'app-header-mac'}` : ''}`}><div className="min-w-0"><div className="flex flex-wrap items-baseline gap-x-1 min-[480px]:gap-x-2"><h1 className="type-section">MCP Router</h1><span className="app-publisher inline-flex items-baseline gap-1 text-xs min-[480px]:text-sm"><span className="text-muted-foreground">by</span><PublisherLink className="font-semibold" /></span></div><p className="text-xs text-muted-foreground"><AnimatedText>{`${data.connections.length} ${data.connections.length===1?'connection':'connections'} · ${data.projects.length} ${data.projects.length===1?'project':'projects'}`}</AnimatedText></p></div><div className="app-header-actions">{pulse}<AppsMenu apps={apps} disabled={busy} /><SettingsMenu disabled={busy} items={settingsItems} />{window.routerDesktop?.openMainWindow&&<Button className="compact-window-only" variant="outline" size="icon" aria-label="Open main window" title="Open main window" disabled={busy} onClick={()=>window.routerDesktop.openMainWindow()}><Maximize2 className="size-4" /></Button>}</div></header>
    <div className="toolbar-notifications">{notifications}</div>
    <div className="router-workspace">
    <main inert={!!modal} ref={mainRef} tabIndex={-1} className="router-main">
    {window.routerDesktop && <AppSetupPrompt apps={apps} hasEnabledProject={readiness.enabledProjects > 0} />}
    <div className="router-toolbar flex flex-wrap items-center justify-between gap-2 py-4"><div className="flex min-w-0 flex-1 items-center gap-2"><div className="min-w-40 flex-1 max-w-xs"><Input search placeholder="Search projects…" aria-label="Search projects" value={query} onClear={()=>setQuery('')} onChange={e=>setQuery(e.target.value)} /></div><Button size="icon" aria-label="Show pinned projects" title="Show pinned projects" variant={pinnedOnly?'secondary':'outline'} aria-pressed={pinnedOnly} onClick={()=>setPinnedOnly(value=>!value)}><AnimatedSwap icon value={pinnedOnly} className="size-4"><Pin className={`size-4 ${pinnedOnly?'fill-current':''}`} /></AnimatedSwap></Button></div>
      <Button variant="outline" size="icon" disabled={busy} aria-label="Add connection" title="Add connection" onClick={()=>setModal({type:'connect'})}><Plus className="size-4" /></Button></div>
    <Accordion type="multiple" className="space-y-3" aria-label="Connections and projects" value={grouped.filter(c=>expanded[`${filterActive ? `filter:${search}:${pinnedOnly}:` : ''}${c.id}`]??filterActive).map(c=>c.id)} onValueChange={ids=>setExpanded(prev=>({...prev,...Object.fromEntries(grouped.map(c=>[`${filterActive ? `filter:${search}:${pinnedOnly}:` : ''}${c.id}`,ids.includes(c.id)]))}))}>
      {!grouped.length && <p className="rounded-lg border bg-background p-5 text-sm text-muted-foreground"><AnimatedText>{pinnedOnly?'No pinned projects match. Pin a project to add it here.':search?'No matching projects or connections.':'Add a connection to discover its projects.'}</AnimatedText></p>}
      <AnimatePresence initial={false}>{grouped.map(c=>{const expandKey=`${filterActive ? `filter:${search}:${pinnedOnly}:` : ''}${c.id}`;const open=expanded[expandKey]??filterActive;return <AnimatedConnection key={c.id} value={c.id} className="overflow-hidden rounded-lg border bg-background last:border-b">
        <div data-connection-header={c.id} className="connection-header flex flex-wrap items-center gap-2 p-3">
          <AccordionTrigger headerClassName="min-w-0 flex-1" className="items-center p-1 text-left hover:no-underline" aria-label={`${open?'Collapse':'Expand'} ${c.name}`} ><span className="min-w-0"><span className="block truncate text-sm font-semibold"><AnimatedText className="max-w-full truncate">{c.name}</AnimatedText></span><span className="mt-1 block text-xs text-muted-foreground"><AnimatedText>{connectionSummary(c)}</AnimatedText></span></span></AccordionTrigger>
          <div className="connection-controls flex shrink-0 items-center gap-0.5">
            <AccessIssueBadge issues={readiness.issues.filter(i=>i.connectionId===c.id)} name={c.name} onClick={event=>openIssues({connectionId:c.id},event.currentTarget)} />

            <ActionMenu trigger={<Button variant="ghost" size="icon" aria-label={`More options for ${c.name}`} title={`More options for ${c.name}`} disabled={busy}><Ellipsis className="size-4" /></Button>} items={[
              {id:'sync',label:'Re-sync projects',icon:'RefreshCw',disabled:!c.tokenFingerprint,onSelect:()=>action(()=>perform(`/api/connections/${c.id}/check`),`${c.name}: projects updated.`)},
              {id:'channel',label:'Reconnect Webflow',icon:'Unplug',onSelect:()=>setModal({type:'channel',item:c})},
              {id:'access-mode',label:'Access mode',icon:'Split',onSelect:()=>setModal({type:'accessMode',item:c})},
              {id:'workspace',label:connectionPermissionTitle,icon:'ShieldCheck',disabled:c.accessMode==='direct',onSelect:()=>setModal({type:'workspace',item:c})},
              {id:'rename',label:'Rename',icon:'Pencil',onSelect:()=>setModal({type:'rename',kind:'connections',item:c})},
              {separator:true},
              {id:'delete',label:'Delete',icon:'Trash2',variant:'destructive',onSelect:()=>setModal({type:'delete',kind:'connections',item:c})},
            ]} />
            <Switch className="ml-2" aria-label={`Enable ${c.name}`} checked={c.enabled} disabled={busy} onCheckedChange={enabled=>action(()=>perform(`/api/connections/${c.id}/toggle`,{enabled}))} />
          </div>
        </div>
        {hasGrantMismatch(c) && <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1 text-xs">
          Stable and β Beta access differ.
          <Button size="xs" variant="ghost" onClick={() => setModal({type:'channel',item:c})}>Review</Button>
        </div>}
        <AccordionContent className="pb-0">{c.accessMode==='direct'&&<p className="border-t px-4 py-3 text-xs text-muted-foreground"><span className="font-medium text-foreground">Direct Webflow: project permissions don’t apply.</span> Project switches and connection permissions are inactive. Access follows the selected Webflow authorization and may include other projects or workspaces.</p>}<AnimatedProjectList label={`${c.name} projects`} ids={c.visible.map(p=>p.id)}>
          {!c.visible.length&&<p className="p-5 text-sm text-muted-foreground"><AnimatedText>{c.tokenFingerprint?'Sync this connection to discover projects.':'Connect with OAuth to discover projects.'}</AnimatedText></p>}
          {c.visible.map(p=><div key={p.id} data-project-id={p.id} className="project-row flex items-center gap-2 pl-8 pr-3 py-2.5"><Button variant="ghost" size="icon-xs" className={`-ml-5 shrink-0 ${p.favourite?'text-foreground':'text-muted-foreground'}`} aria-pressed={!!p.favourite} aria-label={`${p.favourite?'Unpin':'Pin'} ${p.name}`} disabled={busy} onClick={()=>action(()=>perform(`/api/projects/${p.id}/edit`,{favourite:!p.favourite}))}><AnimatedSwap icon value={p.favourite} className="size-3.5"><Pin className={`size-3.5 ${p.favourite?'fill-current':''}`} /></AnimatedSwap></Button><div className="project-name mr-auto min-w-0"><div className="project-title flex min-w-0 items-center gap-1"><h3 className="truncate text-sm font-medium" title={p.name}><AnimatedText className="max-w-full truncate">{p.name}</AnimatedText></h3><ProjectLinks project={p} region={c.region} /></div></div><div className="project-controls flex shrink-0 items-center gap-0.5"><div className="project-badges flex items-center gap-2">{c.accessMode!=='direct'&&(p.channel&&p.channel!=='inherit'?p.channel:c.channel)==='beta'&&<BetaBadge project={p} connection={c} onClick={()=>setModal({type:'permissions',item:p})} />}{readiness.issues.some(i=>i.projectId===p.id)?<AccessIssueBadge issues={readiness.issues.filter(i=>i.projectId===p.id)} name={p.name} onClick={event=>openIssues({projectId:p.id,connectionId:c.id},event.currentTarget)} />:<AccessBadge project={p} connection={c} permissionKeys={permissionKeys} onClick={()=>setModal(c.accessMode==='direct'?{type:'accessMode',item:c}:{type:'permissions',item:p})} />}</div>
            <IconButton label={`Settings for ${p.name}`} icon={Settings2} disabled={busy||c.accessMode==='direct'} onClick={()=>setModal({type:'permissions',item:p})} />
            <Switch className="ml-2" aria-label={`Enable ${p.name}`} checked={p.enabled} disabled={busy||c.accessMode==='direct'||!c.enabled||(p.available===false&&!p.enabled)} onCheckedChange={enabled=>action(()=>perform(`/api/projects/${p.id}/edit`,{enabled}))} />
          </div></div>)}
        </AnimatedProjectList></AccordionContent>
      </AnimatedConnection>;})}</AnimatePresence>
    </Accordion>
    </main>
    {(dialogs.length ? dialogs : lastModal ? [lastModal] : []).map(view =>
      <React.Activity key={dialogKey(view)} mode={modal && modal !== view ? 'hidden' : 'visible'}>
        {renderDialog(view)}
      </React.Activity>)}
    </div></div>;
}
createRoot(document.getElementById('root')).render(<ThemeProvider><App /></ThemeProvider>);
