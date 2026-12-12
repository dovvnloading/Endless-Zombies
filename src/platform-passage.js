import * as THREE from '../vendor/three.module.js';
import { assembly, Imprints, distressedEdge, footTrail } from './passage-art.js';
import { passageTime, swell } from './passage-cues.js';
import { luggage } from './district-layout.js';
import { disc, rim, plate, strut, sheet } from './receiving-hall.js';
import { conduit } from './rigging.js';

// Round the shell and seam independently, with a ring of supporting
// vertices just inside each bevel. The broad faces remain planar.
function caseShell(w,x,y,z,width,h,depth,radius,material){
  const g=new THREE.BoxGeometry(width,h,depth,4,4,4);
  const p=g.attributes.position,n=g.attributes.normal;
  const v=new THREE.Vector3(),q=v.clone(),extent=new THREE.Vector3(width,h,depth).multiplyScalar(.5);
  for(let j=0;j<p.count;j++){
    v.fromBufferAttribute(p,j);
    for(const a of ['x','y','z']){
      const t=Math.abs(v[a])/extent[a];
      if(t>.1&&t<.9)v[a]=Math.sign(v[a])*(extent[a]-.73*radius);
      q[a]=Math.sign(v[a])*Math.min(extent[a]-radius,Math.abs(v[a]));
    }
    v.sub(q).normalize();
    n.setXYZ(j,v.x,v.y,v.z);
    q.addScaledVector(v,radius);p.setXYZ(j,q.x,q.y,q.z);
  }
  return w._mesh(g,material,x,y,z);
}

function baggage(w,x,y,z,size,h,leather,tag){
  const a=w.receiving;
  const d=size*.657;
  caseShell(w,x,y+.35*h,z,size,h*.72,d,.046,leather);
  caseShell(w,x,y+.858*h,z,size+.006,.314*h,d+.012,.033,leather);
  caseShell(w,x,y+.709*h,z,size+.016,.02,d+.018,.009,a.seal);
  for(const side of [-1,1]){
    const cx=x+.319*size*side;
    // Straps pass under the rolled edge. Oxidised catches and real handle.
    caseShell(w,cx,y+h*.51,z,.038,h+.022,d+.022,.014,a.timber);
    for(const end of [-1,1]){
      const z1=z+end*(d*.5+.015);
      const bx=x+side*.245*size;
      // These fittings live in the case's coordinate space, including when
      // a bag rocks on its base. The floor's instance batch is world-space.
      w._mesh(new THREE.BoxGeometry(.065,.093,.018),a.brass,bx,y+h*.688,z1);
      w._mesh(new THREE.BoxGeometry(.046,.035,.01),a.seal,bx,y+h*.622,z1+end*.011);
      w._mesh(new THREE.BoxGeometry(.018,.013,.008),a.brass,bx,y+h*.622,z1+end*.018);
      w._mesh(new THREE.BoxGeometry(.048,.052,.012),a.brass,cx,y+h*.56,z1);
    }
  }
  const pz=z+(tag%2?-1:1)*(d*.5+.011);
  conduit(w,[[x-.092,y+.44*h,pz],[x-.076,y+.37*h,pz+(pz-z)*.17],[x,y+.36*h,pz+(pz-z)*.195],
    [x+.076,y+.37*h,pz+(pz-z)*.17],[x+.092,y+.44*h,pz]],.016,a.seal,11);
  if(tag%3===0)plate(w,x+size*.091,y+.395*h,z+d*.5+.009,.121,.089,'manifest');
}

function handcart(w,x,z,i,leathers){
  const a=w.receiving;
  for(const h of [.663,.79])w._box(x,h,z,3.34,.066,1.17,a.timber);
  for(let j=0;j<9;j++)w._box(x,.836,z+(j-4)*.133,3.29,.042,.125,a.timber,.91+.17*Math.sin(j*8.3));
  w._boxSurface(x,.746,z,3.34,.223,1.196,0,'wood');
  for(const end of [-1,1]){
    const axle=x+1.13*end;
    w._pipe([axle,.346,z-.573],[axle,.346,z+.573],.058,a.cast);
    for(const side of [-1,1]){
      const wz=z+side*.527;
      w._box(axle,.514,wz-side*.119,.131,.37,.153,a.oxide);
      rim(w,axle,.346,wz,.262,.041,a.seal,22);
      rim(w,axle,.346,wz,.222,.021,a.worn,22);
      disc(w,axle,.346,wz,.074,.11,a.iron,12);
      for(let j=0;j<9;j++)w._pipe([axle,.346,wz],[axle+.225*Math.sin(j*6.283/9),.346+.225*Math.cos(j*6.283/9),wz],.015,a.oxide);
      w._box(x+1.611*end,.749,z+.602*side,.153,.234,.034,a.iron);
    }
    const ex=x+1.594*end;
    conduit(w,[[ex,.652,z-.57],[ex,1.29,z-.57],[ex,1.357,z-.504],[ex,1.357,z+.504],
      [ex,1.29,z+.57],[ex,.652,z+.57]],.033,a.iron,24,8);
    w._pipe([ex,1.357,z-.31],[ex,1.357,z+.31],.043,a.timber);
    w._box(x,.761,z+end*.597,3.33,.082,.034,a.oxide);
  }
  for(const side of [-1,1]){
    const h=side===-1?.306:.398;
    baggage(w,x+side*.99,.864,z+side*.164,.815,h,leathers[(i+(side<0?2:0))%3],i*2+side);
    w._boxSurface(x+side*.99,.864+h/2,z+side*.164,.82,h,.55,0,'canvas');
    if((i+side)%3===0){
      baggage(w,x+side*.99,.878+h,z+side*.124,.693,.202,leathers[1],4);
      w._boxSurface(x+side*.99,.98+h,z+side*.124,.69,.202,.465,0,'canvas');
    }
  }
  w._boxSurface(x,1.066,z,.966,.38,.64,0,'canvas');
  return assembly(w,x,.856,z-.32,()=>baggage(w,0,.01,.32,.954,.389,leathers[(i+1)%3],i));
}

export function platformPassage(w){
  const a=w.receiving;
  const cases=[0x784429,0x4a5142,0x76532f].map(color=>{
    const m=new THREE.MeshStandardMaterial({color,roughness:.75,map:a.oxide.map,bumpMap:a.cloth.map,bumpScale:.005});
    m.onBeforeCompile=shader=>{
      // The fold darkens around the rolled rim. Recover pale broken grain
      // where the dyed surface has rubbed off on the exposed corners.
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 lipDistance=min(vMapUv,1.-vMapUv);
        float binding=1.-smoothstep(.16,.39,min(lipDistance.x,lipDistance.y));
        vec3 scars=texture2D(map,vMapUv).rgb;
        float rubbed=smoothstep(.09,.41,scars.g+scars.r*.33);
        diffuseColor.rgb*=(.43+1.52*scars.r+.51*scars.g)*(1.-binding*.33);
        diffuseColor.rgb+=vec3(.142,.092,.049)*rubbed*(.18+binding);`);
    };
    return m;
  });
  const carts=luggage.map(([x,z],i)=>handcart(w,x,z,i,cases));
  const grime=new Imprints();
  for(const [x,z] of luggage){
    for(const dx of [-1.14,1.14])grime.ground(9,x+dx,z,1.35,1.85,.15,0x1a130e,.96);
    for(let j=0;j<5;j++)grime.ground(8,x+Math.sin(j)*1.97,z+Math.cos(j)*1.27,.953,1.354,j,0x75573d,.56);
  }
  // Sleepers stand slightly proud of the ballast. Iron dogs at each joint
  // break up the continuous strip of highlights along the rail heads.
  for(const x of [31,42]){
    for(let i=0;i<13;i++)grime.ground(5,x,-60.9+i*3.06,3.88,3.9,i%2*Math.PI,0x100e0b,.93);
    for(let j=0;j<48;j++){
      const z=-62+j*.83;
      for(const dx of [-.97,.97])w._box(x+dx,.081,z,.381,.045,.157,a.oxide);
    }
  }
  for(let j=0;j<7;j++){
    const z=-59.44+4.19*j;
    // The brickwork was once tiled up to a horizontal expansion joint.
    sheet(w,18.71,1.58,z,4.165,3.07,a.tile,Math.PI/2,1.58);
    for(const h of [.232,1.331,3.15])w._box(18.746,h,z,.083,.119,4.16,a.oxide);
    distressedEdge(grime,18.719,z,4.07,Math.PI/2);
    w._pipe([18.79,.04,z-2.086],[18.79,8.18,z-2.086],.067,a.cast);
    if(j%3===0){
      w._box(18.814,2.147,z,.118,1.32,1.04,a.timber);
      plate(w,18.879,2.14,z,.963,1.25,'schedule',Math.PI/2);
    }
  }
  footTrail(grime,37.1,-57.7,.045,-.088,14);
  grime.build(w);
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'porter',reduced);
    for(let i=0;i<carts.length;i++){
      const c=carts[i];
      c.visible=route?.stage>=5&&Math.abs(x-c.position.x)<32&&Math.abs(z-c.position.z)<32;
      c.rotation.x=route?.passage?.index===i&&t>=0?-.092*swell(t,0,.07,.11,.23)
        -.118*swell(t,.39,.46,.52,.67)-.38*swell(t,1.49,1.61,1.93,2.08):0;
    }
  });
}

// Service run between the platform and the transmitter. All wall fixtures
// stay behind the existing grab rails. The floor remains a through route.
export function conduitPassage(w){
  const a=w.receiving,marks=new Imprints(),lights=[];
  for(const s of [-1,1]){
    // The inward normal points opposite the wall's Z offset.
    const angle=s>0?Math.PI:0;
    const z=-30+s*1.43;
    for(const y of [.14,.27,.43])w._pipe([8.96,y,z-s*.068],[18.61,y,z-s*.068],.043,a.iron);
    for(let j=0;j<5;j++){
      const x=10.425+1.85*j;
      const foot=z-s*.009;
      distressedEdge(marks,x,foot,1.814,angle,3.09);
      marks.ground(10,x,z-s*.18,.61,2,Math.PI/2,0x131916,.87);
      marks.mark(8,x,1.86,foot,1.67,1.14,angle,0xb5a48a,.32);
      const u=x-.93;
      for(let k=0;k<3;k++){
        const y=2.87-.071*k;
        conduit(w,[[u,y,z-s*.145],[u+.39,y-.19,z-s*.212],
          [u+.98,y-.25-.079*Math.sin(j*11+k),z-s*.232],[u+1.85,y,z-s*.145]],.023,k===1?a.cable:a.seal,13,5);
      }
      strut(w,[u,2.322,z-s*.035],[u,3.135,z-s*.641],.083,.078,a.cast);
      for(const h of [.14,.27,.43])w._pipe([u-.038,h,z-s*.068],[u+.038,h,z-s*.068],.061,a.oxide);
      if(j===1&&s===1||j===3&&s===-1){
        const p=z-s*.075;
        w._box(x,1.99,p,.65,.944,.114,a.enamel);
        plate(w,x,1.976,p-s*.061,.612,.834,j===1?'diagram':'anatomy',angle);
      }else if(j===2){
        for(let k=0;k<4;k++)marks.mark(k===1?14:3,x+.31*(k-1.5),1.58+.213*Math.sin(4*k+s),
          foot,.228,k===1?.26:.73,angle,0x2d150a,.98);
      }
    }
  }
  for(let i=0;i<5;i++){
    const x=9.5+i*1.85;
    const bulb=w.mat.lamp.clone();
    w._box(x,3,-30,.4,.113,1.38,a.cast);
    const tube=w._mesh(new THREE.CylinderGeometry(.069,.069,1.22,10),bulb,x,2.927,-30);
    tube.rotation.x=Math.PI/2;tube.userData.dynamic=true;tube.castShadow=false;
    lights.push(bulb);
    for(let j=-4;j<=4;j++){
      const dz=j*.138;
      conduit(w,[[x-.115,2.951,-30+dz],[x-.113,2.84,-30+dz],[x,2.793,-30+dz],
        [x+.113,2.84,-30+dz],[x+.115,2.951,-30+dz]],.008,a.iron,7,4);
    }
    for(const dz of [-.94,-.74,.87])
      w._mesh(new THREE.CylinderGeometry(.119,.119,.106,12),a.cast,x,2.87,-30+dz).rotation.z=Math.PI/2;
    marks.ground(4,x,-30.03,1.8,2.35,.91*i,0x111415,.95);
  }
  // Shallow grated sump with a slack lead disappearing through the bars.
  w._box(14.2,.048,-30, .39,.026,2.68,a.seal);
  for(let j=0;j<25;j++)w._box(14.2,.065,-31.267+j*.105,.413,.024,.047,a.worn);
  for(const dx of [-.194,.194])w._box(14.2+dx,.066,-30,.026,.043,2.69,a.oxide);
  conduit(w,[[11.34,2.56,-31.176],[11.36,1.87,-31.29],[11.33,.26,-31.23],[11.72,.068,-31.07],
    [12.73,.061,-31.16],[13.13,.069,-30.77],[12.886,.063,-30.33],[12.55,.066,-30.64],
    [13.07,.111,-30.87],[13.83,.065,-30.71],[14.08,.106,-30.67],[14.17,.014,-30.67]],.022,a.cable,37,6);
  marks.build(w);
  const footprints=[];
  for(const east of [false,true]){
    const feet=new Imprints();
    for(let i=0;i<8;i++)feet.ground(2,east?10.2+i*.97:17-i*.97,-30+(i%2?.12:-.12),
      .341,.451,east?-Math.PI/2:Math.PI/2,0x777666,.86,.055);
    const mesh=feet.build(w);
    mesh.userData.dynamic=true;
    footprints.push(mesh);
  }
  w.passageUpdates.push((route,reduced,x,z)=>{
    const t=passageTime(route,'footfall',reduced);
    const cue=route?.passage;
    const near=Math.abs(z+30)<19&&Math.abs(x-13.6)<23;
    for(let j=0;j<2;j++){
      const step=footprints[j];
      const seen=cue?.id==='footfall'&&cue.fromEast===!!j;
      step.visible=near&&seen;
      if(near&&seen)step.geometry.setDrawRange(0,6*(reduced?8:Math.min(8,1+Math.floor(t/.31))));
    }
    for(let j=0;j<5;j++){
      const u=t-(cue?.fromEast?j:4-j)*.483;
      lights[j].color.copy(w.mat.lamp.color).multiplyScalar(.61-.597*swell(u,0,.147,.92,1.65));
    }
  });
}
