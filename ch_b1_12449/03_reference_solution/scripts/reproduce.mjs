// Rebuild outside the package. All outputs live under explicitly new directories.
import {existsSync,readFileSync as read, writeFileSync as write, mkdirSync, mkdtempSync, cpSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
const src=fileURLToPath(new URL('../',import.meta.url));
const arg=(key,alt)=>process.argv.includes(key)?resolve(process.argv[process.argv.indexOf(key)+1]):alt;
const scratch=mkdtempSync(join(tmpdir(),'groove-test-'));
const build=arg('--build',join(scratch,'build')),dist=arg('--dist',join(scratch,'dist')),out=arg('--out',join(scratch,'result'));
const copies=arg('--copies',join(scratch,'evidence_screenshots'));
for(const p of [build,dist]){if(existsSync(p)&&readdirSync(p).length)throw Error('Use an empty directory for '+basename(p));mkdirSync(p,{recursive:true});}
mkdirSync(join(out,'evidence'),{recursive:true});
const log={node:process.version,platform:process.platform,arch:process.arch,source:basename(build),isolated:basename(dist),emptyDirs:true,emptyCache:true,offline:true,commands:[]};
const save=()=>write(join(out,'evidence','clean_install_log.json'),JSON.stringify(log,null,2)+'\n');
const env={...process.env,npm_config_cache:join(scratch,'empty-cache'),npm_config_offline:'true',npm_config_audit:'false',npm_config_fund:'false',npm_config_update_notifier:'false',NO_COLOR:'1'};
function run(cmd,args,label=[cmd,...args].join(' ')){
  const r=spawnSync(cmd,args,{cwd:build,env,encoding:'utf8',timeout:150000});
  const output=((r.stdout??'')+(r.stderr??'')).trim().replaceAll(build,'<build>').replaceAll(scratch,'<scratch>').replaceAll(src,'<source>/');
  log.commands.push({command:label,exitCode:r.status,output});save();console.log(label,r.status,output);
  if(r.error||r.status!==0)throw Error(label+' failed');return output;
}
function index(root){
  return readdirSync(root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(x=>join(x.parentPath,x.name).slice(root.length+1)).sort().map(path=>{
    const bytes=read(join(root,path));return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
}
for(const item of ['src','test','scripts','package.json','package-lock.json'])cpSync(join(src,item),join(build,item),{recursive:true});
cpSync(resolve(src,'../02_inputs'),join(build,'inputs'),{recursive:true});
log.buildInputs=index(build);log.npm=run('npm',['--version']);
run('npm',['ci']);run('npm',['run','build']);run('npm',['test']);
const rebuilt=index(join(build,'dist')),delivered=index(join(src,'dist'));
cpSync(join(build,'dist'),dist,{recursive:true});
const transferred=index(dist);
log.comparison={identical:isDeepStrictEqual(rebuilt,delivered)&&isDeepStrictEqual(rebuilt,transferred),delivered,rebuilt,transferred};save();
if(!log.comparison.identical)throw Error('Artifacts differ');
run(process.execPath,['scripts/verify.mjs','--dist',dist,'--out',out,'--copies',copies], 'node scripts/verify.mjs --dist <isolated> --out <result> --copies <copies>');
console.log('Verification evidence:',out);
