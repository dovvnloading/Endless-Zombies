// A dense, deterministic set-dressing layer between the major landmarks.
// All dimensions are metres. Wall-mounted pieces extend at most 25 cm
// from their original backing. Table props are confined to existing
// furniture tops; inspection covers are flush, never holes in the floor.
// No new assets, lights, animation, movement obstacles, or layout RNG.

function face(w,axis,x,y,z,normal){
  return (u,v,d,su,sv,sd,material,tint=1,shot=false)=>{
    const args=axis==='x'?[x+normal*d,y+v,z+u,sd,sv,su,material,tint]:
      [x+u,y+v,z+normal*d,su,sv,sd,material,tint];
    if(shot)w._coverBox(...args);else w._box(...args);
  };
}
function top(w,x,y,z,yaw=0){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return (u,v,t,su,sv,st,material,tint=1,turn=0)=>
    w._box(x+u*c+t*s,y+v,z-u*s+t*c,su,sv,st,material,tint,yaw+turn);
}

function corners(b,a,width,height,d=.11){
  for(const u of [-1,1])for(const v of [-1,1])
    b(u*(width/2-.055),v*(height/2-.055),d,.046,.046,.032,a.worn,.86);
}
function nameplate(b,a,u,v,d,width=.25,index=0){
  b(u,v,d,width,.105,.022,a.brass,.76+(index%3)*.07);
  for(let i=0;i<5;i++)
    b(u-width*.34+i*width*.17,v+.008,d+.013,width*.075,.025+(i%2)*.012,.006,a.seal,.83);
}
function rim(b,a,width,height,d=.085){
  for(const s of [-1,1]){
    b(s*(width/2-.035),0,d,.07,height,.055,a.oxide,.80);
    b(0,s*(height/2-.035),d,width-.14,.07,.055,a.oxide,.82);
  }
}

function disconnect(w,b,index){
  const a=w.receiving;
  b(0,0,.044,.67,.87,.088,a.cast,.81,true);
  b(0,0,.103,.59,.77,.047,a.enamel,.72+(index%4)*.06,true);
  rim(b,a,.67,.87,.126);
  corners(b,a,.60,.80,.146);
  nameplate(b,a,-.10,.27,.145,.31,index);
  // Three glazed inspection apertures and a parked mechanical throw lever.
  for(let i=0;i<3;i++){
    const u=-.18+i*.18;
    b(u,.055,.141,.13,.17,.028,a.seal,.84);
    if((index+i*3)%7===0){
      b(u,.055,.159,.075,.095,.012,a.oxide,.72);
      for(const s of [-1,1])b(u+s*.018,.03,.168,.013,.027,.012,a.brass,.80);
    }else{
      b(u,.055,.159,.075,.095,.012,a.dial,.70+(i%2)*.13);
      b(u,.055,.166,.027,.065,.008,a.oxide,.83);
    }
  }
  b(.12,-.21,.154,.21,.24,.045,a.iron,.82);
  b(.12,-.18,.191,.052,.21,.070,a.brass,.88);
  b(.12,-.28,.226,.14,.052,.042,a.seal,.87);
  // Cable glands at both ends, continuing against the backing wall.
  for(const u of [-.16,.16]){
    b(u,-.48,.065,.12,.12,.11,a.cast,.80);
    b(u,-.74,.045,.052,.46,.065,a.cable,.83);
    b(u,-.77,.077,.12,.045,.035,a.iron,.85);
  }
}
function hatch(w,b,index){
  const a=w.receiving;
  b(0,0,.043,1.02,.76,.086,a.cast,.78,true);
  b(0,0,.10,.91,.65,.048,a.enamel,.69+(index%4)*.05,true);
  rim(b,a,1.02,.76,.125);
  corners(b,a,.96,.69,.145);
  nameplate(b,a,0,.21,.14,.29,index);
  for(const v of [-.18,.18]){
    b(-.39,v,.149,.21,.105,.065,a.iron,.80);
    b(-.44,v,.186,.060,.075,.048,a.worn,.88);
  }
  b(.34,-.05,.146,.12,.27,.04,a.cast,.82);
  b(.34,-.05,.190,.058,.16,.069,a.brass,.86);
  for(let i=0;i<5;i++)
    b(-.19+i*.085,-.19,.128,.050,.018,.01,a.oxide,.76);
}
function louvre(w,b,index){
  const a=w.receiving;
  b(0,0,.04,1.18,.68,.08,a.cast,.78,true);
  b(0,0,.093,1.05,.56,.026,a.seal,.82);
  rim(b,a,1.18,.68,.115);
  for(let i=0;i<7;i++){
    const y=-.225+i*.075;
    // A few slats were torn away or broken short. The dark backing remains.
    if(index%3===1&&i===2)continue;
    const broken=index%3===2&&i===3,width=broken?.66:1.00;
    const u=broken?-.17:0;
    b(u,y,.130,width,.044,.095,a.iron,.66+((i+index)%4)*.07);
    b(u,y+.018,.183,width,.012,.017,a.worn,.70+(i%3)*.07);
    if(broken)b(.35,y-.018,.132,.13,.038,.077,a.oxide,.76);
  }
  corners(b,a,1.15,.65,.158);
  for(const u of [-.28,.28])b(u,.355,.045,.13,.085,.055,a.oxide,.83);
}
function meterBank(w,b,index){
  const a=w.receiving;
  b(0,0,.048,1.03,.67,.096,a.enamel,.76,true);
  b(0,0,.107,.93,.57,.036,a.cast,.81);
  rim(b,a,1.03,.67,.125);
  corners(b,a,.96,.60,.147);
  for(const [i,u] of [-.30,0,.30].entries()){
    b(u,.105,.145,.235,.245,.043,a.oxide,.82);
    if((index+i*2)%9===0){
      b(u,.105,.172,.19,.20,.018,a.seal,.88);
      b(u,.085,.185,.055,.036,.012,a.brass,.76);
      b(u,.13,.185,.018,.072,.012,a.worn,.78);
    }else{
      b(u,.105,.172,.19,.20,.018,a.dial,.79+(i%2)*.11);
      for(let j=0;j<5;j++)
        b(u-.067+j*.033,.166-(j%2)*.007,.184,.009,.024,.006,a.seal,.88);
      // Vary each dead gauge's reading instead of repeating identical faces.
      const lean=((index*7+i*3)%5-2)*.009;
      for(let j=0;j<4;j++)
        b(u+lean*j,.05+j*.028,.185,.013,.033,.008,a.seal,.85);
    }
    b(u,-.11,.153,.145,.080,.046,a.iron,.82);
    b(u,-.115,.183,.075,.048,.020,a.brass,.85);
  }
  nameplate(b,a,0,-.235,.148,.40,index);
  for(const u of [-.32,.32])b(u,-.40,.048,.07,.15,.08,a.cable,.85);
}
function supplyCabinet(w,b,index){
  const a=w.receiving;
  b(0,0,.051,.76,.98,.102,a.cast,.81,true);
  b(0,0,.112,.66,.86,.048,a.enamel,.82,true);
  rim(b,a,.76,.98,.137);
  corners(b,a,.70,.91,.164);
  // Enamel inset, faded cross-like inventory motif, latch and hinge plates.
  b(0,.12,.143,.48,.40,.025,a.dial,.80);
  // Non-overlapping arms avoid coplanar double surfaces at the center.
  b(0,.12,.161,.26,.056,.010,w.mat.red,.85);
  for(const s of [-1,1])b(0,.12+s*.079,.161,.056,.102,.010,w.mat.red,.85);
  nameplate(b,a,0,-.20,.147,.36,index);
  for(const v of [-.28,.28])b(-.32,v,.153,.15,.11,.052,a.iron,.80);
  b(.29,-.07,.177,.09,.20,.073,a.brass,.82);
  b(.29,-.07,.224,.055,.11,.035,a.seal,.83);
}
function terminalStrip(w,b,index){
  const a=w.receiving;
  b(0,0,.039,1.21,.52,.078,a.cast,.78,true);
  b(0,0,.096,1.11,.43,.036,a.enamel,.77);
  rim(b,a,1.21,.52,.115);
  corners(b,a,1.15,.47,.135);
  for(let i=0;i<6;i++){
    const u=-.45+i*.18;
    b(u,.065,.135,.128,.145,.046,w.mat.porcelain,.79+(i%3)*.06);
    b(u,.065,.169,.060,.068,.024,a.seal,.84);
    b(u,-.095,.129,.093,.055,.035,a.brass,.82);
    b(u,-.31,.045,.041,.27,.055,i%3===0?a.brass:a.cable,.78);
  }
  nameplate(b,a,0,.19,.135,.45,index);
}
function acousticJack(w,b,index){
  const a=w.receiving;
  b(0,0,.031,.72,.43,.062,a.timber,.79,true);
  b(0,0,.075,.64,.35,.035,a.brass,.72+(index%3)*.07);
  corners(b,a,.68,.39,.102);
  for(const u of [-.18,.18]){
    b(u,.015,.104,.18,.18,.035,a.cast,.81);
    b(u,.015,.130,.122,.122,.020,a.seal,.81);
    for(let i=0;i<3;i++)b(u-.033+i*.033,.015,.144,.016,.078,.011,a.worn,.80);
    b(u,-.15,.106,.074,.058,.046,a.brass,.81);
    b(u,-.33,.030,.045,.32,.048,a.cable,.81);
  }
  nameplate(b,a,0,.134,.105,.27,index);
}

const wallTypes={disconnect,hatch,louvre,meterBank,supplyCabinet,terminalStrip,acousticJack};
// Explicit placement data makes fixture clearance reviewable. Each group is
// on an existing wall or screen, not an invented standing obstacle.
export const DRESSING_WALLS=Object.freeze({
  freight:[
    // x, y, z, axis, inward normal, assembly
    [-17.641,2.60,-18.0,'x',1,'disconnect'],[-17.641,2.20,-12.35,'x',1,'hatch'],
    [-17.641,2.78,-3.35,'x',1,'meterBank'],[-17.641,1.68,11.35,'x',1,'disconnect'],
    [-17.641,2.15,18.45,'x',1,'louvre'],[-17.641,3.55,19.75,'x',1,'terminalStrip'],
    [17.641,2.60,-18.45,'x',-1,'hatch'],[17.641,2.12,-12.65,'x',-1,'disconnect'],
    [17.641,2.65,-1.70,'x',-1,'louvre'],[17.641,3.12,1.95,'x',-1,'meterBank'],
    [17.641,2.55,13.15,'x',-1,'disconnect'],[17.641,2.05,19.15,'x',-1,'hatch'],
    [-14.25,2.0,-21.665,'z',1,'hatch'],[14.1,2.40,-21.665,'z',1,'meterBank'],
    [10.05,1.36,21.644,'z',-1,'supplyCabinet'],[-3.18,1.42,21.644,'z',-1,'supplyCabinet']
  ],
  transmitter:[
    [-13.985,1.05,-23.12,'x',1,'hatch'],[-13.985,.88,-26.35,'x',1,'terminalStrip'],
    [-13.985,1.08,-29.89,'x',1,'hatch'],[-13.985,1.90,-33.45,'x',1,'disconnect'],
    [-13.985,1.88,-37.48,'x',1,'meterBank'],[-6.22,1.92,-24.85,'x',-1,'terminalStrip'],
    [-6.22,1.92,-33.30,'x',-1,'meterBank'],
    [8.44,1.76,-24.05,'x',-1,'disconnect'],[8.44,1.45,-26.1,'x',-1,'hatch'],
    [8.44,1.63,-33.10,'x',-1,'disconnect'],[8.44,1.84,-38.30,'x',-1,'terminalStrip'],
    [-4.25,3.92,-39.974,'z',1,'louvre'],[5.65,4.64,-39.974,'z',1,'meterBank']
  ],
  pump:[
    [-13.992,4.54,-43.65,'x',1,'terminalStrip'],[-13.992,2.07,-50.65,'x',1,'disconnect'],
    [-13.992,1.98,-55.1,'x',1,'meterBank'],[-13.992,2.0,-59.65,'x',1,'hatch'],
    [-13.992,3.12,-60.75,'x',1,'louvre'],
    [8.492,2.13,-44.9,'x',-1,'meterBank'],[8.492,1.18,-51.25,'x',-1,'hatch'],
    [8.492,1.18,-55.9,'x',-1,'disconnect'],[8.492,1.25,-59.3,'x',-1,'meterBank'],
    [8.492,3.04,-59.7,'x',-1,'terminalStrip'],
    [-.95,2.15,-40.452,'z',-1,'hatch'],[.20,2.10,-40.452,'z',-1,'disconnect'],
    [-6.85,1.95,-62.80,'z',1,'terminalStrip'],[7.45,1.70,-62.80,'z',1,'hatch']
  ],
  archive:[
    // Felt partition faces: mount between their original vertical ribs.
    [-7.58,1.78,-76.94,'x',1,'acousticJack'],[-7.58,1.78,-73.82,'x',1,'acousticJack'],
    [-8.22,1.78,-75.38,'x',-1,'acousticJack'],
    [7.58,1.78,-76.94,'x',-1,'acousticJack'],[7.58,1.78,-73.82,'x',-1,'acousticJack'],
    [8.22,1.78,-75.38,'x',1,'acousticJack'],
    [-7.58,1.78,-95.10,'x',1,'acousticJack'],[-7.58,1.78,-90.98,'x',1,'acousticJack'],
    [-8.22,1.78,-93.04,'x',-1,'acousticJack'],[-8.22,1.78,-88.92,'x',-1,'acousticJack'],
    [7.58,1.78,-95.10,'x',-1,'acousticJack'],[7.58,1.78,-90.98,'x',-1,'acousticJack'],
    [8.22,1.78,-93.04,'x',1,'acousticJack'],[8.22,1.78,-88.92,'x',1,'acousticJack'],
    [-17.507,1.98,-67.40,'x',1,'disconnect'],[-17.507,2.1,-75.05,'x',1,'meterBank'],
    [-17.507,1.90,-81.95,'x',1,'terminalStrip'],[-17.507,1.96,-94.10,'x',1,'hatch'],
    [17.507,1.93,-65.45,'x',-1,'terminalStrip'],[17.507,1.90,-75.45,'x',-1,'meterBank'],
    [17.507,1.95,-83.75,'x',-1,'disconnect'],[17.507,1.96,-92.15,'x',-1,'acousticJack']
  ]
});

export function buildMountedFixture(w,[x,y,z,axis,normal,type],index){
  wallTypes[type](w,face(w,axis,x,y,z,normal),index);
}
function walls(w,sector){
  DRESSING_WALLS[sector].forEach((anchor,i)=>buildMountedFixture(w,anchor,i));
}

// Small industrial crates, oil tins and workshop trays sit on the original
// tops rather than becoming free-standing non-colliding obstacles.
function toolCase(w,b,index){
  const a=w.receiving;
  b(0,.012,0,.35,.024,.25,a.cast,.81);
  b(0,.088,0,.34,.128,.24,a.enamel,.78+(index%3)*.06);
  b(0,.162,0,.36,.021,.26,a.oxide,.85);
  for(const u of [-.139,.139]){
    b(u,.088,.121,.033,.13,.029,a.iron,.83);
    b(u,.161,0,.034,.036,.26,a.iron,.83);
    b(u,.108,.145,.055,.055,.035,a.brass,.87);
  }
  for(const u of [-.065,.065])b(u,.187,0,.025,.037,.035,a.cast,.82);
  b(0,.21,0,.15,.028,.031,a.seal,.85);
  b(0,.179,-.076,.14,.005,.058,a.dial,.82);
  for(let i=0;i<4;i++)b(-.045+i*.03,.184,-.076,.012,.004,.037,a.seal,.80);
}
function oilTin(w,b,index){
  const a=w.receiving;
  b(0,.013,0,.16,.026,.16,a.oxide,.84);
  b(0,.105,0,.145,.17,.145,a.enamel,.73+(index%3)*.08);
  b(0,.195,0,.155,.024,.155,a.cast,.80);
  b(-.037,.222,0,.052,.044,.052,a.brass,.84);
  b(-.037,.249,0,.065,.016,.065,a.oxide,.84);
  b(.047,.22,0,.025,.044,.035,a.iron,.83);
  b(.035,.249,0,.075,.022,.035,a.iron,.83);
  b(0,.116,.076,.10,.08,.008,a.dial,.76);
  for(let i=0;i<3;i++)b(-.032+i*.032,.117,.082,.013,.049,.004,a.seal,.82);
}
function partsTray(w,b,index){
  const a=w.receiving;
  b(0,.013,0,.38,.026,.25,a.oxide,.77);
  for(const s of [-1,1]){
    b(s*.18,.044,0,.020,.062,.25,a.iron,.80);
    b(0,.044,s*.115,.34,.062,.020,a.iron,.80);
  }
  for(let i=0;i<5;i++){
    const u=-.125+i*.06;
    b(u,.045,-.035,.027,.038,.14,a.worn,.70+((i+index)%4)*.065,i%2*.13);
    b(u,.049,.035,.048,.046,.039,a.cast,.81);
  }
  for(const u of [-.06,.06]){
    b(u,.048,.072,.063,.045,.064,a.brass,.83);
    b(u,.073,.072,.031,.012,.031,a.seal,.83);
  }
}
function foldedKit(w,b,index){
  const a=w.receiving;
  for(let i=0;i<3;i++){
    b(.012*(i%2),.018+i*.038,0,.32-i*.014,.038,.24-i*.018,a.cloth,.76+i*.075,.04*(i-1));
    b(0,.022+i*.038,.119-i*.009,.30-i*.014,.008,.012,a.timber,.80);
  }
  for(const u of [-.11,.11]){
    b(u,.117,0,.036,.015,.24,a.timber,.86);
    b(u,.066,.122,.036,.105,.017,a.timber,.84);
    b(u,.109,.125,.055,.046,.018,a.brass,.81);
  }
  b(.015,.123,0,.104,.006,.07,a.dial,.78+(index%2)*.09);
}
const topTypes={toolCase,oilTin,partsTray,foldedKit};
export const DRESSING_TOPS=Object.freeze({
  freight:[
    [-13.50,1.35,12.67,.13,'foldedKit'],[-12.75,1.35,-3.91,-.14,'toolCase'],
    [14.39,1.35,-10.02,.20,'partsTray'],[11.89,1.35,18.99,-.12,'oilTin'],
    [-13.80,2.30,10.66,.06,'oilTin'],[13.50,2.15,11.83,.05,'foldedKit']
  ],
  transmitter:[
    [-7.02,.385,-30.9,.12,'toolCase'],[-7.02,.385,-29.4,-.18,'partsTray'],
    [-6.83,.385,-30.0,.15,'oilTin']
  ],
  pump:[
    [2.87,3.2375,-62.36,.08,'toolCase'],[4.03,3.2375,-62.36,-.12,'foldedKit'],
    [5.10,3.2375,-62.36,.14,'oilTin']
  ],
  archive:[
    [-12.00,1.335,-79.27,.12,'oilTin'],[12.0,1.335,-92.27,-.10,'partsTray'],
    [-13.74,3.015,-72.05,.12,'toolCase'],[-11.78,3.015,-87.04,-.15,'toolCase'],
    [-13.80,3.015,-96.45,.05,'foldedKit']
  ]
});
function tops(w,sector){
  DRESSING_TOPS[sector].forEach(([x,y,z,yaw,type],i)=>topTypes[type](w,top(w,x,y,z,yaw),i));
}

// Surface-mounted covers on paved aisles. The iron ribs sit only 12 mm
// above the tile; they don't pretend to be missing walkable floor.
function floorCover(w,x,y,z,index){
  const a=w.receiving,b=top(w,x,y,z);
  b(0,.003,0,.56,.006,.45,a.oxide,.77);
  b(0,.007,0,.49,.006,.38,a.seal,.83);
  for(let i=0;i<7;i++)b(-.21+i*.07,.011,0,.043,.006,.36,a.iron,.70+((i+index)%4)*.05);
  for(const u of [-.25,.25])for(const t of [-.19,.19])
    b(u,.010,t,.035,.010,.035,a.worn,.83);
}
export const DRESSING_FLOORS=Object.freeze({
  freight:[[-5.0,.044,10.1],[5.5,.044,10.7],[-8.4,.044,-4.8],[11.2,.044,-6.2],[-12.5,.044,16.4],[5.0,.044,-19.0]],
  transmitter:[[-11.0,.043,-25.0],[-10.6,.043,-33.85],[-12.4,.043,-36.0],[5.0,.043,-25.5],[5.0,.043,-37.8]],
  pump:[[-10.3,.0455,-47.2],[-11.6,.0455,-58.95],[5.25,.0455,-47.8],[5.3,.0455,-60.05]],
  archive:[[-5.45,.033,-69.3],[5.35,.033,-74.8],[-10.15,.033,-83.4],[10.45,.033,-86.6],[-5.9,.033,-100.5],[5.9,.033,-99.2]]
});
function floors(w,sector){
  DRESSING_FLOORS[sector].forEach(([x,y,z],i)=>floorCover(w,x,y,z,i));
}

function freightHardware(w){
  const a=w.receiving;
  // Bolted splice plates on the four existing masonry pillars. Each plate
  // remains in the column footprint; no sign or purchase point is covered.
  for(const x of [-10.5,10.5])for(const z of [-12,7]){
    for(const side of [-1,1]){
      const b=face(w,'x',x+side*.525,3.26,z,side);
      b(0,0,.018,.68,1.30,.036,a.oxide,.78);
      for(const u of [-.27,.27])for(let i=0;i<5;i++)
        b(u,-.49+i*.245,.05,.055,.055,.038,a.worn,.80);
      b(0,.51,.044,.43,.075,.028,a.iron,.79);
      b(0,-.51,.044,.43,.075,.028,a.iron,.79);
    }
  }
  // Rail chairs and sleeper fastenings between the two original steel rails.
  for(const x of [-2.4,2.4])for(let i=0;i<30;i++){
    const z=-21+i*1.25;
    for(const side of [-1,1])
      w._box(x+side*.13,.087,z,.10,.045,.16,a.cast,.72+(i%4)*.06);
  }
}
function transmitterHardware(w){
  const a=w.receiving;
  // Riveted access seam and identification strips on each side of the
  // original transmitter carriage; these don't cover its cooling slots.
  for(const side of [-1,1]){
    const b=face(w,'x',side*2.20,2.38,-32.5,side);
    b(0,0,.015,3.62,.13,.030,a.oxide,.82);
    for(let i=0;i<17;i++)b(-1.63+i*.203,0,.044,.044,.044,.032,a.worn,.85);
    for(const u of [-1.58,1.58])nameplate(b,a,u,-.22,.028,.27,side>0?2:1);
  }
  for(const x of [-2.4,2.4])for(let i=0;i<11;i++){
    const z=-22.25-i*1.25;
    if(z<-29.75&&z>-35.25)continue;
    for(const side of [-1,1])
      w._box(x+side*.13,.085,z,.10,.044,.15,a.cast,.73+(i%4)*.06);
  }
}
function pumpHardware(w){
  const a=w.receiving;
  // Fastener plates on the existing safety rails and their original posts.
  for(const z of [-50.8,-46,-58,-53.2])for(let i=0;i<=5;i++){
    const x=-8+i*2;
    const b=face(w,'z',x,.77,z+.043,1);
    b(0,0,.012,.125,.23,.024,a.oxide,.82);
    b(0,.07,.036,.071,.045,.028,a.ochre,.86);
    b(0,-.07,.036,.044,.045,.028,a.worn,.85);
  }
  // Rivets on the east-side return-main saddle plates.
  for(const z of [-50.63,-52.10,-54.90,-57.64,-60.10]){
    for(const u of [-.08,.08])for(const v of [-.19,.19])
      w._box(8.05+v,1.808,z+u,.055,.032,.055,a.worn,.85);
  }
}
function archiveHardware(w){
  const a=w.receiving;
  // Shelf reinforcement, brass end brackets, and missing-sleeve marker
  // blocks on both faces of each original archive cabinet.
  for(const [x,z] of [[-13,-72],[-12,-87],[-13,-96.4]])for(const s of [-1,1]){
    const b=face(w,'z',x,1.36,z+s*.685,s);
    for(const u of [-2.40,2.40]){
      b(u,0,.025,.11,2.45,.05,a.iron,.81);
      for(let i=0;i<7;i++)b(u,-1.05+i*.35,.062,.056,.056,.036,a.worn,.85);
    }
    for(let i=0;i<4;i++){
      const u=-1.80+i*1.2;
      b(u,1.18,.026,.22,.12,.052,a.brass,.76+(i%3)*.06);
      b(u,1.18,.058,.13,.045,.012,a.seal,.83);
    }
  }
}
export function buildFreightDressing(w){walls(w,'freight');tops(w,'freight');floors(w,'freight');freightHardware(w);}
export function buildTransmitterDressing(w){walls(w,'transmitter');tops(w,'transmitter');floors(w,'transmitter');transmitterHardware(w);}
export function buildPumpDressing(w){walls(w,'pump');tops(w,'pump');floors(w,'pump');pumpHardware(w);}
export function buildArchiveDressing(w){walls(w,'archive');tops(w,'archive');floors(w,'archive');archiveHardware(w);}
