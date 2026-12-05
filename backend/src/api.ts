import express from 'express';
import swagger from 'swagger-ui-express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { AppError, requireRole, tenantRoles, validateSteps } from './policy.ts';
import { encryptSecret, hashPassword, signSession, verifyPassword, verifySession } from './auth.ts';
import { enqueue, processRequest, processor, retrieve } from './engine.ts';
import type { Database, Query } from './db.ts';
import { openapi } from './openapi.ts';

const builders = ['owner','builder'];
const operators = ['owner','operator','builder'];
const resourceKind = z.enum(['agents','prompts','tools','workflows','documents','providers']);
const id = z.uuid();
const name = z.string().trim().min(1).max(120);
const email = z.email().max(200).transform(value => value.toLowerCase());
const credentials = z.object({ email, password: z.string().min(12).max(128) });
const page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), offset: z.coerce.number().int().min(0).max(100000).default(0) });
const configs = {
  agents: z.strictObject({ instructions: z.string().max(4000) }),
  prompts: z.strictObject({ text: z.string().min(1).max(4000) }),
  workflows: z.strictObject({ steps: z.array(z.strictObject({
    kind: z.enum(['model','retrieve','tool','approval','condition']), value: z.string().max(4000), skip: z.number().int().optional()
  })).min(1).max(12) }),
  tools: z.strictObject({ operation: z.enum(['uppercase','length']), enabled: z.boolean(), workflows: z.array(id).max(100) }),
  providers: z.strictObject({ provider: z.enum(['mock','openai']), model: z.string().min(1).max(100), fallback: z.boolean() })
};
const publicResource = (row: any) => ({ ...row, config: JSON.parse(row.config) });

export function createApp(db: Database, key: string, secretKey: Buffer) {
  const app = express();
  const api = express.Router();
  const query = db.query;
  app.disable('x-powered-by');
  app.use((req,res,next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.set({ 'x-request-id': requestId, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    const start = Date.now();
    res.on('finish', () => console.log(JSON.stringify({ requestId, method: req.method, route: req.route?.path, status: res.statusCode, ms: Date.now()-start })));
    next();
  });
  app.use(express.json({ limit: '3mb' }));
  app.get('/health', (_req,res) => res.json({ status:'ok' }));
  app.get('/readiness', async (_req,res) => {
    await query('SELECT 1');
    const result = await fetch(processor + '/health', { signal:AbortSignal.timeout(1500) }).catch(() => null);
    res.status(result?.ok ? 200 : 503).json({ database:'ready', processor:result?.ok ? 'ready' : 'unavailable' });
  });
  app.get('/openapi.json', (_req,res) => res.json(openapi));
  app.use('/docs', swagger.serve, swagger.setup(openapi, { swaggerOptions:{persistAuthorization:false} }));
  app.use('/api/v1', api);
  function audit(q: Query, tenant: string, actor: string, action: string, target: string, requestId: string) {
    return q('INSERT INTO audit_logs(tenant,id,actor,action,target,request_id,created) VALUES($1,$2,$3,$4,$5,$6,$7)',
      tenant, randomUUID(), actor, action, target, requestId, Date.now());
  }
  async function newSession(user: string) {
    const session = randomUUID();
    await query('INSERT INTO sessions(id,user_id,expires) VALUES($1,$2,$3)', session,user,Date.now()+3600000);
    return { token: signSession(user,session,key), expiresIn:3600 };
  }
  const loginAttempts = new Map<string,{ count:number; reset:number }>();
  api.use('/auth', (req,res,next) => {
    if (req.method !== 'POST') return next();
    const key = req.ip ?? 'local';
    const old = loginAttempts.get(key);
    const entry = old && old.reset > Date.now() ? old : { count:0, reset: Date.now()+60000 };
    if (++entry.count > 30) return res.status(429).json({ message:'Try again in one minute' });
    loginAttempts.set(key,entry);
    next();
  });
  api.post('/auth/register', async (req,res) => {
    const body = credentials.extend({ organization:name }).parse(req.body);
    const user = randomUUID();
    const org = randomUUID();
    const password = hashPassword(body.password);
    await db.transaction(async q => {
      const result = await q('INSERT INTO users(id,email,password) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',user,body.email,password);
      if (!result.length) throw new AppError(409,'Account already exists');
      await q('INSERT INTO organizations(id,name) VALUES($1,$2)',org,body.organization);
      await q("INSERT INTO organization_members(tenant,user_id,role) VALUES($1,$2,'owner')",org,user);
      await audit(q,org,user,'organization.created',org,res.locals.requestId);
    });
    res.status(201).json(await newSession(user));
  });
  const dummy = hashPassword(randomBytes(24).toString('hex'));
  api.post('/auth/login', async (req,res) => {
    const body = credentials.parse(req.body);
    const [user] = await query('SELECT id,password FROM users WHERE email=$1',body.email);
    if (!verifyPassword(body.password,user?.password ?? dummy) || !user) throw new AppError(401,'Invalid credentials');
    res.json(await newSession(user.id));
  });
  api.post('/auth/forgot', (req,res) => {
    z.object({email}).parse(req.body);
    res.status(202).json({ message:'Reset request accepted in simulation mode. Email delivery is disabled.' });
  });
  api.use(async (req,res,next) => {
    const auth = req.get('authorization');
    if (!auth?.startsWith('Bearer ')) throw new AppError(401,'Authentication required');
    if (auth.startsWith('Bearer as_read_')) {
      const digest = createHash('sha256').update(auth.slice(7)).digest('hex');
      const [key] = await query('SELECT tenant FROM api_keys WHERE digest=$1 AND revoked IS NULL',digest);
      if (!key) throw new AppError(401,'Invalid API key');
      if (req.method !== 'GET' || !/^\/organizations\/[^/]+\/(dashboard|executions(?:\/[^/]+)?)$/.test(req.path)) {
        throw new AppError(403,'API key only permits reading dashboards and executions');
      }
      res.locals.apiTenant = key.tenant;
      return next();
    }
    const claims = verifySession(auth.slice(7),key);
    const [user] = await query('SELECT u.id,u.email,u.platform_admin FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND s.expires>$3',
      claims.sid,claims.sub,Date.now());
    if (!user) throw new AppError(401,'Session expired');
    Object.assign(res.locals,{ user, session:claims.sid });
    next();
  });
  api.post('/auth/logout', async (_req,res) => {
    await query('DELETE FROM sessions WHERE id=$1',res.locals.session);
    res.sendStatus(204);
  });
  api.post('/auth/refresh', async (_req,res) => {
    const user = res.locals.user.id;
    const session = randomUUID();
    await db.transaction(async q => {
      const deleted = await q('DELETE FROM sessions WHERE id=$1 RETURNING id',res.locals.session);
      if (!deleted.length) throw new AppError(401,'Session expired');
      await q('INSERT INTO sessions(id,user_id,expires) VALUES($1,$2,$3)',session,user,Date.now()+3600000);
    });
    res.json({ token:signSession(user,session,key), expiresIn:3600 });
  });
  api.get('/me', async (_req,res) => {
    const user = res.locals.user;
    const organizations = await query('SELECT o.id,o.name,m.role FROM organizations o JOIN organization_members m ON m.tenant=o.id WHERE m.user_id=$1 ORDER BY o.name',user.id);
    res.json({ user, organizations });
  });
  api.get('/admin', async (_req,res) => {
    if (!res.locals.user.platform_admin) throw new AppError(403,'Permission denied');
    res.json({ organizations: await query('SELECT id,name,plan FROM organizations ORDER BY name LIMIT 100') });
  });
  const org = express.Router({ mergeParams:true });
  api.use('/organizations/:tenant', async (req,res,next) => {
    const tenant = id.parse(req.params.tenant);
    if (res.locals.apiTenant) {
      if (tenant !== res.locals.apiTenant) throw new AppError(404,'Organization unavailable');
      Object.assign(res.locals,{ tenant,role:'read-key' });
      return next();
    }
    const [membership] = await query('SELECT role FROM organization_members WHERE tenant=$1 AND user_id=$2',tenant,res.locals.user.id);
    if (!membership) throw new AppError(404,'Organization unavailable');
    Object.assign(res.locals,{ tenant, role:membership.role });
    next();
  },org);

  org.get('/', async (_req,res) => {
    const [record] = await query('SELECT * FROM organizations WHERE id=$1',res.locals.tenant);
    res.json({ ...record, role:res.locals.role });
  });
  org.get('/keys', async (_req,res) => {
    requireRole(res.locals.role,['owner']);
    res.json(await query('SELECT id,name,created,revoked FROM api_keys WHERE tenant=$1 ORDER BY created DESC LIMIT 100',res.locals.tenant));
  });
  org.post('/keys', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,['owner']);
    const label = z.object({ name }).parse(req.body).name;
    const key = 'as_read_'+randomBytes(32).toString('base64url');
    const identifier = randomUUID();
    await db.transaction(async q => {
      await q('INSERT INTO api_keys(tenant,id,digest,name,created) VALUES($1,$2,$3,$4,$5)',tenant,identifier,createHash('sha256').update(key).digest('hex'),label,Date.now());
      await audit(q,tenant,user.id,'api_key.created',identifier,requestId);
    });
    res.status(201).json({ id:identifier,key,scope:'execution:read' });
  });
  org.delete('/keys/:id', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,['owner']);
    const identifier = id.parse(req.params.id);
    await db.transaction(async q => {
      const changed = await q('UPDATE api_keys SET revoked=$3 WHERE tenant=$1 AND id=$2 AND revoked IS NULL RETURNING id',tenant,identifier,Date.now());
      if (!changed.length) throw new AppError(404,'API key unavailable');
      await audit(q,tenant,user.id,'api_key.revoked',identifier,requestId);
    });
    res.sendStatus(204);
  });
  org.get('/members', async (_req,res) => {
    requireRole(res.locals.role,['owner']);
    res.json(await query('SELECT u.id,u.email,m.role FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.tenant=$1 ORDER BY u.email LIMIT 100',res.locals.tenant));
  });
  org.post('/members', async (req,res) => {
    requireRole(res.locals.role,['owner']);
    const body = z.object({ email, role:z.enum(tenantRoles).exclude(['owner']) }).parse(req.body);
    const { tenant,user,requestId } = res.locals;
    await db.transaction(async q => {
      const [member] = await q('SELECT id FROM users WHERE email=$1',body.email);
      if (!member) throw new AppError(404,'Registered account required');
      const changed = await q("INSERT INTO organization_members(tenant,user_id,role) VALUES($1,$2,$3) ON CONFLICT(tenant,user_id) DO UPDATE SET role=excluded.role WHERE organization_members.role<>'owner' RETURNING user_id",tenant,member.id,body.role);
      if (!changed.length) throw new AppError(409,'The owner role is protected');
      await audit(q,tenant,user.id,'member.updated',member.id,requestId);
    });
    res.sendStatus(204);
  });
  org.get('/dashboard', async (_req,res) => {
    const { tenant } = res.locals;
    const [resources, executions, pending, usage, recent] = await Promise.all([
      query('SELECT kind,COUNT(*) AS count FROM resources WHERE tenant=$1 GROUP BY kind',tenant),
      query('SELECT state,COUNT(*) AS count FROM executions WHERE tenant=$1 GROUP BY state',tenant),
      query("SELECT COUNT(*) AS count FROM approval_requests WHERE tenant=$1 AND state='pending'",tenant),
      query('SELECT COALESCE(SUM(tokens),0) AS tokens,COALESCE(SUM(micros),0) AS micros FROM usage_records WHERE tenant=$1',tenant),
      query('SELECT id,action,target,created FROM audit_logs WHERE tenant=$1 ORDER BY created DESC LIMIT 8',tenant)
    ]);
    res.json({ resources, executions, pending:pending[0].count, usage:usage[0], recent });
  });
  org.get('/resources/:kind', async (req,res) => {
    const kind = resourceKind.parse(req.params.kind);
    const { limit,offset } = page.parse(req.query);
    const filter = z.string().max(120).default('').parse(req.query.q).toLowerCase();
    const rows = await query('SELECT * FROM resources WHERE tenant=$1 AND kind=$2 AND LOWER(name) LIKE $3 ORDER BY created DESC,id LIMIT $4 OFFSET $5',res.locals.tenant,kind,'%'+filter+'%',limit,offset);
    res.json(rows.map(publicResource));
  });
  org.get('/resources/:kind/:id', async (req,res) => {
    const [record] = await query('SELECT * FROM resources WHERE tenant=$1 AND kind=$2 AND id=$3',res.locals.tenant,resourceKind.parse(req.params.kind),id.parse(req.params.id));
    if (!record) throw new AppError(404,'Resource unavailable');
    res.json(publicResource(record));
  });
  org.post('/resources/:kind', async (req,res) => {
    requireRole(res.locals.role,builders);
    const kind = resourceKind.exclude(['documents']).parse(req.params.kind);
    if (kind === 'providers') requireRole(res.locals.role,['owner']);
    const body = z.object({ name, config:configs[kind] }).parse(req.body);
    if (kind === 'workflows' && 'steps' in body.config) validateSteps(body.config.steps);
    const { tenant,user,requestId } = res.locals;
    const record = { id:randomUUID(), name:body.name, config:body.config };
    await db.transaction(async q => {
      await q('INSERT INTO resources(tenant,id,kind,name,config,created) VALUES($1,$2,$3,$4,$5,$6)',tenant,record.id,kind,record.name,JSON.stringify(record.config),Date.now());
      if (kind === 'prompts' || kind === 'tools') {
        await q('INSERT INTO versions(tenant,resource_id,revision,config,summary,author,created) VALUES($1,$2,1,$3,$4,$5,$6)',
          tenant,record.id,JSON.stringify(record.config),'Initial version',user.id,Date.now());
      }
      await audit(q,tenant,user.id,kind+'.created',record.id,requestId);
    });
    res.status(201).json(record);
  });
  org.patch('/resources/:kind/:id', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,builders);
    const kind = z.enum(['agents','workflows','providers']).parse(req.params.kind);
    if (kind==='providers') requireRole(role,['owner']);
    const target = id.parse(req.params.id);
    const body = z.object({ name, config:configs[kind] }).parse(req.body);
    if ('steps' in body.config) validateSteps(body.config.steps);
    await db.transaction(async q => {
      const changed = await q('UPDATE resources SET name=$4,config=$5 WHERE tenant=$1 AND kind=$2 AND id=$3 RETURNING id',tenant,kind,target,body.name,JSON.stringify(body.config));
      if (!changed.length) throw new AppError(404,'Resource unavailable');
      await audit(q,tenant,user.id,kind+'.updated',target,requestId);
    });
    res.sendStatus(204);
  });
  org.get('/versions/:id', async (req,res) => {
    res.json((await query('SELECT * FROM versions WHERE tenant=$1 AND resource_id=$2 ORDER BY revision DESC LIMIT 100',res.locals.tenant,id.parse(req.params.id))).map(publicResource));
  });
  org.post('/versions/:id', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,builders);
    const target = id.parse(req.params.id);
    const body = z.object({ config:z.unknown().optional(), summary:z.string().trim().min(1).max(500), restore:z.number().int().positive().optional() }).parse(req.body);
    const review = await db.transaction(async q => {
      const [record] = await q("UPDATE resources SET name=name WHERE tenant=$1 AND id=$2 AND kind IN ('prompts','tools') RETURNING kind",tenant,target);
      if (!record) throw new AppError(404,'Resource unavailable');
      const history = await q('SELECT revision,config FROM versions WHERE tenant=$1 AND resource_id=$2 ORDER BY revision DESC',tenant,target);
      const chosen = history.find(row => row.revision === body.restore);
      if (body.restore && !chosen) throw new AppError(404,'Revision unavailable');
      const config = chosen?.config ?? JSON.stringify(configs[record.kind as 'prompts' | 'tools'].parse(body.config));
      const review = randomUUID();
      await q('INSERT INTO revision_reviews(tenant,resource_id,id,base_revision,config,summary,author,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',tenant,target,review,history[0]?.revision??0,config,body.summary,user.id,Date.now());
      await audit(q,tenant,user.id,'revision.proposed',target,requestId);
      return review;
    });
    res.status(201).json({ review });
  });
  org.get('/versions/:id/reviews', async (req,res) => {
    const target = id.parse(req.params.id);
    const rows = await query('SELECT * FROM revision_reviews WHERE tenant=$1 AND resource_id=$2 ORDER BY created DESC LIMIT 100',res.locals.tenant,target);
    res.json(rows.map(publicResource));
  });
  org.post('/versions/:id/reviews/:review', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,['owner']);
    const target = id.parse(req.params.id);
    const review = id.parse(req.params.review);
    const {decision} = z.object({decision:z.enum(['approved','rejected'])}).parse(req.body);
    const revision = await db.transaction(async q => {
      const [resource] = await q("UPDATE resources SET name=name WHERE tenant=$1 AND id=$2 AND kind IN ('prompts','tools') RETURNING id",tenant,target);
      if (!resource) throw new AppError(404,'Resource unavailable');
      const [draft] = await q("SELECT * FROM revision_reviews WHERE tenant=$1 AND resource_id=$2 AND id=$3 AND state='pending'",tenant,target,review);
      if (!draft) throw new AppError(409,'Review is no longer pending');
      const [current] = await q('SELECT COALESCE(MAX(revision),0) AS revision FROM versions WHERE tenant=$1 AND resource_id=$2',tenant,target);
      if (decision==='approved' && current.revision!==draft.base_revision) throw new AppError(409,'Draft is stale. Submit a new proposal based on the current revision.');
      await q('UPDATE revision_reviews SET state=$4,reviewer=$5,decided=$6 WHERE tenant=$1 AND resource_id=$2 AND id=$3',tenant,target,review,decision,user.id,Date.now());
      if (decision==='approved') {
        const next = current.revision+1;
        await q('INSERT INTO versions(tenant,resource_id,revision,config,summary,author,created) VALUES($1,$2,$3,$4,$5,$6,$7)',tenant,target,next,draft.config,draft.summary,draft.author,Date.now());
        await q('UPDATE resources SET config=$3 WHERE tenant=$1 AND id=$2',tenant,target,draft.config);
        await audit(q,tenant,user.id,'revision.published',target,requestId);
        return next;
      }
      await audit(q,tenant,user.id,'revision.rejected',target,requestId);
      return null;
    });
    res.json({ revision });
  });
  org.put('/tools/:id/secret', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,['owner']);
    const target = id.parse(req.params.id);
    const secret = z.object({ value:z.string().min(1).max(4096) }).parse(req.body);
    await db.transaction(async q => {
      const [tool] = await q("SELECT id FROM resources WHERE tenant=$1 AND id=$2 AND kind='tools'",tenant,target);
      if (!tool) throw new AppError(404,'Tool unavailable');
      await q('INSERT INTO tool_credentials(tenant,tool_id,encrypted) VALUES($1,$2,$3) ON CONFLICT(tenant,tool_id) DO UPDATE SET encrypted=excluded.encrypted',tenant,target,encryptSecret(secret.value,secretKey,tenant+':'+target));
      await audit(q,tenant,user.id,'tool.secret.updated',target,requestId);
    });
    res.sendStatus(204);
  });
  org.post('/documents', async (req,res) => {
    requireRole(res.locals.role,builders);
    const body = z.object({ name, content:z.string().min(1).max(2800000) }).parse(req.body);
    const {tenant,user,requestId} = res.locals;
    const result = await processRequest('/ingest',body);
    const document = await db.transaction(async q => {
      await q('UPDATE organizations SET quota=quota WHERE id=$1',tenant);
      const [existing] = await q("SELECT id FROM resources WHERE tenant=$1 AND kind='documents' AND config=$2",tenant,JSON.stringify({checksum:result.checksum,bytes:result.bytes}));
      if (existing) return existing.id;
      const document = randomUUID();
      await q("INSERT INTO resources(tenant,id,kind,name,config,created) VALUES($1,$2,'documents',$3,$4,$5)",tenant,document,body.name,JSON.stringify({checksum:result.checksum,bytes:result.bytes}),Date.now());
      await q('INSERT INTO document_payloads(tenant,document_id,content) VALUES($1,$2,$3)',tenant,document,body.content);
      for (const [position, chunk] of result.chunks.entries()) {
        await q('INSERT INTO document_chunks(tenant,document_id,position,content,embedding) VALUES($1,$2,$3,$4,$5)',tenant,document,position,chunk.text,JSON.stringify(chunk.vector));
      }
      await audit(q,tenant,user.id,'document.indexed',document,requestId);
      return document;
    });
    res.status(201).json({ id:document });
  });
  org.post('/documents/:id/reindex', async (req,res) => {
    const {tenant,user,requestId,role} = res.locals;
    requireRole(role,builders);
    const target = id.parse(req.params.id);
    const options = z.object({size:z.number().int().min(100).max(2000).optional(),overlap:z.number().int().min(0).max(300).optional()}).parse(req.body);
    const [record] = await query('SELECT r.name,p.content FROM document_payloads p JOIN resources r ON r.tenant=p.tenant AND r.id=p.document_id WHERE p.tenant=$1 AND p.document_id=$2',tenant,target);
    if (!record) throw new AppError(404,'Original document unavailable');
    const result = await processRequest('/ingest',{...record,...options});
    await db.transaction(async q => {
      await q('UPDATE resources SET name=name WHERE tenant=$1 AND id=$2',tenant,target);
      await q('DELETE FROM document_chunks WHERE tenant=$1 AND document_id=$2',tenant,target);
      for (const [position,chunk] of result.chunks.entries()) {
        await q('INSERT INTO document_chunks(tenant,document_id,position,content,embedding) VALUES($1,$2,$3,$4,$5)',tenant,target,position,chunk.text,JSON.stringify(chunk.vector));
      }
      await audit(q,tenant,user.id,'document.reindexed',target,requestId);
    });
    res.json({ chunks:result.chunks.length });
  });
  org.get('/documents/:id/chunks', async (req,res) => {
    const { tenant } = res.locals;
    const document = id.parse(req.params.id);
    const { limit,offset } = page.parse(req.query);
    const [record] = await query("SELECT id FROM resources WHERE tenant=$1 AND id=$2 AND kind='documents'",tenant,document);
    if (!record) throw new AppError(404,'Document unavailable');
    res.json(await query('SELECT position,content FROM document_chunks WHERE tenant=$1 AND document_id=$2 ORDER BY position LIMIT $3 OFFSET $4',tenant,document,limit,offset));
  });
  org.post('/retrieve', async (req,res) => {
    const body = z.object({ text:z.string().trim().min(1).max(12000) }).parse(req.body);
    res.json(await retrieve(query,res.locals.tenant,body.text));
  });
  org.post('/execute/:kind/:id', async (req,res) => {
    requireRole(res.locals.role,operators);
    const kind = z.enum(['agents','workflows']).parse(req.params.kind);
    const body = z.object({ input:z.string().min(1).max(12000) }).parse(req.body);
    const key = z.string().min(1).max(120).parse(req.get('idempotency-key') ?? randomUUID());
    const execution = await enqueue(db,res.locals.tenant,res.locals.user.id,kind,id.parse(req.params.id),body.input,key);
    res.status(202).json(execution);
  });
  org.get('/executions', async (req,res) => {
    const {limit,offset} = page.parse(req.query);
    res.json(await query('SELECT id,resource_id,state,created,cursor FROM executions WHERE tenant=$1 ORDER BY created DESC,id LIMIT $2 OFFSET $3',res.locals.tenant,limit,offset));
  });
  org.get('/executions/:id', async (req,res) => {
    const {tenant} = res.locals;
    const target = id.parse(req.params.id);
    const [execution] = await query('SELECT id,resource_id,state,input,output,created,deadline,cursor FROM executions WHERE tenant=$1 AND id=$2',tenant,target);
    if (!execution) throw new AppError(404,'Execution unavailable');
    res.json({ ...execution, trace:await query('SELECT position,kind,output,created FROM execution_steps WHERE tenant=$1 AND execution_id=$2 ORDER BY position',tenant,target) });
  });
  org.get('/executions/:id/events', async (req,res) => {
    const target = id.parse(req.params.id);
    const tenant = res.locals.tenant;
    const read = async () => (await query('SELECT state,cursor,output FROM executions WHERE tenant=$1 AND id=$2',tenant,target))[0];
    let record = await read();
    if (!record) throw new AppError(404,'Execution unavailable');
    res.set('content-type','text/event-stream');
    res.flushHeaders();
    const deadline = Date.now()+30000;
    let last = '';
    while (!res.destroyed && Date.now()<deadline && record) {
      const snapshot = JSON.stringify(record);
      if (snapshot !== last) res.write('data: '+snapshot+'\n\n');
      last = snapshot;
      if (['COMPLETED','FAILED','CANCELLED','TIMED_OUT'].includes(record.state)) break;
      await delay(500);
      record = await read();
    }
    res.end();
  });
  org.post('/executions/:id/cancel', async (req,res) => {
    const {tenant,user,role,requestId} = res.locals;
    requireRole(role,operators);
    const target = id.parse(req.params.id);
    await db.transaction(async q => {
      const [record] = await q("UPDATE executions SET state='CANCELLED' WHERE tenant=$1 AND id=$2 AND (started_by=$3 OR $4='owner') AND state IN ('QUEUED','WAITING_FOR_APPROVAL','RUNNING') RETURNING id",tenant,target,user.id,role);
      if (!record) throw new AppError(404,'Cancellable execution unavailable');
      await q("UPDATE approval_requests SET state='cancelled' WHERE tenant=$1 AND execution_id=$2 AND state='pending'",tenant,target);
      await audit(q,tenant,user.id,'execution.cancelled',target,requestId);
    });
    res.sendStatus(204);
  });
  org.get('/approvals', async (req,res) => {
    const {limit,offset} = page.parse(req.query);
    res.json(await query('SELECT * FROM approval_requests WHERE tenant=$1 ORDER BY created DESC LIMIT $2 OFFSET $3',res.locals.tenant,limit,offset));
  });
  org.post('/approvals/:id/:position', async (req,res) => {
    const {tenant,user,role,requestId} = res.locals;
    requireRole(role,['owner']);
    const target = id.parse(req.params.id);
    const position = z.coerce.number().int().min(0).max(11).parse(req.params.position);
    const {decision} = z.object({ decision:z.enum(['approved','rejected']) }).parse(req.body);
    await db.transaction(async q => {
      const [record] = await q("UPDATE executions SET state=state WHERE tenant=$1 AND id=$2 AND state='WAITING_FOR_APPROVAL' AND cursor=$3 AND deadline>$4 RETURNING steps",tenant,target,position,Date.now());
      if (!record) throw new AppError(409,'Approval is no longer pending');
      const [changed] = await q("UPDATE approval_requests SET state=$4,reviewer=$5,decided=$6 WHERE tenant=$1 AND execution_id=$2 AND position=$3 AND state='pending' RETURNING created",tenant,target,position,decision,user.id,Date.now());
      if (!changed) throw new AppError(409,'Approval is no longer pending');
      const next = position + 1;
      const state = decision === 'rejected' ? 'FAILED' : next >= JSON.parse(record.steps).length ? 'COMPLETED' : 'QUEUED';
      await q('UPDATE executions SET state=$3,cursor=$4 WHERE tenant=$1 AND id=$2',tenant,target,state,next);
      await q("INSERT INTO execution_steps(tenant,execution_id,position,kind,output,created) VALUES($1,$2,$3,'approval',$4,$5)",tenant,target,position,decision,Date.now());
      await audit(q,tenant,user.id,'approval.'+decision,target,requestId);
    });
    res.sendStatus(204);
  });
  org.get('/audit', async (req,res) => {
    requireRole(res.locals.role,['owner','auditor']);
    const {limit,offset} = page.parse(req.query);
    res.json(await query('SELECT * FROM audit_logs WHERE tenant=$1 ORDER BY created DESC LIMIT $2 OFFSET $3',res.locals.tenant,limit,offset));
  });
  org.get('/usage', async (req,res) => {
    const {limit,offset} = page.parse(req.query);
    const {tenant} = res.locals;
    const [organization] = await query('SELECT o.quota,o.plan,s.micros AS spending_limit FROM organizations o LEFT JOIN spending_limits s ON s.tenant=o.id WHERE o.id=$1',tenant);
    const [total] = await query('SELECT COALESCE(SUM(tokens),0) AS tokens,COALESCE(SUM(micros),0) AS micros FROM usage_records WHERE tenant=$1',tenant);
    const records = await query('SELECT * FROM usage_records WHERE tenant=$1 ORDER BY execution_id,position LIMIT $2 OFFSET $3',tenant,limit,offset);
    res.json({ organization,total,records,invoices:await query('SELECT * FROM invoices WHERE tenant=$1 ORDER BY created DESC LIMIT 25',tenant) });
  });
  org.patch('/usage', async (req,res) => {
    const {tenant,user,role,requestId} = res.locals;
    requireRole(role,['owner']);
    const body = z.object({ quota:z.number().int().min(0).max(100000000),plan:z.enum(['sandbox','team','enterprise']),spendingLimit:z.number().int().min(0).max(100000000).nullable().optional() }).parse(req.body);
    await db.transaction(async q => {
      const [current] = await q('UPDATE organizations SET quota=quota WHERE id=$1 RETURNING plan',tenant);
      await q('UPDATE organizations SET quota=$2,plan=$3 WHERE id=$1',tenant,body.quota,body.plan);
      if (body.spendingLimit === null) await q('DELETE FROM spending_limits WHERE tenant=$1',tenant);
      else if (body.spendingLimit !== undefined) await q('INSERT INTO spending_limits(tenant,micros) VALUES($1,$2) ON CONFLICT(tenant) DO UPDATE SET micros=excluded.micros',tenant,body.spendingLimit);
      if (current.plan !== body.plan) {
        await q('INSERT INTO invoices(tenant,id,plan,micros,created) VALUES($1,$2,$3,$4,$5)',tenant,randomUUID(),body.plan,{sandbox:0,team:29000000,enterprise:99000000}[body.plan],Date.now());
      }
      await audit(q,tenant,user.id,'billing.updated',tenant,requestId);
    });
    res.sendStatus(204);
  });
  app.use((_req,res) => res.status(404).json({ message:'Route unavailable',requestId:res.locals.requestId }));
  app.use((error: any,_req:express.Request,res:express.Response,_next:express.NextFunction) => {
    const status = error instanceof AppError ? error.status : error instanceof z.ZodError || error.type==='entity.parse.failed' ? 400 : error.type==='entity.too.large' ? 413 : 500;
    const message = error instanceof AppError ? error.message : status===400 ? 'Invalid request' : status===413 ? 'Request too large' : 'Internal error';
    res.status(status).json({ message, requestId:res.locals.requestId, ...(error instanceof z.ZodError ? { fields:error.issues.map(issue=>issue.path.join('.')) } : {}) });
  });
  return app;
}
