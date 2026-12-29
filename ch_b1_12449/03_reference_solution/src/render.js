import {arcs,LIFE,FPS} from './model.js';
import {mountArm} from './arm.js';
const tau=Math.PI*2, rad=Math.PI/180;
const $=id=>document.getElementById(id);
function line(c,r,start,span,color,width=1){
  c.beginPath(); c.arc(0,0,r,start,start+span); c.strokeStyle=color; c.lineWidth=width; c.stroke();
}
function dot(c,r,color,x=0,y=0){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();}
function ramp(g,colors){colors.forEach(([at,col])=>g.addColorStop(at,col));return g;}
function base(){
  const plate=document.createElement('canvas'); plate.width=1480;plate.height=1200;
  const c=plate.getContext('2d'); c.scale(2,2);c.translate(309,300);
  c.shadowBlur=27;c.shadowColor='#2521199c';c.shadowOffsetY=16;c.shadowOffsetX=4;dot(c,276,'#373630');
  c.shadowBlur=0;c.shadowColor='transparent';
  const steel=ramp(c.createConicGradient(.25,0,0),[[0,'#74736e'],[.11,'#373836'],[.22,'#fefefa'],[.33,'#777874'],[.44,'#e5e5e1'],[.54,'#676863'],[.66,'#b3b4b1'],[.8,'#fff'],[.9,'#545553'],[1,'#74736e']]);
  dot(c,278,'#4d4d47');dot(c,276.8,steel);dot(c,273,'#1b1b19');
  for(let i=0;i<216;i++) line(c,269.8,i*tau/216,.0168,steel,4.6);
  line(c,266,0,tau,steel,2.4);dot(c,264,'#030404');dot(c,260,'#171819');
  // Four broad optical lobes remain fixed to the light source while the label turns.
  const sheen=c.createConicGradient(-.64,0,0);
  for(let half=0;half<2;half++)for(const [a,col] of [[0,'#0d0e10'],[.075,'#18191b'],[.15,'#2c2d30'],[.23,'#101113'],[.42,'#08090b'],[.55,'#1a1b1c'],[.66,'#393a3b'],[.718,'#545558'],[.77,'#323335'],[.85,'#191a1c'],[1,'#0d0e10']]) sheen.addColorStop((half+a)/2,col);
  dot(c,259,sheen);
  for(let j=0;j<196;j++){
    const r=87+j*.865;
    line(c,r,0,tau,j%3===0?'#ffffff1d':'#ffffff0d',.46);line(c,r+.42,0,tau,'#0000008c',.42);
  }
  for(const r of [88,103,141,181,217,248,255]){line(c,r,0,tau,'#040506a6',3);line(c,r-1.6,0,tau,'#ffffff28',.65);line(c,r+1.5,0,tau,'#ffffff26',.55);}
  line(c,260,0,tau,'#ffffff27',1);dot(c,86,'#0d0e0e');line(c,84,0,tau,'#515151',.75);
  return plate;
}
function drawLabel(c,p,side){
  dot(c,81,p.ink);line(c,79,0,tau,'#00000021',1);line(c,76,0,tau,'#1d1816',.8);
  c.fillStyle='#201c17';c.textAlign='center';c.font='bold 11px monospace';c.letterSpacing='2px';c.fillText('SIDE '+side,1,-48);
  c.font='bold 7.8px monospace';c.letterSpacing='1px';c.fillText('STEREO   33.3',0,54);
  c.save();c.beginPath();c.arc(0,0,73,0,tau);c.clip();
  for(let i=0;i<25;i++){
    const y=i*2.35-28; c.beginPath();
    for(let x=-78;x<=78;x++){
      const a=(x+76)/152;const z=y*.58+Math.sin(a*Math.PI*2+i*.12)*Math.sin(Math.PI*a)*22;
      if(x===-78)c.moveTo(x,z);else c.lineTo(x,z);
    }
    c.strokeStyle='#211c17';c.lineWidth=1.28;c.stroke();
  }
  c.restore();line(c,18,0,tau,'#00000060',1);dot(c,14,p.ink);
}
function spindle(c){
  c.shadowBlur=4;c.shadowColor='#0009';c.shadowOffsetY=3;dot(c,9,'#292a28');c.shadowColor='transparent';
  dot(c,7.5,ramp(c.createRadialGradient(-2,-3,.4,0,0,8),[[0,'#fff'],[.35,'#edece8'],[.68,'#90928f'],[.92,'#484a49'],[1,'#c7c8c4']]));
}
function spectrum(c,s,p){
  if(s.contact){
    c.lineCap='round';
    for(const a of arcs(s)){
      if(a.span===0)continue;
      c.globalAlpha=a.alpha;
      line(c,a.r,a.deg*rad,a.span*rad,a.band%4===3?p.paper:p.light,2.9);
    }
    c.globalAlpha=1;
    c.save();c.rotate((s.angle-90)*rad);
    for(let i=0;i<192;i++){
      const j=Math.floor(i/12), t=i%12/12;
      const v=s.energy[j]*(1-t)+s.energy[(j+1)%16]*t;
      const len=v*(25+12*Math.sin(i*3.232+s.frame*.09)**2);
      if(len>0){
        c.fillStyle=i%12?p.light:p.paper;c.globalAlpha=.55+.45*v;
        c.fillRect(207,-.95,len,1.9);c.fillStyle=p.paper;c.fillRect(209+len,-.9,1.4,1.8);
      }
      c.rotate(tau/192);
    }
    c.restore();
  }
  for(const burst of s.flashes){
    const u=(s.frame-burst.start)/LIFE, k=1-(1-u)**2;
    c.globalAlpha=1-u;
    line(c,88+161*k,0,tau,p.light,4*(1-u)+.5);
    for(let i=0;i<84;i++){
      const a=i*2.39996+burst.beat*.4+u*.16;
      const r=109+(i*19%62)+k*(76+(i*37%15));
      dot(c,(1.6+1.8*(i%4)/3)*(1-u),i%3===0?'#fffbd9':p.light,r*Math.cos(a),r*Math.sin(a));
    }
    c.globalAlpha=1;
  }
}
function sleeve(p,side){
  const y=side==='A'?33:side==='B'?47:38;
  $('sleeve').innerHTML=`<rect width="80" height="80" fill="#eddbb6"/><circle cx="${side==='B'?33:49}" cy="${y}" r="24" fill="${p.ink}"/>`+
    Array.from({length:16},(_,i)=>`<path d="M-2 ${34+i*3.8}Q14 ${25+i*4} 37 ${39+i*2.8}T83 ${36+i*3.1}" fill="none" stroke="#23241f" stroke-width="${1.4+.12*i}"/>`).join('');
}
const two=x=>String(x).padStart(2,'0');
function time(f){const secs=Math.floor(f/FPS);return `${two(Math.floor(secs/60))}:${two(secs%60)}.${two(Math.floor(f%FPS*100/FPS))}`;}
function overview(score){
  const bars=[];
  for(let i=0;i<155;i++){
    const f=i/155*score.end;
    const b=score.beats.findLast(b=>b.frame<=f);
    if(!b){bars.push(3);continue;}
    const a=(f-b.frame)/b.length;
    const gain=Math.sqrt(b.energy.reduce((sum,v)=>sum+v*v,0)/16);
    bars.push(3+Math.min(70,124*gain*(.53+.47*Math.exp(-a*3))*(.74+.26*Math.cos(i*2.74)**2)));
  }
  return bars;
}
function wave(c,s,p,bars){
  const {score,frame}=s;c.clearRect(0,0,1000,182);
  c.fillStyle='#d5dfcb16';
  for(let x=0;x<1000;x+=50)c.fillRect(x,10,1.8,162);
  for(let y=31;y<180;y+=30)c.fillRect(0,y,1000,1.7);
  c.fillStyle='#e2e8d75c';for(let x=0;x<1000;x+=25)c.fillRect(x,168,2,x%100?6:11);
  const pos=frame/score.end*992+4;
  bars.forEach((v,i)=>{const x=i/155*992+4;c.fillStyle=x<pos?p.paper:p.light;c.fillRect(x,91-v,4,v*2);});
  for(const b of score.beats.filter(x=>x.peak)){
    c.save();c.translate(4+b.frame/score.end*992,13);c.fillStyle=p.light;c.fillRect(-1.5,10,3,140);
    c.rotate(Math.PI/4);c.fillRect(-8,-8,16,16);c.restore();
  }
  c.fillStyle='#fff9de';c.fillRect(pos-2,12,4,155);c.fillRect(Math.max(0,Math.min(986,pos-7)),8,14,10);
}
export function renderer(colors){
  const arm=mountArm($('hardware')), plate=base(), c=$('platter').getContext('2d'), w=$('wave').getContext('2d');
  let cache='', previous, bars, label;
  return s=>{
    const {score,side,frame,mode}=s, p=colors[s.color], b=score.beats[Math.max(0,s.index)];
    if(previous!==score){previous=score;bars=overview(score);$('title').textContent=score.title;$('score').value=side;$('title').title=score.title;$('total').textContent=time(score.end);}
    if(cache!==side+p.id){
      cache=side+p.id;sleeve(p,side);$('side').textContent=side;
      for(const key of ['ink','light','paper'])document.documentElement.style.setProperty('--'+key,p[key]);
      [...$('swatches').children].forEach((el,i)=>el.setAttribute('aria-pressed',String(i===s.color)));
      label=document.createElement('canvas');label.width=label.height=420;
      const ctx=label.getContext('2d');ctx.translate(210,210);ctx.scale(2.5,2.5);drawLabel(ctx,p,side);
    }
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1480,1200);c.drawImage(plate,0,0);c.save();c.scale(2,2);c.translate(309,300);
    spectrum(c,s,p);c.save();c.rotate(s.angle*rad);c.drawImage(label,-84,-84,168,168);c.restore();spindle(c);c.restore();
    arm.setAttribute('transform',`rotate(${s.arm} 646 152)`);
    $('deck').classList.toggle('active',s.contact);
    $('needle').textContent=s.contact?'唱针落位':s.arm?'唱臂移动':'唱臂归位';
    $('bpm').textContent=b.bpm+' BPM';$('meter').textContent=b.meter+'/4';
    $('status').lastElementChild.textContent=({ready:'待机',play:s.contact?'播放中':'落针中',pause:'已暂停',end:'已结束'})[mode];
    $('position').textContent=`${two(b.bar)} / ${two(score.beats.at(-1).bar)} 小节`;
    $('peak').classList.toggle('lit',!!s.flashes.length);
    $('peak').innerHTML=s.flashes.length?'<b>◆</b> 高潮触发':'<b>◆</b> 高潮';
    $('time').textContent=time(frame);$('rpm').textContent=s.rpm.toFixed(1);
    $('beat').innerHTML=`${two(b.pos)}<span> / ${two(b.meter)}</span>`;
    $('frame').textContent=String(frame).padStart(4,'0');
    $('sound').setAttribute('aria-pressed',String(s.sound));$('sound').lastElementChild.textContent=s.sound?'声音开启':'声音关闭';
    $('step').disabled=mode==='play'||mode==='end';$('play').classList.toggle('playing',mode==='play');
    $('play').lastElementChild.textContent=mode==='play'?'暂停':'播放';
    wave(w,s,p,bars);
  };
}
