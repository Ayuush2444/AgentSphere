export const endpoints = [
  ['post','/auth/register','Register an organization owner'],['post','/auth/login','Start a session'],
  ['post','/auth/forgot','Simulate a reset request'],['post','/auth/logout','Revoke a session'],
  ['post','/auth/refresh','Rotate a session'],['get','/me','Get current user and memberships'],['get','/admin','List organization metadata'],
  ['get','/organizations/{tenant}','Read organization settings'],['get','/organizations/{tenant}/members','List members'],
  ['get','/organizations/{tenant}/keys','List execution-reader keys'],['post','/organizations/{tenant}/keys','Create an execution-reader key'],
  ['delete','/organizations/{tenant}/keys/{id}','Revoke a key'],
  ['post','/organizations/{tenant}/members','Assign a member role'],['get','/organizations/{tenant}/dashboard','Read tenant metrics'],
  ['get','/organizations/{tenant}/resources/{kind}','List tenant resources'],['post','/organizations/{tenant}/resources/{kind}','Create resource'],
  ['get','/organizations/{tenant}/resources/{kind}/{id}','Read a resource'],['get','/organizations/{tenant}/versions/{id}','Read revisions'],
  ['patch','/organizations/{tenant}/resources/{kind}/{id}','Edit an agent, workflow, or provider'],
  ['post','/organizations/{tenant}/versions/{id}','Propose a revision or restoration'],
  ['get','/organizations/{tenant}/versions/{id}/reviews','List revision reviews'],
  ['post','/organizations/{tenant}/versions/{id}/reviews/{review}','Approve and publish or reject a proposal'],
  ['put','/organizations/{tenant}/tools/{id}/secret','Store encrypted tool credential'],
  ['post','/organizations/{tenant}/documents','Index an uploaded document'],['get','/organizations/{tenant}/documents/{id}/chunks','Read document chunks'],
  ['post','/organizations/{tenant}/documents/{id}/reindex','Re-index an uploaded source'],
  ['post','/organizations/{tenant}/retrieve','Search tenant knowledge'],['post','/organizations/{tenant}/execute/{kind}/{id}','Queue an execution'],
  ['get','/organizations/{tenant}/executions','List executions'],['get','/organizations/{tenant}/executions/{id}','Read execution and trace'],
  ['get','/organizations/{tenant}/executions/{id}/events','Stream execution snapshots for up to 30 seconds'],
  ['post','/organizations/{tenant}/executions/{id}/cancel','Cancel execution'],['get','/organizations/{tenant}/approvals','List approvals'],
  ['post','/organizations/{tenant}/approvals/{id}/{position}','Decide approval'],['get','/organizations/{tenant}/audit','List audit events'],
  ['get','/organizations/{tenant}/usage','Read usage and invoices'],['patch','/organizations/{tenant}/usage','Set quota and simulated plan']
] as const;
const examples: Record<string,unknown> = {
  '/auth/register':{email:'owner@example.test',password:'synthetic-password',organization:'Example Studio'},
  '/auth/login':{email:'owner@example.test',password:'synthetic-password'},
  '/auth/forgot':{email:'owner@example.test'},
  '/members':{email:'builder@example.test',role:'builder'},
  '/keys':{name:'Read-only integration'},
  '/resources/{kind}':{name:'Example agent',config:{instructions:'Summarize the supplied text.'}},
  '/resources/{kind}/{id}':{name:'Example agent',config:{instructions:'Summarize in two sentences.'}},
  '/versions/{id}':{config:{text:'Summarize in two sentences.'},summary:'Add length guidance'},
  '/versions/{id}/reviews/{review}':{decision:'approved'},
  '/tools/{id}/secret':{value:'synthetic-value'},
  '/documents':{name:'example.txt',content:'U3ludGhldGljIG5vdGU='},
  '/documents/{id}/reindex':{size:480,overlap:60},
  '/retrieve':{text:'release notes'},
  '/execute/{kind}/{id}':{input:'Synthetic release notes.'},
  '/approvals/{id}/{position}':{decision:'approved'},
  '/usage':{quota:100000,plan:'team',spendingLimit:50000}
};
const paths: Record<string,Record<string,unknown>> = {};
for (const [method,path,summary] of endpoints) {
  const auth = ['/auth/register','/auth/login','/auth/forgot'].includes(path);
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(match=>({ name:match[1],in:'path',required:true,schema:{ type:'string' } }));
  const example = examples[path.replace('/organizations/{tenant}','')];
  (paths[path] ??= {})[method] = {
    summary, parameters, ...(auth ? { security:[] } : {}),
    ...(['post','put','patch'].includes(method)&&example ? {requestBody:{required:true,content:{'application/json':{schema:{type:'object'},example}}}} : {}),
    responses:{ '2XX':{ description:'Successful operation' },'400':{description:'Invalid request'},'401':{description:'Authentication required'},'403':{description:'Permission denied'},'404':{description:'Resource unavailable'},'409':{description:'State conflict'},'503':{description:'Dependency unavailable'} }
  };
}
export const openapi = {
  openapi:'3.1.0',info:{title:'AgentSphere API',version:'1.0.0'},servers:[{url:'/api/v1'}],
  security:[{bearer:[]}],components:{securitySchemes:{bearer:{type:'http',scheme:'bearer',bearerFormat:'JWT'}}},paths
};
