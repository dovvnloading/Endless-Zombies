/* DEAD SIGNAL — presentation-only explosion layering, AGPL-3.0. */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const MAX_BLAST_FLASHES=4;
export function blastFlash(age,energy=1){
  if(age<0||age>=.36)return {intensity:0,color:[1,.35,.09],range:0};
  const a=age/.36,e=clamp(energy,.25,1.25);
  return {intensity:e*(20*Math.exp(-age*24)+5.8*(1-a)**2),color:[1,.82-.47*a,.48-.39*a],range:7.5+4.5*(1-a)*e};
}
export function selectBlastFlash(flashes,viewer){
  let best=null,score=0;
  for(const flash of flashes){
    const sample=blastFlash(flash.age,flash.energy);
    const d=viewer?Math.hypot(flash.x-viewer.x,flash.y-(viewer.y||0),flash.z-viewer.z):0;
    const value=sample.intensity/(1+d*.13);
    if(value>score){score=value;best={flash,...sample};}
  }
  return best;
}
export function createBlastLayers(pos,quality='high',reducedMotion=false,random=Math.random){
  const low=quality==='low',out=[];
  const phase=random()*Math.PI*2;
  // Hot core, rising soot, and a low radial dust skirt share the existing
  // billboard budget. These are deliberately not raymarched volumes.
  const counts=reducedMotion?[0,low?3:5,low?3:6]:[low?2:4,low?4:7,low?4:9];
  for(let kind=0;kind<3;kind++)for(let i=0;i<counts[kind];i++){
    const angle=phase+i*2*Math.PI/Math.max(1,counts[kind])+(random()-.5)*.22;
    const radial=kind===2?.8+random()*1.65:kind===0?.40+random()*.42:.28+random()*.65;
    const life=kind===0?.14+random()*.10:kind===1?1.2+random()*.85:.65+random()*.58;
    const spread=kind===2?.14:kind===0?.06:.13;
    out.push({x:pos.x+Math.cos(angle)*spread,y:pos.y+(kind===2?.07:.16),z:pos.z+Math.sin(angle)*spread,
      vx:Math.cos(angle)*radial,vy:kind===0?.8+random()*.8:kind===1?.52+random()*.7:.07+random()*.16,
      vz:Math.sin(angle)*radial,life,maxLife:life,size:kind===0?.27+random()*.20:kind===1?.38+random()*.22:.18+random()*.15,
      expansion:kind===0?2.2:kind===1?.48:.8,drag:kind===2?3.1:1.8,kind:['core','soot','dust'][kind],blast:true});
  }
  return out;
}
export function blastPuffAppearance(p){
  const t=clamp(1-p.life/p.maxLife,0,1);
  if(p.kind==='core')return {tint:[1.5-.8*t,.92-.64*t,.24-.18*t],alpha:Math.min(.52,(1-t)**1.6*.66)};
  if(p.kind==='soot')return {tint:[.15+.13*t,.14+.11*t,.12+.10*t],alpha:Math.sin(Math.PI*t)*.46};
  return {tint:[.43,.37,.29],alpha:Math.sin(Math.PI*t)*.29};
}
