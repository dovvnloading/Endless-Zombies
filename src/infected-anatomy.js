import { partBit } from './infected-damage.js';
import { contourFor } from './infected-contours.js';
import { WARDEN_ARMOR } from './horde-tactics.js';
// One set of bone-local solids drives both the character mesh and bullet intersections.
// Forward is +Z. All measurements are in metres.
export const SPECIES = Object.freeze({
  shambler: { health: 74, speed: 1.25, height: 1.88, radius: .32, reach: 1.25, damage: 16, interval: 1.25 },
  runner:   { health: 62, speed: 2.85, height: 1.80, radius: .32, reach: 1.25, damage: 16, interval: .9 },
  brute:    { health: 240, speed: 1.16, height: 2.30, radius: .47, reach: 1.55, damage: 28, interval: 1.25 },
  crawler:  { health: 60, speed: 1.10, height: .72, radius: .32, reach: 1.10, damage: 13, interval: 1.05 },
  k9:       { health: 64, speed: 2.48, height: .98, radius: .32, reach: 1.16, damage: 15, interval: 1.0 },
  mutant:   { health: 190, speed: 1.22, height: 2.23, radius: .47, reach: 1.72, damage: 29, interval: 1.65 },
});

const occupations = ['sentry', 'orderly', 'signalman', 'stoker', 'patient', 'fitter'];
const uniforms = [
  [0x53604c,0x394636,0x767b5c], [0xabafa0,0x737f76,0xc5c5ae], [0x657378,0x3b4d53,0x889898],
  [0x8d7352,0x564838,0xb3986b], [0x8e9f9c,0x5d767a,0xb7c3b5], [0x576678,0x364551,0x84919a],
];
// Cold lividity, waxy swelling, marbling, then the dry hide over a skull.
const skins = [
  [0xa79d92,0x746966,0xc2b1a0], [0x97a598,0x617a79,0xb7b8a4],
  [0x939371,0x666445,0xb9ad88], [0x918572,0x554c45,0xb9a789],
];
const INJURIES = ['splitBrow','missingCheek','wrappedEye','openRibs','brokenWrist','bareShin','neckBite','tornJaw'];
const boneWhite = 0xcab998, tendon = 0x995e50, muscle = 0x792f36, deep = 0x42232a;
const black = 0x242726, leather = 0x4c4036, buckle = 0xa4987a, steel = 0x687477;
const models = new WeakMap();

function randomSource(seed) {
  let value = seed | 0;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let n = Math.imul(value ^ value >>> 15, 1 | value);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export function getAnatomy(enemy) {
  const type = SPECIES[enemy.type] ? enemy.type : 'shambler';
  const previous = models.get(enemy);
  if (previous?.type === type && previous.variant === enemy.variant && previous.warden === !!enemy.warden) return previous;
  const seed = enemy.appearanceSeed ?? Math.imul(enemy.id || 1, 0x9e3779b1);
  const rand = randomSource(seed), pick = n => Math.floor(rand()*n);
  const role = enemy.occupation ?? pick(occupations.length), rot = enemy.decay ?? pick(4);
  const injury = INJURIES[pick(INJURIES.length)], second = INJURIES[(INJURIES.indexOf(injury)+2+pick(5)) % INJURIES.length];
  const model = {
    type, variant:enemy.variant, warden:!!enemy.warden, role: occupations[role], rot, injury, second, side: rand() > .5 ? 1 : -1,
    scale: (type === 'brute' ? 1.19 : type === 'mutant' ? 1.13 : type === 'runner' ? .96 : 1) * (.98 + rand()*.04),
    build: .91 + rand()*.19, cant: (rand()-.5)*.18, phase: rand()*Math.PI*2, gaitStyle:(seed>>>17)&3,
    bones: [], cells: [], eyes: [], parts: {}, scars: {}, uniform: enemy.variant==='stalker'?[0x303737,0x202725,0x49534f]:uniforms[role], skin: skins[rot],
  };
  const art = sculptor(model, rand);
  if (type === 'k9') buildHound(art);
  else {
    buildHuman(art);
    if(type!=='mutant') dress(art);
    trauma(art);
    if (type === 'mutant') buildMutation(art);
    // Permanent cloth identification follows the same articulated geometry,
    // collision and gore-independent material path as every other body cell.
    if(enemy.variant==='stalker'){
      art.course('head',0,.194,-.008,.284,.043,.256,0xc1bda7);
      for(const side of ['left','right'])art.course(side+'Forearm',0,-.10,0,.155,.072,.163,0xc1bda7);
    }else if(enemy.variant==='warden'&&type==='mutant'){
      art.box('torso',0,.31,.17,.30,.11,.035,0xa39a74);
      art.box('torso',0,.31,.196,.035,.085,.015,0x332c27);
      art.course('rightForearm',0,-.13,0,.248,.105,.253,0xbcb28f);
      art.box('neck',0,.02,-.085,.19,.18,.04,0x514b3b);
    }
  }
  addDamageCaps(art);
  for(let i=0;i<model.bones.length;i++){
    const part=model.bones[i];part.mask=partBit(i)|(part.parent>=0?model.bones[part.parent].mask:0);
    for(const cell of part.cells)cell.mask=part.mask;
    part.surfaces=part.cells.filter(c=>!c.interior);
    for(const {section,basis:b} of part.surfaces){
      if(!section)continue;
      const shape=contourFor(section);
      section.hx=section.w*shape.rx;
      section.hy=section.h*shape.ry;
      section.hz=section.d*shape.rz;
      const center=[section.x,section.y,section.z];
      for(let k=0;k<3;k++){
        const extent=Math.abs(b[k])*section.hx+Math.abs(b[k+3])*section.hy+Math.abs(b[k+6])*section.hz;
        part.min[k]=Math.min(part.min[k],center[k]-extent);
        part.max[k]=Math.max(part.max[k],center[k]+extent);
      }
    }
  }
  models.set(enemy, model);
  return model;
}

// Cells have an optional rotation about the local Z axis or X axis. Bounds
// include that rotation, so a side view of a limb is as shootable as its front.
function sculptor(m, rand) {
  function joint(name, parent, x, y, z, region = name) {
    const part = { name, parent: parent === null ? -1 : m.parts[parent], x,y,z,region, cells: [],
      min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
    m.parts[name] = m.bones.length;
    m.bones.push(part);
  }
  function box(name,x,y,z,w,h,d,color, options = {}) {
    const part = m.bones[m.parts[name]];
    const { rz = 0, rx = 0, finish = .79, gore = false, clean = null, gear = 0, stump = 0, cap = 0 } = options;
    const cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx);
    // Rz * Rx. Store basis columns, in the same order used for baking vertices.
    const basis = [cz,sz,0, -sz*cx,cz*cx,sx, sz*sx,-cz*sx,cx];
    const hand = /^left(?:Hand|Finger|Thumb)/.test(name) ? 1 : /^right(?:Hand|Finger|Thumb)/.test(name) ? 2 : 0;
    const cell = { x,y,z,w,h,d,color,finish,gore,clean,gear,hand,stump,cap,basis,rotated: !!(rz||rx), bone: m.parts[name] };
    if(options.contour)cell.section={kind:options.contour,x,y,z,w,h,d};
    const xyz = [x,y,z];
    for (let k=0;k<3;k++) {
      const r = (Math.abs(basis[k])*w+Math.abs(basis[k+3])*h+Math.abs(basis[k+6])*d)*.5;
      part.min[k] = Math.min(part.min[k],xyz[k]-r);
      part.max[k] = Math.max(part.max[k],xyz[k]+r);
    }
    part.cells.push(cell); m.cells.push(cell);
    return cell;
  }
  // Each section shares one damage state. Fragments keep the individual
  // solids while rendering and hit queries use their common outer shell.
  function section(first,kind,x,y,z,w,h,d) {
    const cell=m.cells[first];
    cell.section={kind,x,y,z,w,h,d};
    for(let i=first+1;i<m.cells.length;i++)m.cells[i].interior=true;
    return cell;
  }
  function course(name,x,y,z,w,h,d,color,options) {
    const first=m.cells.length;
    box(name,x,y,z,w*.73,h,d,color,options);
    for (const s of [-1,1]) box(name,x+s*w*.4325,y,z,w*.135,h,d*.77,color,options);
    return section(first,'band',x,y,z,w,h,d);
  }
  // Stepped meat, skull and muscle volumes taper toward each attachment.
  // Cut three different cross-sections instead of inflating a soldier's uniform.
  function mass(name,x,y,z,w,h,d,color,options) {
    const first=m.cells.length;
    course(name,x,y-h*.34,z,w*.82,h*.32,d*.81,color,options);
    course(name,x,y,z,w,h*.37,d,color,options);
    course(name,x,y+h*.34,z-d*.025,w*.87,h*.32,d*.87,color,options);
    return section(first,'muscle',x,y,z,w,h,d);
  }
  function eye(name,x,y,z,w,h,d,color) { m.eyes.push({bone:m.parts[name],x,y,z,w,h,d,color}); }
  return { m,rand,joint,box,course,mass,eye,section };
}

function buildHuman(a) {
  const {m,joint,box,course,mass,eye,rand,section} = a, [cloth,shade,light] = m.uniform, [skin,shadow,pale] = m.skin;
  const crawl = m.type === 'crawler', mutant = m.type === 'mutant', w = m.build;
  const swollen = m.rot === 1 ? 1.13 : m.rot === 3 ? .88 : 1;
  joint('pelvis',null,0,crawl ? .205 : mutant ? .90 : .89,crawl ? -.16 : 0,'torso');
  joint('torso','pelvis',0,crawl ? .09 : .19,crawl ? .21 : 0,'torso');
  joint('neck','torso',0,.39,.018,'head');
  joint('head','neck',0,.083,.02,'head');
  joint('jaw','head',0,.039,.035,'head');
  course('pelvis',0,.0,0,.37*w,.19,.25,shade);
  const jacket=m.cells.length;
  course('torso',0,.032,0,.36*w*swollen,.225,.25,cloth);
  course('torso',0,.19,-.006,.46*w,.20,.285,cloth);
  course('torso',0,.305,-.012,.49*w,.103,.268,light);
  section(jacket,'jacket',0,.14,-.003,.495*w,.455,.291);
  course('neck',0,.035,0,.151,.171,.143,shadow).section.kind='throat';
  for(const s of [-1,1])box('neck',s*.043,.034,.057,.019,.143,.029,skin,{rz:-s*.21,contour:'tissue'});
  // Mandible, cheek bones and brow frame a recessed mouth and recessed sockets.
  const skull=m.cells.length;
  mass('head',0,.154,-.013,.262*swollen,.15,.245,skin);
  mass('head',0,.23,-.019,.236*swollen,.075,.217,pale);
  course('head',0,.087,-.012,.24,.103,.212,shadow);
  box('head',0,.076,.104,.113,.053,.043,skin);
  section(skull,'skull',0,.153,-.010,.262*swollen,.232,.254);
  const detail=(...args)=>{
    const cell=box(...args);
    section(m.cells.length-1,cell.section?.kind||(cell.color===boneWhite?'tooth':'tissue'),cell.x,cell.y,cell.z,cell.w,cell.h,cell.d);
  };
  detail('head',-.003,.115,.121,.043,.096,.046,skin,{rx:-.34,contour:'nose'});
  detail('head',-.006,.084,.136,.055,.029,.039,skin,{rz:m.cant});
  detail('head',0,.028,.081,.129,.074,.087,0x171316);
  detail('head',-.002,.053,.123,.098,.023,.015,0x553539,{rz:m.cant*.53});
  const jawSide = (m.injury === 'tornJaw' || m.second === 'tornJaw') ? m.side*.025 : 0;
  course('jaw',jawSide,-.032,.033,.156,.061,.154,skin).section.kind='chin';
  detail('jaw',jawSide,-.018,.103,.104,.026,.025,shadow);
  for (const s of [-1,1]) {
    const droop=s===m.side ? -.004 : .002;
    detail('head',s*.061,.135+droop,.100,.076,.046,.034,0x201a1b,{rz:s*.12});
    detail('head',s*.059,.156+droop,.107,.094,.024,.033,shadow,{rz:s*.146+m.cant});
    detail('head',s*.065,.119+droop,.109,.063,.012,.022,shadow,{rz:-s*.13});
    detail('head',s*.014-.006,.077,.149,.013,.009,.009,0x211e1c,{rz:s*.27});
    detail('head',s*.085,.094,.081,.061,.041,.047,skin,{rz:s*.41});
    detail('head',s*.061,.071,.097,.024,.064,.026,shadow,{rz:s*.48});
    detail('head',s*.128*swollen,.118,-.012,.038,.071,.039,shadow,{rz:-s*.12});
    detail('jaw',s*.065+jawSide*.5,-.002,.007,.038,.079,.082,skin,{rz:-s*.24});
    // The corners of the mouth tuck into the cheek, leaving the teeth
    // partly under the lips even when the lower jaw drops during an attack.
    detail('head',s*.057,.05,.095,.034,.065,.036,shadow,{rz:-s*.22});
    detail('jaw',jawSide+s*.048,-.014,.084,.027,.046,.044,shadow,{rz:-s*.41});
    eye('head',s*.058,.134+droop,.119,.037,s===m.side?.014:.019,.016,m.rot===1?0xc8c398:0xbcb99e);
  }
  for (let j=0;j<9;j++) {
    const k=j-4,arc=.00145*k*k;
    if(j!==m.rot+1 && (m.rot<3 || j!==6))
      detail('head',k*.009,.042-.002*Math.sin(j*5),.128-arc,.009,.012+(j%3)*.002,.011,boneWhite,{rz:k*.084+m.cant});
    if(j!==3 && j!==7)
      detail('jaw',jawSide+k*.0085,-.009,.106-arc,.0085,.011+(j%2)*.002,.009,boneWhite,{rz:-k*.06});
  }
  for (const s of [-1,1]) {
    const side = s<0?'left':'right', arm=side+'Arm', fore=side+'Forearm', hand=side+'Hand';
    const thigh=side+'Thigh', shin=side+'Shin', foot=side+'Foot';
    const heavy = mutant && s===1, armRegion=arm, legRegion=side+'Leg';
    joint(arm,'torso',s*(heavy?.335:.273)*w,.285,-.004,armRegion);
    joint(fore,arm,0,heavy?-.41:-.28,0,armRegion);
    joint(hand,fore,0,heavy?-.45:-.26,.014,armRegion);
    mass(arm,0,-.046,0,heavy?.29:.183,.224,heavy?.32:.197,heavy?shadow:cloth).section.kind='shoulder';
    course(arm,0,heavy?-.266:-.198,0,heavy?.22:.144,heavy?.317:.18,heavy?.26:.157,heavy?skin:shade).section.kind='wrist';
    const bare = crawl || heavy || m.role==='patient' || s===m.side;
    mass(fore,0,-.073,0,heavy?.22:.139,.16,heavy?.23:.145,bare?skin:cloth);
    course(fore,0,heavy?-.275:-.188,0,heavy?.169:.119,heavy?.27:.155,heavy?.18:.128,bare?shadow:shade).section.kind='wrist';
    box(fore,-s*.027,-.118,.068,.021,.118,.013,bare?pale:light,{rz:-s*.13});
    course(hand,0,-.048,.004,heavy?.177:.109,heavy?.153:.105,heavy?.13:.081,skin).section.kind='palm';
    for (let f=0;f<4;f++) {
      const x=(f-1.5)*(heavy?.044:.025), len=(heavy?.157:.071)+rand()*.024;
      const digit=side+'Finger'+f,base=heavy?-.106:-.082;
      joint(digit,hand,x,base,.021,armRegion);
      box(digit,0,-len/2,0,heavy?.035:.021,len,.031,shadow,{rx:-.17,rz:(f-1.5)*.055,contour:'digit'});
      box(digit,(f-1.5)*.004,-len,.012,heavy?.025:.016,.025,.026,m.rot===3?boneWhite:pale,{rx:-.48,contour:'digit'});
    }
    joint(side+'Thumb',hand,s*(heavy?.11:.063),-.041,.019,armRegion);
    box(side+'Thumb',0,0,0,.036,.071,.045,skin,{rz:s*.46,contour:'digit'});
    if(!crawl) {
      const stump=s<0?1:2, wrist=heavy?-.45:-.26;
      course(fore,0,wrist+.009,.009,heavy?.142:.098,.046,heavy?.121:.082,shadow,{stump});
      box(fore,0,wrist-.017,.014,heavy?.082:.054,.04,.059,muscle,{stump,gore:true,finish:.31});
      box(fore,-s*.018,wrist-.030,.014,.023,.037,.026,boneWhite,{stump,gore:true});
    }
    joint(thigh,'pelvis',s*.113,-.015,0,legRegion);
    const stump = crawl && s===m.side;
    joint(shin,thigh,0,crawl?-.235:-.39,0,legRegion);
    joint(foot,shin,0,crawl?-.21:-.384,.012,legRegion);
    mass(thigh,0,crawl?-.12:-.19,0,.18*w,crawl?.258:.401,.207,shade);
    if (stump) {
      course(shin,0,-.035,0,.131,.10,.143,shadow);
      box(shin,s*.022,-.095,.008,.055,.093,.064,boneWhite,{gore:true});
      box(shin,-s*.033,-.08,.04,.036,.097,.031,muscle,{gore:true});
    } else {
      course(shin,0,crawl?-.107:-.176,0,.152,crawl?.22:.36,.164,shade);
      course(shin,0,crawl?-.148:-.29,0,.161,crawl?.13:.17,.178,leather);
      course(foot,0,-.029,.046,.174,.115,.266,black).section.kind='boot';
      box(foot,0,-.083,.052,.177,.029,.275,0x33332c,{contour:'band'});
      for (let i=0;i<3;i++) box(shin,0,-(crawl?.118:.253)-i*.028,.092,.074,.012,.012,0x817663,{rz:(i%2-.5)*.32});
    }
  }
}

// Conditional end caps live on the surviving parent.
function addDamageCaps({m,box,course}){
  for(let i=0;i<m.bones.length;i++){
    const child=m.bones[i];if(child.parent<0||!child.cells.length||/Hand$/.test(child.name)&&m.type!=='k9'&&m.type!=='crawler')continue;
    const parent=m.bones[child.parent],name=child.name,digit=/Finger[0-3]$|Thumb$/.test(name);
    if(!digit&&!/Arm$|Forearm$|Hand$|Thigh$|Shin$|Foot$|^head$|^jaw$|^neck$|^tail|^torso$/.test(name))continue;
    const cap=partBit(i),wide=digit?.022:/Arm$|Thigh$/.test(name)?.13:/head|neck|torso/.test(name)?.12:.075,h=digit?.019:.039;
    course(parent.name,child.x,child.y,child.z,wide,h,wide*.82,m.skin[1],{cap});
    box(parent.name,child.x,child.y-.009,child.z,wide*.60,h*.70,wide*.56,0x69423e,{cap,gore:true,finish:.45});
  }
}

function dress(a) {
  const {m,box,course} = a, [cloth,shade,light] = m.uniform;
  const {role} = m, w=m.build, dull={finish:.48}, helmet={gear:1,finish:.43};
  const strap = (x,angle,color) => box('torso',x,.167,.147,.046,.355,.022,color,{rz:angle});
  // A garment has a back and a side silhouette as well as a front.
  if (role==='sentry' || m.type==='brute') {
    const shell=m.cells.length;
    course('head',0,.231,-.012,.349,.064,.306,0x4d594b,helmet);
    course('head',0,.278,-.025,.293,.067,.262,0x535e4d,helmet);
    course('head',0,.319,-.030,.218,.033,.196,0x7d8169,helmet);
    a.section(shell,'shell',0,.263,-.014,.347,.165,.32);
    for(const s of [-1,1]) box('head',s*.133,.093,.026,.015,.189,.025,leather,{rz:s*.12,gear:1});
    strap(-.107,.3,leather);
    for(const s of [-1,1]) {
      box('torso',s*.154,.14,.151,.105,.093,.033,shade);
      box('torso',s*.154,.182,.168,.114,.032,.023,light,{rz:s*.05});
      box('pelvis',s*.14,-.027,.128,.102,.117,.048,leather);
    }
    box('torso',0,.123,-.164,.26,.29,.115,shade);
  } else if (role==='orderly') {
    course('head',0,.249,-.026,.265,.082,.212,0xc4c5ae,{gear:1});
    box('head',0,.257,.089,.087,.057,.014,0x929b8c,{gear:1});
    box('torso',0,.098,.147,.298,.35,.026,0xbac0ac);
    for (const s of [-1,1]) {
      strap(s*.13,s*-.18,0xc1c3ad);
      box('pelvis',s*.082,-.125,.136,.151,.208,.025,0xa6ad9c,{rz:s*.045});
    }
    course('leftArm',0,-.112,0,.185,.072,.199,0xc0bca5);
    box('leftArm',-.092,-.11,0,.008,.045,.019,0x78463b);
    box('leftArm',-.093,-.11,0,.008,.016,.050,0x78463b);
    box('torso',0,.061,-.147,.36,.042,.022,light);
  } else if (role==='signalman') {
    // Thin sprung headband with articulated, leather-padded receiver bells.
    const crown=.15*(m.rot===1?1.08:1);
    for(let i=-5;i<=5;i++){
      const t=i*Math.PI/11;
      box('head',crown*Math.sin(t),.145+.139*Math.cos(t),-.004,
        .012,.047,.024,leather,{rz:-t-Math.PI/2,contour:'digit'});
    }
    for(const s of [-1,1]) {
      const bell=(offset,y,size,depth,color,finish)=>
        box('head',s*(crown+offset),y,-.004,size,depth,size,color,{rz:s*Math.PI/2,contour:'lens',finish});
      bell(-.016,.134,.101,.033,black,.79);
      bell(.005,.134,.097,.023,0x363e3c,.46);
      bell(.018,.134,.078,.009,0x6c6047,.36);
      bell(.025,.134,.042,.014,black,.49);
      box('head',s*(crown+.012),.178,-.005,.012,.094,.015,steel,{finish:.39,rz:s*.18,contour:'digit'});
      strap(s*.133,-s*.14,leather);
      for(const offset of [-.018,.018])box('torso',s*.145+offset,.237,.16,.006,.052,.012,buckle,dull);
      for(const y of [.211,.263])box('torso',s*.145,y,.16,.042,.005,.012,buckle,dull);
    }
    box('head',-crown,.096,.056,.009,.145,.009,leather,{rx:-1.23,contour:'digit'});
    box('head',-crown+.044,.067,.131,.008,.112,.009,black,{rz:1.49,contour:'digit'});
    box('head',-crown+.096,.062,.134,.029,.026,.032,black,{rx:1.41,contour:'lens'});
    box('torso',0,.186,-.202,.313,.32,.166,0x485845);
    for(let j=0;j<4;j++) box('torso',-.05,.101+j*.038,-.292,.133,.012,.013,black);
    box('torso',.093,.442,-.215,.015,.307,.015,steel,{rz:-.09});
    box('torso',-.121,.071,.17,.095,.145,.055,black,dull);
  } else if (role==='stoker') {
    course('torso',0,.111,.024,.386*w,.319,.272,0x544635);
    box('torso',0,.268,.141,.223,.079,.041,leather,{contour:'band'});
    box('pelvis',0,-.112,.133,.29,.247,.042,0x594436);
    strap(-.138,-.24,0x8f7456); strap(.138,.24,0x8f7456);
    for(const s of [-1,1]){
      box('torso',s*.098,.28,.164,.018,.011,.018,buckle,{rx:Math.PI/2,contour:'lens',finish:.48});
      box('head',s*.066,.211,.101,.092,.042,.070,leather,{gear:1,contour:'lens',rx:Math.PI/2});
      box('head',s*.066,.211,.122,.069,.015,.053,0x34403d,{gear:1,finish:.28,contour:'lens',rx:Math.PI/2});
    }
    course('head',0,.207,-.009,.275,.035,.239,0x4a3f35,{gear:1});
    course('rightForearm',0,-.123,0,.157,.213,.16,leather);
  } else if (role==='patient') {
    box('torso',0,.148,.145,.274,.347,.019,light);
    for(let j=-2;j<=2;j++) box('torso',j*.052,.14,.157,.009,.327,.008,cloth);
    for(const s of [-1,1]) {
      box('pelvis',s*.091,-.125,.108,.168,.22,.063,cloth,{rz:s*.07});
      box('torso',s*.081,.19,-.151,.151,.274,.019,light,{rz:s*-.11});
    }
    for(const y of [.28,.135]) box('torso',.005,y,-.17,.098,.020,.012,0xc1bca0,{rz:.16});
    course('leftForearm',0,-.218,0,.122,.042,.135,0xd1cbb2);
    box('torso',-.079,.223,.165,.072,.042,.01,0xd0c8a8);
  } else {
    course('head',0,.249,-.015,.289,.073,.238,0x5b6670,{gear:1});
    box('head',0,.22,.118,.239,.02,.114,shade,{gear:1,rx:.05,contour:'band'});
    strap(.103,.35,0x75644f);
    box('torso',-.139,.177,.153,.124,.116,.026,shade);
    box('torso',-.165,.249,.154,.013,.079,.013,buckle);
    box('pelvis',.167,-.031,.053,.091,.145,.164,leather);
    box('pelvis',.192,.025,.083,.026,.17,.036,steel,{rz:-.20});
  }
  if(role!=='patient') {
    course('pelvis',0,.076,0,.387*w,.043,.265,leather);
    box('pelvis',.006,.075,.144,.067,.043,.015,buckle,dull);
  }
  course('torso',0,.362,.003,.225,.063,.203,shade).section.kind='wrist';
  for(const s of [-1,1]) box('torso',s*.074,.315,.123,.075,.112,.038,shade,{rz:s*-.49,contour:'palm'});
  for(let j=0;j<3;j++) box('torso',.011,.084+j*.074,.15,.016,.011,.016,buckle,{...dull,rx:Math.PI/2,contour:'lens'});
  if(m.type==='brute') {
    course('torso',0,.164,.042,.46,.35,.286,0x4b5652);
    for(const s of [-1,1]) {
      box('torso',s*.11,.16,.20,.182,.27,.04,m.warden?WARDEN_ARMOR:0x66726b,{rz:s*.09,gear:2,finish:.47});
      course(s<0?'leftArm':'rightArm',0,-.042,0,.232,.16,.231,m.warden?WARDEN_ARMOR:0x515e57);
    }
  }
}

function trauma(a) {
  const {m,box,course,rand} = a, s=m.side, [skin,shadow,pale]=m.skin;
  const exposed={gore:true,finish:.34,contour:'tissue'}, rag={gore:true,finish:.65,contour:'digit'};
  const has = name => m.injury===name || m.second===name;
  const faceTrauma=has('splitBrow')||has('missingCheek')||has('tornJaw');
  if(faceTrauma || m.rot>=2) {
    m.scars.head=[s*.089,has('splitBrow')?.184:.078,.109,faceTrauma?.105:.077];
    m.scars.jaw=[s*.056,-.014,.089,.092];
  }
  if(has('neckBite') || m.type==='crawler') m.scars.neck=[s*.039,.054,.058,.084];
  if(has('openRibs') || m.type==='crawler') m.scars.torso=[s*.086,.184,.152,.175];
  else if (faceTrauma || has('neckBite')) m.scars.torso=[s*.063,.326,.13,.126];
  m.scars[s<0?'leftHand':'rightHand']=[.012,-.1,.041,.086];
  if(has('bareShin')) m.scars[s<0?'leftShin':'rightShin']=[s*.017,-.12,.082,.118];
  // Deep rot changes the face planes, the neckline and the hands even at a distance.
  if(m.rot===1) {
    course('neck',.014,.016,.008,.18,.106,.157,shadow);
    for(const sign of [-1,1]) box('head',sign*.091,.069,.097,.069,.058,.047,pale,{rz:sign*.32,contour:'tissue'});
  } else if(m.rot>=2) {
    for(let j=0;j<4;j++) {
      const x=s*(.017+j*.026);
      box('head',x,.212-j*.011,.083+j*.001,.028,.03,.011,j%2?shadow:skin,{rz:s*.2,contour:'tissue'});
      box('neck',s*(.016+j*.012),.048,.059,.009,.084,.012,j%2?pale:shadow,{rz:s*-.20,contour:'digit'});
    }
    if(m.rot===3) for(const side of ['left','right']) {
      for(let j=0;j<3;j++) box(side+'Hand',(j-1)*.027,-.052,.045,.012,.079,.009,boneWhite,rag);
      box('head',side==='left'?-.101:.101,.064,.123,.051,.041,.016,boneWhite,rag);
    }
  }
  // Some scalps are bare, others retain wet wisps and an uneven hairline.
  if(m.role==='patient' || m.role==='signalman' || m.type==='mutant') {
    for(let j=0;j<9;j++) {
      const a=j*.60+.46, x=.089*Math.cos(a), z=-.018+.082*Math.sin(a);
      if(m.rot>=2 && j%3===0) continue;
      box('head',x,.236+rand()*.011,z,.042,.034+rand()*.047,.034,
        j%3===0?0x575141:0x34352e,{rz:(rand()-.5)*.75,rx:-.44,contour:'hair'});
    }
  }
  if(has('splitBrow') || has('missingCheek')) {
    const cheek=has('missingCheek'), y=cheek?.077:.187;
    box('head',s*.079,y,.106,.084,.075,.028,deep,{...exposed,rz:s*-.27});
    for(let j=0;j<5;j++) box('head',s*(.049+j*.013),y+(j%2)*.008,.123-j*.003,.012,.038+rand()*.019,.012,j%2?muscle:tendon,{...exposed,rz:s*.29});
    box('head',s*.088,y+.024,.118,.047,.013,.013,boneWhite,{...rag,rz:s*-.24});
  }
  if(has('wrappedEye')) {
    course('head',0,.147,-.008,.28,.042,.246,0x96917c);
    for(let j=0;j<3;j++) box('head',s*.063,.131+j*.013,.127,.107,.018,.014,j===1?0x78715d:0x918676,{rz:s*.15,contour:'digit'});
    m.eyes = m.eyes.filter(e=>Math.sign(e.x)!==s);
  }
  if(has('openRibs') || m.type==='crawler') {
    box('torso',s*.078,.162,.147,.203,.236,.058,deep,{...exposed,rz:s*.09});
    for(let j=0;j<4;j++){
      const y=.088+j*.043;
      box('torso',s*.091,y,.171-Math.abs(1.5-j)*.005,.139-j*.012,.014,.016,j%2?boneWhite:tendon,
        {...rag,rz:s*(.21+j*.036),rx:Math.PI/2});
      box('torso',s*.161,y+.018,.148,.042,.021,.047,m.uniform[1],{rz:-s*.44,contour:'tissue'});
    }
  }
  if(has('neckBite') || m.type==='crawler'){
    for(let j=0;j<4;j++) box('neck',s*(.015+j*.016),.021-j*.014,.065,.022,.096-j*.013,.018,j%2?muscle:tendon,{...exposed,rz:s*-.17});
  }
  if(has('brokenWrist')){
    const fore=s<0?'leftForearm':'rightForearm';
    for(let j=0;j<3;j++) course(fore,0,-.148-j*.032,0,.141-j*.006,.026,.148-j*.005,j%2?0xa49e84:0xc1b99b);
    box(fore,s*.052,-.17,.018,.026,.19,.034,leather,{rz:s*.13});
  }
  if(has('bareShin') && m.type!=='crawler'){
    const shin=s<0?'leftShin':'rightShin';
    box(shin,0,-.128,.084,.10,.21,.023,deep,exposed);
    box(shin,s*.018,-.131,.105,.037,.171,.027,boneWhite,{...rag,rz:s*.084});
  }
  if(has('tornJaw')){
    for(let j=0;j<3;j++) box('jaw',s*(.035+j*.021),-.064-j*.013,.093,.017,.083-j*.014,.022,j%2?muscle:tendon,{...exposed,rz:s*(.11+j*.10)});
  }
  // Ragged hems and dried tide marks follow the garment around both sides.
  for(let j=0;j<3+m.rot;j++) {
    const x=(rand()-.5)*.29, len=.045+rand()*.087;
    box('torso',x,-.068-len/2,j%3===0?-.121:.139,.029+rand()*.044,len,.023,m.uniform[j%2],{rz:(rand()-.5)*.24});
  }
}

function buildMutation({m,box,course,mass}) {
  // The receiver coils fused into one shoulder and pulled the spine off-centre.
  const wet={finish:.37}, exposed={gore:true,finish:.33,contour:'tissue'};
  m.scars.head=[.085,.105,.10,.13];m.scars.rightArm=[.038,-.06,.119,.155];
  m.scars.rightForearm=[.017,-.11,.09,.18];m.scars.torso=[.138,.338,.147,.21];
  mass('torso',.104,.277,-.012,.56,.284,.337,0x807760);
  mass('torso',.19,.426,-.055,.37,.18,.324,0x978a72);
  mass('rightArm',.034,-.035,-.006,.324,.241,.31,0x91765e);
  for(let j=0;j<5;j++) {
    const x=.035+j*.063, y=.442+Math.sin(j*.71)*.089;
    box('torso',x,y,-.073,.059,.151+(j%2)*.048,.079,0xab9f85,{rz:-.18-j*.13,contour:'tissue'});
    box('torso',x-.01,y+.083,-.074,.032,.054,.041,0xd0bb94,{rz:-.24-j*.13,contour:'hair'});
    box('torso',.08+j*.031,.239+j*.021,.172,.034,.129,.037,j%2?tendon:muscle,{...exposed,rz:-.44});
  }
  for(let j=0;j<4;j++) {
    box('rightForearm',.016,-.077-j*.071,.088,.165-j*.012,.043,.048,j%2?0x58635d:0x98937b,{rz:-.18,finish:.5});
    box('torso',-.078,.383+j*.029,.044,.116,.022,.091,steel,{...wet,rz:.18});
  }
  box('torso',.19,.332,.158,.208,.117,.05,0x6c7770,{gear:2,finish:.35,rz:-.31});
  box('torso',.174,.362,.188,.155,.024,.016,buckle,{gear:2,finish:.37,rz:-.31});
  mass('torso',.234,.408,-.094,.335,.216,.309,0x867763);
  mass('torso',.257,.498,-.116,.241,.097,.227,0xb0a187);
  for(const [x,y,z,size] of [[.27,.40,.077,.15],[.32,.332,.061,.12],[.179,.458,.05,.11],[.316,.456,-.07,.14]]) {
    mass('torso',x,y,z,size,size*.92,size*.78,0x8c725e);
    course('torso',x+.009,y+.017,z+size*.34,size*.55,size*.26,.023,0x774e46,{clean:0x716d54,finish:.45});
  }
  for(let j=0;j<5;j++){
    box('rightArm',.011+(j-2)*.034,-.152,.123-Math.abs(j-2)*.012,.021,.203,.032,j%2?0xa76e57:0x643e3b,{rz:(j-2)*.16,clean:0x817a62,finish:.46});
    box('rightForearm',.015+(j-2)*.029,-.298,.082,.017,.18-j*.012,.025,j%2?tendon:muscle,{rz:-.16+j*.045,clean:0x777966,finish:.36});
  }
  for(let j=0;j<3;j++) {
    box('jaw',-.052+j*.041,-.092,.068,.025,.111-j*.013,.041,tendon,{gore:true,rz:-.11+j*.14,contour:'tissue'});
    box('head',-.095+j*.031,.03,.135,.026,.058-j*.012,.026,boneWhite,{rz:-.29+j*.09,contour:'tooth'});
  }
  for(let j=0;j<5;j++) {
    box('head',.083+j*.009,.104-j*.023,.112,.063,.041,.034,j%2?0x9a8977:0xb8a991,{rz:-.42});
    box('torso',-.121,.126+j*.046,.149,.156-j*.01,.022,.026,boneWhite,{gore:true,rz:.19});
  }
  box('torso',-.033,.178,.177,.055,.435,.033,leather,{rz:-.54});
  box('torso',-.041,.177,.201,.071,.047,.017,buckle,{rz:-.54,finish:.4});
  course('leftForearm',0,-.144,0,.153,.091,.151,0x5c655e,{finish:.46});
  for(let j=0;j<3;j++) course('rightHand',.031*j,-.101,.039,.071,.082,.067,j===1?tendon:0x938571);
}

function buildHound({m,joint,box,course,mass,eye}) {
  const hide=[0x695d50,0x726858,0x574e4a,0x766a59][m.rot], dark=0x393532, ridge=0x9a8b73;
  m.scars.torso=[m.side*.136,.048,.043,.16];m.scars.head=[m.side*.07,.019,.129,.097];
  m.scars.jaw=[.012,-.003,.165,.11];
  joint('pelvis',null,0,.515,-.225,'torso');
  joint('torso','pelvis',0,.058,.34,'torso');
  joint('neck','torso',0,.097,.232,'head');
  joint('head','neck',0,.083,.149,'head');
  joint('jaw','head',0,-.042,.041,'head');
  joint('tail','pelvis',0,.042,-.16,'torso');
  joint('tailTip','tail',0,-.104,-.234,'torso');
  mass('pelvis',0,.018,-.011,.262,.215,.322,hide);
  course('torso',0,-.013,-.098,.213,.181,.305,dark);
  mass('torso',0,.037,.079,.37,.283,.354,hide);
  course('torso',0,.139,.104,.241,.094,.309,ridge);
  course('neck',0,.045,.061,.198,.186,.231,hide).section.kind='throat';
  mass('head',0,.036,.029,.239,.153,.209,hide);
  mass('head',0,-.004,.143,.163,.086,.169,ridge);
  course('head',0,-.014,.227,.115,.054,.077,dark);
  box('head',0,-.003,.264,.098,.041,.022,0x302e2c,{finish:.28,contour:'palm'});
  course('jaw',0,-.033,.095,.132,.061,.211,0x635249).section.kind='chin';
  box('jaw',0,-.001,.101,.099,.018,.168,0x834e50,{finish:.33,clean:dark});
  for(const s of [-1,1]) {
    const ear=s===m.side?.78:1;
    box('head',s*.088,.125,-.027,.101,.122,.079,hide,{rz:-s*.33,contour:'hair'});
    box('head',s*.106,.179,-.041,.062,.101*ear,.046,dark,{rz:-s*.39,contour:'hair'});
    box('head',s*.091,.132,.005,.048,.092,.014,0x73564d,{rz:-s*.29,contour:'hair'});
    box('head',s*.079,.056,.101,.063,.037,.037,black,{rz:-s*.14,contour:'tissue'});
    eye('head',s*.082,.058,.12,.033,.017,.017,0xe2a269);
    mass('head',s*.092,-.005,.054,.075,.093,.109,hide);
    for(let j=0;j<3;j++) box('neck',s*(.096+j*.009),.074-j*.034,.032-j*.021,.041,.112,.067,j%2?dark:hide,{rz:s*(.35+j*.11),rx:-.21});
    box('head',s*.071,-.057,.184,.027,.065,.032,boneWhite,{rz:s*.11,rx:.10,contour:'tooth'});
    box('head',s*.071,-.09,.18,.015,.025,.021,boneWhite,{rz:s*.16,contour:'tooth'});
    box('head',s*.085,.079,.088,.075,.019,.059,ridge,{rz:s*.15,contour:'tissue'});
    for(let j=0;j<4;j++) {
      const z=.097+j*.040;
      box('head',s*(.068-j*.004),-.052,z,.016,j===2?.064:.026,.019,boneWhite,{contour:'tooth'});
      box('jaw',s*.052,-.001,z-.04,.014,.023,.016,boneWhite,{contour:'tooth',rx:Math.PI});
    }
    const side=s<0?'left':'right';
    const arm=side+'Arm', fore=side+'Forearm', hand=side+'Hand', thigh=side+'Thigh', shin=side+'Shin', foot=side+'Foot';
    joint(arm,'torso',s*.114,0,.092,arm); joint(fore,arm,0,-.277,-.042,arm); joint(hand,fore,0,-.237,.028,arm);
    joint(thigh,'pelvis',s*.099,.003,-.022,side+'Leg'); joint(shin,thigh,0,-.215,.056,side+'Leg'); joint(foot,shin,0,-.242,-.051,side+'Leg');
    course(arm,0,-.103,-.011,.119,.258,.139,hide).section.kind='shoulder';
    box(arm,0,-.231,-.034,.079,.099,.084,dark,{rx:.13,contour:'tissue'});
    course(fore,0,-.108,.002,.069,.248,.084,ridge).section.kind='wrist';
    mass(thigh,0,-.095,.017,.153,.229,.163,hide);
    box(shin,0,-.082,-.038,.080,.193,.091,ridge,{rx:.39,contour:'wrist'});
    box(shin,0,-.189,-.068,.06,.112,.067,dark,{rx:-.15,contour:'wrist'});
    for(const paw of [hand,foot]){
      course(paw,0,-.012,.032,.101,.065,.152,dark).section.kind='palm';
      for(let f=0;f<3;f++) box(paw,(f-1)*.029,-.036,.106,.018,.021,.035,boneWhite,{rx:.23});
    }
    for(let j=0;j<5;j++){
      box('torso',s*(.14-.008*Math.abs(2-j)),.023,-.047+j*.052,.024,.122-j*.004,.032,j%2?ridge:0xb4a28a,{rx:.37});
      box('torso',s*.153,-.003,-.025+j*.051,.012,.073,.021,muscle,{rx:.34,gore:true,finish:.35});
    }
  }
  // A broken kennel restraint, sprung buckles and vertebral spurs distinguish it from a wolf.
  course('neck',0,.032,.056,.236,.066,.201,0x49443a,{gear:1});
  box('neck',0,-.005,.158,.079,.071,.021,buckle,{gear:1,finish:.33});
  for(let j=0;j<3;j++) box('neck',-.027,-.035-j*.032,.139,.029,.037,.013,steel,{gear:1,rz:(j%2-.5)*.6,finish:.35});
  for(let j=0;j<6;j++) {
    const z=-.22+j*.072, y=.125+.039*Math.sin(j*.6);
    box('torso',0,y,z,.073,.079,.08,ridge,{rx:-.18,contour:'tissue'});
    box('torso',0,y+.054,z-.023,.035,.084,.043,boneWhite,{rx:-.52,contour:'hair'});
  }
  box('tail',0,-.055,-.126,.067,.084,.278,hide,{rx:-.39});
  box('tailTip',0,-.051,-.094,.043,.055,.222,ridge,{rx:-.45});
  box('head',m.side*.092,.018,.097,.045,.061,.04,muscle,{gore:true,finish:.35});
}
