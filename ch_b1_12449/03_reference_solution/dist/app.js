import {initial,action,tick,snapshot,readScore,FPS,LIMIT} from './model.js';
import {renderer} from './render.js';
import {hush,soundBeat,unlock} from './audio.js';
const $=id=>document.getElementById(id);
const manual=new URLSearchParams(location.search).get('clock')==='manual';
function notice(text=''){$('notice').hidden=!text;$('notice').firstElementChild.textContent=text;}
$('notice').lastElementChild.onclick=()=>notice();
async function start(){
  const [a,b,palettes]=await Promise.all(['sunset','crossing','palettes'].map(async name=>{
    const r=await fetch(`data/${name}.json`);if(!r.ok)throw Error('数据未就绪');return r.json();
  }));
  const scores={A:readScore(a),B:readScore(b)};
  let s=initial(scores.A), anchor=0, remainder=0, loadToken=0;
  const paint=renderer(palettes);
  function updateSound(){
    hush();
    if(s.mode==='play'&&s.sound&&!unlock()){s.sound=false;notice('声音输出不可用，已切换为静音播放');}
  }
  function switchTo(side){
    ++loadToken;hush();s=initial(scores[side],side,s.color,s.sound);notice();paint(s);
  }
  function send(key){
    s=action(s,key);
    if(key!=='step')updateSound();
    if(['play','replay','reset'].includes(key)){anchor=performance.now();remainder=0;}
    if(key==='reset')notice();paint(s);
  }
  for(const key of ['play','step','replay','reset','sound']) $(key).onclick=()=>send(key);
  for(const [side,score] of Object.entries(scores))$('score').add(new Option(score.title,side));
  $('score').onchange=e=>{switchTo(e.target.value);e.target.blur();};
  palettes.forEach((p,i)=>{
    const btn=document.createElement('button');btn.title=p.name;btn.setAttribute('aria-label',p.name);
    btn.style.setProperty('--swatch',p.ink);btn.onclick=()=>{s.color=i;paint(s);};$('swatches').append(btn);
  });
  $('load').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    e.target.value='';const ticket=++loadToken;
    try{
      if(file.size>LIMIT)throw Error('文件超过 256 KiB');
      const raw=await file.text();if(ticket!==loadToken)return;
      const score=readScore(JSON.parse(raw));
      scores.C=score;
      $('score').querySelector('[value="C"]')?.remove();$('score').add(new Option(score.title,'C'));
      switchTo('C');
    } catch(err){if(ticket===loadToken)notice('导入失败 · '+(err instanceof SyntaxError?'JSON 格式错误':err.message));}
  };
  $('help').onclick=()=>$('guide').showModal();$('close').onclick=()=>$('guide').close();
  document.addEventListener('keydown',e=>{
    if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||$('guide').open||['INPUT','SELECT'].includes(e.target.tagName))return;
    const key={Space:'play',ArrowRight:'step',KeyR:'reset'}[e.code];
    if(key){e.preventDefault();if(key==='step'&&$('step').disabled)return;send(key);}
  });
  function advance(n){
    for(let i=0;i<n&&s.mode==='play';i++){
      const old=s.index; tick(s);
      if(old!==s.index)soundBeat(s);
      if(s.mode==='end')hush();
    }
    paint(s);
  }
  function onFrame(now){
    if(s.mode==='play'){
      remainder+=Math.max(0,now-anchor)*FPS/1000;anchor=Math.max(now,anchor);
      const count=Math.floor(remainder);if(count){remainder-=count;advance(count);}
    }
    requestAnimationFrame(onFrame);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&s.mode==='play'&&!manual)send('play');});
  paint(s);
  // The verifier can advance time, never inject a frame or override a measurement.
  window.vinyl=Object.freeze({read:()=>snapshot(s),...(manual?{advance:n=>{
    if(!Number.isSafeInteger(n)||n<0||n>18000)throw RangeError('帧数越界');advance(n);
  }}:{})});
  if(!manual)requestAnimationFrame(onFrame);
}
start().catch(e=>{notice('初始化失败，请检查本地数据文件');console.error(e);});
