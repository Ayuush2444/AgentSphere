import { createHash } from 'node:crypto';
import { mkdirSync,readFileSync,readdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';

const roots=['backend/src','backend/migrations','frontend/app','frontend/components','processor'];
function list(directory:string):string[]{
  return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
    const path=join(directory,entry.name);
    if(entry.isDirectory()) return entry.name==='__pycache__'?[]:list(path);
    return /\.(ts|tsx|css|py|sql)$/.test(path)?[path]:[];
  });
}
const watched=[...roots.flatMap(list),'backend/package-lock.json','frontend/package-lock.json','requirements.txt','compose.yaml'].sort();
const files=Object.fromEntries(watched.map(path=>[path.replaceAll('\\','/'),createHash('sha256').update(readFileSync(path)).digest('hex')]));
const digest=createHash('sha256').update(JSON.stringify(files)).digest('hex');
mkdirSync('reports/releases',{recursive:true});
const target='reports/releases/'+digest+'.json';
try {
  writeFileSync(target,JSON.stringify({digest,files},null,2)+'\n',{flag:'wx'});
} catch(error) {
  if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;
}
console.log(target);
