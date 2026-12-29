// Two authored patterns. Frame offsets count from contact, not from the transport key.
import {writeFileSync} from 'node:fs';
const shapes = [
  [1,.97,.84,.72,.56,.47,.29,.26,.23,.27,.15,.13,.14,.12,.08,.04],
  [.15,.18,.23,.39,.45,.69,.78,.85,.77,.57,.45,.34,.29,.27,.31,.17],
  [.35,.51,.57,.77,.48,.32,.22,.21,.25,.36,.33,.32,.47,.42,.34,.26],
  [.18,.17,.22,.33,.33,.27,.22,.11,.34,.45,.55,.69,.79,.87,.82,.62]
];
for(const cross of [false,true]){
  const beats=[];
  let offset=0;
  for(let n=0;n<(cross?32:64);n++){
    const waltz=cross && n>=8;
    const meter=waltz?3:4, bpm=waltz?150:120;
    const peak=n===(cross?8:40);
    const k=waltz?[0,3,1][(n-8)%3]:[0,2,1,3,0,1,2,3][n%8];
    const density=peak?1:cross?[.54,.8,.93,.56][Math.floor(n/8)]:[.6,.8,.51,.7,.87,1,.76,.44][Math.floor(n/8)];
    const energy=shapes[k].map((v,i)=>Math.round(1000*Math.min(1,density*(peak?.58+.5*v:v*(.85+.22*Math.sin(n*3+i*1.14))+.13*Math.cos(n*.5+i)**2)))/1000);
    beats.push({offset,bpm,meter,peak,energy}); offset+=3600/bpm;
  }
  const name=cross?'crossing':'sunset';
  const rows=beats.map(b=>'    '+JSON.stringify(b)).join(',\n');
  writeFileSync(new URL(name+'.json',import.meta.url),`{\n  "title": "${cross?'折线变拍':'落日回旋'}",\n  "beats": [\n${rows}\n  ]\n}\n`);
}
