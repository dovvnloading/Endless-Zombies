/* Physical presentation of the existing repairable wood surfaces. */
export function plankFragments(surface){
  if(!surface||surface.soundMaterial!=='wood'||surface.barrierId==null)return [];
  const x=(surface.minX+surface.maxX)*.5,y=(surface.minY+surface.maxY)*.5,z=(surface.minZ+surface.maxZ)*.5;
  const dims=surface.debrisShape||{sx:surface.maxX-surface.minX,sy:surface.maxY-surface.minY,sz:surface.maxZ-surface.minZ,tilt:0};
  const size=[dims.sx,dims.sy,dims.sz],major=size.indexOf(Math.max(...size));
  if(![x,y,z,...size].every(Number.isFinite)||size.some(n=>n<=0))return [];
  const c=Math.cos(dims.tilt||0),s=Math.sin(dims.tilt||0),basis=[1,0,0,0,c,s,0,-s,c];
  const count=Math.max(2,Math.min(5,Math.ceil(size[major]/.78)));
  const width=size[major]/count,colors=[0x785d40,0x896c49,0x674e35];
  const parts=[];
  for(let i=0;i<count;i++){
    const p=[0,0,0];p[major]=(i-(count-1)/2)*width;
    const offset={x:p[0],y:c*p[1]-s*p[2],z:s*p[1]+c*p[2]};
    const core=size.slice();core[major]=width*.91;
    const cells=[{x:0,y:0,z:0,basis,size:core,color:colors[i%3]}];
    // Small irregular edge strips give the detached board a broken rather
    // than mechanically sawn outline, without allocating individual meshes.
    for(let j=0;j<2;j++){
      const local=[0,0,0],chip=size.slice();
      local[major]=(j===0?-1:1)*width*.44;
      chip[major]=width*.12;
      const minor=(major+1)%3;chip[minor]*=.5;local[minor]=(i%2?1:-1)*size[minor]*.23;
      cells.push({x:local[0],y:c*local[1]-s*local[2],z:s*local[1]+c*local[2],basis,size:chip,color:colors[(i+j+1)%3]});
    }
    parts.push({name:'plank-'+surface.plankIndex+'-'+i,environment:true,material:'wood',
      position:{x:x+offset.x,y:y+offset.y,z:z+offset.z},cells});
  }
  return parts;
}
