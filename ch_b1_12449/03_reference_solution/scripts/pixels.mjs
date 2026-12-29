// Independent RGB samples from Chrome's lossless 8-bit, non-interlaced screenshots.
import {inflateSync} from 'node:zlib';
function paeth(a,b,c){
  const p=a+b-c, x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);
  return x<=y&&x<=z?a:y<=z?b:c;
}
export function decode(png){
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20),n=({2:3,6:4})[png[25]];
  if(!n||png[24]!==8||png[28]!==0)throw Error('Unexpected PNG format');
  const parts=[];
  for(let offset=8;offset<png.length;){
    const len=png.readUInt32BE(offset);
    if(png.toString('ascii',offset+4,offset+8)==='IDAT')parts.push(png.subarray(offset+8,offset+8+len));
    offset+=len+12;
  }
  const data=inflateSync(Buffer.concat(parts)),stride=width*n+1;
  for(let y=0;y<height;y++){
    const start=y*stride,filter=data[start];
    for(let i=start+1;i<start+stride;i++){
      const a=i>start+n?data[i-n]:0,b=y?data[i-stride]:0,c=y&&i>start+n?data[i-stride-n]:0;
      data[i]+=filter===4?paeth(a,b,c):filter===3?(a+b)>>1:filter===2?b:filter===1?a:0;
    }
  }
  function value(x,y,channel=0){return data[Math.round(y)*stride+1+Math.round(x)*n+channel];}
  return {width,height,value};
}
export function optics(image,box){
  const dx=box.width/740,dy=box.height/600;
  function sample(r,deg,k=0){
    const theta=deg*Math.PI/180;
    return image.value(box.left+(309+r*Math.cos(theta))*dx-.5,box.top+(300+r*Math.sin(theta))*dy-.5,k);
  }
  function warm(r,a){return sample(r,a)-sample(r,a,2)>65;}
  function coverage(radius){let hits=0;for(let a=0;a<360;a++)hits+=Number(warm(radius,a));return hits;}
  // Fit the printed label by rotating the baseline samples through all possible headings.
  function heading(baseline){
    const feature=[];
    for(let r=23;r<=71;r+=4)for(let a=0;a<360;a+=4)feature.push([r,a,baseline.sample(r,a)]);
    const error=delta=>feature.reduce((sum,[r,a,v])=>sum+Math.abs(v-sample(r,a+delta)),0);
    let best=0,min=Infinity;
    for(let d=0;d<360;d++){const v=error(d);if(v<min){min=v;best=d;}}
    const nearest=best;
    for(let j=-9;j<=9;j++){const d=nearest+j/10,v=error(d);if(v<min){min=v;best=d;}}
    return (best+360)%360;
  }
  return {sample,coverage,heading,warm};
}
