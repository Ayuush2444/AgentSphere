import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { writeFile } from 'node:fs/promises';
import { openDatabase } from './db.ts';
import { advance } from './engine.ts';

if (!process.env.REDIS_URL || !process.env.DATABASE_URL) throw new Error('Redis and PostgreSQL are required for the separate worker');
const db = await openDatabase();
const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest:null });
const queue = new Queue('agentsphere-executions',{connection:redis});
const worker = new Worker(queue.name,async()=>{
  await advance(db);
  await writeFile('/tmp/agentsphere-worker-heartbeat','ready');
},{connection:redis,concurrency:1});
function error() { console.error(JSON.stringify({ event:'redis_worker_error' })); }
queue.on('error',error);
worker.on('error',error);
worker.on('failed',error);
await queue.upsertJobScheduler('process-durable-executions',{every:750},{
  name:'process-pending',data:{},opts:{removeOnComplete:100,removeOnFail:100}
});
async function close() {
  await worker.close();
  await queue.close();
  await redis.quit();
  await db.close();
}
process.once('SIGINT',()=>void close());
process.once('SIGTERM',()=>void close());
