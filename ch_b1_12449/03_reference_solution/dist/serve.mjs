import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
const i=process.argv.indexOf('--port');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  const file=path==='/'?'index.html':path.slice(1);
  const type=types[extname(file)];
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  res.setHeader('Cache-Control','no-store');
  if(!type || !/^(data\/)?[\w-]+\.\w+$/.test(file) || !['HEAD','GET'].includes(req.method)) return res.writeHead(404).end();
  try {const data=await readFile(new URL(file,import.meta.url));res.writeHead(200,{'Content-Type':type});res.end(data);}
  catch {res.writeHead(404).end();}
});
server.listen(i<0?8787:Number(process.argv[i+1]),'127.0.0.1',()=>console.log(`READY http://127.0.0.1:${server.address().port}/`));
for(const sig of ['SIGINT','SIGTERM']) process.on(sig,()=>{server.close();server.closeAllConnections();});
