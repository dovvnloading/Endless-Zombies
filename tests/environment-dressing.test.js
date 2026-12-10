import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFreightDressing,buildTransmitterDressing,buildPumpDressing,buildArchiveDressing,
  DRESSING_WALLS,DRESSING_TOPS,DRESSING_FLOORS} from '../src/environment-dressing.js';
import {WELLS} from '../src/waterworks.js';

const cases=[
  ['freight',buildFreightDressing,[-17.8,17.8,-22,22]],
  ['transmitter',buildTransmitterDressing,[-14,8.5,-40,-22]],
  ['pump',buildPumpDressing,[-14,8.5,-63,-40]],
  ['archive',buildArchiveDressing,[-17.6,17.6,-104,-63]]
];
const materials=['cast','iron','oxide','enamel','seal','worn','brass','ochre','cable','dial','timber','cloth'];
function collect(build){
  const receiving=Object.fromEntries(materials.map(k=>[k,k])),boxes=[],surfaces=[];
  build({receiving,mat:{porcelain:'porcelain',red:'red'},
    _box(...args){boxes.push(args);},
    _coverBox(...args){boxes.push(args);surfaces.push(args.slice(0,6));},
    _solid(){assert.fail('dressing must not alter the movement layout');},
    random(){assert.fail('dressing must not consume the map RNG');}
  });
  return {boxes,surfaces};
}

test('dense dressing is deterministic, bounded and reuses existing materials',()=>{
  for(const [sector,build,[west,east,north,south]] of cases){
    const data=collect(build);
    assert.deepEqual(data,collect(build));
    assert.ok(data.boxes.length>=300&&data.boxes.length<=1000,sector+' boxes '+data.boxes.length);
    assert.ok(data.surfaces.length<=80,sector+' surfaces '+data.surfaces.length);
    for(const [x,y,z,sx,sy,sz,material,tint,rotation=0] of data.boxes){
      assert.ok([x,y,z,sx,sy,sz,tint,rotation].every(Number.isFinite));
      assert.ok(sx>0&&sy>0&&sz>0&&Math.max(sx,sy,sz)<=3.65);
      assert.ok(tint>0&&tint<=1);
      assert.ok([...materials,'porcelain','red'].includes(material));
      const c=Math.abs(Math.cos(rotation)),s=Math.abs(Math.sin(rotation));
      const hx=(sx*c+sz*s)/2,hz=(sx*s+sz*c)/2;
      assert.ok(x-hx>=west-1e-7&&x+hx<=east+1e-7,sector+' x='+x+' half='+hx);
      assert.ok(z-hz>=north-1e-7&&z+hz<=south+1e-7,sector+' z='+z+' half='+hz);
      assert.ok(y-sy/2>=-1e-7&&y+sy/2<5);
    }
  }
});
test('each sector contains a variety of wall fixtures, worktop props and flush inspection covers',()=>{
  for(const [sector] of cases){
    assert.ok(DRESSING_WALLS[sector].length>=12);
    assert.ok(new Set(DRESSING_WALLS[sector].map(a=>a[5])).size>=4);
    assert.ok(DRESSING_TOPS[sector].length>=3);
    assert.ok(DRESSING_FLOORS[sector].length>=4);
  }
});
test('structural dressing never projects more than 25 cm from a nearby authored wall',()=>{
  for(const [sector,build] of cases){
    const {surfaces}=collect(build);
    for(const [x,y,z,sx,sy,sz] of surfaces){
      const backing=DRESSING_WALLS[sector].find(([ax,ay,az,axis,normal])=>{
        if(axis==='x')return Math.abs(z-az)<.75&&Math.abs(y-ay)<.7
          && (x-ax)*normal>=0&&(x-ax)*normal+sx/2<=.25;
        return Math.abs(x-ax)<.75&&Math.abs(y-ay)<.7
          && (z-az)*normal>=0&&(z-az)*normal+sz/2<=.25;
      });
      assert.ok(backing,sector+' surface '+[x,y,z]);
    }
  }
});
test('wall fixtures avoid original freight firing windows and archive portal openings',()=>{
  for(const [x,y,z,axis] of DRESSING_WALLS.freight){
    if(axis==='x')for(const [lo,hi] of [[5.05,8.95],[-10.2,-6.3]])
      assert.ok(z+.65<lo||z-.65>hi);
    if(axis==='z'&&z<0)for(const [lo,hi] of [[-12.4,-8.6],[-3.5,3.5]])
      assert.ok(x+.65<lo||x-.65>hi);
  }
  for(const [x,y,z,axis] of DRESSING_WALLS.archive){
    assert.equal(axis,'x');
    assert.ok(z< -64 && z> -103);
    assert.ok(Math.abs(x)>7.5);
  }
});
test('pump floor covers and rail fittings do not span the wells or bridge',()=>{
  for(const [x,y,z] of DRESSING_FLOORS.pump){
    assert.equal(y,.0455);
    assert.ok(x+.28<-8||x-.28>2);
    for(const well of WELLS)
      assert.ok(x+.28<well.minX||x-.28>well.maxX||z+.225<well.minZ||z-.225>well.maxZ);
  }
  for(const [sector] of cases)for(const [x,y,z] of DRESSING_FLOORS[sector])
    assert.ok(y>=.033&&y<=.046);
});
test('all worktop dressing is contained on known existing support footprints',()=>{
  // Footprints of original fixtures; upper limits allow only small items.
  const supports={
    freight:[[-13.5,1.35,12.7,1.5,1.4],[-12.7,1.35,-3.9,1.5,1.4],
      [14.4,1.35,-10,1.5,1.4],[11.9,1.35,19,1.5,1.4],[-13.6,2.30,11,1.25,1.2],[13.5,2.15,11.5,1.15,1.0]],
    transmitter:[[-7.02,.385,-30.16,1.02,3.28]],
    pump:[[4.04,3.2375,-62.42,3.42,.83]],
    archive:[[-12,1.335,-78.64,3.7,1.79],[12,1.335,-91.64,3.7,1.79],
      [-13,3.015,-72,5.2,1.12],[-12,3.015,-87,5.2,1.12],[-13,3.015,-96.4,5.2,1.12]]
  };
  const size={toolCase:[.36,.26],oilTin:[.16,.16],partsTray:[.38,.25],foldedKit:[.32,.25]};
  for(const [sector] of cases)for(const [x,y,z,yaw,type] of DRESSING_TOPS[sector]){
    const [sx,sz]=size[type],c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
    const hx=(sx*c+sz*s)/2,hz=(sx*s+sz*c)/2;
    assert.ok(supports[sector].some(([px,py,pz,width,depth])=>Math.abs(y-py)<1e-6
      &&Math.abs(x-px)+hx<=width/2&&Math.abs(z-pz)+hz<=depth/2),sector+' '+[x,y,z,type]);
  }
});
