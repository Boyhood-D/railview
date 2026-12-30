// Coordinates are millionths of a degree. Latitudes are stretched to Web Mercator once, so that
// the map is a plain scale and matches the satellite tiles.
export function mercator(latitude){
  return Math.log(Math.tan(Math.PI/4+latitude*Math.PI/360e6))*180e6/Math.PI;
}
const BAND=5000;
export function createBorder(rings){
  const bands=new Map();
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,a=ring[i],b=ring[i+1],c=ring[j],d=ring[j+1];
    // Keep the index within the projected world even for malformed rings.
    if(![a,b,c,d].every(v=>Number.isFinite(v)&&Math.abs(v)<=180e6))throw Error('Invalid border');
    if(b===d)continue;
    const first=Math.floor(Math.min(b,d)/BAND),last=Math.floor(Math.max(b,d)/BAND),edge=[a,b,c,d];
    for(let k=first;k<=last;k++){
      if(!bands.has(k))bands.set(k,[]);
      bands.get(k).push(edge);
    }
  }
  return bands;
}
export function inside(bands,x,y){
  let result=false;
  for(const [a,b,c,d] of bands.get(Math.floor(y/BAND))??[])
    if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))result=!result;
  return result;
}
