// Hosted software-rendering comparison. Same tab and driver, fresh JS and
// WebGL state for each revision. No game UI, frame limiter or screenshots.
async function sample(baked){
  const [THREE,{RenderEngine},{BunkerWorld},{Simulation},{ActorSystem}]=await Promise.all([
    import('./vendor/three.module.js'),import('./src/renderer.js'),import('./src/world.js'),
    import('./src/simulation.js'),import('./src/actors.js'),
  ]);
  let seed=77;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const engine=new RenderEngine(document.querySelector('canvas'),{quality:'high',brightness:1.1});
  const {renderer,scene,camera}=engine,gl=renderer.getContext(),pixel=new Uint8Array(4);
  renderer.info.autoReset=false;
  const ready=new Promise(resolve=>{THREE.DefaultLoadingManager.onLoad=resolve;});
  const world=new BunkerWorld(scene,{quality:'high'});
  const sim=new Simulation({world:world.collision,random});
  const actors=new ActorSystem(scene,{quality:'high',simulation:sim,lamp:world.air.lamp});
  const lamp=new THREE.SpotLight(0xdce8db),target=new THREE.Object3D();
  camera.add(lamp,target);lamp.position.set(.09,-.06,.05);target.position.set(0,-.75,-25);lamp.target=target;
  world.illuminate(lamp,true,false);
  await ready;
  THREE.DefaultLoadingManager.onLoad=undefined;
  if(!!world.fixedField?.enabled.value!==baked)throw Error('Unexpected lighting path');
  await world.withQualityShaders('high',()=>engine.compileQuality('high'));
  sim.start();sim._nextWave();
  for(let i=0;i<195;i++)sim.update(.04);
  const scenes=[];
  for(const [name,x,z,tx,tz,stage] of [['Freight',1,12,0,-10,0],['Ward',20.42,-86.4,26.5,-79.5,4]]){
    if(stage){actors.reset();sim.route.stage=stage;sim._syncDoors();sim.power=true;}
    camera.position.set(x,sim.player.y,z);
    const times=[],counts=[];
    for(let i=-2;i<5;i++){
      const dt=1/60,time=8+i*dt;
      renderer.info.reset();
      const start=performance.now();
      if(!stage)sim.update(dt);
      const enemies=stage?[]:sim.enemies;
      camera.lookAt(tx+i*.045,1.45,tz);
      actors.update(dt,{player:sim.player,enemies,time},camera);
      world.syncBarricades(sim.barricades);world.syncStations(sim.stationStates());
      world.update(dt,time,sim.power,false,z,sim.vault,x,sim.route);
      world.prepareView(camera,actors);
      if(world.hasPendingStaticShadows()){
        if(i>=0)throw Error('Shadow preparation inside sample');
        engine.bakeStaticShadows();
      }
      engine.render(time,0);
      // Wait for the composited frame, including the GPU work. Submission
      // time alone would leave nearly all fragment shading unmeasured.
      gl.readPixels(320,180,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const ms=performance.now()-start;
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR||!renderer.info.render.calls)throw Error('Invalid frame');
      if(i>=0){times.push(Math.round(ms*10)/10);counts.push([enemies.length,renderer.info.render.calls,renderer.info.render.triangles]);}
    }
    scenes.push({name,times,counts,median:[...times].sort((a,b)=>a-b)[2]});
  }
  const dimensions=[gl.drawingBufferWidth,gl.drawingBufferHeight];
  renderer.dispose();renderer.forceContextLoss();
  return {dimensions,scenes};
}

export async function compareFrames(page){
  await page.setViewportSize({width:640,height:360});
  await page.route('**/frames.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}));
  const measurements=[];
  for(const path of ['previous/','']){
    await page.goto('http://127.0.0.1:8796/'+path+'frames.html');
    const data=await page.evaluate(sample,!path);
    console.log(path?'Previous':'Baked',JSON.stringify(data));
    measurements.push(data);
    await page.goto('about:blank');
  }
  const [a,b]=measurements;
  if(String(a.dimensions)!==String(b.dimensions))throw Error('Resolution mismatch');
  for(const [i,old] of a.scenes.entries()){
    const now=b.scenes[i];
    if(old.counts.some(([n],j)=>now.counts[j][0]!==n))throw Error('Encounter mismatch');
    console.log(old.name,'median ms',old.median,'to',now.median,'change',((now.median/old.median-1)*100).toFixed(1)+'%');
  }
}
