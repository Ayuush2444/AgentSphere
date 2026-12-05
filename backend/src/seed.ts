import { randomUUID } from 'node:crypto';
import { hashPassword } from './auth.ts';
import { openDatabase } from './db.ts';
import { processRequest } from './engine.ts';

const password = process.env.DEMO_PASSWORD ?? 'AgentSphere-Demo-2026';
const db = await openDatabase();
const topics = ['Release checklist','Support routing','Onboarding guide','Incident triage'];
try {
  for (const [index, slug] of ['atlas','orbit','signal'].entries()) {
    const [existing] = await db.query('SELECT id FROM users WHERE email=$1','owner@'+slug+'.example');
    if (existing) continue;
    const org = randomUUID();
    const users = ['owner','builder','operator','auditor'].map(role=>({ role,id:randomUUID(),email:role+'@'+slug+'.example' }));
    const workflow = randomUUID();
    const tool = randomUUID();
    const approvalWorkflow = randomUUID();
    const docs = await Promise.all(topics.slice(0,index===0?4:3).map(async topic=>{
      const content=Buffer.from(slug+' '+topic+'\nUse the synthetic review queue for team decisions. Confirm scope, owner, and review date before proceeding.').toString('base64');
      return { topic,content,...await processRequest('/ingest',{name:topic+'.txt',content}) };
    }));
    await db.transaction(async query=>{
      const create = async (kind:string,name:string,config:unknown,id=randomUUID()) => {
        const data = JSON.stringify(config);
        await query('INSERT INTO resources(tenant,id,kind,name,config,created) VALUES($1,$2,$3,$4,$5,$6)',org,id,kind,name,data,Date.now());
        if (['prompts','tools'].includes(kind)) {
          for (const revision of (kind==='prompts'?[1,2]:[1])) {
            await query('INSERT INTO versions(tenant,resource_id,revision,config,summary,author,created) VALUES($1,$2,$3,$4,$5,$6,$7)',
              org,id,revision,revision===1&&kind==='prompts'?JSON.stringify({text:'Describe the review objective.'}):data,revision===1?'Initial template':'Clarify review scope',users[0].id,Date.now());
          }
        }
        return id;
      };
      await query('INSERT INTO organizations(id,name,quota) VALUES($1,$2,$3)',org,slug[0].toUpperCase()+slug.slice(1)+' AI',500000);
      for (const user of users) {
        await query('INSERT INTO users(id,email,password,platform_admin) VALUES($1,$2,$3,$4)',user.id,user.email,hashPassword(password),index===0&&user.role==='owner'?1:0);
        await query('INSERT INTO organization_members(tenant,user_id,role) VALUES($1,$2,$3)',org,user.id,user.role);
      }
      for (const topic of topics.slice(0,index===0?4:3)) {
        await create('agents',topic+' assistant',{instructions:'Summarize the supplied '+topic.toLowerCase()+' context.'});
      }
      for (const prompt of ['Summarize evidence','Review changes','Draft status','Categorize requests','Prepare announcement']) {
        await create('prompts',prompt,{text:prompt+' using the supplied organization context.'});
      }
      await create('workflows','Knowledge summary',{steps:[{kind:'retrieve',value:''},{kind:'model',value:'Summarize the context.'}]},workflow);
      await create('workflows','Publication review',{steps:[{kind:'approval',value:'Review the draft before publishing.'},{kind:'tool',value:tool}]},approvalWorkflow);
      await create('tools','Uppercase preview',{operation:'uppercase',enabled:true,workflows:[approvalWorkflow]},tool);
      for (const topic of topics.slice(0,index===0?3:2)) await create('tools',topic+' character count',{operation:'length',enabled:false,workflows:[]});
      await create('providers','Local mock',{provider:'mock',model:'gpt-4.1-mini',fallback:true});
      for (const doc of docs) {
        const id = await create('documents',doc.topic+'.txt',{checksum:doc.checksum,bytes:doc.bytes});
        await query('INSERT INTO document_payloads(tenant,document_id,content) VALUES($1,$2,$3)',org,id,doc.content);
        for (const [position,chunk] of doc.chunks.entries()) await query('INSERT INTO document_chunks(tenant,document_id,position,content,embedding) VALUES($1,$2,$3,$4,$5)',org,id,position,chunk.text,JSON.stringify(chunk.vector));
      }
      for (const [position,state] of ['COMPLETED','FAILED','WAITING_FOR_APPROVAL'].entries()) {
        const id = randomUUID();
        const now = Date.now();
        await query('INSERT INTO executions(tenant,id,resource_id,started_by,state,steps,input,output,created,deadline,idempotency) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          org,id,position===2?approvalWorkflow:workflow,users[2].id,state,JSON.stringify([{kind:'approval',value:'Review draft'},{kind:'tool',value:tool}]),'Synthetic release notes',position===1?'Synthetic provider outage':'Synthetic release notes',now-position*60000,now+86400000,'seed-'+position);
        if (position===0) {
          await query('INSERT INTO usage_records(tenant,execution_id,position,tokens,micros) VALUES($1,$2,0,123,123)',org,id);
          await query("INSERT INTO approval_requests(tenant,execution_id,position,reason,state,reviewer,created,decided) VALUES($1,$2,0,'Synthetic review','approved',$3,$4,$4)",org,id,users[0].id,now);
        }
        if (position===2) await query("INSERT INTO approval_requests(tenant,execution_id,position,reason,state,created) VALUES($1,$2,0,'Review the synthetic draft','pending',$3)",org,id,now);
      }
      await query("INSERT INTO audit_logs(tenant,id,actor,action,target,request_id,created) VALUES($1,$2,$3,'organization.seeded',$1,'seed',$4)",org,randomUUID(),users[0].id,Date.now());
    });
    console.log(JSON.stringify({ organization:slug, members:users.length, documents:docs.length }));
  }
} finally {
  await db.close();
}
