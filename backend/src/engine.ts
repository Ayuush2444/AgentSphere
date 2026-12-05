import { randomUUID } from 'node:crypto';
import { AppError, assertBudget, modelText, validateSteps, type Step } from './policy.ts';
import type { Database, Query } from './db.ts';
export const processor = process.env.PROCESSOR_URL ?? 'http://127.0.0.1:8000';
export async function processRequest(path: string, payload: unknown) {
  let response: Response;
  try {
    response = await fetch(processor + path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new AppError(503, 'Processing service unavailable');
  }
  if (!response.ok) throw new AppError(response.status === 422 ? 422 : 502, 'Processing request failed');
  return response.json();
}
export async function retrieve(query: Query, tenant: string, input: string) {
  const { vector } = await processRequest('/embed', { text: input });
  if (process.env.DATABASE_URL && process.env.PGVECTOR === '1') {
    return query('SELECT document_id,position,content,1-(embedding::vector <=> $2::vector) AS score FROM document_chunks WHERE tenant=$1 AND (embedding::vector <=> $2::vector)<1 ORDER BY embedding::vector <=> $2::vector LIMIT 5',tenant,JSON.stringify(vector));
  }
  const rows = await query('SELECT document_id,position,content,embedding FROM document_chunks WHERE tenant=$1 LIMIT 10000', tenant);
  return rows.map(({ embedding, ...row }) => {
    const stored: number[] = JSON.parse(embedding);
    return { ...row, score: stored.reduce((sum, weight, index) => sum + weight * vector[index], 0) };
  }).filter(row => row.score > 0).sort((a,b) => b.score - a.score).slice(0, 5);
}
export async function enqueue(db: Database, tenant: string, user: string, kind: string, id: string, input: string, key: string) {
  const [resource] = await db.query('SELECT config FROM resources WHERE tenant=$1 AND kind=$2 AND id=$3', tenant, kind, id);
  if (!resource) throw new AppError(404, 'Resource unavailable');
  const config = JSON.parse(resource.config);
  const steps = validateSteps(kind === 'agents' ? [{ kind: 'model', value: config.instructions ?? '' }] : config.steps);
  const now = Date.now();
  const [record] = await db.query(
    'INSERT INTO executions(tenant,id,resource_id,started_by,state,steps,input,output,created,deadline,idempotency) VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10) ON CONFLICT(tenant,idempotency) DO NOTHING RETURNING *',
    tenant, randomUUID(), id, user, 'QUEUED', JSON.stringify(steps), input, now, now + 300000, key
  );
  if (record) return record;
  const [existing] = await db.query('SELECT * FROM executions WHERE tenant=$1 AND idempotency=$2', tenant, key);
  if (existing.resource_id !== id || existing.input !== input || existing.started_by !== user) throw new AppError(409, 'Idempotency key conflict');
  return existing;
}
export async function advance(db: Database) {
  const now = Date.now();
  await db.transaction(async query => {
    await query("UPDATE executions SET state='TIMED_OUT' WHERE deadline<$1 AND state IN ('QUEUED','RUNNING','WAITING_FOR_APPROVAL')", now);
    await query("UPDATE approval_requests SET state='cancelled' WHERE state='pending' AND EXISTS (SELECT 1 FROM executions e WHERE e.tenant=approval_requests.tenant AND e.id=approval_requests.execution_id AND e.state='TIMED_OUT')");
  });
  const [candidate] = await db.query("SELECT tenant,id FROM executions WHERE state='QUEUED' ORDER BY created LIMIT 1");
  if (!candidate) return;
  const [execution] = await db.query("UPDATE executions SET state='RUNNING' WHERE tenant=$1 AND id=$2 AND state='QUEUED' RETURNING *", candidate.tenant, candidate.id);
  if (!execution) return;
  const { tenant, id, cursor } = execution;
  const steps: Step[] = JSON.parse(execution.steps);
  const step = steps[cursor];
  try {
    if (step.kind === 'approval') {
      await db.transaction(async query => {
        const [locked] = await query("UPDATE executions SET state='WAITING_FOR_APPROVAL' WHERE tenant=$1 AND id=$2 AND state='RUNNING' RETURNING id", tenant, id);
        if (locked) await query("INSERT INTO approval_requests(tenant,execution_id,position,reason,state,created) VALUES($1,$2,$3,$4,'pending',$5)", tenant, id, cursor, step.value, Date.now());
      });
      return;
    }
    let output = execution.output;
    let next = cursor + 1;
    switch (step.kind) {
      case 'condition':
        if (!output.includes(step.value)) next += step.skip!;
        break;
      case 'retrieve':
        output = (await retrieve(db.query, tenant, step.value || output)).map(item => item.content).join('\n').slice(0,12000);
        break;
      case 'tool': {
        const [tool] = await db.query("SELECT config FROM resources WHERE tenant=$1 AND kind='tools' AND id=$2", tenant, step.value);
        if (!tool) throw new AppError(403, 'Tool denied');
        const config = JSON.parse(tool?.config ?? '{}');
        // Only deterministic, side-effect-free operations are executable.
        if (!config.enabled || !Array.isArray(config.workflows) || !config.workflows.includes(execution.resource_id)) {
          throw new AppError(403, 'Tool denied');
        }
        if (config.operation !== 'uppercase' && config.operation !== 'length') throw new AppError(403, 'Tool operation denied');
        output = config.operation === 'uppercase' ? output.toUpperCase().slice(0,12000) : String(output.length);
        break;
      }
      case 'model': {
        const reserve = step.value.length + output.length + 12000;
        await db.transaction(async query => {
          const [org] = await query('UPDATE organizations SET quota=quota WHERE id=$1 RETURNING quota', tenant);
          const [usage] = await query('SELECT COALESCE(SUM(tokens),0) AS total,COALESCE(SUM(micros),0) AS cost FROM usage_records WHERE tenant=$1', tenant);
          const [spending] = await query('SELECT micros FROM spending_limits WHERE tenant=$1',tenant);
          assertBudget(Number(usage.total), reserve, org.quota);
          if (spending && Number(usage.cost)+reserve>spending.micros) throw new AppError(429,'Organization simulated spending limit exceeded');
          await query('INSERT INTO usage_records(tenant,execution_id,position,tokens,micros) VALUES($1,$2,$3,$4,$4)', tenant, id, cursor, reserve);
        });
        const [provider] = await db.query("SELECT config FROM resources WHERE tenant=$1 AND kind='providers' ORDER BY created DESC LIMIT 1", tenant);
        const config = JSON.parse(provider?.config ?? '{}');
        output = modelText(await processRequest('/generate', { instruction: step.value, input: output, ...config }));
        break;
      }
    }
    await db.transaction(async query => {
      const [updated] = await query("UPDATE executions SET state=$3,output=$4,cursor=$5 WHERE tenant=$1 AND id=$2 AND state='RUNNING' AND cursor=$6 RETURNING id",
        tenant, id, next >= steps.length ? 'COMPLETED' : 'QUEUED', output, next, cursor);
      if (updated) await query('INSERT INTO execution_steps(tenant,execution_id,position,kind,output,created) VALUES($1,$2,$3,$4,$5,$6)', tenant, id, cursor, step.kind, output, Date.now());
      if (step.kind === 'model') {
        const tokens = step.value.length + execution.output.length + output.length;
        await query('UPDATE usage_records SET tokens=$4,micros=$4 WHERE tenant=$1 AND execution_id=$2 AND position=$3', tenant, id, cursor, tokens);
      }
    });
  } catch (error) {
    await db.query("UPDATE executions SET state='FAILED',output=$3 WHERE tenant=$1 AND id=$2 AND state='RUNNING'", tenant, id, error instanceof AppError ? error.message : 'Execution failed');
  }
}
