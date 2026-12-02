import * as THREE from '../vendor/three.module.js';

// All measurements are metres. A ring is [x, y, z, half-width, half-depth].
// The coat and head use anatomical coordinates. The hands, knees and heels
// use individually posed coordinates so each casualty rests on its surroundings.
export function buildRouteRemains(fabric) {
  const positions=[], colors=[], uvs=[];
  const vector=p=>new THREE.Vector3(p[0],p[1],p[2]);
  const olive=0x615c48, canvas=0x94876b, leather=0x42352d, rubber=0x292827;
  const blood=0x6f191f, lining=0x91645a, metal=0x827d6a, umber=0x392e2b;
  let origin=new THREE.Vector3(), yaw=0;
  function vertex(point,color,tile,u,v) {
    const c=Math.cos(yaw), s=Math.sin(yaw);
    positions.push(origin.x+c*point.x+s*point.z,origin.y+point.y,origin.z-s*point.x+c*point.z);
    colors.push(color.r,color.g,color.b);
    // Two texels of inset prevent adjacent swatches from bleeding at their edges.
    uvs.push((tile%4+.004+u*.992)/4,(1-Math.floor(tile/4)+.004+v*.992)/2);
  }
  function loft(rows, pigment, sides=10, tile) {
    tile??=pigment===canvas?7:pigment===blood?6:pigment===lining?4:3;
    const centers=rows.map(vector), rings=[], distance=[0];
    for(let i=1;i<centers.length;i++) distance.push(distance[i-1]+centers[i].distanceTo(centers[i-1]));
    for(let i=0;i<rows.length;i++) {
      const tangent=centers[Math.min(i+1,rows.length-1)].clone().sub(centers[Math.max(i-1,0)]).normalize();
      const right=new THREE.Vector3(Math.abs(tangent.x)>.97?0:1,Math.abs(tangent.x)>.97?1:0,0);
      right.addScaledVector(tangent,-right.dot(tangent)).normalize();
      const across=tangent.clone().cross(right);
      rings.push(Array.from({length:sides},(_,k)=>{
        const a=2*Math.PI*k/sides;
        return centers[i].clone().addScaledVector(right,rows[i][3]*Math.cos(a))
          .addScaledVector(across,rows[i][4]*Math.sin(a));
      }));
    }
    const base=new THREE.Color(pigment);
    for(let k=0;k<sides;k++) {
      const j=(k+1)%sides;
      const color=base.clone().multiplyScalar(.89+.11*Math.cos(k*2.29));
      for(let i=1;i<rings.length;i++){
        const a=rings[i-1],b=rings[i],u=k/sides,next=(k+1)/sides;
        const va=distance[i-1]/distance.at(-1),vb=distance[i]/distance.at(-1);
        for(const [p,s,t] of [[a[k],u,va],[a[j],next,va],[b[k],u,vb],
          [a[j],next,va],[b[j],next,vb],[b[k],u,vb]]) vertex(p,color,tile,s,t);
      }
      for(const p of [centers[0],rings[0][j],rings[0][k],
        centers.at(-1),rings.at(-1)[k],rings.at(-1)[j]]) vertex(p,color,tile,.5,.5);
    }
  }
  for(const seated of [false,true]) {
    origin.set(seated?-13.76:-.83,seated?.044:.067,seated?-36.95:6.38);
    yaw=seated?Math.PI*.49:-.82;
    const coat=seated?0x5d6460:olive, trousers=seated?0x475052:0x4e5041;
    // Tipped head, sagging shoulders, a flared hem, belted waist and folded lapels.
    const chest=([x,y,z,w,h])=>seated?
      [x-.11*y,.24+.94*y,.015+z-.13*y,w,h] : [x+.055*y,.136+z,-y,w,h];
    const worn=(rows,c,n,tile)=>loft(rows.map(chest),c,n,tile);
    worn([[0,-.17,0,.257,.091],[0,-.07,0,.28,.117],[0,.09,0,.208,.119],
      [0,.29,0,.228,.143],[-.015,.45,-.012,.257,.137],[-.035,.53,-.019,.15,.093]],coat,12,0);
    worn([[0,.06,.005,.224,.125],[0,.106,.005,.225,.128]],leather);
    worn([[.013,.063,.129,.045,.011],[.013,.102,.134,.045,.009]],metal,6);
    worn([[-.155,.075,.104,.071,.034],[-.156,.145,.110,.074,.041],[-.15,.175,.104,.066,.031]],leather,7);
    worn([[.053,.19,.139,.032,.007],[-.018,.30,.146,.041,.010],[-.132,.476,.098,.055,.020]],canvas,6);
    worn([[-.020,.32,.145,.025,.014],[.044,.40,.143,.06,.013],[.133,.49,.092,.054,.017]],coat,6);
    for(const y of [.18,.26,.34]) worn([[.026,y,.149,.012,.007],[.026,y+.014,.151,.012,.007]],metal,6);
    // One torn side of the jacket exposes a dark wound and narrow ribs.
    worn([[-.113,.19,.123,.029,.015],[-.107,.28,.142,.076,.024],
      [-.129,.37,.126,.066,.024],[-.147,.427,.102,.033,.017]],blood,9);
    for(let i=0;i<3;i++) worn([[-.164,.283+i*.032,.138,.011,.009],
      [-.134,.296+i*.029,.156,.015,.011],[-.099,.283+i*.03,.159,.009,.007]],lining,6);
    worn([[-.075,.49,-.008,.115,.091],[-.096,.552,-.005,.087,.074]],umber);
    worn([[-.11,.53,.038,.069,.07],[-.119,.59,.049,.101,.095],
      [-.131,.69,.031,.104,.105],[-.143,.733,.019,.081,.085]],seated?0x73564a:0x8b6e5f,10,4);
    if(seated) {
      // The electrician's respirator has two recessed lenses, a filter and canvas ties.
      worn([[-.118,.553,.12,.056,.033],[-.116,.624,.145,.084,.036],
        [-.13,.686,.108,.10,.040]],0x41433d);
      for(const x of [-.180,-.079]) {
        worn([[x,.639,.147,.040,.024],[x,.675,.151,.037,.024]],metal,8);
        worn([[x,.646,.167,.029,.01],[x,.670,.170,.029,.011]],0x222b29,8);
      }
      worn([[-.116,.595,.158,.038,.038],[-.116,.584,.220,.045,.045]],rubber);
      worn([[-.116,.582,.221,.044,.043],[-.116,.580,.229,.036,.037]],metal);
    } else {
      worn([[-.133,.652,.034,.112,.108],[-.136,.704,.021,.109,.111],
        [-.148,.749,.009,.079,.086]],canvas);
      worn([[-.175,.637,.114,.028,.017],[-.17,.693,.123,.047,.017],
        [-.164,.726,.103,.027,.011]],blood,7);
    }
    for(const side of [-1,1]) {
      const s=side;
      const hip=[.114*s,.18,.09], knee=seated?[s*.215,s<0?.41:.22,.43]:[s*(s<0?.26:.10),s<0?.184:.119,.45];
      const ankle=seated?[s*(s<0?.20:.35),.115,s<0?.72:.92]:[s*(s<0?.46:.21),.10,s<0?.79:.92];
      const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
      const section=(p,w,h)=>[...p,w,h];
      loft([section(hip,.13,.108),section(between(hip,knee,.36),.135,.112),
        section(between(hip,knee,.80),.103,.084),section(knee,.09,.084)],trousers,10,1);
      loft([section(knee,.101,.091),section(between(knee,ankle,.35),.095,.083),
        section(between(knee,ankle,.76),.071,.068),section(ankle,.064,.059)],trousers,10,1);
      for(const t of [.53,.68,.80]) loft([section(between(knee,ankle,t),.085-.02*t,.077-.01*t),
        section(between(knee,ankle,t+.07),.085-.02*t,.077-.01*t)],s<0?canvas:leather,8);
      const [ax,ay,az]=ankle;
      loft([[ax,ay+.054,az-.046,.073,.079],[ax,ay-.020,az+.05,.085,.064],
        [ax+s*.039,.064,az+.19,.089,.054],[ax+s*.058,.058,az+.26,.058,.041]],leather);
      loft([[ax,.034,az-.062,.070,.027],[ax,.032,az+.078,.09,.027],
        [ax+s*.045,.027,az+.224,.087,.022],[ax+s*.057,.032,az+.273,.052,.019]],rubber,8);
      const shoulder=chest([s*.215,.441,-.012]).slice(0,3);
      const elbow=seated?[s*(s<0?.30:.35),s<0?.34:.23,.14]:[s*(s<0?.42:.46),.111,s<0?-.28:-.56];
      const wrist=seated?[s*(s<0?.20:.41),s<0?.42:.085,s<0?.39:.29]:
        [s*(s<0?.33:.64),.083,s<0?-.02:-.39];
      loft([section(shoulder,.122,.105),section(between(shoulder,elbow,.48),.101,.09),section(elbow,.082,.079)],coat,10,2);
      loft([section(elbow,.085,.082),section(between(elbow,wrist,.58),.071,.064),section(wrist,.055,.05)],coat,10,2);
      const cuff=between(elbow,wrist,.85);
      loft([section(cuff,.062,.058),section(wrist,.061,.052)],canvas,8);
      const hand=[wrist[0]+s*.027,wrist[1]-.021,wrist[2]+.082];
      loft([section(wrist,.044,.036),section(hand,.050,.031)],s<0?leather:lining,8);
      for(let i=0;i<4;i++){
        const x=hand[0]+(i-1.5)*.021;
        loft([[x,hand[1],hand[2]-.009,.012,.015],[x+s*.01,hand[1]-.012,hand[2]+.044,.009,.010],
          [x+s*.014,hand[1]-.014,hand[2]+.068-Math.abs(i-1)*.012,.006,.007]],s<0?leather:lining,6);
      }
    }
  }

  // A length of blood-soaked packing canvas has caught on the near deck lip.
  // Six cross-folds travel down its fall. The torn hem splits into unequal tabs.
  origin.set(0,0,0); yaw=0;
  const warp=24, weft=22, nodes=[];
  for(let j=0;j<=weft;j++) {
    const t=j/weft, row=[];
    for(let i=0;i<=warp;i++) {
      const u=i/warp, fold=Math.sin(19*u+1.3*t)*.036+Math.cos(34*u-t)*.013;
      const fall=Math.max(0,(t-.41)/.59), fray=Math.sin(43*u)*.045+Math.sin(77*u)*.028;
      const x=-1.97+1.08*u+.094*t+.029*Math.sin(8*t+3*u);
      const y=.90+.012*Math.cos(9*u)+fold*(1-fall)-fall*(.56+.10*u)+fray*fall**4;
      const z=-30.17+.48*Math.min(t/.41,1)+.067*fall+fold*fall;
      const soak=Math.sin(9*u-1.8*t)+.37*Math.cos(22*u+6*t)+.28*Math.sin(17*t+8*u)+.65*t;
      const c=new THREE.Color(0x95836c).lerp(new THREE.Color(0x6d3c36),Math.min(1,Math.max(0,soak*.69)))
        .multiplyScalar(.84+.13*Math.cos(i*1.31+j*.79));
      row.push({p:new THREE.Vector3(x,y,z),c,u,t});
    }
    nodes.push(row);
  }
  for(let j=0;j<weft;j++) for(let i=0;i<warp;i++) {
    if(j>=weft-2 && (i===4 || i===17 || (i===11 && j===weft-1))) continue;
    const a=nodes[j],b=nodes[j+1];
    for(const v of [a[i],b[i],a[i+1],a[i+1],b[i],b[i+1]]) vertex(v.p,v.c,5,v.u,1-v.t);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    map:fabric,vertexColors:true,roughness:.91,side:THREE.DoubleSide,
  }));
  mesh.name='Rail porter, cable technician and torn freight canvas';
  mesh.receiveShadow=true; mesh.castShadow=true;
  return mesh;
}
