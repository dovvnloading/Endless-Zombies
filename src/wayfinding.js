// Cache the reverse path tree only while the destination and open doors
// are unchanged. It never rewrites pursuit costs or advances the simulation.
export class Wayfinder {
  setGoal(sim,target){
    const nav=sim._navigation[0],w=sim._gridWidth;
    if(this.nav===nav&&this.target===target&&this.stage===sim.route?.stage)return;
    this.nav=nav;this.target=target;this.stage=sim.route?.stage;
    const {links,grid}=nav;
    this.parent=new Int32Array(grid.length).fill(-1);
    this.metres=new Float32Array(grid.length);
    const queue=new Int32Array(grid.length);
    const steps=[1,-1,w,-w,1+w,-1-w,1-w,-1+w];
    let n=0;
    for(let j=0;j<grid.length;j++){
      if(!grid[j])continue;
      const p=sim._cellCenter(j),d=Math.hypot(p.x-target.x,p.z-target.z);
      if(d>1.3||!sim._pathOpen(p,target,.30))continue;
      this.parent[j]=j;this.metres[j]=d;queue[n++]=j;
    }
    for(let i=0;i<n;i++){
      const cell=queue[i];
      for(let k=0;k<8;k++){
        if(!(links[cell]&(1<<k)))continue;
        const next=cell+steps[k];
        if(this.parent[next]>=0)continue;
        this.parent[next]=cell;
        this.metres[next]=this.metres[cell]+sim._cellSize*(k<4?1:Math.SQRT2);
        queue[n++]=next;
      }
    }
  }

  path(sim,id,full=false){
    const target=sim.world.stations.find(s=>s.id===id);
    if(!target)return null;
    const p=sim.player,dx=target.x-p.x,dz=target.z-p.z;
    if(Math.hypot(dx,dz)<8&&sim._pathOpen(p,target,.3))
      return {points:[p,target],metres:Math.hypot(dx,dz)};
    this.setGoal(sim,target);
    const w=sim._gridWidth,here=sim._cell(p.x,p.z);
    let best=Infinity,cell=-1;
    for(let row=-1;row<=1;row++)for(let col=-1;col<=1;col++){
      const k=here+row*w+col;
      if(k<0||k>=this.parent.length||this.parent[k]<0)continue;
      const a=sim._cellCenter(k),d=this.metres[k]+Math.hypot(p.x-a.x,p.z-a.z);
      if(d<best&&sim._pathOpen(p,a,.30)){best=d;cell=k;}
    }
    if(cell<0)return null;
    const points=[p,sim._cellCenter(cell)];
    let straight=true;
    while(cell!==this.parent[cell]){
      cell=this.parent[cell];
      const a=sim._cellCenter(cell);
      if(straight&&Math.hypot(a.x-p.x,a.z-p.z)<7&&sim._pathOpen(p,a,.40))points[1]=a;
      else if(!full)break;
      else {straight=false;points.push(a);}
    }
    if(full)points.push(target);
    return {points,metres:best};
  }
}
