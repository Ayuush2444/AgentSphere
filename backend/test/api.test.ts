import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/api.ts';
import { openDatabase } from '../src/db.ts';
import { advance } from '../src/engine.ts';
import { modelText, validateSteps } from '../src/policy.ts';
process.env.SQLITE_PATH=':memory:';

const db = await openDatabase();
const agent = request(createApp(db,'test-only-session-key-0123456789',createHash('sha256').update('test').digest()));
const password = 'test password 123';
let owner: string, outsider: string, tenant: string, outsideTenant: string, builder: string, testAgent: string;
async function registration(email:string) {
  const session = await agent.post('/api/v1/auth/register').send({email,password,organization:email});
  assert.equal(session.status,201);
  const token = 'Bearer '+session.body.token;
  const me = await agent.get('/api/v1/me').set('Authorization',token);
  return [token,me.body.organizations[0].id];
}
function path(route:string, organization=tenant) {
  return '/api/v1/organizations/'+organization+route;
}
before(async()=>{
  [owner,tenant] = await registration('owner@test.example');
  [outsider,outsideTenant] = await registration('other@test.example');
  [builder] = await registration('builder@test.example');
  const member = await agent.post(path('/members')).set('Authorization',owner).send({email:'builder@test.example',role:'builder'});
  assert.equal(member.status,204);
  const created = await agent.post(path('/resources/agents')).set('Authorization',builder).send({name:'Test agent',config:{instructions:'Summarize synthetic data'}});
  assert.equal(created.status,201,JSON.stringify(created.body));
  testAgent = created.body.id;
});
after(()=>db.close());

test('authentication and cross-tenant isolation',async()=>{
  assert.equal((await agent.get(path('/dashboard'))).status,401);
  assert.equal((await agent.get(path('/resources/agents/'+testAgent)).set('Authorization',outsider)).status,404);
  assert.equal((await agent.get(path('/resources/agents/'+testAgent,outsideTenant)).set('Authorization',outsider)).status,404);
  assert.equal((await agent.get(path('/documents/'+randomUUID()+'/chunks')).set('Authorization',outsider)).status,404);
  assert.equal((await agent.get(path('/audit')).set('Authorization',builder)).status,403);
});
test('rejects malformed and oversized workflows',async()=>{
  const endpoint=agent.post(path('/resources/workflows')).set('Authorization',owner);
  assert.equal((await endpoint.send({name:'Loop',config:{steps:[{kind:'condition',value:'x',skip:-1}]}})).status,400);
  assert.throws(()=>validateSteps(Array.from({length:13},()=>({kind:'model',value:''}))),/between 1 and 12/);
  assert.throws(()=>modelText({tool:'uppercase'}),/Invalid model response/);
});
test('approval resumes a persisted run and retries return the same execution',async()=>{
  const workflow = await agent.post(path('/resources/workflows')).set('Authorization',builder).send({name:'Review',config:{steps:[{kind:'approval',value:'Review input'}]}});
  assert.equal(workflow.status,201);
  const route=path('/execute/workflows/'+workflow.body.id);
  const first=await agent.post(route).set('Authorization',builder).set('Idempotency-Key','review-test').send({input:'draft'});
  assert.equal(first.status,202);
  const retry=await agent.post(route).set('Authorization',builder).set('Idempotency-Key','review-test').send({input:'draft'});
  assert.equal(retry.body.id,first.body.id);
  await advance(db);
  const approvals = await agent.get(path('/approvals')).set('Authorization',owner);
  assert.equal(approvals.body[0].state,'pending');
  const decision = path('/approvals/'+first.body.id+'/0');
  assert.equal((await agent.post(decision).set('Authorization',builder).send({decision:'approved'})).status,403);
  assert.equal((await agent.post(decision).set('Authorization',owner).send({decision:'approved'})).status,204);
  assert.equal((await agent.post(decision).set('Authorization',owner).send({decision:'approved'})).status,409);
  const final = await agent.get(path('/executions/'+first.body.id)).set('Authorization',builder);
  assert.equal(final.body.state,'COMPLETED');
  assert.equal(final.body.trace[0].output,'approved');
});
test('tool allowlist and quota stop execution before side effects',async()=>{
  const tool=await agent.post(path('/resources/tools')).set('Authorization',builder).send({name:'Uppercase',config:{operation:'uppercase',enabled:true,workflows:[]}});
  const workflow=await agent.post(path('/resources/workflows')).set('Authorization',builder).send({name:'Denied tool',config:{steps:[{kind:'tool',value:tool.body.id}]}});
  const run=await agent.post(path('/execute/workflows/'+workflow.body.id)).set('Authorization',builder).send({input:'text'});
  await advance(db);
  const denied=await agent.get(path('/executions/'+run.body.id)).set('Authorization',builder);
  assert.equal(denied.body.state,'FAILED');
  assert.equal(denied.body.output,'Tool denied');
  const quota=await agent.patch(path('/usage')).set('Authorization',owner).send({quota:0,plan:'sandbox'});
  assert.equal(quota.status,204);
  const execution=await agent.post(path('/execute/agents/'+testAgent)).set('Authorization',builder).send({input:'test budget'});
  await advance(db);
  const record=await agent.get(path('/executions/'+execution.body.id)).set('Authorization',builder);
  assert.equal(record.body.state,'FAILED');
  assert.equal(record.body.output,'Organization token quota exceeded');
  const budget=await agent.patch(path('/usage')).set('Authorization',owner).send({quota:100000,plan:'sandbox',spendingLimit:0});
  assert.equal(budget.status,204);
  const bounded=await agent.post(path('/execute/agents/'+testAgent)).set('Authorization',builder).send({input:'test simulated spending'});
  assert.equal(bounded.status,202);
  await advance(db);
  const spending=await agent.get(path('/executions/'+bounded.body.id)).set('Authorization',builder);
  assert.equal(spending.body.state,'FAILED');
  assert.equal(spending.body.output,'Organization simulated spending limit exceeded');
});
test('credential storage encrypts values and omits them from resource responses',async()=>{
  const tool=await agent.post(path('/resources/tools')).set('Authorization',builder).send({name:'Storage',config:{operation:'length',enabled:false,workflows:[]}});
  const secret='synthetic-secret-value';
  const route=path('/tools/'+tool.body.id+'/secret');
  assert.equal((await agent.put(route).set('Authorization',builder).send({value:secret})).status,403);
  assert.equal((await agent.put(route).set('Authorization',owner).send({value:secret})).status,204);
  const [stored]=await db.query('SELECT encrypted FROM tool_credentials WHERE tenant=$1 AND tool_id=$2',tenant,tool.body.id);
  assert.ok(stored.encrypted);
  assert.ok(!stored.encrypted.includes(secret));
  const resource=await agent.get(path('/resources/tools/'+tool.body.id)).set('Authorization',owner);
  assert.ok(!JSON.stringify(resource.body).includes(secret));
});
test('scoped keys are tenant-bound, read-only, and immediately revocable',async()=>{
  const created=await agent.post(path('/keys')).set('Authorization',owner).send({name:'Reports'});
  assert.equal(created.status,201);
  const scoped='Bearer '+created.body.key;
  assert.equal((await agent.get(path('/executions')).set('Authorization',scoped)).status,200);
  assert.equal((await agent.get(path('/dashboard',outsideTenant)).set('Authorization',scoped)).status,404);
  assert.equal((await agent.patch(path('/usage')).set('Authorization',scoped).send({quota:10,plan:'team'})).status,403);
  assert.equal((await agent.delete(path('/keys/'+created.body.id)).set('Authorization',owner)).status,204);
  assert.equal((await agent.get(path('/executions')).set('Authorization',scoped)).status,401);
});
test('session refresh revokes old token and logout revokes its replacement',async()=>{
  const login=await agent.post('/api/v1/auth/login').send({email:'owner@test.example',password});
  assert.equal(login.status,200);
  const first='Bearer '+login.body.token;
  const refresh=await agent.post('/api/v1/auth/refresh').set('Authorization',first);
  assert.equal(refresh.status,200);
  const second='Bearer '+refresh.body.token;
  assert.equal((await agent.get('/api/v1/me').set('Authorization',first)).status,401);
  assert.equal((await agent.post('/api/v1/auth/logout').set('Authorization',second)).status,204);
  assert.equal((await agent.get('/api/v1/me').set('Authorization',second)).status,401);
});
test('prompt review gates publication and rejects stale proposals',async()=>{
  const created=await agent.post(path('/resources/prompts')).set('Authorization',builder).send({name:'Review gate',config:{text:'Initial'}});
  assert.equal(created.status,201);
  const target=path('/versions/'+created.body.id);
  const proposal=await agent.post(target).set('Authorization',builder).send({config:{text:'Second'},summary:'Clarify'});
  const stale=await agent.post(target).set('Authorization',builder).send({config:{text:'Stale'},summary:'Parallel draft'});
  assert.equal(proposal.status,201);
  assert.equal(stale.status,201);
  const history=()=>agent.get(target).set('Authorization',owner);
  assert.equal((await history()).body[0].config.text,'Initial');
  const decide=(review:string,token:string)=>agent.post(target+'/reviews/'+review).set('Authorization',token).send({decision:'approved'});
  assert.equal((await decide(proposal.body.review,builder)).status,403);
  assert.equal((await decide(proposal.body.review,owner)).status,200);
  assert.equal((await history()).body[0].config.text,'Second');
  assert.equal((await decide(stale.body.review,owner)).status,409);
  const rollback=await agent.post(target).set('Authorization',owner).send({restore:1,summary:'Restore initial instructions'});
  assert.equal(rollback.status,201);
  assert.equal((await decide(rollback.body.review,owner)).body.revision,3);
  assert.equal((await history()).body[0].config.text,'Initial');
});
