// Read-only package audit. Run before generating any new evidence in the package.
import {readFileSync as read,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,relative} from 'node:path';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../',import.meta.url));
const json=p=>JSON.parse(read(join(root,p),'utf8'));
const digest=b=>createHash('sha256').update(b).digest('hex');
const files=readdirSync(root,{recursive:true,withFileTypes:true});
const actual=new Map(),problems=[];
for(const entry of files){
  const path=relative(root,join(entry.parentPath,entry.name)).replaceAll('\\','/');
  if(entry.isSymbolicLink())problems.push('link '+path);
  if(!entry.isFile()||path==='MANIFEST.sha256.json')continue;
  const bytes=read(join(root,path));actual.set(path,{bytes:bytes.length,sha256:digest(bytes)});
  if(bytes.includes(Buffer.from('/'+'Users'+'/')))problems.push('absolute path '+path);
  if(!path.endsWith('.png')){
    const text=bytes.toString();
    const suspect=/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:AKIA[A-Z0-9]{16}|gh[pousr]_[a-zA-Z0-9]{20,}|sk-[\w-]{25,})\b|(?:api[-_]?key|password|access_token|authorization|cookie)\s*[:=]\s*["']?[^\s"']{9,}/i;
    if(suspect.test(text))problems.push('sensitive pattern '+path);
  }
}
const manifest=json('MANIFEST.sha256.json');
const listed=new Set();
for(const f of manifest.files){
  const a=actual.get(f.path);if(listed.has(f.path)||!a||a.bytes!==f.bytes||a.sha256!==f.sha256)problems.push('digest '+f.path);
  listed.add(f.path);
}
for(const p of actual.keys())if(!listed.has(p))problems.push('extra '+p);
const sum=Array.from(actual.values()).reduce((v,f)=>v+f.bytes,0);
if(sum!==manifest.summary.totalBytes||actual.size!==manifest.summary.fileCount)problems.push('summary');
const rubric=json('04_rubric/rubric.json'),trace=json('04_rubric/requirement_trace.json'),cases=json('04_rubric/test_cases.json');
const report=json('04_rubric/evidence/assertion_log.json');
const shots=json('04_rubric/evidence/screenshots.json');
if(rubric.items.reduce((v,r)=>v+r.weight,0)!==100)problems.push('weights');
if(!report.pass||report.total!==report.assertions.length||report.assertions.some(t=>!t.pass))problems.push('tests');
for(const row of trace){
  for(const p of [...row.documents,...row.inputs,...row.modules])if(!actual.has(p))problems.push('missing '+p);
  for(const id of row.criteria)if(!rubric.items.some(r=>r.id===id&&r.requests.includes(row.id)))problems.push('criterion '+id);
  for(const c of row.cases)if(!cases.some(t=>t.id===c)||!report.assertions.some(t=>t.caseId===c))problems.push('case '+c);
}
for(const entry of rubric.items)for(const req of entry.requests)if(!trace.some(t=>t.id===req&&t.criteria.includes(entry.id)))problems.push('reverse '+req);
for(const t of report.assertions)if(!shots.some(f=>f.path===t.screenshot&&f.viewport===t.viewport))problems.push('image '+t.step);
for(const f of shots)for(const p of ['04_rubric/'+f.path,f.path.replace('screenshots/','evidence_screenshots/')])if(actual.get(p)?.sha256!==f.sha256)problems.push('image digest '+p);
const self=json('04_rubric/sha256_selfcheck.json');
for(const f of self.modules)if(actual.get(f.path)?.sha256!==f.sha256)problems.push('source digest '+f.path);
for(const f of json('03_reference_solution/dist/BUILD_MANIFEST.json'))if(actual.get('03_reference_solution/dist/'+f.path)?.sha256!==f.sha256)problems.push('dist digest '+f.path);
console.log(JSON.stringify({files:actual.size,bytes:sum,modules:self.modules.length,requests:trace.length,rules:rubric.items.length,cases:cases.length,images:shots.length,assertions:report.total,differences:problems.length,problems},null,2));
if(problems.length)process.exitCode=1;
