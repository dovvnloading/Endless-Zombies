import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { MELEE_DURATION, MELEE_CONTACT, MeleeMotion, sampleMeleePose } from '../src/melee-motion.js';
import { buildMeleeView, poseMeleeView, disposeMeleeView } from '../src/melee-view.js';
import { WeaponView } from '../src/actors.js';
import { AudioEngine } from '../src/audio.js';

test('melee asset is independently articulated, bounded and confined to the view layer',()=>{
  const model=buildMeleeView(),rig=model.userData;
  try {
    assert.equal(model.visible,false);
    assert.equal(rig.blade.parent,rig.wrist);
    assert.equal(rig.wrist.parent,model);
    assert.equal(rig.arm.parent,model);
    assert.ok(rig.instanceMeshes.length>=5&&rig.instanceMeshes.length<=10);
    assert.ok(rig.instanceMeshes.every(mesh=>mesh.isInstancedMesh&&mesh.count>0));
    assert.ok(rig.ownedMaterials.some(m=>m.metalness>.6));
    assert.ok(rig.ownedMaterials.some(m=>m.roughness>.9&&m.metalness===0));
    model.traverse(node=>assert.equal(node.layers.mask,2));
    const pose=sampleMeleePose(MELEE_CONTACT,true);
    poseMeleeView(model,pose);
    assert.equal(model.visible,true);
    assert.deepEqual(model.position.toArray(),[pose.x,pose.y,pose.z]);
    assert.equal(rig.wrist.rotation.x,pose.wrist);
    const box=new THREE.Box3().setFromObject(model);
    assert.ok(box.min.z> -1.2&&box.max.z<-.065,'model remains in front of the near plane');
  }finally{disposeMeleeView(model);}
});

test('hit and miss are continuous, distinct and recover within existing cooldown',()=>{
  assert.ok(MELEE_DURATION<.72);
  for(const hit of [false,true]){
    for(let i=0;i<=440;i++){
      const age=i/1000,pose=sampleMeleePose(age,hit);
      assert.ok(Object.values(pose).every(v=>typeof v==='boolean'||Number.isFinite(v)));
      assert.ok(pose.stow>=0&&pose.stow<=1);
      if(i>0&&i<440){
        const prior=sampleMeleePose(age-.001,hit);
        for(const key of ['x','y','z','pitch','yaw','roll','stow','wrist'])
          assert.ok(Math.abs(pose[key]-prior[key])<.08,key);
      }
    }
  }
  assert.deepEqual(sampleMeleePose(MELEE_CONTACT,false),sampleMeleePose(MELEE_CONTACT,true));
  assert.notDeepEqual(sampleMeleePose(.19,false),sampleMeleePose(.19,true));
  for(const age of [-1,NaN,Infinity,MELEE_DURATION,1])assert.equal(sampleMeleePose(age).visible,false);
});

test('slow-frame first contact is preserved without delaying animation time',()=>{
  const motion=new MeleeMotion();
  assert.equal(motion.update(0).visible,false);
  motion.start(true);
  assert.deepEqual(motion.update(.1),sampleMeleePose(MELEE_CONTACT,true));
  assert.equal(motion.age,.1);
  for(let i=0;i<4;i++)motion.update(.1);
  assert.equal(motion.update(0).visible,false);
  motion.start(false);
  motion.update(-1);
  assert.equal(motion.age,0);
  motion.update(NaN);
  assert.equal(motion.age,0);
  motion.reset();
  assert.equal(motion.update(0).visible,false);
});

test('dedicated melee view appears within desktop and portrait sight framing',()=>{
  for(const aspect of [16/9,4/3,9/16]){
    const camera=new THREE.PerspectiveCamera(76,aspect,.065,180),view=new WeaponView(camera);
    try {
      view.event({type:'melee',hit:true});
      view.update(MELEE_CONTACT,{weaponId:'pistol',ammo:8});
      camera.updateMatrixWorld(true);
      const center=new THREE.Box3().setFromObject(view.meleeView.userData.blade)
        .getCenter(new THREE.Vector3()).project(camera);
      assert.ok(Math.abs(center.x)<1&&Math.abs(center.y)<1,'blade contact should remain in frame');
      assert.ok(center.z>-1&&center.z<1);
      assert.ok(view.root.position.y<-.4,'equipped weapon yields the foreground');
      assert.equal(view.models.get('pistol').userData.supportHand.visible,false);
      for(let i=0;i<5;i++)view.update(.1,{weaponId:'pistol',ammo:8});
      assert.equal(view.meleeView.visible,false);
      assert.equal(view.models.get('pistol').userData.supportHand.visible,true);
    }finally{view.dispose();}
  }
});

test('melee lifecycle handles firing, reload, switch, grenade, hidden view and reduced motion',()=>{
  const view=new WeaponView(new THREE.PerspectiveCamera());
  try {
    const start=()=>{
      view.update(0,{weaponId:'pistol',ammo:3});
      view.event({type:'melee',hit:false});
      view.update(.035,{weaponId:'pistol',ammo:3});
      assert.equal(view.meleeView.visible,true);
    };
    for(const event of [
      {type:'shoot',weaponId:'pistol',ammo:2},
      {type:'reload',weapon:'pistol',duration:1.55},
      {type:'switch',weapon:'smg'},
      {type:'grenade'},
      {type:'gameover'},
    ]){
      view.reset();start();view.event(event);
      assert.equal(view.meleeView.visible,false);
      assert.ok(view.models.get('pistol').userData.supportHand.visible);
    }
    view.reset();start();view.setVisible(false);
    assert.equal(view.meleeView.visible,false);
    view.event({type:'melee',hit:true});view.update(.05,{weaponId:'pistol',ammo:3});
    assert.equal(view.meleeView.visible,false);
    view.setVisible(true);view.reset();start();view.setReducedMotion(true);
    assert.equal(view.meleeView.visible,false);
    view.event({type:'melee',hit:true});view.update(.05,{weaponId:'pistol',ammo:3});
    assert.equal(view.meleeView.visible,false);
    view.setReducedMotion(false);view.reset();
    view.event({type:'shoot',weaponId:'pistol',ammo:2});
    view.event({type:'melee',hit:true});view.update(.04,{weaponId:'pistol',ammo:2});
    assert.equal(view.meleeView.visible,false,'same-frame shot wins presentation priority');
    assert.equal(view.flash.visible,true);
  }finally{view.dispose();}
});

test('melee does not mutate camera aim or authoritative reload and magazine state',()=>{
  const camera=new THREE.PerspectiveCamera(),view=new WeaponView(camera);
  try{
    const state={weaponId:'shotgun',ammo:3,reloading:true,reloadProgress:.4,reloadRounds:3};
    view.update(0,state);
    camera.rotation.set(.2,.6,0,'YXZ');
    const aim=camera.rotation.toArray();
    view.event({type:'melee',hit:true});view.update(.06,state);
    assert.equal(view.current,'shotgun');
    assert.equal(view.currentAmmo,3);
    assert.deepEqual(camera.rotation.toArray(),aim);
    for(let i=0;i<5;i++)view.update(.1,state);
    assert.equal(view.meleeView.visible,false);
    assert.equal(view.models.get('shotgun').userData.supportHand.visible,true);
    assert.equal(view.lastState,state);
  }finally{view.dispose();}
});

test('melee foley differentiates contact without delayed or unbounded layers',()=>{
  const audio=new AudioEngine(),layers=[];
  audio._ready=()=>true;audio._limited=()=>true;
  audio._noise=options=>layers.push(options);
  audio._tone=(frequency,options)=>layers.push({frequency,...options});
  audio.event({type:'melee',hit:false});
  assert.equal(layers.length,2);
  layers.length=0;
  audio.event({type:'melee',hit:true});
  assert.equal(layers.length,4);
  assert.ok(layers.every(layer=>!layer.delay&&layer.volume>0&&layer.volume<=.11&&layer.duration<=.15));
  layers.length=0;audio._ready=()=>false;audio.event({type:'melee',hit:true});
  assert.equal(layers.length,0);
});

test('disposing melee asset releases its resources and removes the view from scene',()=>{
  const camera=new THREE.PerspectiveCamera(),view=new WeaponView(camera);
  const root=view.meleeView,resources=[...root.userData.ownedMaterials,...root.userData.ownedGeometries];
  const released=new Set();
  for(const resource of resources)resource.addEventListener('dispose',()=>released.add(resource));
  view.dispose();
  assert.equal(root.parent,null);
  assert.equal(released.size,resources.length);
});
