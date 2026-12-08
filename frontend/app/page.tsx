'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StatusPill } from '../components/StatusPill';


const nav = [
  ['dashboard','Overview','◫'],['agents','Agent Studio','✦'],['prompts','Prompt Studio','¶'],['workflows','Workflows','⑂'],
  ['documents','Knowledge','▤'],['tools','Tool Registry','⌘'],['executions','Executions','▷'],['approvals','Approvals','✓'],
  ['providers','Providers','◇'],['usage','Usage & Billing','◒'],['audit','Audit Trail','≡'],['keys','API Keys','⚿'],
  ['members','Team','◉'],['system','System Health','∿'],['admin','Administration','⊞']
] as const;
type Screen = typeof nav[number][0];
type Organization = { id:string;name:string;role:string };
type Row = Record<string,any>;
const resources = ['agents','prompts','workflows','documents','tools','providers'];
const descriptions: Record<Screen,string> = {
  dashboard:'Monitor activity, usage, and work awaiting review.',
  agents:'Configure agent instructions and test behavior with local runs.',
  prompts:'Manage prompt text and preserve the history of published revisions.',
  workflows:'Build bounded workflows with model, retrieval, tool, and approval steps.',
  documents:'Index source files and search passages within this organization.',
  tools:'Control which workflows can use each registered operation.',
  executions:'Inspect run status, inputs, outputs, and individual steps.',
  approvals:'Review execution checkpoints and decide whether runs may continue.',
  providers:'Configure the model gateway and its fallback behavior.',
  usage:'Review token estimates, set quotas, and manage simulated billing.',
  audit:'Review configuration changes and approval decisions.',
  keys:'Create scoped keys for reading execution data and revoke them when access ends.',
  members:'Assign roles to registered workspace users.',
  system:'Check local API and processing service readiness.',
  admin:'Inspect organization metadata across the local platform.'
};
async function api(path:string, token:string, init?:RequestInit) {
  const response = await fetch('/service'+path,{
    ...init,headers:{'content-type':'application/json',...(token ? {authorization:'Bearer '+token} : {}),...init?.headers}
  });
  if (response.status===204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? 'The service is unavailable');
  return data;
}
const timestamp = (value:unknown) => new Date(Number(value)).toLocaleString();
const client = new QueryClient({ defaultOptions:{queries:{ retry:false,staleTime:2000 }} });
export default function Page() {
  return <QueryClientProvider client={client}><Workspace/></QueryClientProvider>;
}
function Workspace() {
  const [token,setToken] = useState('');
  const [tenant,setTenant] = useState('');
  const [screen,setScreen] = useState<Screen>('dashboard');
  const [selection,setSelection] = useState<Row|null>(null);
  const [formOpen,setFormOpen] = useState(false);
  const [editing,setEditing] = useState<Row|null>(null);
  const [search,setSearch] = useState('');
  const [offset,setOffset] = useState(0);
  const [feedback,setFeedback] = useState('');
  const [theme,setTheme] = useState('dark');
  const [busy,setBusy] = useState(false);
  const [newKey,setNewKey] = useState('');
  const queryClient = useQueryClient();
  useEffect(() => { setToken(sessionStorage.getItem('agentsphere-token') ?? ''); },[]);
  function session(value:string) {
    if (value) sessionStorage.setItem('agentsphere-token',value);
    else sessionStorage.removeItem('agentsphere-token');
    setToken(value);
    setTenant('');
    switchScreen('dashboard');
    queryClient.clear();
  }
  const account = useQuery<{user:Row;organizations:Organization[]}>({
    queryKey:['account',token],queryFn:()=>api('/api/v1/me',token),enabled:!!token
  });
  const org = account.data?.organizations.find(item=>item.id===tenant) ?? account.data?.organizations[0];
  const base = '/api/v1/organizations/'+org?.id;
  const resource = resources.includes(screen);
  const path = screen==='system' ? '/readiness' : screen==='admin' ? '/api/v1/admin' : base+(resource ? '/resources/' : '/')+screen;
  const data = useQuery<Row | Row[]>({
    queryKey:['screen',org?.id,screen,offset,search],
    queryFn:()=>api(path+(screen==='system' ? '' : '?limit=15&offset='+offset+'&q='+encodeURIComponent(search)),token),
    enabled:!!org,refetchInterval:['dashboard','executions','approvals','system'].includes(screen)?2500:false
  });
  const details = useQuery<Row | Row[]>({
    queryKey:['detail',org?.id,screen,selection?.id],
    queryFn:()=>api(base+(screen==='executions'?'/executions/'+selection?.id:screen==='documents'?'/documents/'+selection?.id+'/chunks':'/versions/'+selection?.id),token),
    enabled:!!selection && ['executions','documents','prompts','tools'].includes(screen),
    refetchInterval:screen==='executions'?1500:false
  });
  const reviews = useQuery<Row[]>({
    queryKey:['reviews',org?.id,selection?.id],
    queryFn:()=>api(base+'/versions/'+selection?.id+'/reviews',token),
    enabled:!!selection&&['prompts','tools'].includes(screen)
  });
  function switchScreen(next:Screen) {
    setScreen(next);setSelection(null);setFormOpen(false);setEditing(null);setNewKey('');setOffset(0);setSearch('');setFeedback('');
  }
  async function perform(action:()=>Promise<unknown>,success:string) {
    setBusy(true);setFeedback('');
    try {
      await action();
      setFeedback(success);
      await queryClient.invalidateQueries();
      return true;
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Request failed');
      return false;
    } finally { setBusy(false); }
  }
  const post = (path:string,body:unknown,method='POST') => api(base+path,token,{method,body:JSON.stringify(body)});
  if (!token) return <Auth onSession={session}/>;
  if (!org) return <main className="auth"><div className="auth-card"><h1>AgentSphere</h1><p>{account.error?.message ?? (account.isPending?'Loading your workspace…':'No organization memberships are available.')}</p><button onClick={()=>session('')}>Back to sign in</button></div></main>;
  const title = nav.find(item=>item[0]===screen)?.[1];
  const rows = Array.isArray(data.data) ? data.data : [];
  const allowed = ['owner','builder'].includes(org.role);
  return <div className="shell" data-theme={theme}>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={event=>{event.preventDefault();switchScreen('dashboard')}}><span className="logo">✦</span>AgentSphere</a>
      <label className="org-label">Organization<select value={org.id} onChange={e=>{setTenant(e.target.value);switchScreen('dashboard')}}>{account.data?.organizations.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <nav aria-label="Workspace navigation">{nav.filter(item=>!['members','keys'].includes(item[0])||org.role==='owner').filter(item=>item[0]!=='audit'||['owner','auditor'].includes(org.role)).filter(item=>item[0]!=='admin'||account.data?.user.platform_admin===1).map(([key,label,icon])=>
        <button key={key} aria-current={screen===key?'page':undefined} className={screen===key?'active':''} onClick={()=>switchScreen(key)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
      <div className="sidebar-footer"><span className="status-dot"/> Local workspace</div>
    </aside>
    <main className="main">
      <header className="top"><span>{org.name} <span className="muted">/</span> {title}</span><div><button className="secondary compact" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?'Light mode':'Dark mode'}</button><button className="secondary compact" onClick={async()=>{try{await api('/api/v1/auth/logout',token,{method:'POST'});session('')}catch(error){setFeedback(String(error))}}}>Sign out</button></div></header>
      <section className="content">
        <div className="page-heading"><div><h1>{title}</h1><p>{descriptions[screen]}</p></div>
        {resource&&allowed&&(screen!=='providers'||org.role==='owner')&&<button onClick={()=>{setFormOpen(!formOpen);setSelection(null);setEditing(null)}}>{formOpen?'Close':screen==='documents'?'Upload document': 'Create '+(screen==='workflows'?'workflow':screen.slice(0,-1))}</button>}</div>
        {feedback&&<p role="status" className="notice">{feedback}</p>}
        {data.isPending&&<p aria-live="polite">Loading…</p>}
        {data.error&&<p role="alert" className="notice">{data.error.message}</p>}
        {screen==='dashboard'&&data.data&&!Array.isArray(data.data)&&<Dashboard data={data.data}/>}
        {resource&&<div className="toolbar"><label>Filter by name <input value={search} onChange={e=>{setOffset(0);setSearch(e.target.value)}} /></label></div>}
        {screen==='documents'&&<form className="panel form-row" onSubmit={async event=>{
          event.preventDefault();const text=String(new FormData(event.currentTarget).get('text'));
          const result=await post('/retrieve',{text}).catch(error=>{setFeedback(error.message);return null});
          if(result) setSelection({ results:result });
        }}><label>Search document passages<input name="text" required maxLength={4000} /></label><button type="submit">Search</button></form>}
        {formOpen&&<Editor key={editing?.id??screen} initial={editing} screen={screen} busy={busy} onSave={(name,config)=>perform(()=>screen==='documents'?post('/documents',{name,content:config.content}):post('/resources/'+screen+(editing?'/'+editing.id:''),{name,config},editing?'PATCH':'POST'),'Saved').then(ok=>{if(ok){setFormOpen(false);setEditing(null)}})}/>}
        {screen==='members'&&<form className="panel form-row" onSubmit={event=>{
          event.preventDefault();const form=new FormData(event.currentTarget);
          void perform(()=>post('/members',{email:form.get('email'),role:form.get('role')}),'Membership saved');
        }}><label>Registered email<input name="email" type="email" required/></label><label>Role<select name="role"><option>builder</option><option>operator</option><option>auditor</option></select></label><button disabled={busy}>Save member</button></form>}
        {screen==='keys'&&<form className="panel form-row" onSubmit={event=>{
          event.preventDefault();const fields=new FormData(event.currentTarget);
          void perform(async()=>{const created=await post('/keys',{name:fields.get('name')});setNewKey(created.key)},'Key created');
        }}><label>Key name<input name="name" required maxLength={120}/></label><button disabled={busy}>Create key</button></form>}
        {screen==='keys'&&newKey&&<section className="panel detail"><h2>Copy the new key</h2><p>This value is shown once.</p><pre>{newKey}</pre><button className="secondary" onClick={()=>setNewKey('')}>Hide key</button></section>}
        {Array.isArray(data.data)&&<section className="panel">
          {rows.length===0?<p className="empty">No matching records.</p>:<ul className="records">{rows.map((row,index)=><li key={(row.id??row.execution_id??index)+':'+(row.position??0)}>
          <div><strong>{row.name??row.email??row.reason??row.action??row.id}</strong><small>{row.created?timestamp(row.created):row.role??''}</small></div>
          <div>{row.state&&<StatusPill state={row.state}/>}
          {screen==='approvals'&&row.state==='pending'&&org.role==='owner'&&<>
          <button className="secondary compact" disabled={busy} onClick={()=>void perform(()=>post('/approvals/'+row.execution_id+'/'+row.position,{decision:'approved'}),'Approved')}>Approve</button>
          <button className="secondary compact" disabled={busy} onClick={()=>void perform(()=>post('/approvals/'+row.execution_id+'/'+row.position,{decision:'rejected'}),'Rejected')}>Reject</button></>}
          {(resource||screen==='executions')&&<button className="secondary compact" onClick={()=>setSelection(row)}>Inspect</button>}</div></li>)}</ul>}
          {screen==='keys'&&rows.length>0&&<div className="detail"><h2>Revocation</h2>{rows.filter(row=>!row.revoked).map(row=><button key={row.id} className="secondary compact" disabled={busy} onClick={()=>{if(confirm('Revoke this key?'))void perform(()=>post('/keys/'+row.id,{},'DELETE'),'Key revoked')}}>Revoke {row.name}</button>)}</div>}
          {['agents','prompts','workflows','tools','documents','providers','executions','approvals','audit'].includes(screen)&&<div className="pagination"><button className="secondary compact" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-15))}>Previous</button><span>Page {offset/15+1}</span><button className="secondary compact" disabled={rows.length<15} onClick={()=>setOffset(offset+15)}>Next</button></div>}
        </section>}
        {screen==='usage'&&data.data&&!Array.isArray(data.data)&&<Usage data={data.data} owner={org.role==='owner'} onSave={(quota,plan,spendingLimit)=>void perform(()=>post('/usage',{quota,plan,spendingLimit},'PATCH'),'Billing settings saved')}/>}
        {screen==='system'&&data.data&&<div className="panel detail"><pre>{JSON.stringify(data.data,null,2)}</pre></div>}
        {screen==='admin'&&data.data&&!Array.isArray(data.data)&&<section className="panel detail"><h2>Organizations</h2><ul className="activity">{data.data.organizations.map((row:Row)=><li key={row.id}>{row.name}<small>{row.plan}</small></li>)}</ul></section>}
        {selection&&<section className="panel detail">
          <div className="panel-heading"><h2>{selection.name??(selection.results?'Search results':'Execution trace')}</h2><button className="secondary compact" onClick={()=>setSelection(null)}>Close</button></div>
          {details.isLoading&&<p>Loading details…</p>}{details.error&&<p role="alert">{details.error.message}</p>}
          {selection.config&&<pre>{JSON.stringify(selection.config,null,2)}</pre>}
          {selection.results&&<pre>{JSON.stringify(selection.results,null,2)}</pre>}
          {details.data&&!['prompts','tools'].includes(screen)&&<pre>{JSON.stringify(details.data,null,2)}</pre>}
          {['prompts','tools'].includes(screen)&&Array.isArray(details.data)&&<RevisionHistory revisions={details.data}/>}
          {reviews.data?.length? <div className="detail"><h2>Revision reviews</h2>
            <ul className="records">{reviews.data.map(review=><li key={review.id}>
              <div><strong>{review.summary}</strong><small>Based on revision {review.base_revision}</small><pre>{JSON.stringify(review.config,null,2)}</pre></div>
              <div><StatusPill state={review.state}/>{review.state==='pending'&&org.role==='owner'&&['approved','rejected'].map(decision=><button key={decision} className="secondary compact" disabled={busy} onClick={()=>void perform(()=>post('/versions/'+selection.id+'/reviews/'+review.id,{decision}),decision==='approved'?'Revision published':'Revision rejected')}>{decision==='approved'?'Approve and publish':'Reject'}</button>)}</div>
            </li>)}</ul>
          </div>:null}
          {selection.config&&(['agents','workflows'].includes(screen)&&allowed||screen==='providers'&&org.role==='owner')&&<button className="secondary" onClick={()=>{setEditing(selection);setSelection(null);setFormOpen(true)}}>Edit configuration</button>}
          {screen==='documents'&&selection.id&&allowed&&<button className="secondary" disabled={busy} onClick={()=>void perform(()=>post('/documents/'+selection.id+'/reindex',{}),'Document re-indexed')}>Re-index document</button>}
          {['agents','workflows'].includes(screen)&&['owner','builder','operator'].includes(org.role)&&<form className="form-row" onSubmit={event=>{
            event.preventDefault();const input=String(new FormData(event.currentTarget).get('input'));
            void perform(()=>post('/execute/'+screen+'/'+selection.id,{input}),'Execution queued').then(ok=>{if(ok){switchScreen('executions');setFeedback('Execution queued')}});
          }}><label>Test input<input name="input" required maxLength={12000}/></label><button disabled={busy}>Run</button></form>}
          {screen==='executions'&&['owner','builder','operator'].includes(org.role)&&!Array.isArray(details.data)&&['QUEUED','RUNNING','WAITING_FOR_APPROVAL'].includes(details.data?.state)&&
          <button className="secondary" disabled={busy} onClick={()=>{if(confirm('Cancel this execution?'))void perform(()=>post('/executions/'+selection.id+'/cancel',{}),'Execution cancelled')}}>Cancel execution</button>}
          {['prompts','tools'].includes(screen)&&allowed&&<form className="editor" key={selection.id} onSubmit={event=>{
            event.preventDefault();const values=new FormData(event.currentTarget);
            void perform(async()=>post('/versions/'+selection.id,values.get('restore')?{restore:Number(values.get('restore')),summary:values.get('summary')}:{config:screen==='prompts'?{text:values.get('config')}:JSON.parse(String(values.get('config'))),summary:values.get('summary')}),'Submitted for review');
          }}><label>{screen==='prompts'?'Prompt text':'Tool configuration'}<textarea name="config" defaultValue={screen==='prompts'?selection.config.text:JSON.stringify(selection.config,null,2)}/></label>
          <label>Change summary<input name="summary" required maxLength={500}/></label><label>Revision to restore<input type="number" min="1" name="restore"/></label><button disabled={busy}>Submit revision</button></form>}
        </section>}
      </section>
    </main>
  </div>;
}

function RevisionHistory({revisions}:{revisions:Row[]}) {
  const [revision,setRevision] = useState('');
  if (!revisions.length) return <p>No published revisions.</p>;
  const latest=revisions[0];
  const compared=revisions.find(item=>String(item.revision)===revision);
  return <div className="detail"><h2>Version history</h2>
    <label>Compare current version with<select value={revision} onChange={event=>setRevision(event.target.value)}>
      <option value="">Choose an earlier revision</option>{revisions.slice(1).map(item=><option key={item.revision} value={item.revision}>{item.revision} · {item.summary}</option>)}
    </select></label>
    <div className="dashboard-grid"><div><p>Current revision {latest.revision}</p><pre>{JSON.stringify(latest.config,null,2)}</pre></div>
    {compared&&<div><p>Revision {compared.revision}</p><pre>{JSON.stringify(compared.config,null,2)}</pre></div>}</div>
  </div>;
}

function Auth({onSession}:{onSession:(token:string)=>void}) {
  const [mode,setMode] = useState('login');
  const [error,setError] = useState('');
  const { register, handleSubmit, formState:{isSubmitting} } = useForm<{email:string;password:string;organization:string}>();
  const submit = handleSubmit(async form=>{
    setError('');
    const parsed = z.object({ email:z.email(),password:mode==='forgot'?z.string().optional():z.string().min(12),organization:mode==='register'?z.string().trim().min(1):z.string().optional() }).safeParse(form);
    if(!parsed.success){setError('Enter a valid email, a password of at least 12 characters, and an organization name when registering.');return;}
    try {
      const result=await api('/api/v1/auth/'+mode,'',{method:'POST',body:JSON.stringify(parsed.data)});
      if(result.token) onSession(result.token);
      else setError(result.message);
    } catch(error){setError(error instanceof Error?error.message:'Request failed');}
  });
  return <main className="auth"><section className="auth-card">
    <div className="brand"><span className="logo">✦</span>AgentSphere</div>
    <h1>{mode==='login'?'Sign in':mode==='register'?'Create a workspace':'Reset password'}</h1>
    <p>Manage agents, knowledge, and workflows in your organization.</p>
    <form className="editor" onSubmit={submit}>
    {mode==='register'&&<label>Organization<input {...register('organization')} required maxLength={120}/></label>}
    <label>Email<input {...register('email')} type="email" autoComplete="email" required/></label>
    {mode!=='forgot'&&<label>Password<input {...register('password')} type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={12} required/></label>}
    {error&&<p role="status" className="notice">{error}</p>}
    <button disabled={isSubmitting}>{isSubmitting?'Submitting…':mode==='login'?'Sign in':mode==='register'?'Create workspace':'Request reset'}</button>
    </form><div className="auth-links">{[['login','Sign in'],['register','Create workspace'],['forgot','Forgot password']].filter(([key])=>key!==mode).map(([key,label])=><button className="link" key={key} onClick={()=>{setMode(key);setError('')}}>{label}</button>)}</div>
  </section></main>;
}

function Dashboard({data}:{data:Row}) {
  const count=(kind:string)=>Number(data.resources.find((item:Row)=>item.kind===kind)?.count??0);
  const metrics=[['Agents',count('agents')],['Workflows',count('workflows')],['Knowledge files',count('documents')],['Pending approvals',Number(data.pending)],['Token estimate',Number(data.usage.tokens)],['Simulated cost','$'+(Number(data.usage.micros)/1e6).toFixed(4)]];
  return <><div className="metrics">{metrics.map(([label,value])=><article className="panel metric" key={label}><span>{label}</span><strong>{value.toLocaleString()}</strong></article>)}</div>
    <div className="dashboard-grid"><section className="panel detail"><h2>Execution activity</h2>
      {data.executions.length?<div className="chart"><ResponsiveContainer width="100%" height={230}><BarChart data={data.executions.map((item:Row)=>({...item,count:Number(item.count),state:item.state.toLowerCase().replaceAll('_',' ')}))}><CartesianGrid vertical={false} stroke="var(--line)"/><XAxis dataKey="state" tick={{fill:'var(--muted)',fontSize:11}}/><YAxis width={35} allowDecimals={false} tick={{fill:'var(--muted)',fontSize:11}}/><Tooltip contentStyle={{background:'var(--surface)',borderColor:'var(--line)'}}/><Bar dataKey="count" fill="#a693ff" radius={[5,5,0,0]} maxBarSize={72} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>:<p className="empty">Execution activity appears after your first run.</p>}</section>
      <section className="panel detail"><h2>Recent activity</h2>{data.recent.length?<ol className="activity">{data.recent.map((row:Row)=><li key={row.id}><span>{row.action.replaceAll('.',' ')}</span><small>{timestamp(row.created)}</small></li>)}</ol>:<p className="empty">Activity will appear as your team makes changes.</p>}</section></div></>;
}

function Editor({screen,busy,onSave,initial}:{screen:Screen;busy:boolean;onSave:(name:string,config:Row)=>unknown;initial:Row|null}) {
  const [steps,setSteps] = useState<{kind:string;value:string;skip:number}[]>(()=>
    initial?.config.steps?.map((step:Row)=>({...step,skip:step.skip??1}))??[{kind:'model',value:'',skip:1}]);
  const [error,setError] = useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');
    const form=new FormData(event.currentTarget);
    try {
      const file=form.get('file');
      const title=String(form.get('name')||'');
      let config:Row;
      switch(screen){
        case 'documents': {
          if(!(file instanceof File)||!file.size||file.size>2_000_000)throw new Error('Choose a file between 1 byte and 2 MB.');
          const bytes=new Uint8Array(await file.arrayBuffer());
          let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
          return await onSave(file.name,{content:btoa(binary)});
        }
        case 'agents':config={instructions:form.get('instructions')};break;
        case 'prompts':config={text:form.get('instructions')};break;
        case 'workflows':config={steps:steps.map(({kind,value,skip})=>kind==='condition'?{kind,value,skip}:{kind,value})};break;
        case 'tools':config={operation:form.get('operation'),enabled:form.get('enabled')==='on',workflows:String(form.get('allowlist')||'').split(/\s*,\s*/).filter(Boolean)};break;
        case 'providers':config={provider:form.get('provider'),model:form.get('model'),fallback:form.get('fallback')==='on'};break;
        default:return;
      }
      await onSave(title,config);
    } catch(error){setError(error instanceof Error?error.message:'Unable to save');}
  }
  return <form className="panel editor detail" onSubmit={submit}>
    {screen!=='documents'&&<label>Name<input name="name" required maxLength={120} defaultValue={initial?.name}/></label>}
    {screen==='documents'&&<label>Document<input type="file" name="file" accept=".pdf,.docx,.txt,.md,.csv" required/></label>}
    {['agents','prompts'].includes(screen)&&<label>{screen==='agents'?'System instructions':'Prompt text'}<textarea name="instructions" required maxLength={4000} defaultValue={initial?.config.instructions}/></label>}
    {screen==='workflows'&&<><h2>Workflow steps</h2>{steps.map((step,index)=><div className="step" key={index}>
      <label>Step {index+1}<select value={step.kind} onChange={e=>setSteps(steps.map((row,i)=>i===index?{...row,kind:e.target.value}:row))}>{['model','retrieve','tool','approval','condition'].map(kind=><option key={kind}>{kind}</option>)}</select></label>
      <label>{({tool:'Tool ID',approval:'Approval reason',model:'System instruction',retrieve:'Search text',condition:'Required substring'} as Row)[step.kind]}<input value={step.value} maxLength={4000} onChange={e=>setSteps(steps.map((row,i)=>i===index?{...row,value:e.target.value}:row))}/></label>
      {step.kind==='condition'&&<label>Skip steps<input type="number" min="1" max="11" value={step.skip} onChange={e=>setSteps(steps.map((row,i)=>i===index?{...row,skip:Number(e.target.value)}:row))}/></label>}
      <button type="button" className="secondary compact" disabled={steps.length===1} onClick={()=>setSteps(steps.filter((_,i)=>i!==index))}>Remove</button></div>)}
      <button type="button" className="secondary" disabled={steps.length>=12} onClick={()=>setSteps([...steps,{kind:'model',value:'',skip:1}])}>Add step</button></>}
    {screen==='tools'&&<><label>Operation<select name="operation"><option>uppercase</option><option>length</option></select></label><label>Allowed workflow IDs, comma separated<input name="allowlist"/></label><label className="check"><input type="checkbox" name="enabled"/>Enable tool</label></>}
    {screen==='providers'&&<><label>Provider<select name="provider" defaultValue={initial?.config.provider}><option>mock</option><option>openai</option></select></label><label>Model<input name="model" defaultValue={initial?.config.model??'gpt-4.1-mini'} required maxLength={100}/></label><label className="check"><input name="fallback" type="checkbox" defaultChecked={initial?.config.fallback??true}/>Allow mock fallback</label></>}
    {error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?'Saving…':'Save'}</button>
  </form>;
}

function Usage({data,owner,onSave}:{data:Row;owner:boolean;onSave:(quota:number,plan:string,spendingLimit:number|null)=>void}) {
  return <section className="panel detail"><h2>Usage and plan</h2><p>{Number(data.total.tokens).toLocaleString()} estimated tokens used of {Number(data.organization.quota).toLocaleString()}.</p><p>Estimated cost: ${(Number(data.total.micros)/1e6).toFixed(4)}</p>
  {owner&&<form className="form-row" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);const limit=form.get('spendingLimit');onSave(Number(form.get('quota')),String(form.get('plan')),limit?Math.round(Number(limit)*1e6):null)}}><label>Token quota<input name="quota" type="number" min="0" max="100000000" required defaultValue={data.organization.quota}/></label>
  <label>Simulated spending limit ($)<input name="spendingLimit" type="number" min="0" max="100" step="0.000001" defaultValue={data.organization.spending_limit==null?'':Number(data.organization.spending_limit)/1e6}/></label>
  <label>Simulated plan<select name="plan" defaultValue={data.organization.plan}><option>sandbox</option><option>team</option><option>enterprise</option></select></label><button>Save settings</button></form>}
  <h2>Simulated invoices</h2>{data.invoices.length?<ul className="activity">{data.invoices.map((row:Row)=><li key={row.id}>{row.plan}<small>{timestamp(row.created)}</small></li>)}</ul>:<p>No invoices yet.</p>}</section>;
}
