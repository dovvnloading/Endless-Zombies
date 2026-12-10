// Bounded tactical routing over Simulation's existing swept-clearance graph.
// The normal player flow remains the fallback, including for custom maps.
export const TACTICAL_ROUND = 7;
export const MAX_TACTICAL_ROUTES = 4;
export const MAX_ROUTE_EXPANSIONS = 384;
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

class MinHeap {
  items=[];
  push(entry) {
    const a=this.items; let i=a.length; a.push(entry);
    while(i>0){const p=(i-1)>>1;if(a[p].score<=entry.score)break;a[i]=a[p];i=p;}
    a[i]=entry;
  }
  pop(){
    const a=this.items,first=a[0],last=a.pop();
    if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].score<a[c].score)c++;
      if(a[c].score>=last.score)break;a[i]=a[c];i=c;}a[i]=last;}
    return first;
  }
}

// Multi-source A*: connect exact positions to nearby legal grid centers,
// then use cached swept links. Never snap an enemy across cover.
export function planGridRoute({from,goal,radius,grid,links,width,height,cell,center,steps,pathOpen,
  maxExpanded=MAX_ROUTE_EXPANSIONS,maxDistance=Math.min(24,dist(from,goal)*1.8+4)}){
  if(dist(from,goal)>maxDistance)return null;
  if(pathOpen(from,goal,radius))return [{x:goal.x,z:goal.z}];
  const neighbors = point => {
    const root=cell(point.x,point.z),x=root%width,z=Math.floor(root/width),result=[];
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const nx=x+dx,nz=z+dz;if(nx<0||nz<0||nx>=width||nz>=height)continue;
      const i=nz*width+nx,p=center(i);
      if(grid[i]&&pathOpen(point,p,radius))result.push(i);
    }
    return result;
  };
  const starts=neighbors(from),ends=new Set(neighbors(goal));
  if(!starts.length||!ends.size)return null;
  const costs=new Map(),parents=new Map(),heap=new MinHeap();
  for(const i of starts){
    const p=center(i),cost=dist(from,p);costs.set(i,cost);parents.set(i,-1);
    heap.push({i,cost,score:cost+dist(p,goal)});
  }
  let expanded=0;
  while(heap.items.length&&expanded<maxExpanded){
    const {i,cost}=heap.pop();if(cost!==costs.get(i))continue;
    expanded++;
    const p=center(i);
    if(ends.has(i)&&cost+dist(p,goal)<=maxDistance){
      const path=[{x:goal.x,z:goal.z}];
      for(let at=i;at!==-1;at=parents.get(at))path.push(center(at));
      return path.reverse();
    }
    const x=i%width,z=Math.floor(i/width);
    for(let k=0;k<steps.length;k++){
      if(!(links[i]&(1<<k)))continue;
      const [dx,dz]=steps[k],nx=x+dx,nz=z+dz;
      if(nx<0||nz<0||nx>=width||nz>=height)continue;
      const next=nz*width+nx,q=center(next),g=cost+dist(p,q),score=g+dist(q,goal);
      if(score>maxDistance||g>=(costs.get(next)??Infinity))continue;
      costs.set(next,g);parents.set(next,i);heap.push({i:next,cost:g,score});
    }
  }
  return null;
}

export function flankGoal(enemy,player,side,reserved,valid){
  const bearing=Math.atan2(enemy.z-player.z,enemy.x-player.x);
  for(const offset of [Math.PI/3,Math.PI/2,Math.PI/6,-Math.PI/3,-Math.PI/2]){
    const angle=bearing+side*offset,point={x:player.x+Math.cos(angle)*2.25,z:player.z+Math.sin(angle)*2.25};
    if(reserved.some(other=>dist(point,other)<1.35)||!valid(point))continue;
    return point;
  }
  return null;
}

export function routeWaypoint(route,enemy,pathOpen){
  if(!route||dist(enemy,route.goal)<.40)return null;
  while(route.cursor<route.points.length-1&&dist(enemy,route.points[route.cursor])<.24)route.cursor++;
  // Short lookahead smooths zigzags without skipping an obstructed segment.
  for(let i=Math.min(route.points.length-1,route.cursor+3);i>=route.cursor;i--){
    const target=route.points[i];
    if(pathOpen(enemy,target,enemy.radius)){route.cursor=i;return target;}
  }
  return null;
}

export function sidestepTarget(enemy,target,pathOpen,occupied){
  const angle=Math.atan2(target.z-enemy.z,target.x-enemy.x),sign=enemy.id%2?1:-1;
  for(const offset of [sign*Math.PI/2,-sign*Math.PI/2,sign*Math.PI/4,-sign*Math.PI/4]){
    const point={x:enemy.x+Math.cos(angle+offset)*.8,z:enemy.z+Math.sin(angle+offset)*.8};
    if(pathOpen(enemy,point,enemy.radius)&&!occupied(point))return point;
  }
  return null;
}
