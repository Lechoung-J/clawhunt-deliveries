export const FPS=60, DROP=36, RAMP=48, SPEED=33.3, LIFE=36;
export const LIMIT=256*1024;
export function readScore(input) {
  const fail=reason=>{ throw new Error(reason); };
  if(typeof input?.title!=='string' || !/^[\p{L}\p{N} ·_-]{1,12}$/u.test(input.title.trim())) fail('段名需为 1 至 12 个文字或数字');
  if(!Array.isArray(input.beats)|| !input.beats.length || input.beats.length>256) fail('需要 1 至 256 拍');
  let frame=DROP, bar=0, pos=0, last;
  const beats=input.beats.map((b,i)=>{
    const error=message=>fail(`第 ${i+1} 拍${message}`);
    if(b?.offset!==frame-DROP) error('时间与前拍不连续');
    const {bpm,meter,peak,energy}=b;
    if(!Number.isInteger(bpm)||bpm<60||bpm>180||3600%bpm) error('拍速不合法');
    if(![3,4].includes(meter)|| (pos && (last.meter!==meter || last.bpm!==bpm))) error('需在小节开头设置 3/4 或 4/4 和拍速');
    if(typeof peak!=='boolean') error('高潮标记须为布尔值');
    if(!Array.isArray(energy)||energy.length!==16) error('需要 16 个频段');
    if(!Array.from(energy).every(n=>Number.isFinite(n)&&n>=0&&n<=1)) error('能量须在 0 到 1 之间');
    if(pos===0) bar++;
    const beat={frame,bar,pos:pos+1,meter,bpm,peak,energy:[...energy],length:3600/bpm};
    pos=(pos+1)%meter; last=beat; frame+=beat.length;
    return beat;
  });
  if(pos) fail('末小节缺拍');
  return {title:input.title.trim(),beats,end:frame};
}
const smooth=t=>t*t*(3-2*t);
const blank=()=>Array(16).fill(0);
export function initial(score,side='A',color=0,sound=true){
  return {score,side,color,sound,frame:0,mode:'ready',arm:0,contact:false,angle:0,rpm:0,index:-1,
    energy:blank(),marks:[],flashes:[],peakCount:0,burstCount:0};
}
export function action(s,key){
  if(key==='reset'||key==='replay'||(s.mode==='end'&&key==='play')){
    const next=initial(s.score,s.side,s.color,s.sound);
    if(key!=='reset') next.mode='play';
    return next;
  }
  if(key==='play') s.mode=s.mode==='play'?'pause':'play';
  if(key==='step'&&['ready','pause'].includes(s.mode)) {s.mode='pause';tick(s);}
  if(key==='sound') s.sound=!s.sound;
  return s;
}
// All transitions, including catch-up after a slow paint, cross each integer frame once.
export function tick(s){
  if(s.frame>=s.score.end) return;
  const f=++s.frame, {beats,end}=s.score;
  s.flashes=s.flashes.filter(b=>f-b.start<LIFE);
  if(f===end){
    s.mode='end'; s.contact=false; s.arm=0; s.rpm=0; s.energy=blank(); s.flashes=[]; return;
  }
  s.contact=f>=DROP;
  s.arm=f<DROP ? 25*smooth(f/DROP) : 25+9*(f-DROP)/(end-DROP);
  if(!s.contact) return;
  s.rpm=SPEED*smooth(Math.min(1,(f-DROP)/RAMP));
  s.angle=(s.angle+s.rpm*6/FPS)%360;
  if(beats[s.index+1]?.frame===f){
    const beat=beats[++s.index];
    s.marks.push({beat:s.index,origin:needle(s.arm).deg-s.angle});
    if(s.marks.length>8) s.marks.shift();
    if(beat.peak){
      s.peakCount++;
      s.flashes.push({start:f,beat:s.index}); s.burstCount++;
    }
  }
  const now=beats[s.index], next=beats[s.index+1]??now;
  const phase=(f-now.frame)/now.length, blend=smooth(phase);
  s.energy=now.energy.map((v,i)=>(v+(next.energy[i]-v)*blend)*(.72+.28*Math.exp(-phase*5)));
}
export function needle(degrees){
  const a=degrees*Math.PI/180;
  const x=646-22*Math.cos(a)-330*Math.sin(a), y=152-22*Math.sin(a)+330*Math.cos(a);
  return {x,y,deg:Math.atan2(y-300,x-309)*180/Math.PI};
}
export function arcs(s){
  return s.marks.flatMap(({beat,origin},i)=>s.score.beats[beat].energy.map((v,band)=>({
    beat,band,r:93+band*6.8,deg:(origin+s.angle+360)%360,span:v*23,alpha:(1-(s.marks.length-1-i)/9)*(.74+.26*v)
  })));
}
export function snapshot(s){
  const {score,...state}=s;
  return structuredClone({...state,title:score.title,end:score.end,current:score.beats[Math.max(0,s.index)],
    tip:needle(s.arm),arcs:arcs(s),pulseAge:s.flashes.map(b=>s.frame-b.start)});
}
