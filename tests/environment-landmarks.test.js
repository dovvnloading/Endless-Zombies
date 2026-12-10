import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFreightLandmarks,buildTransmitterLandmarks,buildPumpLandmarks,buildArchiveLandmarks} from '../src/environment-landmarks.js';
import {WELLS} from '../src/waterworks.js';
import {vaultDoors} from '../src/vault-layout.js';

const builders=[buildFreightLandmarks,buildTransmitterLandmarks,buildPumpLandmarks,buildArchiveLandmarks];
function collect(build){
  const receiving=Object.fromEntries(['cast','enamel','seal','oxide','iron','worn','brass','ochre'].map(k=>[k,k]));
  const boxes=[],pipes=[],surfaces=[],signs=[];
  build({receiving,mat:{concrete:'concrete'},
    _box(...args){boxes.push(args);},
    _coverBox(...args){boxes.push(args);surfaces.push(args.slice(0,6));},
    _pipe(...args){pipes.push(args);},
    _sign(...args){signs.push(args);},
    _solid(){assert.fail('landmarks must not change movement collision');},
    random(){assert.fail('landmarks must not consume the map RNG');}
  });
  return {boxes,pipes,surfaces,signs};
}
const interval=(centre,size)=>[centre-size/2,centre+size/2];
const separated=(a,b)=>a[1]<=b[0]+1e-7||a[0]>=b[1]-1e-7;
test('landmark builders are deterministic, bounded and use existing materials',()=>{
  for(const build of builders){
    const data=collect(build);
    assert.deepEqual(data,collect(build));
    const {boxes,pipes,surfaces,signs}=data;
    assert.ok(boxes.length>=30&&boxes.length<=260,build.name+' cells '+boxes.length);
    assert.ok(pipes.length<=100,build.name+' pipes '+pipes.length);
    assert.ok(surfaces.length>0&&surfaces.length<=45,build.name+' surfaces '+surfaces.length);
    assert.ok(signs.length<=2);
    for(const sign of signs)assert.ok(Number.isInteger(sign[8].wearSeed));
    for(const [x,y,z,sx,sy,sz,material,tint] of boxes){
      assert.ok([x,y,z,sx,sy,sz,tint].every(Number.isFinite));
      assert.ok(sx>0&&sy>0&&sz>0&&tint>0&&tint<=1);
      assert.ok(typeof material==='string');
    }
    for(const [from,to,r,material] of pipes){
      assert.ok([...from,...to,r].every(Number.isFinite)&&r>0&&typeof material==='string');
      assert.ok(Math.hypot(...to.map((v,i)=>v-from[i]))>0);
    }
  }
});
test('roof fracture remains outside the clear central skylight and exterior stacks stay outside the arena',()=>{
  const {boxes,pipes,surfaces}=collect(buildFreightLandmarks);
  const roof=boxes.filter(([,y])=>y<10);
  const towers=boxes.filter(([,y])=>y>=10);
  assert.ok(roof.length>=40&&towers.length>=30);
  for(const [x,y,z,sx,sy,sz] of roof){
    assert.ok(Math.abs(x)-sx/2>6.45);
    assert.ok(y-sy/2>=8.0&&y+sy/2<=9.1);
    assert.ok(z-sz/2>=-12&&z+sz/2<=8);
  }
  for(const [x,,,sx] of towers)assert.ok(Math.abs(x)-sx/2>18.7);
  for(const [a,b,r] of pipes){
    if(Math.max(a[1],b[1])<10){
      assert.ok(Math.min(Math.abs(a[0]),Math.abs(b[0]))-r>5.9);
      assert.ok(Math.min(a[1],b[1])-r>7.75);
    }else assert.ok(Math.min(Math.abs(a[0]),Math.abs(b[0]))-r>18.7);
  }
  assert.ok(surfaces.every(([,y,,,sy])=>y-sy/2>8));
});
test('transmitter shutters fit between the original pilasters and remain wall-mounted',()=>{
  const {boxes}=collect(buildTransmitterLandmarks);
  for(const [x,y,z,sx,sy,sz] of boxes){
    if(x>-6){
      assert.ok(x-sx/2>=-5.781&&x+sx/2<=-5.45);
      for(const p of [-23.15,-27.7,-32.25])
        assert.ok(separated(interval(z,sz),[p-.22,p+.22]),'pilaster '+p);
      assert.ok(y-sy/2>=2.15);
    }else{
      assert.ok(x-sx/2>=-14&&x+sx/2<=-13.77);
      assert.ok(z-sz/2>=-36.52&&z+sz/2<=-34.38);
    }
  }
});
test('pump intake grilles lie inside the two wells below the playable floor',()=>{
  const {boxes,signs}=collect(buildPumpLandmarks);
  const grilles=boxes.filter(([,y])=>y<0);
  assert.ok(grilles.length>=35&&signs.length===1);
  for(const [x,y,z,sx,sy,sz] of grilles){
    assert.ok(y+sy/2<.03&&y-sy/2>=-1.1);
    assert.ok(WELLS.some(w=>x-sx/2>=w.minX&&x+sx/2<=w.maxX&&
      z-sz/2>=w.minZ&&z+sz/2<=w.maxZ));
  }
  for(const [x,y,z,sx,sy,sz] of boxes.filter(([,y])=>y>=0)){
    assert.ok(x-sx/2>=-14&&x+sx/2<=-13.68);
    assert.ok(z-sz/2>-46.05&&z+sz/2<-41.22);
    assert.ok(y-sy/2>.15&&y+sy/2<3.6);
  }
});
test('archive isolation doors remain shallow wall reliefs outside both real portals',()=>{
  const {boxes,signs}=collect(buildArchiveLandmarks);
  assert.equal(signs.length,2);
  for(const [x,y,z,sx,sy,sz] of boxes){
    assert.ok(z+sz/2<=-63.40+1e-7&&z-sz/2>=-63.70);
    assert.ok(y-sy/2>.15);
    for(const door of vaultDoors)
      assert.ok(separated(interval(x,sx),interval(door.x,door.width+.38)));
  }
  for(const [, ,x,,z,width] of signs){
    assert.ok(z<-63.4);
    for(const door of vaultDoors)
      assert.ok(separated(interval(x,width),interval(door.x,door.width+.38)));
  }
});
