import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {initial,readScore,action,tick,snapshot,arcs,needle} from '../src/model.js';
const raw=name=>JSON.parse(readFileSync(`${existsSync('../02_inputs')?'../02_inputs':'inputs'}/${name}.json`));
const normal=readScore(raw('sunset')), cross=readScore(raw('crossing'));
function play(n,score=normal){const s=action(initial(score),'play');for(let i=0;i<n;i++)tick(s);return s;}
test('authored timeline lengths and contact offsets',()=>{
  assert.deepEqual([normal.end,cross.end,normal.beats[40].frame,cross.beats[8].frame],[1956,852,1236,276]);
});
test('needle approaches while platter remains still',()=>{
  const s=play(0);for(let i=1;i<=35;i++){tick(s);assert.equal(s.angle+s.rpm+s.marks.length,0);assert(!s.contact);assert(s.arm>0&&s.arm<25);}
});
test('48-frame spin-up, midpoint, integrated angle and steady speed',()=>{
  const s=play(36);assert(s.contact);assert.equal(s.rpm,0);
  for(let i=1;i<=48;i++){const old=s.rpm;tick(s);assert(s.rpm>=old&&s.rpm<=33.3);if(i===24)assert.equal(s.rpm,16.65);}
  assert(Math.abs(s.angle-81.585)<1e-8);
  for(let i=0;i<1000;i++){tick(s);assert.equal(s.rpm,33.3);assert(s.angle>=0&&s.angle<360);}
});
test('stylus stays within the vinyl and clears the label',()=>{
  const s=play(35);while(s.frame<normal.end-1){tick(s);const {x,y}=needle(s.arm);const r=Math.hypot(x-309,y-300);assert(r>160&&r<250);}
});
test('band radii, lengths, phase and zero energy',()=>{
  const doc=raw('sunset');doc.beats[0].energy[0]=0;const s=play(36,readScore(doc));const a=arcs(s);
  assert.equal(a.length,16);assert.equal(a[0].span,0);tick(s);
  for(let i=0;i<16;i++){assert.equal(a[i].r,93+6.8*i);assert.equal(a[i].span,doc.beats[0].energy[i]*23);assert(Math.abs(arcs(s)[i].deg-a[i].deg-s.angle)<1e-8);}
});
test('memory capped at eight beats, energy continuous within beats',()=>{
  const s=play(36);const before=s.energy;tick(s);assert.notDeepEqual(before,s.energy);
  while(s.frame<normal.end){tick(s);assert(s.marks.length<=8);assert(s.energy.every(e=>e>=0&&e<=1));}assert.equal(s.marks[0].beat,56);
});
test('boundaries are consumed once, with a 36-frame pulse',()=>{
  const s=play(275,cross);assert.equal(s.peakCount,0);tick(s);assert.equal(s.index,8);
  for(let i=0;i<36;i++){assert.deepEqual(snapshot(s).pulseAge,[i]);tick(s);}
  assert.deepEqual(s.flashes,[]);assert.equal(s.peakCount,1);assert.equal(s.burstCount,1);
});
test('two consecutive valid peaks keep independent ages',()=>{
  const a=raw('crossing');a.beats[9].peak=true;const s=play(300,readScore(a));assert.deepEqual(snapshot(s).pulseAge,[24,0]);
});
test('pause, step lock, reset and replay preserve settings',()=>{
  let s=play(276,cross);s.side='B';s.color=2;s.sound=false;action(s,'step');assert.equal(s.frame,276);
  action(s,'play');action(s,'step');assert.equal(s.frame,277);assert.equal(s.mode,'pause');
  s=action(s,'reset');assert.deepEqual(s,initial(cross,'B',2,false));assert.deepEqual(action(s,'replay'),action(initial(cross,'B',2,false),'play'));
});
test('step from rest and automatic stop',()=>{
  const s=action(initial(cross),'step');assert.equal(s.mode,'pause');assert.equal(s.frame,1);
  const e=play(999,cross);assert.equal(e.mode,'end');assert.equal(e.frame,852);assert.equal(e.rpm+e.arm,0);assert.equal(e.marks.length,8);
  assert.equal(action(e,'play').frame,0);
});
test('detached snapshot cannot overwrite the clock or data',()=>{const s=play(84),copy=snapshot(s);copy.current.energy.fill(0);copy.marks.length=0;assert.notDeepEqual(snapshot(s),copy);assert(s.marks.length);});
for(const [name,mutate] of Object.entries({
  title:d=>d.title='<tag>',empty:d=>d.beats=[],partial:d=>d.beats.pop(),overlong:d=>d.beats=Array(257).fill(d.beats[0]),
  duplicate:d=>d.beats[1].offset=0,drift:d=>d.beats[1].offset=31,meter:d=>d.beats[2].meter=3,
  tempo:d=>d.beats[0].bpm=137,flag:d=>d.beats[3].peak=1,bands:d=>d.beats[0].energy.pop(),
  excess:d=>d.beats[1].energy[5]=1.01,negative:d=>d.beats[3].energy[8]=-.1,missing:d=>d.beats[1].energy[0]=null,
  infinite:d=>d.beats[1].energy[0]=Infinity
}))test('reject invalid '+name,()=>{const data=raw('sunset');mutate(data);assert.throws(()=>readScore(data));});
