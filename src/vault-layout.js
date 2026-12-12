// Both portals share their clear widths with the pump-room finish and the approach.
export const VAULT = Object.freeze({west:-17.6, east:17.6, north:-104, join:-63});
export const vaultDoors = [{x:-10, width:3.1,height:3.38}, {x:0, width:3.5,height:3.38}];
export const vaultStations = [
  {id:'westCut', type:'cutter', label:'WEST LATHE', x:-12, z:-77, cost:0},
  {id:'eastCut', type:'cutter', label:'EAST LATHE', x:12, z:-90, cost:0},
  {id:'playback', type:'playback', label:'MASTER NEEDLE', x:0, z:-80.4, cost:0},
];

export function vaultThreshold(w) {
  const a=w.receiving, z=VAULT.join-.20;
  let left=-14.42;
  function span(lo,hi) {
    w._coverBox((hi+lo)/2,4,z,hi-lo,8,.4,w.mat.concrete);
    w._solid((hi+lo)/2,z,hi-lo,.4,8,0,true);
    w._box((hi+lo)/2,2.29,z+.208,hi-lo,4.48,.015,a.plaster);
  }
  for(const {x,width,height} of vaultDoors) {
    const lo=x-width/2, hi=x+width/2;
    span(left,lo);
    w._coverBox(x,(height+8)/2,z,width,8-height,.4,w.mat.concrete);
    for(const px of [lo-.08,hi+.08]){
      w._coverBox(px,height/2,z,.16,height,.72,a.oxide);
      w._box(px,1.2,z+.37,.14,.38,.02,a.ochre);
    }
    w._coverBox(x,height+.09,z,width+.32,.18,.76,a.iron);
    for(const side of [-1,1]){
      const pz=z+side*.4;
      w._box(x,3.95,pz,width+.22,.78,.10,a.cast);
      w._sign(side>0?'HÖRARCHIV IV':'WASSERWERK III',side>0?(x<0?'WEST  /  CYLINDER LIBRARY':'EAST  /  MASTER NEEDLE'):'RETURN  /  PUMP FLOOR',x,3.95,pz+side*.061,width,.68,side>0?0:Math.PI,{ style: side>0?'archive':'waterworks' });
      w._box(x,3.47,pz+side*.08,width*.68,.065,.10,w.mat.lamp);
    }
    left=hi;
  }
  span(left,8.92);
}
