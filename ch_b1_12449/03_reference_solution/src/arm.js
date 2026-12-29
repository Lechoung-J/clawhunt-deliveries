// Deck coordinates are shared with the needle contact calculation in model.js.
const rect=(x,y,w,h,fill,r=2)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const disc=(x,y,r,fill)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const metal='url(#chrome)', black='url(#black)', flat='url(#flat)';
const screw=(x,y)=>disc(x,y,4.4,'#10100f')+disc(x,y,3.8,flat)+`<path d="M${x-2.2} ${y+1.6}l4.4-3.2" stroke="#4b4d49" stroke-width="1.6"/>`;
function gradient(id,colors,angle=0){
  return `<linearGradient id="${id}" gradientTransform="rotate(${angle} .5 .5)">${colors.split(' ').map(item=>{const [pos,c]=item.split(':');return `<stop offset="${pos}%" stop-color="#${c}"/>`;}).join('')}</linearGradient>`;
}
const tube='M646 163V302 Q646 325 629 347L613 369Q600 387 609 410L621 440';
export function mountArm(svg){
  svg.innerHTML=`<defs>
  ${gradient('chrome','0:393938 6:797a78 12:deded9 19:fffefa 32:e3e3df 57:acadaa 72:858582 83:464644 91:838380 100:c8c9c4')}
  ${gradient('flat','0:90918f 21:ffffff 48:c7c8c4 78:8a8b88 100:e2e2de',58)}
  ${gradient('black','0:111 10:343533 17:50514f 35:30312f 75:191a19 88:090a0a 100:333432')}
  <filter id="shade" x="-70%" y="-50%" width="240%" height="220%"><feDropShadow dx="3" dy="6" stdDeviation="4" flood-color="#12110c" flood-opacity=".42"/></filter>
  <filter id="armShadow" x="-100%" y="-20%" width="300%" height="145%"><feDropShadow dx="5" dy="9" stdDeviation="4.2" flood-color="#11110c" flood-opacity=".5"/></filter>
  </defs>
  <g filter="url(#shade)">
   ${disc(646,152,59,'#96968f')+disc(646,151,58,flat)+disc(646,151,54,'#181917')+disc(646,151,51,'#343532')+disc(646,151,48,'#242523')}
   ${Array.from({length:36},(_,i)=>`<path d="M646 101v${i%3?3:6}" stroke="#b2b1ab" transform="rotate(${i*10} 646 151)"/>`).join('')}
   ${disc(646,152,42,'#101010')+disc(646,152,39,flat)+disc(646,152,36,black)}
   ${rect(621,268,50,37,black,15)+rect(623,268,46,31,'#454640',13)+rect(627,272,38,23,'#151616',9)}
   ${rect(663,260,9,47,metal,4)+rect(662,296,11,19,black,4)}
  </g>
  <g id="arm" filter="url(#armShadow)">
   ${rect(636,26,20,99,metal)+rect(624,39,44,55,black,6)+rect(621,43,50,42,metal,3)}
   ${Array.from({length:9},(_,i)=>rect(621,46+i*3.1,50,.9,'#29292980',0)).join('')}
   ${rect(622,76,48,4,'#242424')+rect(624,87,44,8,black)+rect(630,96,32,28,metal)}
   ${[['#151615',18,0],['#91938f',16,0],['#444542',10,2.7],['#c5c6c3',10,-2.5],['#f7f8f6',4,-3.9],['#fff',1.25,-2.7],['#959692',1,5.6]].map(([col,w,dx])=>`<path d="${tube}" fill="none" stroke="${col}" stroke-width="${w}" transform="translate(${dx} 0)"/>`).join('')}
   ${rect(631,179,30,39,black,4)+rect(633,209,26,6,metal)+rect(632,194,28,3,'#0b0c0b')}
   ${rect(613,136,66,33,flat,6)+rect(614,141,64,24,black,5)+screw(619,153)+screw(673,153)}
   ${disc(646,152,30,'#101110')+disc(646,151,28,flat)+disc(646,151,24,'#171816')+disc(646,151,22,black)+disc(646,151,17,'#171917')+disc(646,151,14,flat)+disc(646,151,11,'#767874')+disc(646,150,10,flat)+screw(646,150)}
   <g transform="rotate(-10 624 482)">
    ${rect(607,414,21,32,metal)+rect(605,420,26,17,black)+rect(606,423,24,2,'#9b9d98')}
    <path d="M633 451L664 441q8-2 9 2l1 3-44 17z" fill="url(#flat)" stroke="#262725" stroke-width="2"/>
    ${rect(611,454,26,31,'#161716',4)+rect(613,469,22,16,'#e84e20',3)+rect(615,480,18,4,'#ff8150',1)}
    <path d="M605 436h25l11 15v23h-35l-5-26z" fill="url(#black)" stroke="#131412" stroke-width="2"/>
    <path d="M606 437h23l10 14M604 449l4 22h31" fill="none" stroke="#626462" stroke-width="1.6"/>
    ${screw(613,457)+screw(630,457)+rect(617,440,4,9,'#171716')}
   </g>
  </g>`;
  return svg.querySelector('#arm');
}
