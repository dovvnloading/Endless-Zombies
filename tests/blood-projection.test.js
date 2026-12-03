import test from 'node:test';
import assert from 'node:assert/strict';
import { indexBloodReceivers, projectBlood } from '../src/blood-projection.js';

const buffer=()=>({positions:[],normals:[],uvs:[]});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`expected ${expected}, got ${actual}`);

test('a single floor transfer follows a tile and a raised rail while preserving its painted coordinates',()=>{
  const out=buffer();
  const boxes=[
    {x:-.6,y:0,z:0,sx:.8,sy:.08,sz:2},
    {x:.35,y:.09,z:0,sx:.13,sy:.15,sz:2},
    {x:.35,y:1,z:0,sx:.13,sy:.2,sz:2},
  ];
  const reference=buffer();
  projectBlood(boxes,reference,10,0,.057,0,2,2,[0,1,0],0,false);
  projectBlood(indexBloodReceivers(boxes),out,10,0,.057,0,2,2,[0,1,0],0,false);
  assert.deepEqual(out,reference);
  assert.equal(out.positions.length,36);
  for(let i=0;i<out.positions.length/3;i++) {
    const [x,y,z]=out.positions.slice(i*3,i*3+3);
    assert.ok(x<=-.2+1e-8 || (x>=.285-1e-8 && x<=.415+1e-8));
    near(y,(x<0?.04:.165)+.0012);
    near(out.uvs[2*i],(2+.5+x/2)/4);
    near(out.uvs[2*i+1],(.5-z/2)/3);
  }
});

test('rotated wall paint stops at a doorway and has outward winding on every wall orientation',()=>{
  for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const boxes=[-1.2,1.2].map(s=>({
      x:nz*s-nx*.1,y:1,z:-nx*s-nz*.1,sx:nx?.2:1,sy:2,sz:nx?1:.2,
    }));
    const out=buffer();
    const reference=buffer();
    projectBlood(boxes,reference,7,0,1,0,3.6,2.1,[nx,0,nz],.41,true);
    projectBlood(indexBloodReceivers(boxes),out,7,0,1,0,3.6,2.1,[nx,0,nz],.41,true);
    assert.deepEqual(out,reference);
    assert.ok(out.positions.length>=18);
    for(let i=0;i<out.positions.length;i+=9) {
      const [ax,ay,az,bx,by,bz,cx,cy,cz]=out.positions.slice(i,i+9);
      const signedArea=nx*((by-ay)*(cz-az)-(bz-az)*(cy-ay))+nz*((bx-ax)*(cy-ay)-(by-ay)*(cx-ax));
      assert.ok(signedArea>0);
      for(const [x,z] of [[ax,az],[bx,bz],[cx,cz]]) {
        assert.ok(Math.abs(nz*x-nx*z)>=.7-1e-8);
        near(nx*x+nz*z,.0012);
      }
    }
    for(let i=0;i<out.uvs.length;i+=2) {
      assert.ok(out.uvs[i]>=.75-1e-8 && out.uvs[i]<=1+1e-8);
      assert.ok(out.uvs[i+1]>=1/3-1e-8 && out.uvs[i+1]<=2/3+1e-8);
    }
  }
});
