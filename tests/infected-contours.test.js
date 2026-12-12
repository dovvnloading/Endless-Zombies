import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { getAnatomy, SPECIES } from '../src/infected-anatomy.js';
import { contourFor, intersectContour } from '../src/infected-contours.js';
import { createInfectedActor } from '../src/infected-mesh.js';
import { eyeSurface, infectedEyeMaterial } from '../src/infected-eyes.js';
import { sampleInfectedPose } from '../src/infected-motion.js';

test('each outer section has one damage state and closed, outward-facing caps',()=>{
  const shapes=new Set();
  for(const type of Object.keys(SPECIES)){
    const model=getAnatomy({type,id:9});
    for(const part of model.bones){
      let outer;
      for(const cell of part.cells){
        if(!cell.interior)outer=cell;
        else {
          assert.ok(outer.section);
          for(const key of ['bone','mask','gore','stump','cap','hand','gear'])assert.equal(cell[key],outer[key]);
        }
      }
      for(const cell of part.surfaces)if(cell.section)shapes.add(contourFor(cell.section));
    }
  }
  for(const shape of shapes){
    for(const p of shape.points)assert.ok(Math.abs(Math.hypot(p.nx,p.ny,p.nz)-1)<1e-6);
    for(const f of shape.faces)assert.ok(f.nx*f.a.nx+f.ny*f.a.ny+f.nz*f.a.nz>0);
  }
});

test('the physical contour matches the rendered surface even along grazing rays',()=>{
  const shapes=new Set();
  const models=[getAnatomy({type:'shambler',id:5,occupation:0}),getAnatomy({type:'shambler',id:8,occupation:3})];
  for(const bone of models.flatMap(model=>model.bones)){
    for(const {section} of bone.surfaces){
      if(!section)continue;
      const shape=contourFor(section);
      if(shapes.has(shape))continue;
      shapes.add(shape);
      const geometry=new THREE.BufferGeometry().setFromPoints(shape.points.map(p=>
        new THREE.Vector3(p.x*section.w,p.y*section.h,p.z*section.d)));
      geometry.setIndex(shape.indices);
      const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
      const dir=new THREE.Vector3(.07,-.03,-1).normalize();
      for(const x of [-.5,-.38,-.11,.02,.35,.49]){
        const o=new THREE.Vector3(section.w*x,section.h*.09,0).addScaledVector(dir,-1);
        const gpu=new THREE.Raycaster(o,dir).intersectObject(mesh)[0];
        const contact=intersectContour(section,...o,...dir,2);
        assert.equal(!!contact,!!gpu,section.kind);
        if(!contact)continue;
        assert.ok(Math.abs(contact.t-gpu.distance)<1e-6);
        assert.ok(gpu.face.normal.dot(new THREE.Vector3(contact.nx,contact.ny,contact.nz))>.999);
        assert.equal(intersectContour(section,...o,...dir,contact.t-.001),null);
      }
      geometry.dispose();mesh.material.dispose();
    }
  }
  for(const kind of ['shell','jacket','shoulder','lens'])assert.ok(shapes.has(contourFor({kind})));
});

test('outer surfaces save vertex uploads across the roster and preserve the eye and pose contracts',()=>{
  const eyes=infectedEyeMaterial();
  assert.ok(eyeSurface.attributes.uv.count>4);
  for(const type of Object.keys(SPECIES)){
    const enemy={id:13,type,poseTime:1.2,motion:.84,stride:2};
    const actor=createInfectedActor(enemy,eyes);
    const {model}=actor;
    const formerVertices=model.cells.reduce((sum,c)=>sum+(Math.min(c.w,c.h,c.d)>=.082?96:24),0);
    assert.ok(actor.mesh.geometry.attributes.position.count<formerVertices);
    assert.equal(actor.eyes.count,model.eyes.length);
    const pose=structuredClone(sampleInfectedPose(model,enemy,0));
    assert.deepEqual(pose,sampleInfectedPose(model,enemy,12),'pause must hold the exact posture');
    if(type!=='k9')assert.notEqual(pose[model.parts.leftFinger1].rx,pose[model.parts.leftFinger3].rx);
    actor.dispose();
  }
  eyes.dispose();
});
