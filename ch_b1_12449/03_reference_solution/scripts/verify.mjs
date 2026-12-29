import {mkdirSync,writeFileSync as write,readFileSync as read,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {serve,chrome,delay} from './chrome.mjs';
import {decode,optics} from './pixels.mjs';
const arg=(key,defaultValue)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:defaultValue;
const dist=resolve(arg('--dist','dist')),out=resolve(arg('--out','verification')),copies=arg('--copies',null);
const temp=mkdtempSync(join(tmpdir(),'groove-fixtures-'));
for(const dir of [join(out,'evidence'),join(out,'screenshots'),copies].filter(Boolean))mkdirSync(dir,{recursive:true});
const dump=(name,data)=>write(join(out,'evidence',name+'.json'),JSON.stringify(data,null,2)+'\n');
const hash=data=>createHash('sha256').update(data).digest('hex');
const tests=[],screens=[],traffic=[],consoleLog=[],sessions=[];
const server=await serve(dist);
const first=JSON.parse(read(join(dist,'data/sunset.json'))), second=JSON.parse(read(join(dist,'data/crossing.json')));
const nonVisual=s=>{const {color,sound,...rest}=s;return rest;};
async function verify(width,height){
  const viewport=`${width}x${height}`;
  const c=await chrome(server.url,width,height);
  const {evaluate:ev,click}=c;
  let input='',shot='',step=0,frame=0,group='',box,pixel,png;
  const val=()=>ev('vinyl.read()');
  const advance=async n=>ev(`vinyl.advance(${n})`);
  const key=async(code,key,windowsVirtualKeyCode)=>{
    for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode});
  };
  async function select(side){
    await ev(`(()=>{const el=document.querySelector('#score');el.value='${side}';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  async function capture(id,name,operation,decodePixels=false){
    group=id;input=operation;
    const state=await val();frame=state.frame;
    const filename=`${viewport}_${name}.png`;shot=`screenshots/${filename}`;
    png=await c.screen();write(join(out,shot),png);if(copies)write(join(copies,filename),png);
    if(png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height)throw Error('Unexpected viewpoint');
    pixel=decodePixels?optics(decode(png),box):null;
    const ui=await ev(`(()=>{
      const txt=id=>document.getElementById(id).textContent;
      return {rpm:txt('rpm'),frame:Number(txt('frame')),title:txt('title'),beat:txt('beat'),meter:txt('meter'),bpm:txt('bpm'),side:txt('side'),
        arm:document.querySelector('#arm').transform.baseVal.getItem(0).angle,peak:document.querySelector('#peak').classList.contains('lit'),
        colors:[...document.querySelectorAll('#swatches button')].map(e=>e.ariaPressed),step:!document.querySelector('#step').disabled,
        time:txt('time'),state:txt('status'),button:txt('play'),sound:document.querySelector('#sound').ariaPressed};})()`);
    screens.push({viewport,caseId:id,frame,input,mode:state.mode,side:state.side,path:shot,sha256:hash(png)});
    const b=state.current,pad=n=>String(n).padStart(2,'0');
    const expected={rpm:state.rpm.toFixed(1),frame,title:state.title,beat:pad(b.pos)+' / '+pad(b.meter),meter:b.meter+'/4',bpm:b.bpm+' BPM',side:state.side,
      arm:state.arm,peak:state.flashes.length>0,colors:[0,1,2,3].map(i=>String(i===state.color)),step:['pause','ready'].includes(state.mode),
      time:`${pad(Math.floor(frame/3600))}:${pad(Math.floor(frame/60)%60)}.${pad(Math.floor(frame%60*100/60))}`,
      state:({pause:'已暂停',play:state.contact?'播放中':'落针中',ready:'待机',end:'已结束'})[state.mode],button:state.mode==='play'?'暂停':'播放',sound:String(state.sound)};
    const diff=Object.keys(expected).filter(k=>k==='arm'?Math.abs(expected.arm-ui.arm)>.00001:!same(expected[k],ui[k]));
    check('页面各项与帧快照不同的字段',[],diff);
    return state;
  }
  function check(metric,expected,actual,tolerance=0){
    const pass=typeof expected==='number'?Number.isFinite(actual)&&Math.abs(expected-actual)<=tolerance:same(expected,actual);
    const entry={viewport,step:++step,caseId:group,frame,input,metric,expected,actual,tolerance,screenshot:shot,pass};
    tests.push(entry);if(!pass)console.error('FAIL',entry);
  }
  async function file(content,reason){
    const path=join(temp,'score.json');write(path,typeof content==='string'?content:JSON.stringify(content));
    const {root}=await c.call('DOM.getDocument');const {nodeId}=await c.call('DOM.querySelector',{nodeId:root.nodeId,selector:'#file'});
    await c.call('DOM.setFileInputFiles',{files:[path],nodeId});
    await c.until(reason?`!document.querySelector('#notice').hidden && document.querySelector('#notice').textContent.includes('${reason}')`:"vinyl.read().side==='C'");
  }
  try{
    await c.go('?clock=manual');
    box=await ev(`document.querySelector('#deck').getBoundingClientRect().toJSON()`);
    const initial=await capture('T01','00-ready','全新配置打开默认段落',true);
    const ref=pixel,empty=hash(png);
    check('初态',[0,0,0,0,false,0,0,'ready','A',0],[initial.frame,initial.arm,initial.angle,initial.rpm,initial.contact,initial.arcs.length,initial.peakCount,initial.mode,initial.side,initial.color]);
    check('盘标红通道与黑胶的亮度差 ≥ 100',true,pixel.sample(65,275)-pixel.sample(126,275)>100);
    check('待机彩色痕迹采样数',0,[93,127,161,195].reduce((n,r)=>n+pixel.coverage(r),0));
    const layout=await ev(`(()=>{
      const list=['header','.machine','.deck','.panel','#track','#scope','.stats','.colors','.transport','footer'];
      const rect=sel=>document.querySelector(sel).getBoundingClientRect();const bad=[];
      for(const k of list){const r=rect(k);if(r.left<0||r.top<0||r.bottom>innerHeight||r.right>innerWidth||!r.height)bad.push(k);}
      for(const [a,b] of [['header','.machine'],['.machine','footer'],['#track','#scope'],['#scope','.stats'],['.stats','.colors'],['.colors','.transport']])if(rect(a).bottom>rect(b).top)bad.push(a+b);
      for(const e of document.querySelectorAll('main button,select')){const r=e.getBoundingClientRect();if(!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))bad.push(e.id||e.title);}
      if(document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight)bad.push('scroll');
      return bad;})()`);
    check('越界、遮挡或不可点击区域',[],layout);
    await click('#play');await advance(1);
    const frame1=await capture('T02','01-first','播放 +1 帧');const firstHash=hash(png);
    check('进入起臂',[1,'play',true],[frame1.frame,frame1.mode,frame1.arm>0]);
    await key('ArrowRight','ArrowRight',39);check('运行中禁止单步',true,same(frame1,await val()));
    await advance(34);const pre=await capture('T02','02-lift','继续至 F35');
    check('落针前转速、角度、刻痕',[0,0,0],[pre.rpm,pre.angle,pre.arcs.length]);
    await advance(1);const at=await capture('T02','03-contact','F36 落针',true);
    check('接触时刻',[36,25,0,true,16],[at.frame,at.arm,at.rpm,at.contact,at.arcs.length]);
    const tip=Math.atan2(-22*Math.sin(25*Math.PI/180)+330*Math.cos(25*Math.PI/180)-148,337-22*Math.cos(25*Math.PI/180)-330*Math.sin(25*Math.PI/180))*180/Math.PI;
    const bands=first.beats[0].energy.filter((v,i)=>[.25,.5,.75].some(f=>pixel.warm(93+i*6.8,tip+23*v*f)));
    check('从独立针尖角沿 16 个半径采到有色短弧的频段数',16,bands.length);
    check('首拍 16 弧长误差最大值（度）',0,Math.max(...first.beats[0].energy.map((v,i)=>Math.abs(at.arcs[i].span-v*23))),1e-8);
    await advance(24);const mid=await capture('T02','04-mid','F60 半程');check('半程 RPM',16.65,mid.rpm,.001);
    await advance(24);const steady=await capture('T02','05-speed','F84 进入稳态',true);const observed=pixel.heading(ref);
    check('稳态 RPM',33.3,steady.rpm,.333);check('累计角（度）',81.585,steady.angle,1e-6);check('截图拟合盘标角（度）',81.585,observed,.7);
    await advance(60);await click('#play');await advance(19);
    const paused=await capture('T03','06-pause','继续 60 帧，暂停，尝试再走 19 帧',true);const still=hash(png);
    check('暂停冻结',[144,'pause'],[paused.frame,paused.mode]);check('一秒转角折合 RPM',33.3,(paused.angle-steady.angle)/6,.333);
    const seen=pixel.heading(ref);check('截图转角折合 RPM',33.3,(seen-observed)/6,.333);
    await delay(110);check('静置后整屏 PNG 的 SHA-256',still,hash(await c.screen()));
    await click('#step');const stepped=await capture('T03','07-step','点击单步一次');
    check('单步后的帧号、状态',[145,'pause'],[stepped.frame,stepped.mode]);check('单步角度增量',3.33,stepped.angle-paused.angle,.0001);
    await click('#replay');await advance(1);const replay=await capture('T04','08-replay','重播 +1 帧');
    check('重播首帧快照一致',true,same(frame1,replay));check('重播首帧 PNG',firstHash,hash(png));
    await advance(550);await click('#reset');const reset=await capture('T04','09-reset','有八拍刻痕时复位');
    check('复位快照一致',true,same(initial,reset));check('复位待机 PNG',empty,hash(png));
    await click('#reset');check('重复复位无变化',empty,hash(await c.screen()));
    await click('#play');await advance(1);const again=await capture('T04','10-again','复位后播放 +1 帧');
    check('再次播放首帧快照一致',true,same(frame1,again));check('复位再播首帧 PNG',firstHash,hash(png));
    await select('B');const fresh=await capture('T05','10b-switch','运行中切换至 B');
    check('换片即时归位',['B','ready',0,0,0],[fresh.side,fresh.mode,fresh.arm,fresh.frame,fresh.arcs.length]);
    await click('#play');await advance(275);await click('#play');
    const before=await capture('T05','11-before','运行中选 B，播放到 F275 并暂停',true);
    function pulse(s){return [s.frame,s.current.bpm,s.current.meter,s.current.pos,s.peakCount,s.burstCount,s.pulseAge];}
    check('突变前',[275,120,4,4,0,0,[]],pulse(before));check('脉冲起始半径的彩色角采样',0,pixel.coverage(88));
    await click('#step');const peak=await capture('T05','12-peak','单步至 F276',true);
    check('拍号突变同帧双触发',[276,150,3,1,1,1,[0]],pulse(peak));
    check('F276 起始光环有色角度数',360,pixel.coverage(88),15);
    check('截留八拍、128 道弧',[8,128],[peak.marks.length,peak.arcs.length]);
    const burstHash=hash(png);await advance(80);check('暂停重绘不重发',true,same(peak,await val()));check('暂停重绘同屏',burstHash,hash(await c.screen()));
    await click('#step');const after=await capture('T05','13-after','单步至 F277',true);
    check('突变后',[277,150,3,1,1,1,[1]],pulse(after));check('起始半径无重复光环',0,pixel.coverage(88));
    await click('#play');await advance(35);await click('#play');const fade=await capture('T05','14-fade','恢复 35 帧至 F312，暂停');
    check('脉冲消退且未重发',[312,1,1,[]],[fade.frame,fade.peakCount,fade.burstCount,fade.flashes]);
    const changes=[];
    for(const i of [2,3,4,2,2]){await click(`#swatches button:nth-child(${i})`);const s=await val();changes.push([s.color,same(nonVisual(s),nonVisual(fade))]);}
    await click('#sound');const blue=await capture('T06','15-blue','蓝绿紫配色逐项切换，重复选蓝，关闭声音',true);
    check('依次换色，进度不变',[[1,true],[2,true],[3,true],[1,true],[1,true]],changes);
    check('蓝色盘标像素与静音',[true,false],[pixel.sample(67,35,2)>pixel.sample(67,35),blue.sound]);
    const invalid=[['{','JSON 格式错误'],[' '.repeat(262145),'超过 256 KiB']];
    for(const [edit,msg] of [[d=>d.beats[0].energy.pop(),'16 个频段'],[d=>d.beats[0].energy[2]=2,'能量须在'],[d=>d.beats[1].offset=0,'时间与前拍不连续']]){const data=structuredClone(second);edit(data);invalid.push([data,msg]);}
    for(const [i,[data,reason]] of invalid.entries()){
      await file(data,reason);
      const kept=await capture('T07',`16-invalid-${i+1}`,'暂停时导入'+['损坏 JSON','超长文件','15 个频段','能量越界','重复拍点'][i]);
      const message=await ev(`document.querySelector('#notice span').textContent`);
      check('可见原因包含指定文字且快照未变',[reason,true],[message.includes(reason)?reason:message,same(blue,kept)]);
    }
    await click('#notice button');await file({...first,title:'庭院练习'});
    const imported=await capture('T07','17-local','关闭提示，导入有效的自制本地表');
    check('有效文件恢复',['C','庭院练习',0,1956,true],[imported.side,imported.title,imported.frame,imported.end,await ev(`document.querySelector('#notice').hidden`)]);
    await click('#play');await advance(55);const custom=await capture('T07','17b-local-playing','播放有效导入表至 F55');check('自选表可落针并留痕',[55,16],[custom.frame,custom.arcs.length]);
    await file('{','JSON 格式错误');await advance(11);
    const running=await capture('T07','17c-running-error','播放中导入损坏 JSON，继续 11 帧');
    check('保留当前表并继续播放',['C','play',66,32],[running.side,running.mode,running.frame,running.arcs.length]);
    await select('B');await click('#play');await advance(276);await click('#reset');
    const secondReset=await capture('T08','18-restore','从导入表换回 B，高潮时复位');
    check('复位保留输入、颜色、静音，清空瞬态',['B',1,false,0,0,0,0,0,0,0],[secondReset.side,secondReset.color,secondReset.sound,secondReset.arm,secondReset.frame,secondReset.rpm,secondReset.arcs.length,secondReset.flashes.length,secondReset.burstCount,secondReset.peakCount]);
    await click('#replay');await advance(1200);const end=await capture('T08','19-end','重播并走过末帧');
    check('停止不越界',[852,'end',0,0,128,1,1],[end.frame,end.mode,end.arm,end.rpm,end.arcs.length,end.peakCount,end.burstCount]);
    await click('#replay');await advance(1);const restart=await capture('T08','19b-restart','曲终重播，推进 1 帧');
    check('曲终仍可重播',['B',1,'play',0,0],[restart.side,restart.frame,restart.mode,restart.peakCount,restart.arcs.length]);
    await select('A');await click('#help');await key('ArrowRight','ArrowRight',39);
    const help=await capture('T09','20-guide','打开说明，右箭头不操作唱盘');
    check('说明开启不抢键',['ready',0,true],[help.mode,help.frame,await ev(`document.querySelector('#guide').open`)]);
    await click('#close');await key('ArrowRight','ArrowRight',39);const inc=await capture('T09','20b-key-step','关说明，右箭头单步');
    check('键盘单步',[1,'pause'],[inc.frame,inc.mode]);
    await key('KeyR','r',82);const zero=await capture('T09','20c-key-reset','R 键复位');
    check('键盘复位',[0,'ready'],[zero.frame,zero.mode]);
    await key('Space',' ',32);await advance(1236);await key('Space',' ',32);const aPeak=await capture('T09','21-sunset','键盘单步、复位、空格播放，正常段 F1236 空格暂停');
    check('键盘操作与常规高潮',[1236,1,1,'pause'],[aPeak.frame,aPeak.peakCount,aPeak.burstCount,aPeak.mode]);
    await c.go('');const defaults=await capture('T09','21b-reload','刷新并回到实时时钟入口');
    check('刷新恢复默认设置',true,same(initial,defaults));
    const voicesBefore=c.audio.oscillators;await click('#play');await c.until('vinyl.read().frame>=90');await click('#play');
    const live=await capture('T09','22-live','刷新，使用真实动画时钟播放超过 90 帧，暂停');
    check('实时时钟实际推进且可暂停',true,live.frame>=90&&live.mode==='pause');check('实时稳态 RPM',33.3,live.rpm,.333);
    await delay(120);check('真实播放建立合成声部',true,c.audio.oscillators>voicesBefore);check('真实暂停快照一致',true,same(live,await val()));
    group='T10';input='逐项复核当前视口的请求、例外和日志';
    check('外链与被拦截请求',[0,0],[c.req.filter(r=>!r.local).length,c.external.length]);
    check('控制台、未捕获异常、请求失败及警告',[],c.errors);check('数据表均有本地请求',true,['sunset','crossing','palettes'].every(n=>c.req.some(r=>r.url.endsWith(`/data/${n}.json`))));
  }finally{
    const exitCode=await c.close();sessions.push({viewport,version:c.version,freshProfile:true,cache:false,audio:c.audio,exitCode});
    traffic.push({viewport,requests:c.req,blocked:c.external});consoleLog.push({viewport,entries:c.errors});
    console.log(viewport,step,'checks;',c.errors.length,'errors; Chrome exit',exitCode);
  }
}
let failure;
try {for(const [w,h] of [[1280,720],[1440,900]])await verify(w,h);}
catch(e){failure=e;console.error(e);}
finally{
  const serverExit=await server.stop();rmSync(temp,{force:true,recursive:true});
  const failed=tests.filter(t=>!t.pass).length;
  const pass=!failure&&!failed&&serverExit===0&&sessions.length===2&&sessions.every(s=>s.exitCode===0)&&consoleLog.every(c=>!c.entries.length)&&traffic.every(t=>!t.blocked.length&&t.requests.every(r=>r.local));
  dump('assertion_log',{pass,total:tests.length,failed,serverExit,sessions,assertions:tests});
  dump('requests_log',traffic);dump('console_log',consoleLog);dump('screenshots',screens);
  console.log({pass,total:tests.length,failed,serverExit,images:screens.length});if(!pass)process.exitCode=1;
}
