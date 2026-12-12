import * as THREE from '../vendor/three.module.js';
import { craneLoom, curtain } from './rigging.js';

const tau = 2 * Math.PI;
const vertical = new THREE.Vector3(0, 1, 0);

function inspectionPane(skyMap,stains) {
  const pane = new THREE.MeshBasicMaterial({ color: 0x91a79d, transparent: true, opacity: .048,
    depthWrite: false, side: THREE.DoubleSide });
  pane.onBeforeCompile = shader => {
    shader.uniforms.glassSky = { value: skyMap };
    shader.uniforms.stains = { value: stains };
    // Keep the basic-material reflection direction and color blend. The
    // glass can sample the panorama directly, while water retains its PMREM.
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      #define USE_ENVMAP
      #define ENVMAP_MODE_REFLECTION
      varying vec2 glazing;`).replace('#include <uv_vertex>',`
      #include <uv_vertex>
      glazing=uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_pars_fragment>', `varying vec3 vReflect;
        uniform sampler2D glassSky,stains;
        varying vec2 glazing;`)
      .replace('#include <envmap_fragment>', `vec2 skyUV = equirectUv(normalize(vReflect));
        vec2 skyDx = dFdx(skyUV), skyDy = dFdy(skyUV);
        skyDx.x -= round(skyDx.x); skyDy.x -= round(skyDy.x);
        vec3 reflection = textureGrad(glassSky, skyUV, skyDx, skyDy).rgb;
        float edge=1.-smoothstep(0.,.18,min(glazing.y,1.-glazing.y));
        float runs=texture2D(stains,glazing*vec2(9.7,.51)).g;
        float grime=texture2D(stains,glazing*vec2(2.73,1.09)).r;
        diffuseColor.a+=.058*grime+edge*(.037+runs*.22);
        outgoingLight = mix(outgoingLight*.42, reflection+.025,.31+.13*runs);`);
  };
  return pane;
}

// Plates carry printed information only. Glazing, instruments, cables, hoists
// and structural members have thickness and can be seen from both approaches.
export function receivingMaterials() {
  const loader = new THREE.TextureLoader();
  function finish(url, roughness, metalness = 0, bumpScale = .012) {
    const map = loader.load(url.href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    map.anisotropy = 4;
    return new THREE.MeshStandardMaterial({map, bumpMap: map, bumpScale, roughness, metalness});
  }
  const enamel = finish(new URL('../assets/receiving/enamel.jpg', import.meta.url), .59, .16);
  const oxide = finish(new URL('../assets/receiving/oxide.jpg', import.meta.url), .74, .16);
  const pavement = finish(new URL('../assets/receiving/pavement.jpg', import.meta.url), .81, .036, .021);
  // One linear channel shared by every sector. Row zero is the archive.
  const contact=loader.load(new URL('../assets/bunker-materials/contact.png',import.meta.url).href);
  contact.flipY=false;
  contact.format=THREE.RedFormat;
  // Adjacent slabs cut different pieces from a continuous grain field.
  const storm={value:0};
  pavement.onBeforeCompile = shader => {
    shader.uniforms.stormFlash=storm;
    shader.fragmentShader='uniform float stormFlash;\n'+shader.fragmentShader;
    shader.uniforms.floorContact={value:contact};
    shader.fragmentShader='uniform sampler2D floorContact;\n'+shader.fragmentShader;
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 groundUv = (instanceMatrix * vec4(position,1.)).xz * .39;
        vMapUv = groundUv;
        vBumpMapUv = groundUv;
      #endif
    `);
    // Dark aggregate holds moisture longest. Sample a second, much wider
    // footprint to break up the film across slab seams. The real spotlights
    // and their occlusion still drive the specular response in every room.
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      #if defined(USE_MAP)
        float aggregate=sampledDiffuseColor.g;
        float runoff=texture2D(map,vMapUv*vec2(.137,.23)+vec2(.37,.11)).g;
        float film=1.-smoothstep(.075,.163,runoff*.67+aggregate*.33);
        vec2 ground=vMapUv/.39;
        if(ground.x>18. && ground.y< -63.){
          // Worn quarry tiles on the ward floor. Bevel the rim in screen
          // space and let the rough joints absorb the clerestory reflection.
          vec2 grid=(ground-vec2(36.,-80.7))*2.87;
          vec2 edge=abs(fract(grid)-.5);
          vec2 grad=max(fwidth(grid),vec2(.002));
          vec2 grout=smoothstep(.487-grad,.487+grad,edge);
          float seam=max(grout.x,grout.y);
          vec2 cell=floor(grid);
          float odd=mod(cell.x+cell.y,2.);
          float height=.83+.17*fract(dot(cell,vec2(.351,.212)));
          vec3 wash=mix(vec3(1.24,1.31,1.16),vec3(.57,.77,.75),odd);
          float aisle=step(1.,abs(ground.x-36.))*step(abs(ground.x-36.),5.97);
          wash=mix(wash,vec3(.39,.63,.57),aisle*.46);
          diffuseColor.rgb=mix(diffuseColor.rgb*wash*height,vec3(.037,.04,.039),seam*.79);
          film=clamp(.56+.48*film-.86*seam,.0,1.);
        }
        vec2 drain=(ground-vec2(6.18,-50.77))*vec2(.48,.66);
        float spill=1.-smoothstep(.45,1.23,length(drain)+2.38*(runoff-.106)+.57*(aggregate-.12));
        film=max(film,.94*spill);
        roughnessFactor=mix(.79,.265,film);
        diffuseColor.rgb*=(1.-.31*film)*(1.-.5*spill);
      #endif
    `).replace('#include <opaque_fragment>',`
      #if defined(USE_MAP)
        // Grazing reflection of the open roof, interrupted by the crane
        // girders. Project onto the roof plane from the actual eye height.
        vec2 slab=vMapUv/.39;
        if(slab.x<18. && slab.y>-22. && slab.y<12. && film>.02){
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          vec3 sight=normalize(vec3(slab.x,.04,slab.y)-cameraPosition);
          vec3 reflected=reflect(sight,normalize(mix(vec3(0.,1.,0.),n,.58)));
          vec2 roof=slab+reflected.xz*(9.05/max(reflected.y,.01));
          vec2 aperture=1.-smoothstep(vec2(3.4,6.1),vec2(7.2,11.5),abs(roof-vec2(-1.,-.7)));
          float lattice=smoothstep(.01,.23,abs(fract(roof.y*.25)-.5));
          float sheen=film*aperture.x*aperture.y*(.25+.75*lattice)*smoothstep(.0,.45,reflected.y);
          outgoingLight+=vec3(.018,.034,.047)*sheen;
        }
        // Project the actual clerestory onto the wet concrete. Only rays
        // that reach the glazing above the north threshold return light.
        if(slab.x<18. && slab.y<-40. && slab.y>-63. && film>.05){
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          vec3 sight=normalize(vec3(slab.x,.046,slab.y)-cameraPosition);
          vec3 r=reflect(sight,normalize(mix(vec3(0.,1.,0.),n,.21)));
          float depth=(slab.y+62.72)/max(.03,-r.z);
          vec2 wall=vec2(slab.x,.046)+r.xy*depth;
          vec2 frame=abs(wall-vec2(-2.69,5.63));
          float light=(1.-smoothstep(7.41,8.4,frame.x))*(1.-smoothstep(.29,.84,frame.y));
          float bars=smoothstep(.01,.15,abs(fract((wall.x+9.56)/.573+.5)-.5));
          outgoingLight+=vec3(.035,.075,.10)*light*film*(.23+.77*bars);
        }
        if(slab.x>18. && slab.y< -63.){
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          vec3 ray=normalize(vec3(slab.x,.038,slab.y)-cameraPosition);
          vec3 bounce=reflect(ray,normalize(mix(vec3(0.,1.,0.),n,.12)));
          vec2 ceiling=slab+bounce.xz*(4.68/max(.028,bounce.y));
          vec2 uv=abs(fract((ceiling-vec2(21.,-66.7))/vec2(10.,6.71)+.5)-.5);
          float tubes=(1.-smoothstep(.075,.198,uv.x))*(1.-smoothstep(.0,.083,uv.y));
          float extent=(1.-smoothstep(15.6,17.,abs(ceiling.x-36.)))*(1.-smoothstep(17.1,18.1,abs(ceiling.y+83.48)));
          outgoingLight+=vec3(.043,.054,.055)*film*tubes*extent*smoothstep(.03,.33,bounce.y);
        }
        if(slab.x>18. && slab.y>-22.){
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          vec3 sight=normalize(vec3(slab.x,.04,slab.y)-cameraPosition);
          vec3 reflected=reflect(sight,normalize(mix(vec3(0.,1.,0.),n,.48)));
          vec2 over=slab+reflected.xz*7.5/max(.02,reflected.y);
          vec2 centre=slab-vec2(36.,0.);
          float reach=-dot(centre,reflected.xz)/max(.01,dot(reflected.xz,reflected.xz));
          float up=reflected.y*max(0.,reach);
          vec2 column=abs(centre+reflected.xz*reach);
          float span=max(.24,3.75-.132*up);
          float silhouette=reach>0.?smoothstep(span*.61,span+.31,max(column.x,column.y)):1.;
          float glow=pow(1.-max(.0,-sight.y),3.);
          float rim=1.-smoothstep(1.2,2.31,length(abs(over-vec2(36.,0.))-vec2(2.63)));
          outgoingLight+=(vec3(.026,.048,.065)+stormFlash*vec3(.098,.15,.23))*(.25+film)*glow*(.2+.8*silhouette);
          outgoingLight+=vec3(.108,.065,.034)*rim*film+vec3(.023,.032,.041)*stormFlash;
        }
        vec2 footprint=(slab+vec2(20.,104.))/vec2(76.,128.);
        outgoingLight*=texture2D(floorContact,footprint).r;
      #endif
      #include <opaque_fragment>
    `);
  };
  const timber = finish(new URL('../assets/receiving/timber.jpg', import.meta.url), .9, .01, .021);
  const tread = finish(new URL('../assets/receiving/tread.jpg', import.meta.url), .49, .42, .027);
  const plaster = finish(new URL('../assets/receiving/plaster.jpg', import.meta.url), .93);
  const tile = finish(new URL('../assets/receiving/tile.jpg', import.meta.url), .37, .05);
  const print = finish(new URL('../assets/receiving/works-plates.jpg', import.meta.url), .76, .05, .0008);
  const poster = finish(new URL('../assets/receiving/suspended-load.jpg', import.meta.url), .96, 0, .0005);
  const firebrick = finish(new URL('../assets/receiving/firebrick.jpg', import.meta.url), .93, .015, .026);
  const brass = finish(new URL('../assets/receiving/brass.jpg', import.meta.url), .45, .32, .005);
  const cast = finish(new URL('../assets/receiving/cast-iron.jpg', import.meta.url), .71, .27);
  const cloth = finish(new URL('../assets/receiving/oilcloth.jpg', import.meta.url), .9, .015, .008);
  cloth.side=THREE.DoubleSide;
  const skyMap = loader.load(new URL('../assets/receiving/night-sky.jpg', import.meta.url).href);
  skyMap.colorSpace=THREE.SRGBColorSpace;
  skyMap.mapping=THREE.EquirectangularReflectionMapping;
  const archive = finish(new URL('../assets/receiving/archives.jpg', import.meta.url), .95, 0, .0006);
  const faceMap=loader.load(new URL('../assets/bunker-materials/faceplates.svg',import.meta.url).href);
  faceMap.colorSpace=THREE.SRGBColorSpace;faceMap.anisotropy=4;
  const faces=new THREE.MeshStandardMaterial({map:faceMap,color:0xc7bfa7,roughness:.92});
  faces.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      diffuseColor.rgb*=.14+.86*smoothstep(.025,.33,sampledDiffuseColor.r);
    `).replace('#include <opaque_fragment>',`
      // Smoked glass rolls off the direct reflection in the lamp hotspot.
      float hot=dot(outgoingLight,vec3(.21,.72,.07));
      outgoingLight/=1.+hot*2.14;
      #include <opaque_fragment>`);
  };
  const paint = (color, roughness, metalness) => new THREE.MeshStandardMaterial({color, roughness, metalness});
  return {storm,faces,enamel, oxide, pavement, timber, tread, plaster, tile, print, poster, archive, firebrick, brass, cast, cloth, skyMap,
    iron: paint(0x536267,.57,.37), worn: paint(0x939995,.38,.48),
    cable: paint(0x55534c,.55,.47), seal: paint(0x222a29,.88,.04),
    dial: paint(0xddd0a6,.74,.025), ochre: paint(0xbf9153,.7,.18),
    // Thin inspection glass carries a subdued sky reflection. A point-light
    // highlight a metre from the camera otherwise hides the instruments.
    pane: inspectionPane(skyMap,plaster.map),
  };
}

export function strut(w, a, b, width, depth, mat) {
  const direction = new THREE.Vector3(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
  const mesh = w._mesh(new THREE.BoxGeometry(width,direction.length(),depth), mat,
    (a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2);
  mesh.quaternion.setFromUnitVectors(vertical, direction.normalize());
  return mesh;
}

export function disc(w, x, y, z, radius, depth, mat, segments = 32) {
  const mesh = w._mesh(new THREE.CylinderGeometry(radius,radius,depth,segments),mat,x,y,z);
  mesh.rotation.x = Math.PI/2;
  return mesh;
}

export function rim(w, x, y, z, radius, thickness, mat, segments = 32) {
  return w._mesh(new THREE.TorusGeometry(radius, thickness, 6, segments), mat, x, y, z);
}

export function plate(w, x, y, z, width, height, region, angle = 0) {
  const archive = { blueprint:[0,0,512,512], anatomy:[512,0,1024,512], schedule:[0,512,512,1024], photograph:[512,512,1024,1024] };
  const regions = {dispatch:[0,0,1024,180], crane:[0,180,1024,360], clinic:[0,360,1024,540],
    diagram:[0,540,640,1024], manifest:[640,540,1024,1024]};
  const [left,top,right,bottom] = archive[region] || regions[region];
  const geometry = new THREE.PlaneGeometry(width,height);
  const uv = geometry.attributes.uv;
  for (let i=0;i<uv.count;i++)
    uv.setXY(i, (left+2+uv.getX(i)*(right-left-4))/1024, 1-(bottom-2-uv.getY(i)*(bottom-top-4))/1024);
  const mesh = w._mesh(geometry,archive[region] ? w.receiving.archive : w.receiving.print,x,y,z);
  mesh.rotation.y = angle;
  mesh.castShadow = false;
  return mesh;
}

export function sheet(w, x, y, z, width, height, mat, angle = 0, repeat = 1) {
  const geometry = new THREE.PlaneGeometry(width,height);
  const uv = geometry.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)*repeat);
  const mesh = w._mesh(geometry,mat,x,y,z); mesh.rotation.y=angle; mesh.castShadow=false;
}

// Cross section of a Z-axis cylinder. The strips follow the actual wheel
// contour for projectiles and leave the space beside the pedestal open.
function drumSurface(w,x,y,z,radius,depth) {
  const steps=12, h=2*radius/steps;
  for(let i=0;i<steps;i++) {
    const dy=(i+.5)*h-radius;
    w._boxSurface(x,y+dy,z,2*Math.sqrt(radius*radius-dy*dy),h,depth);
  }
}

function cableWinch(w) {
  const a=w.receiving, m=w.mat, x=-5.9, y=1.99, z=3.26;
  const baseWidth=4.5, baseDepth=4.45;
  w._coverBox(x,.18,z,baseWidth,.32,baseDepth,m.concrete);
  w._solid(x,z,baseWidth,baseDepth,.34,0,true);
  for (const dx of [-1.64,1.64]) {
    w._coverBox(x+dx,.4,z,.35,.16,4.1,a.oxide);
    for (const dz of [-1.87,1.87]) disc(w,x+dx,.48,z+dz,.085,.08,a.brass,6);
  }
  // The opposing bearing standards have an open triangular bay beneath the axle.
  for (const side of [-1,1]) {
    const pz=z+side*1.5;
    for (const sign of [-1,1]) {
      strut(w,[x+sign*1.47,.46,pz],[x+sign*.23,1.96,pz],.31,.28,a.enamel);
      strut(w,[x+sign*1.47,.46,pz+.15],[x+sign*.23,1.96,pz+.15],.075,.053,a.worn);
    }
    w._coverBox(x,1.84,pz,.77,.32,.42,a.enamel);
    disc(w,x,y,pz,.37,.5,a.iron);
    disc(w,x,y,pz+side*.28,.27,.1,a.oxide);
    disc(w,x,y,pz+side*.35,.146,.09,a.brass,12);
  }
  disc(w,x,y,z,1.02,2.12,a.cable);
  // One continuous helical winding, with actual valleys between turns.
  const helix=[];
  for(let i=0;i<=22*28;i++) {
    const t=i/(22*28), angle=tau*t*22;
    helix.push(new THREE.Vector3(Math.cos(angle)*1.045, Math.sin(angle)*1.045, -1.02+2.04*t));
  }
  w._mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix),22*28,.051,7,false),a.cast,x,y,z);
  drumSurface(w,x,y,z,1.1,2.14);
  for (const side of [-1,1]) {
    const pz=z+side*1.16;
    rim(w,x,y,pz,1.47,.108,a.oxide,40);
    rim(w,x,y,pz+side*.088,1.48,.034,a.worn,40);
    rim(w,x,y,pz,.94,.054,a.oxide);
    disc(w,x,y,pz,.41,.23,a.enamel);
    for (let i=0;i<10;i++) {
      const t=i*tau/10+.12, dx=Math.cos(t), dy=Math.sin(t);
      const root=[x+.31*dx,y+.31*dy,pz], tip=[x+1.45*dx,y+1.45*dy,pz];
      strut(w,root,tip,.14,.17,a.enamel);
      disc(w,x+1.36*dx,y+1.36*dy,pz+side*.102,.051,.047,a.brass,6);
      // Only the metal around the rim and each spoke can intercept a shot.
      for (const radius of [1.16,1.29,1.45])
        w._boxSurface(x+radius*dx,y+radius*dy,pz,.14,.15,.19);
    }
    for(let i=0;i<36;i++){
      const angle=tau*i/36;
      w._boxSurface(x+1.47*Math.cos(angle),y+1.47*Math.sin(angle),pz,.22,.21,.20);
    }
  }
  // Compact drive motor and cooling fins behind the west bearing.
  const mx=x-1.52, my=.81, mz=z-.45;
  disc(w,mx,my,mz,.33,1.36,a.enamel);
  for(let j=0;j<10;j++) disc(w,mx,my,mz-.53+j*.116,.362,.052,a.iron,20);
  disc(w,mx,my,mz+.74,.3,.14,a.oxide);
  w._boxSurface(mx,my,mz,.69,.68,1.5);
  for (const dx of [-.22,.22]) w._box(mx+dx,.45,mz,.14,.14,1.24,a.enamel);
  // Cast reduction casing and a meshed pinion on the front of the drive.
  disc(w,x,y,z+1.28,.85,.20,a.cast);
  disc(w,x,y,z+1.40,.72,.08,a.enamel);
  rim(w,x,y,z+1.45,.62,.044,a.iron);
  for(let i=0;i<32;i++) {
    const t=tau*i/32, dx=Math.cos(t),dy=Math.sin(t);
    strut(w,[x+.81*dx,y+.81*dy,z+1.29],[x+.93*dx,y+.93*dy,z+1.29],.085,.18,a.cast);
    if(i%4===0)disc(w,x+.55*dx,y+.55*dy,z+1.47,.054,.04,a.brass,6);
  }
  const pinX=x-1.04,pinY=y-.42;
  disc(w,pinX,pinY,z+1.28,.25,.24,a.cast);
  for(let i=0;i<12;i++){
    const t=tau*i/12,dx=Math.cos(t),dy=Math.sin(t);
    strut(w,[pinX+.23*dx,pinY+.23*dy,z+1.29],[pinX+.32*dx,pinY+.32*dy,z+1.29],.077,.17,a.cast);
  }
  disc(w,pinX,pinY,z+1.45,.16,.12,a.brass,12);
  drumSurface(w,x,y,z+1.32,.85,.32);
  // The inspection hatch has a dog on each corner and a grease cup by the axle.
  w._coverBox(x,1.06,z+1.50,.86,.72,.45,a.enamel);
  w._coverBox(x,1.07,z+1.75,.71,.56,.069,a.cast);
  for(const dx of [-.29,.29])for(const dy of [-.22,.22])
    disc(w,x+dx,1.07+dy,z+1.805,.047,.04,a.brass,6);
  w._mesh(new THREE.CylinderGeometry(.055,.085,.18,12),a.brass,x+.31,2.31,z+1.52);
}

function overheadCrane(w) {
  const a=w.receiving, m=w.mat;
  // Longitudinal runway girders bear on the original concrete column capitals.
  for (const x of [-10.5,10.5]) {
    w._coverBox(x,6.32,-2.5,.31,.53,20,a.oxide);
    for(const y of [6.02,6.62]) w._coverBox(x,y,-2.5,.66,.085,20,a.iron);
    for(const z of [-12,7]) {
      w._coverBox(x,5.89,z,1.45,.23,1.24,a.iron);
      for (const side of [-1,1]) strut(w,[x,5.08,z+side*.36],[x,5.83,z+side*.91],.26,.22,a.oxide);
    }
  }
  for(const z of [.8,2.35]) {
    w._coverBox(0,6.88,z,21.9,.30,.34,a.oxide);
    w._coverBox(0,5.48,z,21.65,.29,.34,a.oxide);
    w._coverBox(0,5.33,z,21.89,.08,.48,a.worn);
    for(let i=0;i<12;i++){
      const x=-10.62+i*1.77, next=x+1.77;
      strut(w,[x,5.61,z],[next,6.74,z],.125,.15,a.enamel);
      if(i<11) w._box(next,6.17,z,.075,1.2,.14,a.iron);
      w._box(x+.11,5.55,z+.18,.34,.23,.035,a.oxide);
      for(const y of [5.5,5.61])w._box(x+.08,y,z+.21,.044,.044,.035,a.worn);
    }
  }
  for(const x of [-10.5,-7,-3.5,0,3.5,7,10.5]) {
    w._coverBox(x,6.85,1.58,.16,.17,1.65,a.iron);
    strut(w,[x-.8,6.85,.84],[x+.75,6.85,2.3],.08,.08,a.iron);
  }
  w._coverBox(.25,5.71,2.53,4.7,.83,.09,a.oxide);
  plate(w,.25,5.71,2.586,4.57,.77,'crane');
  plate(w,.25,5.74,.58,4.6,.78,'crane',Math.PI);
  craneLoom(w);
  const hx=-4.42;
  w._coverBox(hx,6.45,1.58,2.07,.54,1.83,a.enamel);
  for (const x of [hx-.71,hx+.71]) for(const z of [.86,2.29])disc(w,x,6.65,z,.21,.16,a.iron);
  for(const x of [hx-.29,hx+.29]) {
    w._pipe([x,6.38,1.53],[x,3.98,1.56],.031,a.cable);
    w._pipe([x+.045,6.38,1.59],[x+.045,3.98,1.63],.018,a.worn);
    disc(w,x,4.02,1.6,.185,.22,a.iron);
  }
  w._coverBox(hx,3.93,1.6,.94,.44,.38,a.ochre);
  for(const dx of [-.3,0,.3])
    strut(w,[hx+dx-.10,3.72,1.799],[hx+dx+.10,4.14,1.799],.103,.014,a.seal);
  w._pipe([hx,3.72,1.6],[hx,3.48,1.6],.092,a.worn);
  const path=new THREE.CatmullRomCurve3([[0,.17],[-.02,.02],[-.17,-.15],[-.12,-.34],[.06,-.4],[.21,-.26],[.23,-.12]]
    .map(([x,y])=>new THREE.Vector3(x,y,0)));
  w._mesh(new THREE.TubeGeometry(path,22,.084,7,false),a.iron,hx,3.42,1.60);
  // Broken clerestory: surviving north lights, flanking roof ribs and bent rebar.
  for(const z of [-10,-6,-2,2,6]) {
    for (const side of [-1,1]) {
      const x=side*6.2;
      strut(w,[x,8.76,z],[side*3.7,10.02,z],.13,.16,a.iron);
      w._box(side*3.7,9.88,z,.14,.42,.17,a.oxide);
      for(let i=0;i<3;i++)
        w._pipe([side*(6.9+i*.35),8.73,z+.52],[side*(5.82+i*.33),8.43+i*.11,z+.63+i*.19],.025,m.rust);
    }
  }
  for(const x of [-3.7,3.7])w._box(x,10.02,-2,.12,.14,16.3,a.iron);
}

export function dialFace(radius,slot){
  const shape=new THREE.CircleGeometry(radius,32);
  const uv=shape.attributes.uv;
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,((slot%4)+.5+(uv.getX(i)-.5)*.985)/4,
      (1.5-Math.floor(slot/4)+(uv.getY(i)-.5)*.985)/2);
  }
  return shape;
}

export function clockwork(w, x, y, z, r, isClock, reading = -.71, slot=3) {
  const a=w.receiving;
  disc(w,x,y,z,r,r*.30,a.seal,32);
  rim(w,x,y,z+r*.18,r*.94,r*.059,a.brass,32);
  const face=z+r*.184;
  w._mesh(dialFace(r*.924,isClock?0:slot),a.faces,x,y,face);
  function hand(t,length,width,mat,layer){
    const dx=Math.sin(t),dy=Math.cos(t);
    strut(w,[x-.14*r*dx,y-.14*r*dy,face+layer*r],[x+length*r*dx,y+length*r*dy,face+layer*r],width*r,.026*r,mat);
  }
  hand(isClock?1.19:reading,isClock?.54:.77,isClock?.088:.051,a.seal,.034);
  if(isClock)hand(3.55,.79,.053,a.seal,.075);
  disc(w,x,y,face+r*.11,r*.082,r*.05,a.brass,12);
}

function switchboard(w,x,y,z) {
  const a=w.receiving,m=w.mat;
  w._box(x,y,z,1.1,1.55,.33,a.enamel);
  for(const dx of [-.48,.48]) w._box(x+dx,y,z+.18,.04,1.46,.034,a.worn);
  for(const dx of [-.25,.24])clockwork(w,x+dx,y+.40,z+.20,.206,false);
  for(let j=0;j<3;j++) for(let i=0;i<5;i++){
    const px=x-.39+i*.19,py=y+.007-j*.19;
    disc(w,px,py,z+.18,.063,.093,a.brass,10);
    disc(w,px,py,z+.236,.034,.023,a.seal,8);
  }
  for(const dx of [-.31,.12,.35]){
    w._box(x+dx,y-.57,z+.18,.12,.19,.07,a.dial);
    w._pipe([x+dx,y-.59,z+.22],[x+dx+.03,y-.52,z+.29],.024,m.darkSteel);
  }
  const cord=new THREE.CatmullRomCurve3([[x-.39,y,z+.25],[x-.41,y-.25,z+.39],[x-.21,y-.47,z+.4],[x-.04,y-.19,z+.25]]
    .map(p=>new THREE.Vector3(...p)));
  w._mesh(new THREE.TubeGeometry(cord,18,.027,6,false),m.copper,0,0,0);
}

function receivingBooth(w) {
  const a=w.receiving,m=w.mat,x=7.64,z=3.26,width=4.64,depth=3.20;
  const left=x-width/2,right=x+width/2,front=z+depth/2,back=z-depth/2;
  w._coverBox(x,.185,z,width+.30,.30,depth+.32,m.concrete,1.14);
  w._solid(x,z,width+.30,depth+.32,3.05,0,true);
  w._coverBox(x,.39,z,width+.10,.13,depth+.10,a.tread);
  for(const pz of [front,back]) {
    w._coverBox(x,.95,pz,width,1.05,.15,a.enamel);
    w._coverBox(x,1.49,pz,width+.18,.11,.27,a.iron);
    w._coverBox(x,2.99,pz,width,.17,.16,a.enamel);
    for(let i=0;i<6;i++){
      const px=left+i*width/5;
      w._coverBox(px,2.23,pz,.079,1.43,.12,a.enamel);
      w._box(px,.93,pz+.083,.047,1.0,.035,a.worn);
      for(const yy of [.51,1.35]) disc(w,px,yy,pz+.112,.032,.022,a.brass,8);
    }
    w._box(x,2.62,pz,width,.046,.13,a.enamel);
    w._boxSurface(x,2.23,pz,width,1.43,.045);
    sheet(w,x,2.20,pz,width,1.45,a.pane);
  }
  for(const px of [left,right]) {
    w._coverBox(px,.95,z,.14,1.08,depth,a.enamel);
    w._coverBox(px,1.49,z,.24,.11,depth+.11,a.iron);
    w._coverBox(px,3,z,.17,.18,depth,a.enamel);
    for(const dz of [-depth/2,0,depth/2])w._coverBox(px,1.77,z+dz,.13,2.78,.13,a.enamel);
    sheet(w,px,2.19,z,depth,1.47,a.pane,Math.PI/2);
    w._boxSurface(px,2.19,z,.04,1.46,depth);
  }
  curtain(w,left+.15,2.89,2.39,1.19,1.39,Math.PI/2,a.cloth,1.65);
  // Right side of shed is a closed personnel door with a real latch and straps.
  w._coverBox(right+.07,1.42,z-.72,.12,2.17,1.14,a.enamel);
  for(const y of [.54,1.98])w._box(right+.15,y,z-.75,.06,.09,.90,a.iron);
  w._box(right+.17,1.43,z-.32,.13,.09,.21,a.brass);
  for(const pz of [back-.14,front+.14]) w._coverBox(x,3.14,pz,width+.48,.27,.16,a.oxide);
  w._coverBox(x,3.32,z,width+.65,.11,depth+.65,a.iron);
  for(let i=0;i<20;i++)w._box(left-.23+i*.269,3.39,z,.062,.085,depth+.62,a.enamel);
  plate(w,x,3.11,front+.236,3.25,.53,'dispatch');
  plate(w,x,3.11,back-.234,2.97,.47,'dispatch',Math.PI);
  // Clock is mounted to the right corner, with a two-piece metal hanger.
  w._box(right-.25,3.62,front+.13,.12,.66,.14,a.iron);
  disc(w,right-.25,3.95,front+.14,.465,.27,a.enamel);
  clockwork(w,right-.25,3.95,front+.34,.43,true);

  // The left window bay was boarded up after the stoppage; poster and tacks
  // sit on those boards, just proud of the window frame.
  const px=left+width/10;
  for(let i=0;i<5;i++)w._coverBox(px-.37+i*.187,2.23,front+.12,.179,1.45,.09,a.timber,.85+i*.05);
  sheet(w,px,2.25,front+.172,.84,1.25,a.poster);
  for(const dx of [-.38,.38])for(const dy of [-.57,.57])disc(w,px+dx,2.25+dy,front+.18,.014,.014,a.iron,8);
  // Timetable and track diagram, then the physical sorting rack and instrument panel.
  w._box(x-.05,2.04,back+.14,2.10,1.47,.10,a.timber);
  plate(w,x-.05,2.04,back+.198,2.01,1.38,'diagram');
  switchboard(w,x+1.61,2.03,back+.21);
  const rackX=left+.62;
  w._box(rackX,1.98,back+.08,1.08,1.35,.12,a.timber);
  for(let i=0;i<4;i++)w._box(rackX-.51+.34*i,1.98,back+.32,.041,1.36,.44,a.timber);
  for(let i=0;i<5;i++) w._box(rackX,1.32+.33*i,back+.32,1.06,.044,.45,a.timber);
  for(let i=0;i<12;i++){
    const cx=rackX-.34+(i%3)*.34,cy=1.38+Math.floor(i/3)*.33;
    for(let j=0;j<1+(i*7)%4;j++)w._box(cx,cy+j*.026,back+.37,.23+(i%3)*.018,.023,.25+(j%2)*.07,a.dial,.81+j*.036,.023*(j-2));
  }
  // Counter, manifest, steel task lamp, chair, and the instrument cable underneath.
  w._box(x+.22,1.46,z+.69,3.28,.14,.90,a.timber);
  for(const dx of [-1.32,1.66])for(const dz of [.34,1.05])w._box(x+dx,.96,z+dz,.084,.92,.084,a.iron);
  w._box(x-.25,1.56,z+.71,.56,.043,.40,a.dial,.9,.17);
  w._box(x+.19,1.57,z+.68,.38,.036,.51,a.timber,1,-.12);
  const lampX=x+1.10;
  w._box(lampX,1.57,z+.77,.36,.08,.25,a.enamel);
  w._pipe([lampX,1.59,z+.77],[lampX+.12,2.11,z+.6],.043,a.brass);
  w._pipe([lampX+.12,2.11,z+.6],[lampX-.19,2.23,z+.83],.035,a.brass);
  w._mesh(new THREE.CylinderGeometry(.11,.245,.15,18),a.enamel,lampX-.19,2.19,z+.83);
  w._mesh(new THREE.CylinderGeometry(.20,.17,.033,18),m.lamp,lampX-.19,2.103,z+.83);
  w._box(x,.9,z-.32,.58,.13,.59,a.timber);
  for(const dx of [-.23,.23]) for(const dz of [-.22,.22])w._box(x+dx,.63,z-.32+dz,.051,.48,.051,a.iron);
  for(const dx of [-.24,.24])w._box(x+dx,1.24,z-.59,.06,.71,.06,a.iron);
  w._box(x,1.49,z-.59,.57,.24,.07,a.timber);
  // Conduit and the cabinet on the north face give the return route a different silhouette.
  w._coverBox(x+1.42,1.52,back-.095,.82,.94,.23,a.enamel);
  for(let i=0;i<5;i++)w._box(x+1.42,1.59+i*.072,back-.23,.54,.028,.038,a.iron);
  w._pipe([x+1.42,1.03,back-.18],[x+1.42,.43,back-.18],.048,a.iron);
  plate(w,x-.72,.98,back-.083,.54,.73,'manifest',Math.PI);
}

// Reuse the original medicine chest and cross. Keep the pulls shallow
// so the treatment aisle and sill stay clear.
function medicineChest(w){
  const a=w.receiving;
  w._box(0,.143,20.638,1.4,.259,.433,a.cast,.78);
  w._box(0,.247,20.623,1.53,.079,.507,a.iron);
  w._box(0,2.193,20.62,1.54,.048,.545,a.enamel,1.11);
  w._box(0,1.204,20.386,1.466,1.858,.018,a.seal);
  w._box(0,1.475,20.37,1.342,1.241,.024,a.enamel,1.16);
  w._box(0,1.35,20.356,.808,.787,.014,a.iron,.74);
  w._box(0,1.35,20.348,.763,.739,.012,a.plaster,1.37);
  for(const side of [-1,1]){
    w._box(side*.704,1.196,20.366,.067,1.87,.042,a.enamel);
    for(const y of [.427,.685]){
      w._box(side*.333,y,20.366,.649,.238,.032,a.enamel,side*y<-.5?.79:.97);
      w._box(side*.333,y,20.346,.245,.081,.016,a.cast,.61);
      w._box(side*.333,y+.021,20.332,.21,.023,.023,a.worn);
    }
    for(let j=0;j<4;j++){
      const y=1.834+j*.056;
      w._box(side*.299,y,20.353,.46,.027,.015,a.seal);
      w._box(side*.299,y+.015,20.342,.475,.022,.024,a.worn,.69);
    }
    for(const y of [.938,1.771]){
      w._box(side*.661,y,20.34,.076,.145,.024,a.oxide);
      w._box(side*.678,y,20.324,.031,.15,.024,a.iron);
    }
  }
  for(const y of [1.238,1.476])w._box(-.525,y,20.339,.086,.06,.042,a.cast);
  w._box(-.525,1.357,20.314,.036,.266,.035,a.brass);
}

function infirmary(w) {
  const a=w.receiving,m=w.mat;
  medicineChest(w);
  // Recessed enamel panels and tiled lining pick out the treatment bay against
  // the brick shell. The open approach to the medic remains on the rail axis.
  for(const [x,width] of [[-1.7,5.7],[4.66,6.82],[9.65,3]]) {
    sheet(w,x,2.28,21.644,width,4.45,a.tile,Math.PI,width/3.5);
    w._coverBox(x,4.55,21.63,width+.04,.16,.27,a.enamel);
    w._box(x,.25,21.57,width,.25,.15,a.iron);
  }
  for(const x of [-4.66,1.20,8.12,11.25])
    w._coverBox(x,2.37,21.54,.20,4.68,.29,a.enamel);
  w._coverBox(1.85,3.76,21.48,4.22,.79,.17,a.enamel);
  plate(w,1.85,3.76,21.381,4.10,.71,'clinic',Math.PI);
  plate(w,4.84,2.2,21.61,.99,1.21,'anatomy',Math.PI);
  plate(w,-2.2,2.29,21.61,.72,.88,'schedule',Math.PI);
  // The freight lift is shuttered. Each louvre returns around the jamb.
  const cx=-7.83;
  w._coverBox(cx,2.38,21.54,5.8,4.6,.32,a.seal);
  for(let i=0;i<22;i++){
    const y=.22+i*.194;
    w._box(cx,y,21.31,5.24,.174,.115,a.enamel,.71+(i%7)*.04);
    w._box(cx,y-.073,21.23,5.22,.026,.028,a.iron);
  }
  for(const dx of [-2.77,2.77]) {
    w._coverBox(cx+dx,2.52,21.21,.28,4.96,.45,a.oxide);
    for(let i=0;i<8;i++)w._box(cx+dx,.45+i*.55,20.97,.072,.072,.04,a.worn);
  }
  w._coverBox(cx,4.91,21.29,5.83,.4,.53,a.enamel);
  w._sign('LASTENAUFZUG','GESPERRT',cx,3.44,21.17,2.2,.65,Math.PI,{ style: 'warning', mount: { standoff: .085 } });
  for (const x of [5.9,6.36]) {
    // Convex shoulders, neck, tap, valve wheel, collar and steel rack.
    w._mesh(new THREE.CylinderGeometry(.18,.18,.98,16),a.enamel,x,.69,21.09);
    w._mesh(new THREE.SphereGeometry(.18,16,10),a.enamel,x,1.17,21.09);
    w._box(x,1.38,21.09,.13,.14,.13,a.brass);
    w._pipe([x,1.45,21.09],[x,1.55,21.09],.033,a.iron);
    const tap=rim(w,x,1.56,21.09,.091,.019,a.oxide,12);tap.rotation.x=Math.PI/2;
    w._cylinderSurface(x,21.09,.19,.18,1.35);
  }
  w._coverBox(6.13,.145,21.1,.96,.18,.6,a.tread);
  w._solid(6.13,21.1,.96,.6,1.52,0,true);
  for(const y of [.58,1.03])w._box(6.13,y,20.895,.86,.054,.048,a.iron);
  for(const x of [5.71,6.56])w._box(x,.68,20.92,.045,1.08,.05,a.iron);
  for(const y of [2.19,2.87]) {
    // Stored canvas litters on two wall hooks.
    for (const offset of [-.17,.17])w._pipe([7.54,y+offset,21.26],[10.15,y+offset,21.26],.048,a.timber);
    w._box(8.83,y,21.25,2.03,.34,.085,a.cloth);
    for(const x of [8.09,9.54])w._box(x,y,21.19,.075,.38,.075,a.timber);
  }
}

function wallBays(w) {
  const a=w.receiving;
  // Patches stop at the existing firing windows and station boards.
  for(const side of [-1,1]) {
    const north=side<0?[[-20.6,-11]]:[[-20.6,-17.25],[-13.95,-11]];
    for(const [start,end] of [...north,[-5.7,4.48],[9.55,20.72]]) {
      const len=end-start;
      sheet(w,side*17.641,2.25,(start+end)/2,len,4.4,a.plaster,-side*Math.PI/2,len/4.1);
      w._box(side*17.596,4.49,(start+end)/2,.15,.10,len,a.iron);
    }
  }
  sheet(w,-14.41,2.63,-21.665,3.42,5.17,a.plaster,0,1);
  sheet(w,14.1,2.76,-21.665,6.93,5.44,a.plaster,0,1.5);
  w._box(-10.5,2.25,7.558,1.04,1.27,.09,a.timber);
  plate(w,-10.5,2.25,7.615,.94,1.16,'blueprint');
  w._box(10.5,2.34,7.56,.95,1.18,.09,a.timber);
  plate(w,10.5,2.34,7.616,.84,1.05,'schedule');
  w._box(8.62,2.37,1.59,.76,.70,.08,a.timber);
  plate(w,8.62,2.37,1.544,.68,.61,'photograph',Math.PI);
}

// Each enamel shade lights its own work area: the winch, the booth counter,
// the infirmary doors and the transmitter-hall gate. The floor between stays dark.
const lamps = [
  {x:-5.55,y:4.33,z:6.93,color:0xf4be86,power:27,reach:6.6,target:[-6,1.5,3.45]},
  {x:7.52,y:3.88,z:6.24,color:0xffd19d,power:9,reach:4.2,target:[7.45,2.08,4.65]},
  {x:1.85,y:4.74,z:19.77,color:0xffcc90,power:15,reach:5.4,target:[2.14,1.8,21.25]},
  {x:.35,y:6.18,z:-18.93,color:0xbdcfdb,power:22,reach:6.4,target:[.15,3.55,-21.7]},
];
function fixture(w, f) {
  const a=w.receiving, m=w.mat;
  const {x,y,z}=f;
  // Fixtures outside the booth are bracketed to the crossbeam or wall.
  const anchor=f===lamps[0]?[-5.55,8.14,7]:f===lamps[1]?[7.52,3.35,4.95]:
    f===lamps[2]?[1.85,5.17,21.61]:[.35,6.62,-20.88];
  w._pipe(anchor,[x,y+.25,z],.05,a.iron);
  w._box(...anchor,.25,.19,.24,a.enamel);
  w._mesh(new THREE.CylinderGeometry(.12,.29,.19,20),a.enamel,x,y+.18,z);
  rim(w,x,y+.085,z,.278,.02,a.worn,18).rotation.x=Math.PI/2;
  w._mesh(new THREE.SphereGeometry(.125,12,8),m.lamp,x,y+.057,z);
  for(const dx of [-.112,.112])w._pipe([x+dx,y+.10,z],[x+dx*.62,y-.11,z],.012,a.iron);
  w._box(x,y-.11,z,.18,.025,.066,a.iron);
}

function baggageCart(w) {
  const a=w.receiving,x=-7.15,z=14.80;
  w._solid(x,z,1.70,2.86,1.67,0,true);
  w._coverBox(x,.50,z,1.70,.13,2.86,a.iron);
  for (let i=0;i<7;i++)w._coverBox(x-.72+.24*i,.602,z,.23,.07,2.72,a.timber,.85+i*.035);
  // Wheels, axles and the swivel drawbar are separate solids.
  for (const dz of [-.94,.94]) {
    w._pipe([x-.83,.25,z+dz],[x+.83,.25,z+dz],.07,a.cast);
    for (const side of [-1,1]) {
      const px=x+side*.78;
      w._pipe([px-.07,.25,z+dz],[px+.07,.25,z+dz],.22,a.seal);
      w._pipe([px,.25,z+dz],[px+side*.092,.25,z+dz],.141,a.iron);
      w._pipe([px,.25,z+dz],[px+side*.105,.25,z+dz],.054,a.brass);
    }
  }
  for (const dx of [-.54,.54]) strut(w,[x+dx,.47,z+1.31],[x+dx*.63,1.32,z+1.47],.043,.052,a.iron);
  w._pipe([x-.35,1.32,z+1.47],[x+.35,1.32,z+1.47],.052,a.timber);
  w._coverBox(x,.86,z-.15,1.31,.45,2.2,a.timber);
  w._coverBox(x-.08,1.29,z-.39,1.10,.42,1.53,a.enamel);
  // A tarpaulin drawn tight over the top load and sagging over its four sides.
  // The same cross sections drive both the sewn hem and its two tie-downs.
  const segments=48, rings=13, positions=[],indices=[],uvs=[];
  function clothPoint(t,v) {
    const cos=Math.cos(t),sin=Math.sin(t);
    const sx=Math.sign(cos)*Math.pow(Math.abs(cos),.36);
    const sz=Math.sign(sin)*Math.pow(Math.abs(sin),.36);
    const edge=Math.max(0,(v-.77)/.23);
    const folds=Math.sin(13*t+.7)*.031 + Math.sin(21*t)*.018;
    return [x-.055+sx*v*(.68+edge*(.075+folds)),1.56+.087*(1-v*v)
      -edge*(.67+.09*Math.sin(3*t)+.07*Math.sin(7*t))+.032*v*Math.sin(4*t+v*5),
      z-.28+sz*v*(1.02+edge*(.19+folds))];
  }
  for(let j=0;j<=rings;j++)for(let i=0;i<=segments;i++) {
    const t=tau*i/segments,v=.001+.999*j/rings;
    const point=clothPoint(t,v);positions.push(...point);
    uvs.push((point[0]-x)*.9+(j/rings)*.05,(point[2]-z)*.82+(1.6-point[1])*.28);
    if(i<segments && j<rings) {
      const k=j*(segments+1)+i;
      indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);
    }
  }
  const cloth=new THREE.BufferGeometry();cloth.setIndex(indices);
  cloth.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  cloth.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));cloth.computeVertexNormals();
  w._mesh(cloth,a.cloth,0,0,0);
  for(const dz of [-.71,.35]) {
    const path=[[x-.76,.53,z+dz],[x-.81,.98,z+dz],[x-.69,1.5,z+dz],
      [x-.51,1.57,z+dz],[x+.47,1.60,z+dz],[x+.62,1.51,z+dz],[x+.74,1.02,z+dz],[x+.76,.53,z+dz]];
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)));
    w._mesh(new THREE.TubeGeometry(curve,28,.024,5,false),a.timber,0,0,0);
    w._box(x+.756,.85,z+dz,.046,.105,.075,a.brass);
  }
}

function apronPaint(w) {
  const vertices=[],colors=[],base=new THREE.Color(0xb4a36d);
  let state=91;
  const random=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
  function line(x,z,dx,dz,length) {
    for(let along=0;along<length;) {
      const run=Math.min(.12+random()*.65,length-along);
      const x0=x+along*dx,z0=z+along*dz,x1=x0+run*dx,z1=z0+run*dz;
      const width=.043+random()*.022,q=[x0+dz*width,.046,z0-dx*width],
        r=[x1+dz*width,.046,z1-dx*width],s=[x1-dz*width,.046,z1+dx*width],t=[x0-dz*width,.046,z0+dx*width];
      vertices.push(...q,...r,...s,...q,...s,...t);
      const tint=.26+random()*.39;
      for(let i=0;i<6;i++)colors.push(base.r*tint,base.g*tint,base.b*tint);
      along+=run+.015+random()*.14;
    }
  }
  for(const [x,z,wide,deep] of [[-8.48,.63,5.16,5.24],[4.83,1.17,5.57,4.31]]){
    for(const dx of [0,wide])line(x+dx,z,0,1,deep);
    for(const dz of [0,deep])line(x,z+dz,1,0,wide);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const paint=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85,
    side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
  const mesh=w._mesh(geometry,paint,0,0,0);mesh.castShadow=false;
}

function northGantry(w) {
  const a=w.receiving,m=w.mat, z=-20.58;
  w._coverBox(.25,6.37,z,18.2,.17,1.41,a.tread);
  for(const dx of [-8.62,-3.8,3.35,5.94,9.05]){
    strut(w,[dx,5.19,-21.69],[dx,6.25,z+.62],.13,.14,a.enamel);
    w._box(dx,5.91,-21.58,.21,1.46,.16,a.iron);
  }
  for(const y of [6.52,6.99,7.43])w._box(.25,y,z+.64,18.2,y===6.52?.18:.054,.07,a.iron);
  for(let i=0;i<13;i++)w._box(-8.78+i*1.5,6.94,z+.64,.07,1.03,.08,a.enamel);
  // These narrow, deep-set panes catch exterior light behind the maintenance walk.
  for(const x of [-6.3,.1,6.5]) {
    w._box(x,7.64,-21.62,4.18,1.46,.17,a.cast);
    for(let i=0;i<6;i++){
      const px=x-1.66+i*.66;
      w._box(px,7.65,-21.493,.56,1.10,.10,m.coldGlass,.075+(i*7%5)*.021);
      w._box(px,7.57,-21.43,.59,.055,.045,a.iron);
      if(i===1 || i===4)strut(w,[px-.28,7.15,-21.42],[px+.27,7.85,-21.42],.039,.035,a.seal);
    }
  }
  const lx=9.78;
  for(const x of [lx-.26,lx+.26])w._pipe([x,.45,-21.02],[x,7.41,-21.02],.045,a.iron);
  for(let i=0;i<20;i++)w._pipe([lx-.26,.62+i*.34,-21.02],[lx+.26,.62+i*.34,-21.02],.028,a.worn);
  for(const x of [-3.42,3.42]) {
    w._coverBox(x,2.26,-21.52,.23,4.38,.36,a.oxide);
    for(let i=0;i<5;i++)w._box(x,.50+i*.7,-21.328,.20,.19,.031,a.ochre,.71);
  }
}

function kilnFront(w) {
  const a=w.receiving, m=w.mat;
  // The voussoirs are separate tapered solids rather than a painted arch.
  const cx=7,cy=1.49,cz=-15.025;
  for(let i=0;i<17;i++) {
    const low=i*Math.PI/17+.008, high=(i+1)*Math.PI/17-.008;
    const outline=new THREE.Shape();
    [[2.08,.72,low],[2.08,.72,high],[2.48,1.08,high],[2.48,1.08,low]].forEach(([rx,ry,t],k)=>{
      outline[k?'lineTo':'moveTo'](rx*Math.cos(t),ry*Math.sin(t));
    });
    outline.closePath();
    w._mesh(new THREE.ExtrudeGeometry(outline,{depth:.16,bevelEnabled:false}),a.firebrick,cx,cy,cz);
  }
  for(const x of [4.72,9.28])for(let row=0;row<3;row++)
    w._coverBox(x,.76+row*.294,-14.96,.40,.27,.24,a.firebrick,.66+row*.13);
  for(let i=0;i<14;i++) {
    const x=5.04+i*.30, dy=Math.sqrt(Math.max(0,1-((x-cx)/2.08)**2))*.72;
    w._coverBox(x,(.71+cy+dy)/2,-15.08,.072,cy+dy-.71,.095,a.cast);
  }
  for(const y of [.70,1.18])w._coverBox(7,y,-15.01,4.28,.072,.09,a.cast);
  for(const x of [4.55,9.44]){
    w._coverBox(x,3.97,-15.38,.24,2.58,.2,a.cast);
    for(const y of [3.01,3.62,4.35,4.93])disc(w,x,y,-15.26,.06,.07,a.brass,6);
  }
  for(const x of [5.32,8.68]) {
    w._pipe([x,5.15,-15.66],[x,5.97,-15.66],.18,a.cast);
    w._pipe([x,5.97,-15.66],[x,5.97,-16.96],.18,a.cast);
    for(const y of [5.4,5.83])w._mesh(new THREE.CylinderGeometry(.228,.228,.075,14),a.oxide,x,y,-15.66);
  }
  const offcut=new THREE.CatmullRomCurve3([[4.1,.52,-14.46],[3.85,.52,-14.36],[3.39,.80,-14.62],[3.3,1.16,-14.75]]
    .map(p=>new THREE.Vector3(...p)));
  w._mesh(new THREE.TubeGeometry(offcut,14,.04,7,false),m.darkSteel,0,0,0);
}

function roofRuin(w) {
  const a=w.receiving;
  // Exterior aerial, seen above the crane through the roof breach.
  const cx=1.37,cz=-28.8;
  function foot(i,h){
    const r=1.14-(h-9)*.058,t=i*tau/3+.36;
    return [cx+Math.cos(t)*r,h,cz+Math.sin(t)*r];
  }
  for(let i=0;i<3;i++) {
    strut(w,foot(i,9),foot(i,23.1),.12,.13,a.iron);
    for(let y=9;y<22;y+=2){
      strut(w,foot(i,y),foot((i+1)%3,y+2),.069,.07,a.iron);
      strut(w,foot(i,y),foot((i+1)%3,y),.065,.07,a.iron);
    }
  }
  w._pipe([cx,22.9,cz],[cx,25.7,cz],.061,a.iron);
  for(const h of [22.5,24.1])w._box(cx,h,cz,2.35,.046,.052,a.iron);
  w._box(cx,25.74,cz,.14,.19,.14,w.mat.orange,.34);
  // A few surviving panes and jagged pieces on alternating ribs.
  const glass=new THREE.MeshStandardMaterial({color:0x637b7c,roughness:.62,metalness:.24,side:THREE.DoubleSide});
  for(const [side,z,end,reach] of [[-1,-10,-6,1],[-1,-6,-2,.76],[-1,2,6,.32],[1,-6,-2,.48],[1,2,6,.86]]){
    const pt=(f,pz)=>[side*(6.2-2.48*f),8.78+1.23*f,pz];
    const points=[pt(0,z+.05),pt(reach,z+.05),pt(reach*.86,z+.64),pt(reach*.95,z+1.3),
      pt(reach*.39,z+2.45),pt(reach*.48,end-.04),pt(0,end-.04)];
    const vertices=[];
    for(let i=1;i<points.length-1;i++)vertices.push(...points[0],...points[i],...points[i+1]);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
    w._mesh(geometry,glass,0,0,0);
    strut(w,pt(.45,z),pt(.45,end),.045,.055,a.iron);
  }
}

export function buildReceivingHall(w) {
  baggageCart(w);
  apronPaint(w);
  cableWinch(w);
  overheadCrane(w);
  receivingBooth(w);
  infirmary(w);
  northGantry(w);
  kilnFront(w);
  roofRuin(w);
  wallBays(w);
  for(const f of lamps) fixture(w,f);
}

export function lightReceivingHall(w) {
  const dome=new THREE.Mesh(new THREE.SphereGeometry(118,48,18,0,tau,0,Math.PI*.54),
    // Overcast night: the cloud forms read through the broken roof without
    // lighting the opening like a window.
    new THREE.MeshBasicMaterial({map:w.receiving.skyMap,color:0x34404d,side:THREE.BackSide,fog:false,depthWrite:false}));
  dome.name='Clouds above Kaltvar';dome.rotation.y=-1.87;dome.renderOrder=100;w.scene.add(dome);
  const southernSpots=[];
  for(const f of lamps) {
    const light=new THREE.SpotLight(f.color,f.power,f.reach,.74,.74,2);
    light.position.set(f.x,f.y-.115,f.z); light.target.position.set(...f.target);
    w.scene.add(light,light.target);
    if(f.z>0) southernSpots.push(light);
    else w.fixedSpots.push(light);
  }
  const booth=new THREE.PointLight(0xffc78a,4,4.2,2);
  booth.position.set(7.66,2.67,3.69);w.scene.add(booth);
  // Faint return from the moonlit apron reaches the southern sleeper ends and
  // the porter's coat, outside the hard shadow of the crane girder.
  const bounce=new THREE.PointLight(0xadc0ce,3,7,2);
  bounce.position.set(-1.9,3.65,9.25);w.scene.add(bounce);
  // A narrow pool of moonlight falls across the rails below the broken roof.
  const sky=new THREE.SpotLight(0xaacada,72,17,.5,.79,2);
  sky.position.set(-3.2,11.4,8.4);sky.target.position.set(-.8,1.85,1.2);
  sky.castShadow=true;sky.shadow.mapSize.set(1024,1024);
  sky.shadow.camera.near=.65;sky.shadow.bias=-.00042;sky.shadow.normalBias=.025;
  sky.shadow.autoUpdate=false;sky.shadow.needsUpdate=true;sky.layers.enable(2);
  w.scene.add(sky,sky.target);w.receivingSkylight=sky;
  return {spots:southernSpots,bounce};
}
