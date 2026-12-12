// Rings run from the lowest slice to the highest. Columns are elevation,
// left/right radius, depth radius, forward offset and local occlusion.
// A superellipse retains short flat runs between the clipped voxel corners.
// Templates are built once; the mesh baker applies each section's dimensions
// and the inverse transpose to the normals before binding it to the joint.
function contour(sides, exponent, rings, sculpt) {
  const points=[], indices=[];
  const power=n=>Math.sign(n)*Math.abs(n)**exponent;
  for(const [y,rx,rz,offset,shade] of rings){
    for(let i=0;i<sides;i++){
      const a=i*Math.PI*2/sides;
      const p={x:rx*power(Math.sin(a)),y,z:offset+rz*power(Math.cos(a)),shade};
      sculpt?.(p);
      points.push(p);
    }
  }
  for(let row=0;row<rings.length;row++)for(let i=0;i<sides;i++){
    const j=row*sides+i, next=row*sides+(i+1)%sides;
    const prev=row*sides+(i+sides-1)%sides;
    const a=points[next],b=points[prev];
    const c=points[row===rings.length-1?j:j+sides],d=points[row===0?j:j-sides];
    const x=a.x-b.x,z=a.z-b.z;
    const nx=-z*(c.y-d.y),ny=z*(c.x-d.x)-x*(c.z-d.z),nz=x*(c.y-d.y);
    const length=Math.hypot(nx,ny,nz);
    Object.assign(points[j],{nx:nx/length,ny:ny/length,nz:nz/length});
    if(row)indices.push(j-sides,next-sides,j, j,next-sides,next);
  }
  // Separate cap normals preserve a cut edge at a cuff or broken joint.
  for(const sign of [-1,1]){
    const start=points.length, base=sign===1?(rings.length-1)*sides:0;
    for(let i=0;i<sides;i++){
      const p=points[base+i];
      points.push({...p,nx:0,ny:sign,nz:0,shade:p.shade*(sign===1?1:.72)});
    }
    for(let i=2;i<sides;i++) {
      if(sign===1)indices.push(start,start+i-1,start+i);
      else indices.push(start,start+i,start+i-1);
    }
  }
  // Cache one triangle basis per template. Shape tests run only after both
  // the joint and its section box pass, with no per-actor triangle copies.
  const faces=[];
  for(let i=0;i<indices.length;i+=3){
    const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
    faces.push({a,ux,uy,uz,vx,vy,vz,nx:uy*vz-uz*vy,ny:uz*vx-ux*vz,nz:ux*vy-uy*vx});
  }
  const radius=axis=>Math.max(...points.map(p=>Math.abs(p[axis])));
  return {points,indices,faces,rx:radius('x'),ry:radius('y'),rz:radius('z')};
}

const skull=contour(28,.94,[
  [-.50,.277,.29,.195,.48],[-.445,.344,.36,.151,.61],
  [-.382,.364,.383,.121,.67],[-.34,.389,.398,.108,.72],
  [-.285,.431,.421,.085,.78],[-.234,.456,.44,.071,.97],
  [-.17,.48,.464,.039,.83],[-.116,.48,.472,.023,.67],[-.072,.481,.476,.021,.59],
  [-.032,.478,.489,.008,.64],[.016,.482,.494,.002,.81],[.062,.491,.49,-.005,.94],
  [.142,.50,.483,-.013,1],[.264,.474,.456,-.028,.95],[.395,.387,.376,-.045,.9],
  [.453,.291,.313,-.045,.86],[.489,.161,.172,-.049,.81],[.50,.067,.071,-.049,.78],
],p=>{
  if(p.z<.11)return;
  const x=Math.abs(p.x);
  const socket=Math.exp(-((x-.23)**2*68+(p.y+.075)**2*126));
  const cheek=Math.exp(-((x-.305)**2*87+(p.y+.21)**2*156));
  const temple=Math.exp(-((x-.425)**2*116+(p.y+.012)**2*31));
  const brow=Math.exp(-((x-.199)**2*47+(p.y-.035-.12*x)**2*284));
  const bridge=Math.exp(-((x+.008)**2*228+(p.y+.148)**2*42));
  const gaunt=Math.exp(-((x-.312)**2*106+(p.y+.36)**2*122));
  p.z+=.049*cheek-.041*socket-.039*temple+.044*brow+.094*bridge-.042*gaunt;
  p.shade*=1-.64*socket-.33*temple-.38*gaunt;
});

const contours={
  skull,
  // Rolled rim, flared skirt and a dented dome. The peak rises above the
  // brow while the back projects over the spine. Heights remain ordered.
  shell:contour(16,.94,[
    [-.50,.48,.482,0,.48],[-.453,.5,.50,0,.93],[-.39,.484,.462,0,.76],
    [-.24,.443,.431,-.018,.68],[.012,.408,.403,-.031,.93],
    [.222,.355,.354,-.042,1],[.384,.267,.268,-.051,.94],
    [.469,.166,.164,-.054,.90],[.50,.065,.068,-.058,.88],
  ],p=>{
    const rim=Math.max(0,-p.y*2);
    p.y+=rim*(.08*p.z+.111*Math.max(0,p.z));
    const dent=Math.exp(-((p.x-.32)**2*105+(p.y-.16)**2*56+(p.z-.11)**2*68));
    p.x-=.037*dent;p.shade*=1-.39*dent;
  }),
  jacket:contour(12,.62,[
    [-.5,.36,.408,.024,.67],[-.31,.385,.45,.024,.90],[-.19,.367,.437,.026,.72],
    [-.03,.412,.464,.029,.93],[.145,.47,.498,.012,1],[.318,.50,.47,-.006,.95],
    [.407,.465,.437,-.011,.87],[.5,.253,.34,-.016,.71],
  ],p=>{
    if(p.z>0){
      const tuck=Math.exp(-p.x*p.x*64);
      p.z-=.025*tuck;p.shade*=1-.26*tuck;
    }
  }),
  shoulder:contour(10,.89,[
    [-.5,.378,.368,0,.68],[-.36,.42,.40,0,.83],[-.14,.446,.462,0,.81],
    [.10,.50,.50,-.017,1],[.28,.461,.441,-.013,.9],[.438,.311,.294,0,.83],[.5,.14,.13,0,.72],
  ]),
  wrist:contour(8,.87,[[-.5,.36,.364,0,.68],[-.24,.385,.397,0,.83],[.238,.49,.472,-.026,1],[.5,.458,.47,0,.75]]),
  palm:contour(8,.73,[[-.5,.428,.383,0,.71],[-.22,.50,.47,0,1],[.21,.48,.5,-.018,.96],[.5,.355,.38,0,.76]]),
  boot:contour(10,.61,[[-.5,.49,.5,0,.64],[-.31,.5,.49,0,.95],[.21,.47,.444,-.037,.99],[.5,.415,.32,-.146,.76]]),
  chin:contour(12,.78,[[-.5,.24,.25,.15,.65],[-.31,.405,.412,.074,.91],[.18,.49,.5,0,1],[.5,.47,.46,0,.63]]),
  throat:contour(8,.72,[[-.5,.59,.55,-.08,.46],[-.24,.50,.48,-.015,.62],[.19,.433,.427,0,.72],[.5,.48,.45,.014,.39]]),
  lens:contour(12,.92,[[-.5,.48,.48,0,.79],[.17,.5,.5,0,.85],[.5,.43,.43,0,.96]]),
  muscle:contour(8,.79,[[-.5,.36,.35,0,.75],[-.21,.472,.46,0,.91],[.116,.50,.5,0,1],[.35,.461,.449,-.014,.96],[.5,.34,.327,-.025,.83]]),
  band:contour(8,.51,[[-.5,.493,.498,0,.78],[.5,.5,.5,0,1]]),
  cuff:contour(12,.65,[[-.5,.464,.47,0,.68],[-.27,.50,.50,0,.96],[.5,.484,.484,0,1]]),
  tissue:contour(8,.96,[[-.50,.18,.17,0,.58],[-.29,.427,.4,.015,.78],
    [.016,.5,.50,0,1],[.32,.419,.397,-.014,.88],[.50,.169,.161,-.013,.72]]),
  nose:contour(10,.95,[[-.5,.33,.34,.02,.46],[-.34,.49,.48,.031,.92],
    [-.12,.41,.462,.014,.89],[.23,.36,.37,-.048,.81],[.5,.41,.25,-.116,.67]]),
  tooth:contour(5,.48,[[-.5,.353,.42,.05,.83],[.5,.52,.50,0,.72]]),
  digit:contour(5,.6,[[-.5,.397,.41,0,.81],[.5,.51,.50,0,.96]]),
  hair:contour(6,.92,[[-.5,.48,.48,0,.67],[.12,.45,.406,0,.86],[.5,.12,.13,-.20,1]]),
};

export function contourFor(section) {
  if(section.kind==='band' && section.w>.20) return contours.cuff;
  return contours[section.kind];
}

// Work in unit section space. The parameter along the ray stays in world
// metres even when a limb is much thinner than it is long.
export function intersectContour(section,x,y,z,dx,dy,dz,limit){
  const {w,h,d}=section;
  x/=w; y/=h; z/=d; dx/=w; dy/=h; dz/=d;
  let face=null;
  for(const f of contourFor(section).faces){
    const det=-(f.nx*dx+f.ny*dy+f.nz*dz);
    if(det<=1e-10)continue;
    const ax=x-f.a.x,ay=y-f.a.y,az=z-f.a.z;
    const t=ax*f.nx+ay*f.ny+az*f.nz;
    if(t<0||t>=limit*det)continue;
    const sx=ay*dz-az*dy,sy=az*dx-ax*dz,sz=ax*dy-ay*dx;
    const u=sx*f.vx+sy*f.vy+sz*f.vz;
    if(u<0||u>det)continue;
    const v=-(sx*f.ux+sy*f.uy+sz*f.uz);
    if(v<0||u+v>det)continue;
    face=f;limit=t/det;
  }
  if(!face)return null;
  const nx=face.nx/w,ny=face.ny/h,nz=face.nz/d;
  const inv=1/Math.hypot(nx,ny,nz);
  return {t:limit,nx:nx*inv,ny:ny*inv,nz:nz*inv};
}
