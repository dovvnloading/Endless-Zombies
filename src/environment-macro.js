// Large, static additions to the existing bunker architecture. Dimensions
// are metres. Primary shells register projectile surfaces, while decorative
// ribs, seams and fasteners share existing instanced material batches.
// No movement colliders, new lights, assets, layout RNG or animation.
function axisFixture(w,axis,x,y,z){
  return (u,v,t,su,sv,st,mat,tint=1,solid=false)=>{
    const args=axis==='z'?[x+u,y+v,z+t,su,sv,st,mat,tint]:
      [x+t,y+v,z+u,st,sv,su,mat,tint];
    if(solid)w._coverBox(...args);else w._box(...args);
  };
}

// Build the actual hollow sheet-metal shell, not a solid block. Missing
// sections expose its interior; collars follow the length of the trunk.
function duct(w,axis,x,y,z,length,width,height,openEnd=0){
  const a=w.receiving,b=axisFixture(w,axis,x,y,z);
  const skin=.065,hw=width/2,hh=height/2;
  for(const s of [-1,1]){
    b(s*(hw-skin/2),0,0,skin,height,length,a.enamel,.78,true);
    b(0,s*(hh-skin/2),0,width-2*skin,skin,length,a.enamel,.81,true);
    b(s*(hw+.012),-hh+.035,0,.035,.060,length,a.iron,.86);
  }
  const n=Math.ceil(length/3.5);
  for(let i=0;i<=n;i++){
    const t=-length/2+i*length/n;
    for(const s of [-1,1]){
      b(s*(hw+.015),0,t,.10,height+.12,.095,a.oxide,.87);
      b(0,s*(hh+.018),t,width+.17,.10,.095,a.oxide,.80);
      b(s*(hw+.06),s*(hh-.11),t,.048,.048,.13,a.worn,.83);
    }
  }
  for(const end of [-1,1]){
    if(end===openEnd)continue;
    b(0,0,end*(length/2-.22),width-2*skin,height-2*skin,.05,a.seal,.89,true);
    for(let i=0;i<4;i++)
      b(0,-hh+.14+i*(height-.28)/3,end*(length/2-.16),
        width-2*skin,.042,.09,a.iron,.83);
  }
  if(openEnd)for(const s of [-1,1])
    b(s*(hw-.10),-hh-.12,openEnd*(length/2-.08),.15,.21,.34,a.oxide,.72);
}

function wallBracket(w,side,wallX,trunkX,y,z){
  const a=w.receiving,span=Math.abs(wallX-trunkX);
  w._box(wallX-side*.045,y+.05,z,.12,.68,.34,a.cast,.83);
  w._box((wallX+trunkX)/2,y-.27,z,span+.11,.12,.20,a.iron,.87);
  for(const dz of [-.10,.10])
    w._box(wallX-side*.115,y+.23,z+dz,.06,.065,.065,a.worn,.88);
}

function cableLadder(w,x,y,start,end,roof,width){
  const a=w.receiving,length=end-start,z=(start+end)/2;
  for(const s of [-1,1])
    w._coverBox(x+s*width/2,y,z,.085,.14,length,a.oxide,.78);
  const n=Math.ceil(length/.58);
  for(let i=0;i<=n;i++){
    const p=start+i*length/n;
    w._box(x,y-.045,p,width,.055,.08,a.iron,.82);
    if(i%4===0){
      w._box(x,y-.14,p,width+.36,.085,.16,a.iron,.77);
      for(const s of [-1,1]){
        const px=x+s*(width/2+.12);
        w._box(px,(roof+y)/2,p,.047,roof-y,.047,a.iron,.79);
        w._box(px,roof-.045,p,.16,.09,.16,a.cast,.81);
      }
    }
  }
  for(let i=0;i<4;i++){
    const px=x+(i-1.5)*.105;
    w._pipe([px,y+.025,start],[px,y+.025,end],.039,i===1?a.brass:a.cable);
  }
}

// Axis-aligned pipe with a conservative shot envelope. Trim collars do
// not add extra collision surfaces.
function header(w,from,to,r,mat){
  const a=w.receiving;
  w._pipe(from,to,r,mat);
  const delta=to.map((v,i)=>v-from[i]);
  const axis=delta.findIndex(v=>Math.abs(v)>1e-6);
  const centre=from.map((v,i)=>(v+to[i])/2);
  const sizes=delta.map((v,i)=>i===axis?Math.abs(v):r*2);
  w._boxSurface(...centre,...sizes,0,'steel');
  const n=Math.max(1,Math.ceil(Math.abs(delta[axis])/3.2));
  for(let i=0;i<=n;i++){
    const p=from.map((v,k)=>v+delta[k]*i/n),left=[...p],right=[...p];
    left[axis]-=.055;right[axis]+=.055;
    w._pipe(left,right,r*1.32,a.cast);
    const axes=[0,1,2].filter(k=>k!==axis);
    for(let k=0;k<4;k++){
      const t=k*Math.PI/2,bolt=[...p];
      bolt[axes[0]]+=r*1.13*Math.cos(t);
      bolt[axes[1]]+=r*1.13*Math.sin(t);
      w._box(...bolt,.05,.05,.05,a.worn,.82);
    }
  }
}

export function buildFreightMacro(w){
  const a=w.receiving;
  // Six extraction trunks run below the original 6.8 m hot-water pipes,
  // leaving the central crane silhouette and the roof breach unobstructed.
  for(const side of [-1,1]){
    const x=side*16.83,wallX=side*17.69,y=5.84;
    for(const [start,end,open] of [[-20.1,-10.1,1],[-8.8,4.8,-1],[6.3,20.6,0]]){
      duct(w,'z',x,y,(start+end)/2,end-start,.98,.88,open);
      const n=Math.ceil((end-start)/4.1);
      for(let i=0;i<n;i++)wallBracket(w,side,wallX,x,y-.44,
        start+.65+i*(end-start-1.3)/Math.max(1,n-1));
      for(const p of [start+1.5,end-1.5]){
        const fx=x-side*.51;
        w._coverBox(fx,y,p,.12,.61,1.05,a.cast,.80);
        w._box(fx-side*.07,y,p,.045,.49,.90,a.seal,.80);
        for(let j=0;j<5;j++)
          w._box(fx-side*.10,y-.19+j*.095,p,.06,.038,.91,a.worn,.78+j*.035);
      }
    }
  }
  // Motor housing above the original shuttered freight lift. Guide frames
  // seat on the jambs; the warning sign and the approach remain clear.
  const x=-7.83,z=21.03;
  w._coverBox(x,5.94,z,5.82,1.36,.92,a.enamel,.75);
  w._box(x,6.67,z,6.02,.14,1.11,a.oxide,.82);
  w._box(x,5.24,z,6.03,.17,1.08,a.cast,.79);
  for(const dx of [-2.78,2.78]){
    w._coverBox(x+dx,6.63,z,.30,2.53,.57,a.oxide,.78);
    w._box(x+dx,7.88,z,.58,.15,.72,a.cast,.83);
  }
  for(const dx of [-1.65,0,1.65]){
    w._box(x+dx,5.97,z-.49,1.36,1.06,.07,a.cast,.84);
    w._box(x+dx,5.97,z-.535,1.16,.87,.026,a.seal,.77);
    for(let i=0;i<6;i++)
      w._box(x+dx,5.61+i*.145,z-.57,1.19,.061,.075,a.iron,.71+i*.035);
    for(const s of [-1,1])w._box(x+dx+s*.61,6.41,z-.575,.053,.056,.055,a.worn,.88);
  }
}

export function buildTransmitterMacro(w){
  const a=w.receiving;
  // High return duct above the east louvres and a transverse branch
  // at the rear exhaust plant.
  duct(w,'z',7.70,5.34,-31.15,14.9,.86,.64,0);
  duct(w,'x',5.02,5.26,-39.08,5.58,.71,.56,0);
  for(const z of [-25.5,-28.5,-32.2,-35.8,-38.15])
    wallBracket(w,1,8.43,7.70,5.02,z);
  for(const x of [2.45,5.10,7.65]){
    w._box(x,5.88,-39.08,.07,1.00,.07,a.iron,.84);
    w._box(x,6.35,-39.08,.22,.11,.22,a.cast,.81);
  }
  // Roof-level cable ladder distinct from the original wall saddles.
  cableLadder(w,-10.80,3.31,-38.65,-23.35,3.65,.55);
  // Paired busbars extend up from the carriage's ceramic feedthroughs.
  for(const x of [-1.48,1.48]){
    header(w,[x,5.13,-33.47],[x,5.13,-36.60],.082,a.brass);
    header(w,[x,4.60,-33.47],[x,5.13,-33.47],.074,a.brass);
    for(const z of [-34.20,-36.45]){
      w._box(x,5.74,z,.065,.92,.065,a.iron,.83);
      w._box(x,5.26,z,.23,.16,.23,w.mat.porcelain,.92);
    }
  }
}

export function buildPumpMacro(w){
  const a=w.receiving;
  // Twin suspended mains at the eastern wall and two transverse manifold
  // branches. All stay above the playable floor and below the barrel roof.
  for(const [x,y,r] of [[6.78,4.55,.24],[7.61,4.18,.19]]){
    header(w,[x,y,-44.65],[x,y,-61.60],r,a.enamel);
    for(const z of [-45.25,-49.0,-53.0,-57.0,-61.10]){
      const roof=5.09+2.72*Math.sin(Math.PI*(x+14)/22.5);
      w._box(x,(y+roof)/2,z,.068,roof-y,.068,a.iron,.80);
      w._box(x,y-.25,z,.67,.11,.17,a.oxide,.83);
      w._box(x,roof-.075,z,.25,.15,.25,a.cast,.86);
    }
  }
  for(const [x,z] of [[-4.45,-48.39],[-1.62,-56.62]]){
    const y=5.11;
    header(w,[x,y,z],[6.78,y,z],.20,a.oxide);
    header(w,[6.78,4.55,z],[6.78,y,z],.20,a.cast);
    header(w,[x,3.50,z],[x,y,z],.20,a.enamel);
    const px=x+1.05;
    w._coverBox(px,y,z,.72,.59,.61,a.cast,.82);
    w._box(px,y+.36,z,.22,.18,.23,a.brass,.88);
    w._box(px,y+.51,z,.075,.19,.075,a.iron,.83);
    w._box(px,y+.62,z,.48,.055,.075,a.ochre,.88);
    for(const hx of [x+.50,(x+6.78)/2,6.0]){
      const roof=5.09+2.72*Math.sin(Math.PI*(hx+14)/22.5);
      w._box(hx,(y+roof)/2,z,.065,roof-y,.065,a.iron,.81);
      w._box(hx,y-.24,z,.13,.09,.58,a.oxide,.78);
    }
  }
}

export function buildArchiveMacro(w){
  const a=w.receiving,v=w.vault;
  // Suspended acoustic screens align with the existing partition rows.
  // Neither the central horn approach nor the original crossovers closes.
  for(const x of [-7.90,7.90])for(const [z,length] of [[-74.6,6.4],[-92,8.4]]){
    const y=4.95,depth=.64,height=1.46,n=Math.ceil(length/1.05),step=length/n;
    for(let i=0;i<n;i++){
      const p=z-length/2+(i+.5)*step;
      w._coverBox(x,y,p,depth,height,step-.075,a.timber,.78);
      for(const side of [-1,1]){
        const fx=x+side*(depth/2+.018);
        w._box(fx,y,p,.05,height-.19,step-.20,v.felt,.84+(i%3)*.05);
        for(const dy of [-.61,.61])
          w._box(fx+side*.037,y+dy,p,.047,.06,step-.13,a.brass,.77);
        for(let j=0;j<3;j++)
          w._box(fx+side*.041,y,p+(j-1)*(step-.22)/3,.085,height-.32,.048,a.iron,.78);
      }
    }
    for(const dy of [-.78,.78])
      w._coverBox(x,y+dy,z,.82,.13,length+.14,a.oxide,.82);
    for(const offset of [-length*.42,0,length*.42]){
      for(const dx of [-.23,.23]){
        w._box(x+dx,7.62,z+offset,.065,3.74,.065,a.iron,.82);
        w._box(x+dx,9.50,z+offset,.18,.12,.19,a.cast,.80);
      }
      w._box(x,5.77,z+offset,.82,.14,.18,a.cast,.86);
    }
  }
  // Upper-wall resonator cabinets make the tall void read as an acoustic
  // facility, rather than a plain tall corridor.
  for(const side of [-1,1])for(const z of [-68.25,-80.35,-98.50]){
    const x=side*17.30,face=x-side*.20,y=7.68;
    w._coverBox(x,y,z,.40,1.46,2.52,a.timber,.79);
    w._box(face-side*.035,y,z,.075,1.26,2.32,a.cast,.85);
    w._box(face-side*.085,y,z,.026,1.08,2.12,a.seal,.80);
    for(let i=0;i<8;i++)
      w._box(face-side*.11,y-.46+i*.132,z,.09,.063,2.15,a.brass,.70+(i%3)*.08);
    for(const dz of [-1.11,1.11])
      w._box(face-side*.12,y,z+dz,.10,1.24,.075,a.iron,.80);
  }
}
