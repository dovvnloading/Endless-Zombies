// Keep the original architecture and gameplay-bearing shells at every
// preset. Only new, very small decorative cells may be culled at low quality.
export function isMicroDetail(sx,sy,sz){
  const [thin,mid,long]=[sx,sy,sz].sort((a,b)=>a-b);
  return long<=.10 || (thin<=.018 && mid<=.065 && long<=.32);
}

// Scoped so an exception or nested builder cannot leak into base architecture.
export function buildEnvironmentLayer(world,...builders){
  const previous=world.environmentDetailPass;
  world.environmentDetailPass=true;
  try{for(const build of builders)build(world);}
  finally{world.environmentDetailPass=previous;}
}

// Stable partition: retain the original order of structural cells and of
// optional trim. Low quality draws a prefix of the very same instance buffer.
export function detailBatchOrder(cells){
  const optional=cells.filter(cell=>cell.microDetail);
  if(!optional.length)return {cells,essential:cells.length};
  const essential=cells.filter(cell=>!cell.microDetail);
  return {cells:[...essential,...optional],essential:essential.length};
}
