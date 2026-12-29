// A small DevTools pipe client for the local test tab. No driver downloads or debugging port.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createInterface} from 'node:readline';
export const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function serve(dist){
  const child=spawn(process.execPath,['serve.mjs','--port','0'],{cwd:resolve(dist),stdio:['ignore','pipe','inherit']});
  const [line]=await once(createInterface({input:child.stdout}),'line');
  if(!line.startsWith('READY '))throw Error('Local server failed');
  return {url:line.slice(6),stop:async()=>{const done=once(child,'exit');child.kill('SIGTERM');return (await done)[0];}};
}
export async function chrome(url,width,height){
  const exe=process.env.CHROME_BIN || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  const profile=mkdtempSync(join(tmpdir(),'groove-'));
  const proc=spawn(exe,['--headless=new','--remote-debugging-pipe','--no-first-run','--no-default-browser-check',
    '--disable-extensions','--disable-sync','--disable-component-update','--disable-default-apps','--disable-background-networking',
    '--disable-client-side-phishing-detection','--metrics-recording-only','--disable-breakpad','--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--mute-audio',`--user-data-dir=${profile}`,'about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  await once(proc,'spawn');
  const audio={oscillators:0,contexts:0};
  const req=[],errors=[],external=[],pending=new Map();let id=0,tail='',sessionId;
  function call(method,params={},tab=sessionId){
    const n=++id;
    return new Promise((ok,bad)=>{
      const timer=setTimeout(()=>{pending.delete(n);bad(Error('Timeout '+method));},15000);
      pending.set(n,m=>{clearTimeout(timer);if(m.error)bad(Error(method+' '+m.error.message));else ok(m.result);});
      proc.stdio[3].write(JSON.stringify({id:n,method,params,...(tab?{sessionId:tab}:{})})+'\0');
    });
  }
  proc.stdio[4].setEncoding('utf8');proc.stdio[4].on('data',data=>{
    const pieces=(tail+data).split('\0');tail=pieces.pop();
    for(const text of pieces){
      const m=JSON.parse(text),p=m.params;
      if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);continue;}
      if(m.sessionId!==sessionId)continue;
      if(m.method==='WebAudio.audioNodeCreated'&&p.node.nodeType==='Oscillator')audio.oscillators++;
      if(m.method==='WebAudio.contextCreated')audio.contexts++;
      if(m.method==='Fetch.requestPaused'){
        const local=p.request.url.startsWith(url);
        if(!local)external.push(p.request.url);
        call(local?'Fetch.continueRequest':'Fetch.failRequest',{requestId:p.requestId,...(local?{}:{errorReason:'BlockedByClient'})}).catch(e=>errors.push(String(e)));
      }
      if(m.method==='Network.requestWillBeSent')req.push({method:p.request.method,url:p.request.url,local:p.request.url.startsWith(url)});
      if(m.method==='Network.responseReceived'&&p.response.status>=400)errors.push('HTTP '+p.response.status);
      if(m.method==='Network.loadingFailed')errors.push('requestfailed '+p.errorText);
      if(m.method==='Runtime.exceptionThrown')errors.push('pageerror '+(p.exceptionDetails.exception?.description??p.exceptionDetails.text));
      if(m.method==='Runtime.consoleAPICalled')errors.push('console '+p.type+' '+p.args.map(a=>a.value??a.description).join(' '));
      if(m.method==='Log.entryAdded'&&['error','warning'].includes(p.entry.level))errors.push(p.entry.level+' '+p.entry.text);
    }
  });
  async function close(){
    let code=proc.exitCode;
    if(code===null){const end=once(proc,'exit');await call('Browser.close',{},null);[code]=await end;}
    rmSync(profile,{recursive:true,force:true,maxRetries:4});return code;
  }
  try{
    const version=(await call('Browser.getVersion')).product;
    const page=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');
    sessionId=(await call('Target.attachToTarget',{targetId:page.targetId,flatten:true})).sessionId;
    for(const name of ['Page','Runtime','Log','Network','Fetch','WebAudio'])await call(name+'.enable');
    await call('Network.setCacheDisabled',{cacheDisabled:true});
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    const evaluate=async(expression)=>{
      const v=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
      if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description??v.exceptionDetails.text);
      return v.result.value;
    };
    async function until(expression){
      for(let n=0;n<150;n++){if(await evaluate(expression))return;await delay(30);}
      throw Error('Wait failed '+expression+' '+errors.join(' '));
    }
    async function go(suffix){
      await call('Page.navigate',{url:url+suffix});
      await until(`location.href===${JSON.stringify(url+suffix)} && document.readyState==='complete' && !!window.vinyl`);
      await evaluate('document.fonts.ready.then(()=>true)');await delay(80);
    }
    async function click(selector){
      const xy=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:e.contains(document.elementFromPoint(x,y))};})()`);
      if(!xy.hit)throw Error('Occluded '+selector);
      for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:xy.x,y:xy.y,button:'left',clickCount:1});
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    }
    const screen=async()=>Buffer.from((await call('Page.captureScreenshot',{format:'png',fromSurface:true})).data,'base64');
    return {call,close,evaluate,go,until,click,screen,req,errors,external,version,audio};
  }catch(e){await close();throw e;}
}
