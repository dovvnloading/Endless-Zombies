import * as THREE from '../vendor/three.module.js';
import { plate, disc } from './receiving-hall.js';
import { conduit } from './rigging.js';

function skin(positions,uv,index){
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  mesh.setIndex(index);
  mesh.computeVertexNormals();
  return mesh;
}

const squash=t=>Math.sign(t)*Math.pow(Math.abs(t),.61);

// Cross-sections are flat under weight, full at the belly and tightly
// pinched at the stitched ends. Along the seam a ridge catches raking light.
export function sackGeometry(phase,loaded){
  const positions=[],uv=[],index=[],colors=[];
  const rings=[-1,-.964,-.916,-.83,-.72,-.51,-.21,.12,.39,.65,.78,.88,.94,.963,1];
  const angles=[0,.52,1.03,1.39,1.51,1.57,1.68,2.13,2.66,Math.PI,3.63,4.23,4.71,5.23,5.75,Math.PI*2];
  const n=angles.length;
  for(let i=0;i<rings.length;i++){
    const t=rings[i],end=Math.abs(t),k=1-end**5;
    const lean=.012*Math.cos(phase+3*t);
    for(let j=0;j<n;j++){
      const a=angles[j];
      const gather=Math.sin(5*a+7*t+phase)*.024+Math.sin(3*a-13*t)*.019;
      const crease=.011*Math.cos(t*17+phase+1.92*Math.cos(a));
      const bulge=(k**.43)*(.31+lean+crease)+end**12*.165;
      const h=loaded?.161:.183;
      const y=(h+lean+gather*end)*squash(Math.cos(a))*k**.41;
      const seam=j===5?.026:j===4?-.015:0;
      const z=(bulge+gather*end*k+seam*k)*squash(Math.sin(a));
      positions.push(t*(.429+end*lean*.41),y+.011*t+.016*Math.sin(4*t+phase)*end,z);
      // Baked compression shade at the point of contact with the sack
      // above, across the doubled seam and into the pinched ears.
      const contact=.84-.56*(Math.abs(y)/h)**3-.4*end**4;
      const light=(.33+.087*Math.cos(phase))*Math.max(.12,contact)*(j===4?.23:j===5?1.86:1);
      colors.push(light,light*.97,light*.91);
      uv.push((t+1)*.34+phase,j/(n-1)*1.35);
      if(!i||!j)continue;
      const p=i*n+j;
      index.push(p-n-1,p-n,p-1,p-1,p-n,p);
    }
  }
  const geometry=skin(positions,uv,index);
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  // Average the duplicated normals where the UVs wrap across the crown.
  const normal=geometry.attributes.normal;
  for(let i=0;i<rings.length;i++){
    const first=i*n,last=first+n-1;
    const axis=new THREE.Vector3().fromBufferAttribute(normal,first)
      .add(new THREE.Vector3().fromBufferAttribute(normal,last)).normalize();
    normal.setXYZ(first,axis.x,axis.y,axis.z);
    normal.setXYZ(last,axis.x,axis.y,axis.z);
  }
  return geometry;
}

export function revetment(w,side){
  const r=w.random;
  for(let row=0;row<3;row++)for(let i=0;i<5-row%2;i++){
    const x=side*(11.9+i*.78+row%2*.36);
    const z=2+(r()-.5)*.106,phase=r()*6.28,turn=(r()-.5)*.22;
    const bag=w._mesh(sackGeometry(phase,row<2),w.mat.hessian,x,.183+row*.295,z);
    bag.rotation.y=turn+(i===1&&row%2?Math.PI:0);
    bag.rotation.z=.043*Math.sin(phase);
  }
}

export function packingCase(w,x,y,z,sx,sy,sz){
  const a=w.receiving||{},m=w.mat,wood=a.timber||m.wood;
  const band=a.cast||m.rust,half=sx/2,depth=sz/2;
  const rows=Math.ceil(sy/.19),pitch=sy/rows;
  w._box(x,y+sy/2,z,sx-.066,sy-.03,sz-.076,m.wood,.46);
  for(let i=0;i<rows;i++){
    const shade=.56+.17*Math.sin(x*4+i*1.88+z);
    w._box(x,y+(i+.5)*pitch,z,sx,pitch-.006,sz+.01*Math.sin(13*i+z),wood,shade);
  }
  for(const side of [-1,1]){
    const px=x+side*(half-.095);
    w._box(px,y+sy+.033,z,.153,.072,sz+.092,wood,.91);
    for(const face of [-1,1]){
      w._box(px,y+sy/2,z+face*(depth+.033),.145,sy,.069,wood,.96);
      const py=y+(face>0?.153:sy-.147);
      w._box(x+side*(half+.012),py,z,.024,.057,sz+.118,band);
      for(const dz of [-depth+.066,depth-.066])
        w._pipe([x+side*(half+.018),py,z+dz],[x+side*(half+.038),py,z+dz],.016,a.worn||m.steel);
      w._box(px,py,z+face*(depth+.07),.201,.076,.009,band);
      for(const dy of [.075,sy-.074])
        disc(w,px,y+dy,z+face*(depth+.068),.019,.012,band,8);
    }
  }
  for(const face of [-1,1]){
    const dx=sx-.374,dy=sy-.155,tilt=Math.sign(z)*face;
    const brace=w._mesh(new THREE.BoxGeometry(.135,Math.hypot(dx,dy),.054),m.wood,
      x,y+sy/2,z+face*(depth+.031));
    brace.rotation.z=tilt*Math.atan2(dx,dy);
    if(w.receiving&&sy>.75)
      plate(w,x+tilt*dx*.275,y+sy*.71,z+face*(depth+.008),.198,.254,'manifest',face>0?0:Math.PI);
  }
}

export function oilDrum(w,x,z,red){
  const m=w.mat,a=w.receiving||{};
  const points=[[0,.037],[.358,.037],[.378,.028],[.392,.04],[.392,.108],[.381,.139],
    [.385,.32],[.399,.343],[.399,.356],[.386,.38],[.392,.59],[.39,.71],[.384,.888],
    [.399,.913],[.399,.927],[.381,.95],[.384,1.14],[.394,1.189],[.392,1.22],[.377,1.22],
    [.366,1.199],[.355,1.194],[0,1.194]];
  const drum=new THREE.LatheGeometry(points.map(([r,h])=>new THREE.Vector2(r,h)),28);
  const p=drum.attributes.position;
  for(let i=0;i<p.count;i++){
    const py=p.getY(i),px=p.getX(i),pz=p.getZ(i);
    const dent=Math.exp(-((py-.65-.11*Math.cos(x*3))**2*62+(.16+px)**2*51));
    if(pz>0)p.setZ(i,pz-.058*dent);
  }
  drum.computeVertexNormals();
  w._mesh(drum,red?m.red:a.cast||m.darkSteel,x,0,z);
  for(const y of [.08,.35,.92,1.17]){
    const hoop=new THREE.LatheGeometry([.389,.404,.41,.41,.404,.389].map((r,i)=>
      new THREE.Vector2(r,[-.025,-.022,-.012,.008,.018,.025][i])),28);
    w._mesh(hoop,a.oxide||m.rust,x,y,z);
  }
  w._mesh(new THREE.CylinderGeometry(.073,.081,.038,16),a.oxide||m.rust,x+.2,1.214,z);
  w._mesh(new THREE.CylinderGeometry(.06,.06,.04,8),m.steel,x+.2,1.25,z);
}

// Each storey has a spalled corner. The footing flares onto a chamfered
// plinth. Separate side strips keep hard arrises and smooth the torn edges.
export function pierGeometry(phase,corner){
  const levels=[[0,.825,.095],[.4,.825,.095],[.5,.732,.083],[.5,.621,.074],[.63,.525,.046]];
  for(let j=0;j<=17;j++)levels.push([.83+j*.148,.525,.045]);
  levels.push([4.65,.525,.04],[7.93,.525,.046],[8.23,.754,.071],[8.23,.85,.094],[8.67,.85,.094]);
  const pos=[],uv=[],idx=[];
  const outline=levels.map(([y,r,b],i)=>{
    const ring=[];
    for(let k=0;k<4;k++){
      const angle=k*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle);
      const wear=k===corner?Math.max(0,1-Math.abs(y-1.93-.42*Math.sin(phase))*.92):0;
      const depth=b+wear*(.228+.071*Math.sin(i*7.7+phase));
      for(const [x,z] of [[r,r-depth],[r-depth,r]]){
        ring.push([x*c-z*s,y,x*s+z*c]);
      }
    }
    return ring;
  });
  for(let edge=0;edge<8;edge++){
    for(let j=0;j<levels.length;j++){
      for(const i of [edge,(edge+1)%8]){
        const [x,y,z]=outline[j][i];
        pos.push(x,y,z);
        uv.push((x+z*(edge%4<2?-1:1))*.44+phase,y*.44);
      }
      if(!j)continue;
      const t=pos.length/3-1;
      idx.push(t-3,t-1,t-2,t-2,t-1,t);
    }
  }
  return skin(pos,uv,idx);
}

export function damagedPier(w,x,z){
  const a=w.receiving||{},m=w.mat;
  const phase=x*.74+z*.37,corner=x<0?0:1,sign=x<0?1:-1;
  w._mesh(pierGeometry(phase,corner),m.concrete,x,0,z);
  const y=1.93+.42*Math.sin(phase);
  for(const [dx,dz,bend] of [[.407,.48,.035],[.472,.405,.078]]){
    const rod=(dy,t)=>[x+sign*(dx+t*bend),y+dy,z+dz+t*.022];
    conduit(w,[rod(-.94,0),rod(-.43,0),rod(-.19,.8),rod(.32,1),rod(.54,0),rod(.94,0)],.016,a.oxide||m.rust,10,6);
  }
  for(const dy of [-.42,.19,.4]){
    conduit(w,[[x+sign*.21,y+dy,z+.477],[x+sign*.422,y+dy-.017,z+.491],
      [x+sign*.49,y+dy,z+.437],[x+sign*.49,y+dy,z+.214]],.009,a.oxide||m.rust,6,5);
  }
  for(const py of [.53,3.54,7.87])for(const side of [-1,1]){
    const half=py<1?.61:.526;
    w._box(x,py,z+side*half,2*half+.018,.074,.026,a.oxide||m.rust);
    w._box(x+side*half,py,z,.026,.074,2*half,a.oxide||m.rust);
  }
}

// Continuous slab behind a jagged, undercut fracture. The same break
// profile anchors the exposed reinforcing wires along the skylight.
export function roofBreak(w,x,z,length,angle){
  const pos=[],uv=[],idx=[],n=Math.ceil(length*6);
  const point=(u,v,y)=>[x+Math.cos(angle)*u+Math.sin(angle)*v,y,z-Math.sin(angle)*u+Math.cos(angle)*v];
  for(let i=0;i<=n;i++){
    const s=i/n,u=(s-.5)*length;
    const rough=.13*Math.cos(4.23*i+x)+.16*Math.sin(.81*i+z)+.07*Math.sin(i*6.07);
    const lip=.6+rough+.28*Math.sin(1.67*u-angle);
    const row=[[-.12,8.73],[lip*.73,8.65+rough*.45],[lip,8.82+rough*.54],
      [lip-.182,9.05+rough*.42],[lip*.8,9.27+rough*.2],[-.12,9.31]];
    for(const [j,[v,y]] of row.entries()){
      pos.push(u,y,v);
      uv.push(u*.48,(j*.36+rough)*.54);
      if(!i||!j)continue;
      const t=i*row.length+j;
      idx.push(t-7,t-1,t-6,t-6,t-1,t);
    }
    if(i%3===1){
      const end=lip+.47+.4*Math.cos(u*4);
      conduit(w,[point(u,-.09,8.91),point(u,lip*.66,8.81),
        point(u+.067,end-.17,8.66+rough*.84),point(u+.085,end,8.61+rough*1.74)],.016,w.mat.rust,6,5);
    }
  }
  w._mesh(skin(pos,uv,idx),w.mat.concrete,x,0,z).rotation.y=angle;
}
