import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFreightMacro, buildTransmitterMacro, buildPumpMacro, buildArchiveMacro} from '../src/environment-macro.js';

const sectors=[
  {build:buildFreightMacro,bounds:[-17.8,17.8,-22,22],floor:4.9,roof:9.0},
  {build:buildTransmitterMacro,bounds:[-14.0,8.5,-40,-22],floor:3.0,roof:6.6},
  {build:buildPumpMacro,bounds:[-14.0,8.5,-63,-40],floor:3.1,roof:7.95},
  {build:buildArchiveMacro,bounds:[-17.6,17.6,-104,-63],floor:4.0,roof:9.82},
];
function collect(build){
  const keys=['enamel','iron','oxide','worn','seal','cast','brass','cable','ochre','timber'];
  const receiving=Object.fromEntries(keys.map(key=>[key,key]));
  const boxes=[],pipes=[],surfaces=[];
  const world={receiving,mat:{porcelain:'porcelain'},vault:{felt:'felt'},
    _box(...args){boxes.push(args);},
    _coverBox(...args){boxes.push(args);surfaces.push(args.slice(0,6));},
    _pipe(...args){pipes.push(args);},
    _boxSurface(...args){surfaces.push(args.slice(0,6));},
    _solid(){assert.fail('macro structures must not change movement collision');},
    random(){assert.fail('macro structures must not change the layout RNG');}
  };
  build(world);return {boxes,pipes,surfaces};
}
const finite=values=>values.every(Number.isFinite);
function inside(x,y,z,sx,sy,sz,{bounds,floor,roof}){
  const [west,east,north,south]=bounds,e=1e-7;
  assert.ok(finite([x,y,z,sx,sy,sz]));
  assert.ok(sx>0&&sy>0&&sz>0);
  assert.ok(x-sx/2>=west-e&&x+sx/2<=east+e,'X extent '+x+' / '+sx);
  assert.ok(z-sz/2>=north-e&&z+sz/2<=south+e,'Z extent '+z+' / '+sz);
  assert.ok(y-sy/2>=floor-e&&y+sy/2<=roof+e,'Y extent '+y+' / '+sy);
}
const pipeBounds=([from,to,r])=>{
  const axis=from.findIndex((value,i)=>Math.abs(value-to[i])>1e-7);
  assert.ok(axis>=0&&from.filter((value,i)=>Math.abs(value-to[i])>1e-7).length===1);
  return [...from.map((v,i)=>(v+to[i])/2),...from.map((v,i)=>i===axis?Math.abs(v-to[i]):2*r)];
};
test('macro architecture is deterministic, bounded, and entirely above combat routes',()=>{
  for(const sector of sectors){
    const data=collect(sector.build);
    assert.deepEqual(data,collect(sector.build));
    const {boxes,pipes,surfaces}=data;
    assert.ok(boxes.length>=50&&boxes.length<=650,sector.build.name);
    assert.ok(pipes.length<=70,sector.build.name);
    assert.ok(surfaces.length>0&&surfaces.length<=85,sector.build.name);
    for(const [x,y,z,sx,sy,sz,material,tint] of boxes){
      inside(x,y,z,sx,sy,sz,sector);
      assert.ok(typeof material==='string');assert.ok(tint>0&&tint<=1);
    }
    for(const pipe of pipes){
      const [from,to,r,material]=pipe;
      assert.ok(finite([...from,...to,r])&&r>0&&typeof material==='string');
      inside(...pipeBounds(pipe),sector);
    }
    for(const surface of surfaces)inside(...surface,sector);
  }
});
test('large shells register projectile faces while most trim stays decorative',()=>{
  for(const {build} of sectors){
    const {boxes,surfaces}=collect(build);
    assert.ok(surfaces.some(b=>Math.max(...b.slice(3))>=2),build.name);
    assert.ok(surfaces.length<boxes.length/2,build.name);
  }
});
test('vault baffles align with original screens and preserve the horn approach',()=>{
  const {boxes}=collect(buildArchiveMacro);
  const baffles=boxes.filter(([,y,,sx,sy])=>y===4.95&&sx===.64&&sy===1.46);
  assert.ok(baffles.length>=24);
  for(const [x,,z,,,sz] of baffles){
    assert.equal(Math.abs(x),7.9);
    assert.ok((z-sz/2>=-77.8-1e-7&&z+sz/2<=-71.4+1e-7)
      ||(z-sz/2>=-96.2-1e-7&&z+sz/2<=-87.8+1e-7));
  }
  for(const [x,,,sx] of boxes)assert.ok(Math.abs(x)-sx/2>6.8);
});
test('pump manifolds span both wells without intersecting the chain block',()=>{
  const {boxes,pipes,surfaces}=collect(buildPumpMacro);
  for(const z of [-48.39,-56.62]){
    assert.ok(pipes.some(([a,b])=>a[2]===z&&b[2]===z&&Math.abs(a[0]-b[0])>7));
  }
  assert.ok(surfaces.every(([,y,,,sy])=>y-sy/2>=3.1));
  // Actual chain block and hanging chain occupy x=-1.62 +/- .38,
  // y=4.1..4.95, z=-55.74 +/- .29. Side-wall mains may pass the same Z.
  for(const [x,y,z,sx,sy,sz] of [...boxes,...pipes.map(pipeBounds)]){
    assert.ok(x+sx/2<-2.0||x-sx/2>-1.24||y+sy/2<4.1||y-sy/2>4.95
      ||z+sz/2<-56.03||z-sz/2>-55.45);
  }
});
