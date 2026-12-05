import { mkdirSync, writeFileSync } from 'node:fs';
import { endpoints, openapi } from '../backend/src/openapi.ts';
mkdirSync('docs/api',{recursive:true});
writeFileSync('docs/api/openapi.json',JSON.stringify(openapi,null,2)+'\n');
const item = endpoints.map(([method,path,summary])=>{
  const definition = openapi.paths[path][method] as { requestBody?: {content:Record<string,{example:unknown}>} };
  const example = definition.requestBody?.content['application/json'].example;
  return {name:summary,request:{
    method:method.toUpperCase(),
    header:example?[{key:'Content-Type',value:'application/json'}]:[],
    ...(example?{body:{mode:'raw',raw:JSON.stringify(example,null,2)}}:{}),
    url:'{{base}}'+path.replace(/\{(\w+)\}/g,'{{$1}}'),
    ...(['/auth/register','/auth/login','/auth/forgot'].includes(path)?{auth:{type:'noauth'}}:{})
  }};
});
writeFileSync('docs/api/AgentSphere.postman_collection.json',JSON.stringify({
  info:{name:'AgentSphere Local API',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
  auth:{type:'bearer',bearer:[{key:'token',value:'{{token}}',type:'string'}]},
  variable:Object.entries({base:'http://127.0.0.1:14080/api/v1',token:'',tenant:'',id:'',review:'',kind:'agents',position:'0'}).map(([key,value])=>({key,value})),item
},null,2)+'\n');
