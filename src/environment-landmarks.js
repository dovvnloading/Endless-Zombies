// Site-scale landmarks tied to the original shell. Doorways here are
// deliberately sealed wall reliefs, not additional interactable stations.
// Keep the original movement layout, portal widths and seeded dressing.
// All materials come from the bunker; the few signs use its existing sign
// builder and the existing static geometry merger handles the pipe details.

function frame(w,x,y,z,axis,face){
  return (u,v,d,su,sv,sd,material,tint=1,shot=false)=>{
    const args=axis==='x'
      ?[x+face*d,y+v,z+u,sd,sv,su,material,tint]
      :[x+u,y+v,z+face*d,su,sv,sd,material,tint];
    if(shot)w._coverBox(...args);else w._box(...args);
  };
}

// Shallow relief backed by an uninterrupted original wall. No hollow
// walk-in room is implied, and no new door is added to navigation.
function sealedDoor(w,{x,y,z,axis,face,width,height,serial,title,subtitle}){
  const a=w.receiving,b=frame(w,x,y,z,axis,face),hw=width/2,hh=height/2;
  // Two steel leaves with a dark seam and a continuous perimeter gasket.
  b(0,0,.035,width,height,.07,a.cast,.81,true);
  b(0,0,.077,width-.18,height-.18,.045,a.seal,.85);
  for(const s of [-1,1]){
    b(s*(hw/2-.04),-.035,.11,hw-.17,height-.32,.065,a.enamel,.72+(s>0?.08:0),true);
    b(s*(hw-.075),0,.105,.15,height+.05,.12,a.oxide,.85);
    b(0,s*(hh-.065),.105,width+.07,.13,.12,a.oxide,.85);
    // Reinforcing bars and hinge straps sit proud of the leaves.
    for(const v of [-hh*.62,0,hh*.62]){
      b(s*(hw/2-.035),v,.151,hw-.24,.105,.048,a.iron,.82);
      b(s*(hw-.20),v,.155,.24,.22,.065,a.cast,.84);
      b(s*(hw-.20),v+.045,.195,.064,.064,.025,a.worn,.88);
    }
    for(const v of [-hh+.23,hh-.23])
      b(s*(hw-.075),v,.183,.06,.06,.04,a.worn,.89);
  }
  // The inactive crossbar and locking dog are built into the closed leaves.
  b(0,-.10,.165,width*.68,.105,.060,a.cast,.81);
  b(0,-.10,.208,.32,.30,.065,a.oxide,.84);
  b(0,-.10,.247,.18,.18,.027,a.brass,.83);
  b(.16,-.1,.25,.21,.052,.048,a.worn,.82);
  // A recessed observation shutter, not transparent glazing over a wall.
  b(0,.56,.152,1.02,.44,.060,a.cast,.79);
  b(0,.56,.19,.90,.33,.025,a.seal,.79);
  for(let i=0;i<4;i++)b(0,.44+i*.08,.214,.89,.038,.038,a.iron,.80+i*.03);
  // Small abstract stripe groups distinguish each numbered gate.
  for(let i=0;i<serial;i++)b(-hw+.27+i*.12,hh-.32,.151,.065,.22,.026,a.ochre,.80);
  const sx=x+(axis==='x'?face*.135:0);
  const sz=z+(axis==='z'?face*.135:0);
  // Sign is well above the crossbar and labels the wall, not a purchase.
  w._sign(title,subtitle,sx,y+hh+.24,sz,width-.45,.39,
    axis==='x'?face*Math.PI/2:face>0?0:Math.PI,{style:'warning',wearSeed:194500+Math.round((x+z)*1000),mount:{standoff:.06}});
}

function observationShutter(w,x,z,width){
  const a=w.receiving,b=frame(w,x,3.40,z,'x',1);
  // Two inspection bays on the solid divider, with armored sliding covers.
  b(0,0,.055,width,1.75,.11,a.oxide,.77,true);
  b(0,0,.124,width-.20,1.53,.04,a.seal,.87);
  for(const s of [-1,1]){
    b(s*(width/4-.035),0,.153,width/2-.20,1.36,.06,a.cast,.84,true);
    b(s*(width/4-.035),.07,.19,width/2-.37,.96,.035,a.enamel,.72);
    for(let j=0;j<6;j++)b(s*(width/4-.035),-.32+j*.156,.218,width/2-.36,.065,.045,a.iron,.78+(j%3)*.06);
    for(const v of [-.72,.72])b(s*(width/2-.08),v,.20,.08,.075,.07,a.worn,.91);
  }
  for(const v of [-.91,.91])b(0,v,.135,width+.14,.12,.23,a.cast,.81);
  b(0,-.51,.225,.19,.23,.09,a.brass,.84);
  b(.23,-.51,.244,.35,.055,.07,a.worn,.86);
  b(0,-1.12,.10,width*.78,.20,.15,a.oxide,.83);
}

function roofBreach(w){
  const a=w.receiving,m=w.mat;
  // The original roof is guaranteed at x=+/-9; pieces tear back into
  // the existing opening at +/-7..8. Keep the central skylight open.
  for(const s of [-1,1]){
    for(const [i,z] of [-10.2,-7.9,-5.7,-3.1,-.9,1.5,3.9,5.9].entries()){
      const reach=.42+.17*((i*3+(s>0?2:0))%5);
      const edge=8.48-reach,depth=1.40+.13*(i%4);
      w._coverBox(s*(8.49-reach/2),8.79,z,reach+.29,.36,depth,m.concrete,.75+(i%3)*.06);
      w._coverBox(s*(edge+.09),8.59,z-.12,.36,.22,depth*.67,m.concrete,.67);
      w._box(s*(edge-.08),8.47,z+.18,.25,.17,depth*.37,a.oxide,.69);
      for(let j=0;j<2;j++){
        const pz=z-.38+j*.76;
        const tip=edge-.47-.10*((i+j)%3);
        w._pipe([s*(edge+.31),8.69,pz],[s*tip,8.38-.13*((i+j)%4),pz+.09],.036,a.oxide);
        if((i+j)%2===0)w._pipe([s*tip,8.38-.13*((i+j)%4),pz+.09],
          [s*(tip-.13),8.20-.18*((i+j)%3),pz+.19],.032,a.iron);
      }
      if(i%3===1){
        // A snapped section of reinforcing beam remains above the old
        // roof trusses. Its free end does not drop into the crane.
        w._coverBox(s*(edge-.13),8.33,z-.32,.83,.19,.21,a.iron,.71);
        w._box(s*(edge-.48),8.21,z-.32,.16,.18,.29,a.oxide,.77);
      }
    }
  }
}

function exhaustTower(w,x,z,base){
  const a=w.receiving,m=w.mat;
  // Reuse two of the four pre-existing exterior silhouette buildings as
  // foundations. These stacks rise beside the original antenna tower.
  w._box(x,base+.25,z,2.52,.50,2.62,m.concrete,.72);
  for(const dx of [-.53,.53]){
    const px=x+dx,h=7.0+(dx>0?1.45:0);
    w._pipe([px,base+.42,z],[px,base+h,z],.36,a.oxide);
    for(const dy of [.55,2.65,4.75,h-.16])
      w._pipe([px,base+dy-.065,z],[px,base+dy+.065,z],.45,a.cast);
    // Metal rain caps on short supports.
    w._pipe([px,base+h-.05,z],[px,base+h+.08,z],.47,a.iron);
    w._pipe([px,base+h+.24,z],[px,base+h+.36,z],.52,a.cast);
    for(const dz of [-.29,.29])
      w._box(px,base+h+.15,z+dz,.08,.22,.08,a.iron,.81);
  }
  // Braced steel service cage around the flues.
  for(const dx of [-1.05,1.05])for(const dz of [-1.04,1.04])
    w._box(x+dx,base+3.05,z+dz,.13,5.9,.13,a.iron,.77);
  for(const dy of [1.35,3.65,5.95]){
    for(const s of [-1,1]){
      w._box(x,base+dy,z+s*1.04,2.22,.13,.13,a.oxide,.80);
      w._box(x+s*1.05,base+dy,z,.13,.13,2.20,a.oxide,.80);
    }
  }
  for(const s of [-1,1])for(const dy of [1.35,3.65]){
    w._pipe([x-1.05,base+dy,z+s*1.04],[x+1.05,base+dy+2.3,z+s*1.04],.064,a.iron);
    w._pipe([x+s*1.05,base+dy,z-1.04],[x+s*1.05,base+dy+2.3,z+1.04],.064,a.iron);
  }
}

export function buildFreightLandmarks(w){
  roofBreach(w);
  // Anchors match the exterior blocks authored in world._industrial().
  exhaustTower(w,-23,-17,16);
  exhaustTower(w,21,-24,18);
}

export function buildTransmitterLandmarks(w){
  // Hall-side divider is solid at x=-5.78. Shutters fit between the
  // existing pilasters at z=-23.15,-27.7,-32.25; leave the west crossover.
  observationShutter(w,-5.78,-25.42,3.62);
  observationShutter(w,-5.78,-29.98,3.62);
  // Large, wall-hugging steel access panels on the west gallery, between
  // the termination cabinets. These sit above the lower trim strip.
  const a=w.receiving,b=frame(w,-13.985,1.95,-35.45,'x',1);
  b(0,0,.039,2.12,1.93,.078,a.oxide,.81,true);
  for(const s of [-1,1]){
    b(s*.50,0,.09,.95,1.74,.045,a.enamel,.76,true);
    b(s*.46,.52,.125,.70,.36,.05,a.cast,.81);
    for(let j=0;j<4;j++)b(s*.46,.42+j*.07,.153,.61,.031,.036,a.seal,.85);
    for(const v of [-.78,.78])b(s*.82,v,.135,.10,.08,.065,a.worn,.88);
  }
  b(0,-.20,.14,.15,.72,.08,a.brass,.84);
}

// The inside face of each east well wall has a sealed intake grille.
// Every part is backed by the existing wall and lies below the playable
// slab, while the lower bars disappear into the existing water.
function intakeGrille(w,z){
  const a=w.receiving,b=frame(w,1.92,-.54,z,'x',-1);
  b(0,0,.038,2.84,.90,.076,a.cast,.78,true);
  b(0,0,.092,2.58,.72,.035,a.seal,.76);
  for(const s of [-1,1]){
    b(s*1.34,0,.113,.13,.90,.10,a.oxide,.81);
    b(0,s*.405,.113,2.84,.13,.10,a.oxide,.81);
  }
  for(let i=0;i<13;i++){
    const p=-1.22+i*.203;
    b(p,0,.138,.085,.77,.12,a.iron,.70+(i%4)*.065);
    if(i%3===0)for(const v of [-.33,.33])b(p,v,.211,.06,.06,.04,a.worn,.84);
  }
  b(0,0,.188,2.64,.065,.075,a.oxide,.77);
}

export function buildPumpLandmarks(w){
  sealedDoor(w,{x:-13.985,y:1.76,z:-43.65,axis:'x',face:1,width:3.12,height:2.95,
    serial:2,title:'DRUCKKAMMER II',subtitle:'VERSIEGELT  /  ZUTRITT VERBOTEN'});
  intakeGrille(w,-48.4);
  intakeGrille(w,-55.6);
}

export function buildArchiveLandmarks(w){
  // The south-facing vault entrance wall is solid outside the two actual
  // doors at x=-10 and x=0. These are sealed isolation chambers on the
  // archive side of that wall, clear of the existing return-route signs.
  for(const [i,x] of [-5.2,5.25].entries()){
    sealedDoor(w,{x,y:1.86,z:-63.40,axis:'z',face:-1,width:3.4,height:3.14,
      serial:i+1,title:'ISOLIERZELLE  '+(i+1),subtitle:'VERSIEGELT  /  KEIN ZUTRITT'});
  }
}
