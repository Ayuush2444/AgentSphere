import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const api = 'http://127.0.0.1:'+(process.env.COMPOSE_API_PORT??'14080');
async function request(path:string,token='',body?: unknown,key?: string) {
  const response=await fetch(api+path,{method:body===undefined?'GET':'POST',
    headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const data=await response.json();
  console.log(JSON.stringify({path,status:response.status,requestId:response.headers.get('x-request-id')}));
  return {status:response.status,data};
}
const ready=await request('/readiness');
assert.equal(ready.status,200);
const password=process.env.DEMO_PASSWORD??'AgentSphere-Demo-2026';
const login=await request('/api/v1/auth/login','',{email:'owner@atlas.example',password});
assert.equal(login.status,200);
const token=login.data.token;
const {data:me}=await request('/api/v1/me',token);
const tenant=me.organizations[0].id;
const base='/api/v1/organizations/'+tenant;
const {data:rows}=await request(base+'/resources/workflows',token);
const workflow=rows.find((row:{name:string})=>row.name==='Knowledge summary');
assert.ok(workflow);
const retrieval=await request(base+'/retrieve',token,{text:'atlas release checklist'});
assert.equal(retrieval.status,200);
assert.ok(retrieval.data.some((row:{content:string})=>row.content.includes('atlas Release checklist')));
assert.ok(retrieval.data.every((row:{content:string})=>!row.content.startsWith('orbit')&&!row.content.startsWith('signal')));
const key=randomUUID();
const inputs={input:'release checklist'};
const first=await request(base+'/execute/workflows/'+workflow.id,token,inputs,key);
assert.equal(first.status,202);
const retry=await request(base+'/execute/workflows/'+workflow.id,token,inputs,key);
assert.equal(retry.data.id,first.data.id);
for (let attempt=0;attempt<20;attempt++) {
  const execution=await request(base+'/executions/'+first.data.id,token);
  if (execution.data.state==='COMPLETED') {
    assert.equal(execution.data.trace.length,2);
    assert.match(execution.data.output,/Mock response/);
    console.log(JSON.stringify({status:'passed',retrieved:retrieval.data.length,state:execution.data.state,steps:execution.data.trace.length}));
    process.exit(0);
  }
  assert.notEqual(execution.data.state,'FAILED',JSON.stringify(execution.data));
  await delay(600);
}
throw new Error('The worker did not complete the execution within the verification window');
