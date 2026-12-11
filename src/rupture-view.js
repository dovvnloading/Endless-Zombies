// One pooled, unlit floor marker. No flashing, extra lights or per-frame geometry.
export function createRuptureMarker(THREE,scene){
  const marker=new THREE.Group();
  const ring=new THREE.Mesh(new THREE.RingGeometry(.92,1,64),new THREE.MeshBasicMaterial({
    color:0xffa36b,transparent:true,opacity:.92,depthWrite:false,side:THREE.DoubleSide
  }));
  const disc=new THREE.Mesh(new THREE.CircleGeometry(.92,64),new THREE.MeshBasicMaterial({
    color:0xff743d,transparent:true,opacity:.13,depthWrite:false,side:THREE.DoubleSide
  }));
  for(const mesh of [disc,ring]){mesh.rotation.x=-Math.PI/2;marker.add(mesh);}
  marker.visible=false;scene.add(marker);
  return marker;
}

export function syncRuptureMarker(marker,zone){
  marker.visible=!!zone;
  if(!zone)return;
  marker.position.set(zone.x,zone.y,zone.z);
  marker.scale.set(zone.radius,1,zone.radius);
}

export function ruptureHud(zone){
  if(!zone)return {title:'',detail:'',danger:false};
  return {title:'PRESSURE RUPTURE · '+Math.max(.1,Math.ceil(zone.seconds*10-1e-8)/10).toFixed(1)+'s',
    detail:zone.danger?'MOVE OUT OF THE MARKED ZONE':'CLEAR · KEEP MOVING',danger:zone.danger};
}
