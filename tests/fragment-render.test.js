import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {VoxelFragments} from '../src/voxel-fragments.js';
import {Simulation} from '../src/simulation.js';

const basis=[1,0,0,0,1,0,0,0,1];
const cell=(x=0)=>({x,y:0,z:0,basis,size:[.08,.08,.08],color:0x85766a});
function emit(f,x=0,y=.2,cells=[cell()]){
  f.emit({source:'pistol',direction:{x:1,y:0,z:0},pieces:[{name:'test',position:{x,y,z:0},radius:.06,cells}]});
  const p=f.pieces.at(-1);p.velocity.set(0,0,0);p.angular.set(0,0,0);p.age=.4;return p;
}
test('loose fragments exchange approaching momentum, then ignore separating contacts',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    const a=emit(f,0),b=emit(f,.07);
    a.velocity.x=2;b.velocity.x=0;b.rest=true;
    const before=a.velocity.x*a.mass+b.velocity.x*b.mass;
    f._pairContacts();
    assert.ok(b.velocity.x>0&&a.velocity.x<2);assert.equal(b.rest,false);
    assert.ok(Math.abs(a.velocity.x*a.mass+b.velocity.x*b.mass-before)<1e-9);
    const v=b.velocity.x;f._pairContacts();assert.equal(b.velocity.x,v);
  }finally{f.dispose();}
});
test('rotated fragment support settles above the floor and a trace can wake it',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    const p=emit(f,0,.7,[cell(-.25),cell(.25)]);
    p.orientation.setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2);
    for(let i=0;i<100;i++)f.update(.025);
    assert.ok(p.position.y+f._floorBottom(p)>=.04-1e-6);
    assert.equal(p.rest,true);
    const short={origin:{x:-2,y:p.position.y,z:0},end:{x:-1,y:p.position.y,z:0}};
    assert.equal(f.strikeTraces([short]),0);assert.equal(p.rest,true);
    const hit={origin:{x:-2,y:p.position.y,z:0},end:{x:2,y:p.position.y,z:0}};
    // Middle or end proxy may be displaced vertically; aim at the first proxy.
    const proxy=p.shape.proxies[0],center=new THREE.Vector3().fromArray(proxy.offset).applyQuaternion(p.orientation).add(p.position);
    hit.origin.y=hit.end.y=center.y;hit.origin.z=hit.end.z=center.z;
    assert.equal(f.strikeTraces([hit]),1);assert.equal(p.rest,false);
    assert.ok(p.velocity.x>0);
  }finally{f.dispose();}
});
test('repeated blast splits existing clusters only once and respects the render budget',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null,'low');
  try{
    const p=emit(f,0,.4,Array.from({length:16},(_,i)=>cell((i-7.5)*.025)));
    f.disturb({x:-.5,y:.4,z:0,radius:6.2});
    assert.equal(f.pieces.length,2);assert.equal(f.pieces.reduce((n,c)=>n+c.cells.length,0),16);
    assert.ok(f.pieces.every(c=>c.generation===1&&c.id!==p.id));
    for(const c of f.pieces)c.age=.5;
    f.disturb({x:-.5,y:.4,z:0,radius:6.2});
    assert.equal(f.pieces.length,2);
    f.update(0);assert.ok(f.mesh.count<=f.renderLimit);
  }finally{f.dispose();}
});
test('walking through settled fragments nudges them without modifying player state',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    const p=emit(f,0,.12);p.rest=true;
    f.clock=1;f.scuff({x:-.4,z:0});
    const player={x:.1,z:0};
    f.scuff(player);
    assert.equal(p.rest,false);assert.ok(p.velocity.lengthSq()>0);
    assert.deepEqual(player,{x:.1,z:0});
    const speed=p.velocity.length();f.scuff({x:.2,z:0});assert.equal(p.velocity.length(),speed);
  }finally{f.dispose();}
});

test('fragment render budget includes every cluster and static instances do not reupload',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    for(let i=0;i<38;i++){
      const p=emit(f,i,1,Array.from({length:42},(_,j)=>cell(j*.002)));
      p.rest=true;p.supportClock=0;
    }
    f.update(0);
    assert.equal(f.mesh.count,960);assert.ok(f.pieces.every(p=>p.visibleCells>0));
    const mv=f.mesh.instanceMatrix.version,cv=f.mesh.instanceColor.version;
    f.update(.04);
    assert.equal(f.mesh.instanceMatrix.version,mv);assert.equal(f.mesh.instanceColor.version,cv);
    f.pieces[0].rest=false;f.update(.025);
    assert.ok(f.mesh.instanceMatrix.version>mv);assert.equal(f.mesh.instanceColor.version,cv);
  }finally{f.dispose();}
});
test('overlapping proxy envelopes do not exchange momentum through thin cover',()=>{
  const sim=new Simulation({world:{obstacles:[{minX:.052,maxX:.068,minY:0,maxY:1,minZ:-1,maxZ:1}]}});
  const f=new VoxelFragments(new THREE.Scene(),sim);
  try{
    const a=emit(f,0,.2),b=emit(f,.12,.2);
    a.velocity.x=2;b.rest=true;
    f._pairContacts();
    assert.equal(a.velocity.x,2);assert.equal(b.velocity.x,0);assert.equal(b.rest,true);
  }finally{f.dispose();}
});
test('multiple traces in a single burst do not skip the same nearest loose cluster',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    const a=emit(f,0,.2),b=emit(f,1,.2);
    const trace={origin:{x:-2,y:.2,z:0},end:{x:2,y:.2,z:0}};
    assert.equal(f.strikeTraces([trace,trace]),1);
    assert.ok(a.velocity.x>0);assert.equal(b.velocity.x,0);
  }finally{f.dispose();}
});

test('fragment contact feedback is material-specific and globally bounded',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null,'low');
  try{
    const n=new THREE.Vector3(0,1,0),steel=emit(f,0,.2),canvas=emit(f,1,.2);
    for(const p of [steel,canvas])p.velocity.set(1,-4,0);
    f._contact(steel,n,null,'steel');f._contact(canvas,n,null,'canvas');
    assert.ok(steel.velocity.y>canvas.velocity.y);assert.ok(steel.velocity.x>canvas.velocity.x);
    const events=f.drainContacts();assert.equal(events.length,2);
    assert.ok(events.some(e=>e.material==='steel'));assert.ok(events.some(e=>e.material==='canvas'));
    steel.velocity.y=-4;f._contact(steel,n,null,'steel');
    assert.equal(f.drainContacts().length,0);
    for(let i=0;i<8;i++){
      const p=emit(f,i,.2);p.velocity.y=-2-i*.2;f._contact(p,n,null,'masonry');
    }
    assert.equal(f.drainContacts().length,2);
  }finally{f.dispose();}
});
test('water contacts damp and retire debris instead of bouncing on the water plane',()=>{
  const f=new VoxelFragments(new THREE.Scene(),null);
  try{
    const p=emit(f,0,.2);p.velocity.y=-4;
    f._contact(p,new THREE.Vector3(0,1,0),null,'water');
    assert.equal(p.sinking,true);assert.ok(p.life<=.55);assert.ok(p.velocity.y<0);
    const y=p.position.y;f.update(.1);assert.ok(p.position.y<y);
    for(let i=0;i<6;i++)f.update(.1);
    assert.equal(f.pieces.length,0);
  }finally{f.dispose();}
});
