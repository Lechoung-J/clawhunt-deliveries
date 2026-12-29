import {readFileSync as read, writeFileSync as write, mkdirSync, rmSync, existsSync, readdirSync, copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readScore} from '../src/model.js';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const root=existsSync('../02_inputs/sunset.json')?'../02_inputs':'inputs';
const names=['sunset','crossing','palettes'];
for(const name of names){
  const data=JSON.parse(read(`${root}/${name}.json`));
  if(name!=='palettes') readScore(data);
  else if(data.length!==4 || data.some(c=>!c.name||!['ink','light','paper'].every(k=>/^#[0-9a-f]{6}$/i.test(c[k])))) throw Error('配色格式错误');
}
rmSync('dist',{recursive:true,force:true}); mkdirSync('dist/data',{recursive:true});
for(const name of names) copyFileSync(`${root}/${name}.json`,`dist/data/${name}.json`);
for(const file of readdirSync('src').sort()) if(/\.(css|js|html|svg)$/.test(file)) copyFileSync(`src/${file}`,`dist/${file}`);
copyFileSync('scripts/serve.mjs','dist/serve.mjs');
const files=readdirSync('dist',{recursive:true}).filter(x=>x!=='data').map(p=>p.replaceAll('\\','/')).sort();
const manifest=files.map(path=>{const b=read(`dist/${path}`); return {path,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')};});
write('dist/BUILD_MANIFEST.json',JSON.stringify(manifest,null,2)+'\n');
console.log(`Built ${files.length} self-contained files plus manifest`);
