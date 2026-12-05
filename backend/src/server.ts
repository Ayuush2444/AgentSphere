import { createHash, randomBytes } from 'node:crypto';
import { createApp } from './api.ts';
import { openDatabase } from './db.ts';
import { advance } from './engine.ts';

const db = await openDatabase();
const key = process.env.SESSION_SECRET ?? randomBytes(32).toString('hex');
const secret = process.env.STORAGE_SECRET ?? randomBytes(32).toString('hex');
if (key.length < 32 || secret.length < 32) throw new Error('Secrets require 32 or more characters');
const app = createApp(db,key,createHash('sha256').update(secret).digest());
const server = app.listen(Number(process.env.PORT ?? 4000),process.env.HOST ?? '127.0.0.1');
let inFlight: Promise<void> | undefined;
const timer = process.env.REDIS_URL ? undefined : setInterval(() => {
  if (!inFlight) {
    inFlight = advance(db).catch(() => console.error(JSON.stringify({ event:'worker_error' }))).finally(() => { inFlight=undefined; });
  }
},500);
function stop() {
  if (timer) clearInterval(timer);
  server.close(async () => { await inFlight; await db.close(); });
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
