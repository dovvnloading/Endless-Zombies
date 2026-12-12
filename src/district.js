import * as THREE from '../vendor/three.module.js';
import { buildWard } from './isolation.js';
import { reliefTraces } from './relief-traces.js';
import { buildPlatform } from './night-platform.js';
import { buildCourt } from './antenna-court.js';
import { buildShutters,plantControls } from './district-machinery.js';
import { districtLayout } from './district-layout.js';
import { broadcastSeconds } from './signal-route.js';
import { buildEnvironmentLayer } from './environment-quality.js';

// Share the existing pool of four downlights and one point source. These
// transforms also feed the offline irradiance pass.
const pools={
  ward:[
    [36,3.83,-80.4,0xe4f3e8,42,10,36,1,-79],
    [31,4.54,-86.8,0xf3b276,24,8,31,1,-87],
    [47,3.22,-97,0xf68750,32,8,47,1.2,-97],
    [36,4.68,-66,0xcadcd2,29,9,36,1,-67],
    [23,3.57,-77,0x91b2ce,8,8],
  ],
  platform:[
    [24,4.21,-43,0xffbe83,41,11,24,1,-45],
    [37.71,4.21,-56,0xffd7a0,48,11,37,0,-54],
    [51,4.21,-30,0xaed2e5,48,11,48,1,-28],
    [37.71,4.21,-43,0xffb570,43,10,35,0,-43],
    [50,3.1,-51.5,0xdd9860,11,7],
  ],
  court:[
    [33.37,4,2.63,0xe6b270,45,10,36,.96,3.3],
    [52.36,6.13,9,0xb2d8f3,72,13,48,1,12],
    [52.36,6.13,-18,0x97b7da,85,16,45,0,-13],
    [36,7.39,0,0x9bc7df,80,16,36,1,-7],
    [23,3.62,-15.64,0xffb37d,11,9],
  ]
};
export function assembleDistrict(w){
  const bunker=w.root;
  w.root=w.relief=new THREE.Group();w.relief.name='Kaltvar / Relief line';
  bunker.add(w.relief);
  w.doors=districtLayout(w);
  w._flushBatches(w.decalReceivers);
  buildShutters(w);
  plantControls(w);
  w._flushBatches(w.decalReceivers);
  w._mergeStaticMeshes();
  const machinery=w.root;
  w.root=w.eastGroup=new THREE.Group();
  w.eastGroup.name='Eastern district';
  machinery.add(w.eastGroup);
  for(const [z,depth] of [[-104,41],[-63,41],[-22,43.4]]){
    for(let row=0;row<14;row++){
      const phase=row%2?1.5:0;
      for(let i=-1;i<12;i++){
        const l=Math.max(18,18+3*i+phase),r=Math.min(54,21+3*i+phase);
        if(r<=l)continue;
        const gap=z===-104?0:.012;
        w._box((l+r)/2,.027,z+(row+.5)*depth/14,r-l-gap,.022,depth/14-gap,
          w.receiving.pavement,.65+((row+3*i+6)%7)*.04);
      }
    }
  }
  buildEnvironmentLayer(w,buildWard,buildPlatform,buildCourt,reliefTraces);
  w._flushBatches(w.decalReceivers);
  w._mergeStaticMeshes();
  w.root=bunker;
  assignDistrictLights(w);
}

export function assignDistrictLights(w){
  for(const [zone,list] of Object.entries(pools)){
    for(const [i,[x,y,z,tint,intensity,distance,tx,ty,tz]] of list.entries()){
      w.pumpLightPairs[i][zone]={
        position:new THREE.Vector3(x,y,z),color:new THREE.Color(tint),intensity,distance,
        angle:.88,penumbra:.73,target:tx===undefined?null:new THREE.Vector3(tx,ty,tz),
      };
    }
  }
}

export function updateDistrict(w,dt,x,z,route,reduced){
  if(!w.leaves)return;
  const stage=route?.stage??0;
  const purge=route?.purge||0;
  w.purgeJets.visible=purge>0;
  if(purge>0){
    w.purgeJets.material.uniforms.pressure.value=Math.min(1,purge*1.3);
    w.purgeJets.geometry.setDrawRange(0,w.quality==='low'?336:672);
  }
  w.visibility.stage=stage;
  for(const leaf of w.leaves){
    const {group,d,light}=leaf;
    const open=stage>=d.unlock;
    // Shutters beyond a locked room are completely hidden by its walls.
    const access=d.unlock===7||d.side&&d.unlock===5?0:d.unlock-1;
    const nearby=stage>=access&&Math.abs(x-d.x)<46&&Math.abs(z-d.z)<46;
    if(!open||!nearby||reduced||!dt)leaf.travel=open?1:0;
    else if(leaf.travel<1)leaf.travel=Math.min(1,leaf.travel+dt*1.65);
    group.position.y=(d.height+.1)*leaf.travel;
    group.visible=nearby&&leaf.travel<1;
    light.visible=nearby;light.material=open?w.mat.green:w.mat.orange;
  }
  w.eastGroup.visible=stage>=4&&x>-17.6;
  if(!w.eastGroup.visible)return;
  const signal=route?.done.mast;
  const sending=signal&&stage===6,live=stage===7;
  w.courtRain.visible=z>-43&&x>13&&!reduced;
  w.courtRain.geometry.setDrawRange(0,w.quality==='low'?820:3400);
  const progress=live?1:sending?route.hold/broadcastSeconds:0;
  for(let j=0;j<w.mastPips.length;j++)
    w.mastPips[j].material=progress*10>=j+1?w.mat.green:w.receiving.seal;
  w.beacon.material=live?w.mat.green:sending?w.mat.lamp:w.mat.orange;
  for(const mesh of w.wristTag)mesh.visible=!route.done.tag;
  const call=stage===4&&route.done.call&&!route.done.tag;
  w.bedLight.material=call?w.callLamp:w.mat.red;
  if(w.callActive!==call){
    w.callActive=call;
    w.wardTubes[0].color.copy(w.mat.lamp.color).multiplyScalar(call?.024:1);
    w.wardTubes[1].color.copy(w.mat.coldGlass.color).multiplyScalar(call?.014:1);
  }
  const travel=route?.departure||0;
  w.departure.visible=z<-7&&z>-78&&x>14&&travel<8.5;
  w.departure.position.z=reduced?(stage>=6?80:0):travel*travel*1.10;
  if(w.lightZone==='ward'){
    const rig=w.pumpLightPairs;
    rig[2].light.color.setHex(call?0xf12a18:0xf68750);
    rig[2].light.intensity=(call?58:18)*w.zoneLightFade;
    for(const j of [0,1,3,4])rig[j].light.intensity=rig[j].ward.intensity*w.zoneLightFade*(call?.23:1);
  }
  if(w.lightZone==='court'){
    const pair=w.pumpLightPairs[3];
    pair.light.color.setHex(live?0x96f6d7:sending?0xff8242:0x9bc7df);
    pair.light.intensity=w.zoneLightFade*(sending?125:80);
  }
}
