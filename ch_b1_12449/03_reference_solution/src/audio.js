// A short, original pulse study. No samples, timers or audio-clock transport.
let ctx, bus;
export function unlock(){
  try {
    ctx??=new AudioContext();
    if(ctx.state==='suspended') ctx.resume().catch(()=>{});
    if(!bus){bus=ctx.createGain(); bus.gain.value=.42; bus.connect(ctx.destination);}
    return true;
  } catch {return false;}
}
export function hush(){bus?.disconnect();bus=null;}
function tone(freq,end,gain,seconds,type,at){
  const osc=ctx.createOscillator(), amp=ctx.createGain();
  osc.type=type;osc.frequency.setValueAtTime(freq,at);
  osc.frequency.exponentialRampToValueAtTime(end,at+seconds*.4);
  amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(gain,at+.008);
  amp.gain.exponentialRampToValueAtTime(.0001,at+seconds);
  osc.connect(amp);amp.connect(bus);osc.start(at);osc.stop(at+seconds+.01);
}
export function soundBeat(s){
  if(!s.sound||!bus||s.mode!=='play')return;
  const b=s.score.beats[s.index], t=ctx.currentTime, root=[98,130.81,110,146.83][(b.bar-1)%4];
  const pitch=root*[2,3,2.5,4,3.75,2,4.5,3][s.index%8];
  tone(132,46,.18+b.energy[0]*.52,.33,'sine',t);
  tone(root,root,.31,.52,'triangle',t);
  tone(pitch,pitch,.24,.68,'sine',t);tone(pitch*2.005,pitch*2,.08,.51,'sine',t);
  tone(5400,2100,.008+b.energy[14]*.034,.073,'triangle',t);
  if(b.peak) for(const factor of [2,3,5,6])tone(root*factor,root*factor,.14,1.45,'sine',t);
}
