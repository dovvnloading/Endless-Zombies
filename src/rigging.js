import * as THREE from '../vendor/three.module.js';

// Keep the object's origin in its own sector. Static meshes are merged
// per finish and room, so a distant bank of leads can be culled together.
export function conduit(w,points,radius,finish,steps=12,sides=6){
  const origin=new THREE.Vector3(...points[0]);
  const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p).sub(origin)));
  path.arcLengthDivisions=steps*3;
  return w._mesh(new THREE.TubeGeometry(path,steps,radius,sides,false),finish,...points[0]);
}

// Gathered blackout canvas. Slack between the rings, stiff vertical pleats,
// a missing corner and two long tears opening towards the selvage.
export function curtain(w,x,y,z,width,drop,angle,finish,seed){
  const cols=Math.ceil(width*17), rows=12, pos=[],uv=[],idx=[];
  const pleats=Math.round(width*2.1), rings=Math.round(width*1.6);
  for(let row=0;row<=rows;row++){
    const v=row/rows;
    for(let i=0;i<=cols;i++){
      const u=i/cols,phase=seed+u*pleats*Math.PI*2;
      const fold=phase+.47*Math.sin(phase*.51+v*2)+.31*v;
      const torn=(.095+.116*Math.cos(seed)) * Math.exp(-Math.abs(u-.29)*28)
                 +.107*Math.exp(-Math.abs(u-.77)*26)+.13*Math.max(0,(u-.72)/.28)+.015*Math.sin(phase*.72);
      const sag=.083*Math.abs(Math.sin(u*rings*Math.PI));
      const sway=.079*Math.sin(fold)+.022*Math.cos(fold*2)+.095*v*Math.cos(u*6+seed);
      pos.push((u-.5)*width+.067*v*v*Math.cos(phase*.3),-sag*(1-v*.8)-drop*v*(1-torn*v*v),sway);
      uv.push(u*width*.54,1-v*drop*.54*(1-torn*v*v));
      if(!row||!i)continue;
      const k=row*(cols+1)+i;
      if((v>.65&&i===Math.round(cols*.29))||(v>.78&&i===Math.round(cols*.77)))continue;
      idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
    }
  }
  const cloth=new THREE.BufferGeometry();
  cloth.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  cloth.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  cloth.setIndex(idx);cloth.computeVertexNormals();
  w._mesh(cloth,finish,x,y,z).rotation.y=angle;
  const point=u=>[x+Math.cos(angle)*width*u,y+.05,z-Math.sin(angle)*width*u];
  w._pipe(point(-.55),point(.55),.035,w.receiving.iron);
  for(let j=0;j<=rings;j++){
    const p=point(j/rings-.5);
    w._mesh(new THREE.TorusGeometry(.089,.012,4,10),w.receiving.brass,...p).rotation.y=angle+Math.PI/2;
  }
}

export function craneLoom(w){
  const a=w.receiving;
  for(const [left,right,slack] of [[-10.5,-6.25,1.08],[-6.25,-2.13,.55],[2.73,7.13,1.37],[7.13,10.5,.69]]){
    for(let i=0;i<3;i++){
      const points=[];
      for(let k=0;k<=6;k++){
        const u=k/6,sag=(slack+i*.142)*4*u*(1-u);
        points.push([left+(right-left)*u,5.29-sag,2.45-i*.111+.11*sag]);
      }
      conduit(w,points,i===1?.024:.042,i===1?a.cable:a.seal);
    }
  }
  for(const x of [-10.5,-6.25,-2.13,2.73,7.13,10.5]){
    w._box(x,5.34,2.34,.21,.22,.45,a.iron);
    w._pipe([x,5.23,2.14],[x,5.23,2.57],.076,a.worn);
  }
  curtain(w,8.86,5.22,2.40,2.98,2.76,0,a.cloth,2.1);
  // A chain fall under the near flange. The two unequal runs end clear
  // of the player's head, leaving the view down the track unobstructed.
  const link=new THREE.TorusGeometry(.049,.011,4,12);
  for(const [x,count] of [[2.79,21],[3.10,15]]){
    w._box(x,5.27,2.56,.124,.21,.12,a.iron);
    for(let i=0;i<count;i++){
      const ring=w._mesh(link,a.worn,x,5.17-i*.132,2.55);
      ring.scale.y=1.67;
      ring.rotation.y=.22+i*1.49;
    }
  }
  for(let i=0;i<3;i++){
    const x=-6.26+i*.06;
    conduit(w,[[x,5.26,2.54],[x-.11,4.95,2.63],[x+.13,4.38,2.62],
      [x+.08,4.1,2.61],[x-.06-i*.1,3.08+i*.31,2.53]],.019,a.seal);
  }
}
