// ENDLESS ZOMBIES: DEAD SIGNAL browser integration.
import { DragLook, PointerOwners } from './input-state.js';
import { assetUrl } from './asset-url.js';
import { hordeHud, hordeWarningText } from './horde-hud.js';
import { createRuptureMarker, syncRuptureMarker, ruptureHud } from './rupture-view.js';
const byId = id => document.getElementById(id);
const hide = (id, hidden=true) => byId(id).classList.toggle('hidden', hidden);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
function setText(node,value){const text=String(value);if(node.textContent!==text)node.textContent=text;}
function setStyle(node,property,value){if(node.style.getPropertyValue(property)!==value)node.style.setProperty(property,value);}
function setData(node,key,value){const text=String(value);if(node.dataset[key]!==text)node.dataset[key]=text;}
// Preferences and records belong to this game only; blocked storage falls back safely.
function readSaved(key, fallback) {
  try { const value = window.localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch { return fallback; }
}
function writeSaved(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing may disable persistence. */ }
}
const defaults={quality:matchMedia('(pointer:coarse)').matches?'low':'high',brightness:1.1,volume:.65,musicVolume:.8,sensitivity:.8,gore:true,reducedMotion:matchMedia('(prefers-reduced-motion:reduce)').matches,invertY:false};
const settings={...defaults,...readSaved('dead-signal-settings',{})};
if(!['low','high','ultra'].includes(settings.quality))settings.quality='high';
for(const [k,min,max] of [['brightness',.7,1.8],['volume',0,1],['musicVolume',0,1],['sensitivity',.3,2]])settings[k]=Number.isFinite(Number(settings[k]))?clamp(Number(settings[k]),min,max):defaults[k];
let records=readSaved('dead-signal-record',{round:0,kills:0,time:0});
if(!records||typeof records!=='object')records={round:0,kills:0,time:0};
for(const k of ['round','kills','time'])records[k]=Number.isFinite(Number(records[k]))?Math.max(0,Number(records[k])):0;
let engine,world,actors,weaponView,audio,sim,THREE,flashlight,flashTarget,ruptureMarker;
let mode='menu',ready=false,yaw=0,pitch=0,frameTime=0,last=performance.now(),hudTimer=0;
let frameRequest=0,graphicsLost=false,settingsSave=0;
let graphicsGeneration=0,graphicsRecovery;
let damage=0,shake=0,hitTime=0,scoreTime=0,announcementTime=0,tutorialTime=0,reloadRounds=0;
let isTouch=matchMedia('(pointer:coarse)').matches,mouseFireHeld=false,aiming=false,lockPending=false;
let flashlightOn=true,menuAudio=false,renderTime=0,stepPhase=0,lookLast=null;
const keys=new Set(),touch={forward:0,strafe:0};
const el=Object.fromEntries([
  'round-value','sector-name','wave-status','horde-status','horde-announcer','warden-status','health-value','health-bar','stamina-bar','points-value','kill-value',
  'ammo-value','reserve-value','weapon-name','weapon-tier','grenade-value','power-status','interaction','interaction-title',
  'interaction-cost','interact-key','reload-indicator','announcement','hitmarker','score-pop','damage-flash',
  'nv-status','nv-cell','nv-percent','touch-nv','stamina-label','rupture-status','rupture-title','rupture-detail','rupture-announcer',
].map(id=>[id,byId(id)]));
const reloadFill=el['reload-indicator'].querySelector('i');
function showRecords(){byId('best-round').textContent=records.round?String(records.round).padStart(2,'0'):'—';byId('best-kills').textContent=records.round?`${records.kills} ELIMINATED · ${formatTime(records.time)}`:'NO SIGNAL RECORDED';}
function formatTime(n){n=Math.max(0,Math.floor(n||0));return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;}
function announce(kicker,title,sub='',duration=3.5){byId('announcement-kicker').textContent=kicker;byId('announcement-title').textContent=title;byId('announcement-sub').textContent=sub;announcementTime=duration;el.announcement.classList.add('visible');}
function notice(message){announce('FIELD TRANSMISSION',message,'',2.2);}
function resetInput(){
  keys.clear();mouseFireHeld=false;aiming=false;dragLook.cancel();touch.forward=touch.strafe=0;lookLast=null;
  for(const [control,id] of pointers.reset()){
    const target=byId(control);
    // A canceled pointer may disappear between the check and release.
    try{if(target.hasPointerCapture?.(id))target.releasePointerCapture(id);}catch{/* Ownership is already cleared. */}
  }
  byId('move-thumb').style.transform='';
}
function recordRun(){if(!sim||sim.round<1)return false;const better=sim.round>records.round||(sim.round===records.round&&sim.kills>records.kills);if(better){records={round:sim.round,kills:sim.kills,time:sim.elapsed};writeSaved('dead-signal-record',records);showRecords();}return better;}

let shotDirection,shotOrigin,dragFallback=false,captureEpoch=0;
const pointers=new PointerOwners();
const dragLook=new DragLook();
let debugReadout=null,lastDebug=0;
const frameSamples=[],combatSamples=[];
const preparedHudImages=[];
if(new URLSearchParams(window.location.search).get('debug')==='1'){
  debugReadout=document.createElement('output');debugReadout.id='debug-readout';debugReadout.className='instrument';
  debugReadout.textContent='Initializing diagnostics…';document.body.append(debugReadout);
}
const canvas=byId('game');
const tutorialMarkup=byId('tutorial').innerHTML;
document.body.dataset.mode=mode;
document.body.classList.toggle('touch-ui',isTouch);
setGraphicsPhase('loading');

function setGraphicsPhase(phase){
  const available=phase==='ready';
  document.body.dataset.graphics=phase;
  document.body.dataset.ready=String(available);
  canvas.dataset.ready=String(available);
  for(const id of ['start','resume','retry'])byId(id).disabled=!available;
}

function finishGraphicsRecovery(){
  graphicsRecovery?.resolve();
  graphicsRecovery=undefined;
}

function queueFrame(){
  if(ready&&!graphicsLost&&!document.hidden&&!frameRequest&&mode!=='error'&&(mode!=='menu'||menuAudio))frameRequest=requestAnimationFrame(frame);
}
function setMode(value){
  mode=value;document.body.dataset.mode=value;canvas.dataset.mode=value;
  byId('hud').inert=value!=='playing';queueFrame();
}
function releasePointer(){captureEpoch++;lockPending=false;if(document.pointerLockElement===canvas)document.exitPointerLock?.();}
function useDragFallback(){
  lockPending=false;dragFallback=true;
  if(mode==='playing'&&!isTouch){
    byId('tutorial').innerHTML='<span>DRAG TO LOOK</span><span>CLICK OR <kbd>SPACE</kbd> FIRE</span><span><kbd>W A S D</kbd> MOVE</span><span><kbd>R</kbd> RELOAD</span>';
    tutorialTime=18;byId('tutorial').classList.remove('faded');
  }
}
function requestCapture(){
  if(isTouch||mode!=='playing'||document.pointerLockElement===canvas||lockPending)return;
  if(!canvas.requestPointerLock){useDragFallback();return;}
  lockPending=true;const epoch=++captureEpoch;
  const fallback=()=>{if(epoch===captureEpoch&&lockPending&&mode==='playing')useDragFallback();};
  try{
    const result=canvas.requestPointerLock();
    if(result&&typeof result.catch==='function')result.catch(fallback);
    setTimeout(()=>{if(document.pointerLockElement!==canvas)fallback();},1000);
  }catch{fallback();}
}

function direction(){
  // The authoritative ray follows the displayed center of the camera,
  // including view shake, instead of diverging from the crosshair.
  return engine.camera.getWorldDirection(shotDirection);
}
function shoot(){
  if(!ready||mode!=='playing')return false;
  engine.camera.getWorldPosition(shotOrigin);
  const fired=sim.shoot({origin:shotOrigin,direction:direction(),aiming:aiming&&!sim.reloadTimer});
  if(!fired&&sim.weapon.ammo===0&&sim.weapon.reserve>0&&!sim.reloadTimer)sim.reload();
  return fired;
}
function throwGrenade(){if(mode==='playing'&&!sim.grenade({direction:direction()})&&sim.grenades===0){audio.event({type:'notice'});notice('NO GRENADES REMAINING');}}
function applyLook(dx,dy){
  if(mode!=='playing')return;
  const sensitivity=.00235*settings.sensitivity;
  yaw-=clamp(dx,-500,500)*sensitivity;
  pitch=clamp(pitch-clamp(dy,-500,500)*sensitivity*(settings.invertY?-1:1),-1.42,1.42);
  if(sim){sim.player.yaw=yaw;sim.player.pitch=pitch;}
  if(engine)engine.camera.rotation.set(pitch,yaw,0,'YXZ');
}

function startRun(){
  if(!ready||graphicsLost)return;
  // These calls stay in the user activation so browsers can unlock sound/capture.
  const unlocked=audio.unlock();
  audio.setPaused(false);audio.setMuted(false);
  actors.reset();weaponView.reset();audio.resetWeaponHandling();sim.start();setMode('playing');resetInput();
  setText(el['horde-announcer'],'');setText(el['rupture-announcer'],'');
  syncRuptureMarker(ruptureMarker,null);
  const player=sim.player;
  const startAudio=()=>{
    if(!audio.encounter||sim.player!==player||(mode!=='playing'&&mode!=='paused'))return;
    audio.encounter.radio.onCaption=text=>{byId('radio-caption').textContent=text;};
    audio.encounter.gore=settings.gore;audio.encounter.start(mode==='paused');
  };
  if(audio.encounter)startAudio();else void unlocked.then(startAudio);
  world.syncBarricades(sim.barricades);world.syncStations(sim.stationStates());engine.camera.fov=76;
  yaw=sim.player.yaw;pitch=0;damage=shake=hitTime=scoreTime=0;stepPhase=0;flashlightOn=true;
  hide('menu');hide('menu-shade');hide('pause-screen');hide('death-screen');hide('error-screen');hide('hud',false);
  hide('touch-controls',!isTouch);hide('tutorial',isTouch);
  byId('tutorial').innerHTML=tutorialMarkup;byId('tutorial').classList.remove('faded');tutorialTime=18;
  document.body.classList.remove('low-health','aiming');weaponView.setVisible(true);
  updateLampStatus(true);updateCamera(0);updateHud();last=performance.now();
  frameSamples.length=0;combatSamples.length=0;lastDebug=last;frameTime=0;
  announce('KALTVAR / CONTAINMENT LOST','STAY ALIVE.','Find supplies. Restore the generator. Outlast the signal.',3);
  requestCapture();
  prepareQuality(settings.quality,{deferredOnly:true});
}

function pauseRun(){
  if(mode!=='playing')return;
  setMode('paused');sim.pause(true);resetInput();releasePointer();audio.setPaused(true);
  hide('pause-screen',false);hide('touch-controls');document.body.classList.remove('aiming');
  updateHud();byId('resume').focus({preventScroll:true});
}
function resumeRun(){
  if(!ready||graphicsLost||mode!=='paused'||document.querySelector('dialog[open]'))return;
  void audio.unlock();audio.setPaused(false);setMode('playing');sim.pause(false);resetInput();
  hide('pause-screen');hide('touch-controls',!isTouch);last=performance.now();
  frameSamples.length=0;combatSamples.length=0;lastDebug=last;frameTime=0;requestCapture();
}
function returnToMenu(){
  if(!ready||graphicsLost)return;
  audio.encounter?.stop();
  recordRun();setMode('menu');resetInput();releasePointer();sim.reset();syncRuptureMarker(ruptureMarker,null);actors.reset();weaponView.reset();audio.resetWeaponHandling();world.syncBarricades(sim.barricades);world.syncStations(sim.stationStates());
  damage=shake=hitTime=scoreTime=announcementTime=0;el.announcement.classList.remove('visible');
  el['damage-flash'].style.opacity='0';
  hide('hud');hide('pause-screen');hide('death-screen');hide('menu',false);hide('menu-shade',false);
  document.body.classList.remove('aiming','low-health');weaponView.setVisible(false);updateLampStatus();
  audio.setPaused(!menuAudio);showRecords();last=performance.now();
}
function gameOver(){
  if(mode==='dead')return;
  audio.finishRun();
  setMode('dead');resetInput();releasePointer();weaponView.setVisible(false);updateLampStatus();
  engine.frameReady=false;
  hide('hud');hide('touch-controls');hide('pause-screen');hide('death-screen',false);el.announcement.classList.remove('visible');
  byId('death-round').textContent=String(Math.max(1,sim.round)).padStart(2,'0');
  byId('death-kills').textContent=sim.kills.toLocaleString('en-US');byId('death-time').textContent=formatTime(sim.elapsed);
  hide('new-record',!recordRun());document.body.classList.remove('aiming');byId('retry').focus({preventScroll:true});
}
function showError(error){
  console.error('Dead Signal could not continue:',error);
  ready=false;setGraphicsPhase('failed');setMode('error');resetInput();releasePointer();
  finishGraphicsRecovery();
  if(sim)sim.pause(true);if(audio)audio.setPaused(true);
  for(const id of ['menu','hud','touch-controls','pause-screen','death-screen'])hide(id);
  byId('error-message').textContent=error?.message||'The game could not initialize. Reload the page, or try a current browser with hardware acceleration enabled.';
  hide('error-screen',false);
}

function scorePopup(text,headshot=false){
  scoreTime=.8;el['score-pop'].textContent=text;el['score-pop'].style.color=headshot?'#ef8859':'#d4bd88';
}
function onGameEvent(event){
  if(!engine)return;
  // Keep hand choreography and foley together if reserve changes during a reload.
  if(event.type==='reload')reloadRounds=Math.min(sim.weapon.magSize-sim.weapon.ammo,sim.weapon.reserve);
  actors?.event(event,engine.camera);weaponView?.event(event);audio?.event(event);
  if(event.type==='shoot')shake=Math.max(shake,settings.reducedMotion?0:event.weaponId==='shotgun'?.48:.18);
  else if(event.type==='hit'){
    if(event.source!=='rupture'){hitTime=.15;el.hitmarker.classList.toggle('headshot',!!event.headshot);}
  }else if(event.type==='kill'){
    if(event.source!=='rupture'){
      hitTime=.2;el.hitmarker.classList.toggle('headshot',!!event.headshot);scorePopup(`${event.headshot?'HEADSHOT ':''}+${event.reward}`,event.headshot);
    }
  }else if(event.type==='nightvisionearned'){
    announce('FIELD EQUIPMENT','NIGHT VISION EARNED',isTouch?'Tap NV to equip the goggles.':'Press N to equip the goggles.',3.7);
    updateHud();
  }else if(event.type==='nightvisionempty'){
    flashlightOn=true;
    audio.event({type:'goggleMount',lowering:false});
    updateLampStatus();updateHud();notice('NV CELL EMPTY · SWITCHING TO TORCH');
  }else if(event.type==='damage'){
    damage=Math.min(1,damage+.7);shake=settings.reducedMotion?0:1.1;
  }else if(event.type==='explosion'){
    const d=Math.hypot(event.x-sim.player.x,event.z-sim.player.z);shake=Math.max(shake,settings.reducedMotion?0:Math.max(0,1.3-d*.07));
  }else if(event.type==='wave'){
    audio.encounter?.score.wave(event.round,sim.elapsed);
    setText(el['horde-announcer'],'');
    const title = `ROUND ${String(event.round).padStart(2,'0')}`;
    announce(event.horde?.name || 'THE SIGNAL IS GETTING STRONGER',title,
      event.horde ? `${event.count} CONTACTS · ${event.horde.hint}` : `${event.count} CONTACTS INBOUND`,3.5);
  }else if(event.type==='rupturewarning'){
    setText(el['rupture-announcer'],'Pressure rupture in '+event.seconds+' seconds. Move out of the marked zone.');
    updateHud();
  }else if(event.type==='ruptureburst'){
    syncRuptureMarker(ruptureMarker,null);
    if(event.reward)scorePopup(event.kills?`RUPTURE · ${event.kills} DOWN · +${event.reward}`:`RUPTURE +${event.reward}`);
    updateHud();
  }else if(event.type==='hordewarning'){
    setText(el['horde-announcer'],hordeWarningText(event.horde,event.reason));
  }else if(['wardensignal','wardenjam','wardenrally','wardendown'].includes(event.type)){
    const message={wardensignal:'WARDEN SIGNAL · HIT OR BREAK SIGHT',
      wardenjam:event.reason==='vault'?'ARCHIVE · SIGNAL DISRUPTED':'SIGNAL DISRUPTED',
      wardenrally:'SIGNAL SENT · CONTACTS INBOUND',wardendown:'WARDEN DOWN'}[event.type];
    setText(el['horde-announcer'],message);
    if(event.type==='wardenjam'||event.type==='wardendown')scorePopup(message);
    updateHud();
  }else if(event.type==='roundclear'){
    setText(el['horde-announcer'],'');
    const reward=event.round===1&&sim.nightVisionUnlocked
      ? `NIGHT VISION EARNED · ${isTouch?'TAP NV':'PRESS N'} TO EQUIP` : 'REARM. REPAIR. GET READY.';
    announce('A MOMENT TO BREATHE','ROUND CLEARED',`+${event.reward} SALVAGE · ${reward}`,3.7);
  }else if(event.type==='vaultact'){
    if(event.stationType==='playback')scorePopup('PLAYBACK · PATIENT 117');
    else scorePopup('CYLINDER WOUND');
    updateHud();
  }
  else if(event.type==='purchase'){
    if(event.stationType==='repair'||event.stationType==='barricade')scorePopup('+25 REPAIR');
    else if(event.stationType==='power'||event.stationType==='generator'){
      audio.event({type:'power'});announce('GENERATOR ONLINE','POWER RESTORED','The weapon overclock is now operational.',4);
    }else if(event.stationType==='upgrade')notice('WEAPON OVERCLOCKED');
    else if(event.weapon)notice(`${sim.weapon.name} READY`);
    else notice(event.message||'SUPPLIES ACQUIRED');
  }else if(event.type==='pickup')notice(event.message||'SUPPLIES RECOVERED');
  else if(event.type==='notice'){
    if(event.quiet)scorePopup(event.message);else notice(event.message);
  }
  else if(event.type==='gameover')gameOver();
}

function updateHud(){
  if(!sim)return;
  const s=sim.snapshot();
  const rupture=ruptureHud(s.rupture);
  el['rupture-status'].hidden=!s.rupture;
  setText(el['rupture-title'],rupture.title);
  setText(el['rupture-detail'],rupture.detail);
  setData(el['rupture-status'],'danger',rupture.danger);
  if(!s.rupture)setText(el['rupture-announcer'],'');
  const sector=world.locationLabel(sim.player.z,sim.vault);
  if(el['sector-name'].textContent!==sector){
    el['sector-name'].textContent=sector;
    el['sector-name'].closest('.hud-location').classList.toggle('has-vault-cue',sector!==world.locationLabel(sim.player.z));
  }
  let opticsStatus=`NIGHT VISION · ${s.kills}/${s.nightVisionGoal} ELIMINATIONS`;
  if(s.nightVisionUnlocked){
    if(s.nightVisionOn)opticsStatus=engine.goggles.infrared?(s.cellPercent<=20?'LOW CELL · STOW':'NIGHT VISION ACTIVE'):'LOWERING GOGGLES';
    else if(engine.goggles.progress>0)opticsStatus='RAISING GOGGLES';
    else if(s.cellFastCharge)opticsStatus='GENERATOR · FAST CHARGE';
    else if(s.cellRecovering)opticsStatus='RECHARGING · 10% TO START';
    else opticsStatus=(isTouch?'NV':'[N]')+(s.cellPercent<100?' READY · RECHARGING':' NIGHT VISION READY');
  }
  setText(el['nv-status'],opticsStatus);
  const meter=el['nv-cell'],touchNV=el['touch-nv'];
  const hideCell=!s.nightVisionUnlocked;
  if(meter.hidden!==hideCell)meter.hidden=hideCell;
  meter.classList.toggle('low',s.cellPercent<=20);
  setStyle(meter,'--charge',s.cellPercent+'%');
  setText(el['nv-percent'],s.cellPercent+'%');
  touchNV.classList.toggle('earned',s.nightVisionUnlocked);
  setData(touchNV,'cell',s.nightVisionUnlocked?s.cellPercent+'%':'');
  const opticsLabel=s.nightVisionUnlocked?'Toggle night vision, battery '+s.cellPercent+' percent':'Toggle night vision';
  if(touchNV.getAttribute('aria-label')!==opticsLabel)touchNV.setAttribute('aria-label',opticsLabel);
  setText(el['round-value'],String(Math.max(1,s.round)).padStart(2,'0'));
  const horde=hordeHud(s.horde,s.nextEncounter),hordeNode=el['horde-status'];
  setText(el['wave-status'],horde.primary??(s.phase==='intermission'
    ? `${s.round?'NEXT WAVE':'FIRST CONTACT'} IN ${Math.ceil(s.intermission)}s`
    : `${s.remaining} ${sim.vault.pulse>0?'CONTACTS':'STILL MOVING'}`));
  if(hordeNode.hidden!==!horde.secondary)hordeNode.hidden=!horde.secondary;
  setText(hordeNode,horde.secondary);
  setData(hordeNode,'phase',horde.phase);
  const wardenNode=el['warden-status'];
  if(wardenNode.hidden!==!horde.warden)wardenNode.hidden=!horde.warden;
  setText(wardenNode,horde.warden||'');
  setData(wardenNode,'state',horde.wardenState||'');
  setText(el['health-value'],Math.ceil(s.health));setStyle(el['health-bar'],'--level',`${clamp(s.health/s.maxHealth*100,0,100)}%`);
  setStyle(el['stamina-bar'],'--level',`${s.stamina}%`);setText(el['stamina-label'],s.stamina<22?'RECOVERING':s.sprinting?'SPRINTING':isTouch?'PUSH TO SPRINT':'SHIFT TO SPRINT');
  setText(el['points-value'],Math.floor(s.points).toLocaleString('en-US'));setText(el['kill-value'],`${s.kills} ELIMINATED`);
  setText(el['ammo-value'],s.ammo);el['ammo-value'].style.color=s.ammo===0?'#dc704d':'';setText(el['reserve-value'],s.reserve);
  setText(el['weapon-name'],s.weaponName);setText(el['weapon-tier'],s.upgraded?'OVERCLOCKED':sim.weapon.subtitle);
  setText(el['grenade-value'],s.grenades);setText(el['power-status'],s.power?'POWER ONLINE':'POWER OFFLINE');
  setData(el['power-status'],'online',s.power);
  document.body.classList.toggle('low-health',s.health<35);
  const station=s.station;
  const archiveLocked=(station?.type==='cutter'||station?.type==='playback') &&
    (sim.vault.pulse>0||sim.vault.playedRound===Math.max(1,s.round)||(station.type==='cutter'&&!station.enabled));
  el.interaction.classList.toggle('hidden',!station||mode!=='playing'||archiveLocked);
  if(station){
    setText(el['interact-key'],isTouch?'USE':'E');
    setText(el['interaction-title'],station.prompt);
    setText(el['interaction-cost'],station.integrity!==undefined
      ? `${station.integrity}/${station.maxIntegrity} PLANKS · ${station.repairCooldown>0?'REPAIRING':station.enabled?'+25 SALVAGE':'SECURE'}`
      : !station.enabled?'STATUS CONFIRMED':station.cost?`${station.cost.toLocaleString('en-US')} SALVAGE${station.affordable?'':' · INSUFFICIENT FUNDS'}`:'FREE');
    el.interaction.classList.toggle('unaffordable',!station.affordable);
  }
  el['reload-indicator'].classList.toggle('hidden',!s.reloading);
  setStyle(reloadFill,'--level',`${s.reloadProgress*100}%`);
  setData(document.body,'round',s.round);
  setData(document.body,'health',Math.ceil(s.health));
}

function updateCamera(dt){
  const p=sim.player;
  stepPhase+=dt*(p.sprinting?13:8);
  const bob=settings.reducedMotion?0:p.moving?Math.sin(stepPhase)*(p.sprinting?.045:.023):Math.sin(renderTime*1.5)*.004;
  const movementShake=settings.reducedMotion?0:shake;
  engine.camera.position.set(p.x,p.y+bob,p.z);
  engine.camera.rotation.set(pitch+Math.sin(renderTime*48)*movementShake*.007,yaw+Math.cos(renderTime*43)*movementShake*.006,settings.reducedMotion?0:Math.sin(stepPhase*.5)*(p.moving?.003:0),'YXZ');
  const targetFov=aiming&&!sim.reloadTimer?57:p.sprinting&&!settings.reducedMotion?81:76;
  engine.camera.fov+=(targetFov-engine.camera.fov)*Math.min(1,dt*11);
  engine.camera.updateProjectionMatrix();
}
function bakeStaticShadows(){
  if(engine.renderer.shadowMap.enabled&&world.hasPendingStaticShadows()){
    engine.bakeStaticShadows();
  }
}
let combatPreparation;
async function prepareCombatEffects(){
  const controller=new AbortController();
  combatPreparation=controller;
  try{await engine.prepareCombatEffects(actors,weaponView,controller.signal);}
  catch(error){if(!controller.signal.aborted)console.warn('Combat effects could not be prepared:',error);}
  finally{if(combatPreparation===controller)combatPreparation=undefined;}
}
const qualityWarmups=new Map();
const shaderVariant=quality=>quality==='low'?'performance':'shadowed';
function prepareQuality(quality,{deferredOnly=false}={}){
  const variant=shaderVariant(quality), key=deferredOnly?`${variant}-deferred`:variant;
  const existing=qualityWarmups.get(variant)??qualityWarmups.get(key);
  if(existing)return existing;
  const controller=new AbortController(), {signal}=controller;
  const job={controller,ready:false};
  qualityWarmups.set(key,job);
  job.done=(async()=>{
    // Give the menu or settings input a paint before submitting shader work.
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
    if(signal.aborted)return false;
    let compiling;
    const detach=deferredOnly?null:actors.warmup(sim.player);
    const objects=deferredOnly?[world.vaultGroup,world.graffitiSign]:[engine.scene];
    try{compiling=world.withQualityShaders(quality,()=>engine.compileQuality(quality,signal,objects));}
    finally{detach?.();}
    await compiling;
    job.ready=!signal.aborted;
    return job.ready;
  })().catch(error=>{
    if(!signal.aborted)console.warn('Graphics shader preparation failed:',error);
    if(qualityWarmups.get(key)===job)qualityWarmups.delete(key);
    return false;
  });
  return job;
}
let appliedSettings={};
function updateTargetStatus(){
  const target=engine.effectiveTargets;
  if(!target)return;
  byId('quality-status').textContent=target.limited
    ? `GPU limits applied · ${target.width} × ${target.height} · ${target.hdr?'HDR':'SDR'} · ${target.samples?`${target.samples}× MSAA`:'MSAA off'}`
    : '';
}
function applySettings(){
  const changed=key=>settings[key]!==appliedSettings[key];
  if(changed('quality')&&engine){
    engine.setQuality(settings.quality);updateTargetStatus();
    world?.setQuality(settings.quality);actors?.setQuality(settings.quality);
  }
  if(changed('brightness'))engine?.setBrightness(settings.brightness);
  if(changed('reducedMotion')){
    document.body.classList.toggle('reduced-motion',!!settings.reducedMotion);
    engine?.setReducedMotion(settings.reducedMotion);
    actors?.setReducedMotion(settings.reducedMotion);weaponView?.setReducedMotion(settings.reducedMotion);
    if(settings.reducedMotion)shake=0;
  }
  if(changed('gore')){
    world?.setGore(settings.gore);actors?.setGore(settings.gore);
    if(audio?.encounter)audio.encounter.gore=settings.gore;
  }
  if(changed('volume'))audio?.setVolume(settings.volume);
  if(changed('musicVolume'))audio?.setMusicVolume(settings.musicVolume);
  if(engine&&(changed('gore')||changed('reducedMotion')))engine.frameReady=false;
  if(flashlight&&changed('reducedMotion'))syncLamp();
  appliedSettings={...settings};
  queueFrame();
}
function saveSettings(){
  clearTimeout(settingsSave);settingsSave=0;
  writeSaved('dead-signal-settings',settings);
}
function bindSettings(){
  const apply=()=>{
    applySettings();
    clearTimeout(settingsSave);settingsSave=setTimeout(saveSettings,200);
    if(mode==='menu' && menuAudio)audio?.event({type:'ui'});
  };
  window.addEventListener('pagehide',()=>{if(settingsSave)saveSettings();});
  const choices=byId('quality').querySelectorAll('input'), status=byId('quality-status');
  let qualityRequest=0;
  for(const choice of choices){
    choice.checked=choice.value===settings.quality;
    choice.addEventListener('change',async()=>{
      if(!choice.checked)return;
      const request=++qualityRequest;
      const quality=choice.value;
      if(graphicsLost){
        for(const input of choices)input.checked=input.value===settings.quality;
        return;
      }
      if(engine)updateTargetStatus();
      if(ready&&!graphicsLost&&shaderVariant(quality)!==shaderVariant(engine.quality)){
        const preparation=prepareQuality(quality);
        if(!preparation.ready){
          const name=quality==='low'?'Performance':quality==='high'?'High':'Ultra';
          status.textContent=`Preparing ${name} graphics…`;
          const prepared=await preparation.done;
          if(request!==qualityRequest)return;
          if(!prepared||graphicsLost){
            status.textContent=graphicsLost?'':`${name} graphics could not be prepared.`;
            for(const input of choices)input.checked=input.value===settings.quality;
            return;
          }
        }
      }
      settings.quality=quality;apply();
      if(ready&&!graphicsLost&&quality!=='low')prepareQuality('low');
    });
  }
  for(const key of ['brightness','volume','musicVolume','sensitivity']){
    const input=byId(key),display=byId(`${key}-display`);
    input.value=settings[key];
    const updateValue=()=>{
      const value=`${Math.round(input.valueAsNumber*100)}%`;
      display.value=value;input.setAttribute('aria-valuetext',value);
    };
    updateValue();
    input.addEventListener('input',()=>{
      settings[key]=input.valueAsNumber;updateValue();apply();
    });
  }
  for(const [id,key] of [['gore','gore'],['reduced-motion','reducedMotion'],['invert-y','invertY']]){
    const input=byId(id);
    input.checked=!!settings[key];
    input.addEventListener('change',()=>{
      settings[key]=input.checked;apply();
    });
  }
}
function bindUi(){
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(mode==='menu' && menuAudio && button && button.id!=='start' && button.id!=='menu-audio') {
      audio?.event({type:'ui',paper:button.dataset.open==='manual'||!!button.closest('#manual')});
    }
  },true);
  showRecords();bindSettings();
  byId('start').addEventListener('click',startRun);byId('retry').addEventListener('click',startRun);
  byId('resume').addEventListener('click',resumeRun);byId('pause-button').addEventListener('click',pauseRun);
  byId('return-menu').addEventListener('click',returnToMenu);byId('death-menu').addEventListener('click',returnToMenu);
  byId('reload-page').addEventListener('click',()=>window.location.reload());
  document.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>{
    if(mode==='playing')pauseRun();
    const dialog=byId(button.dataset.open);if(!dialog.open)dialog.showModal();
  }));
  document.querySelectorAll('.close-modal').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
  }));
  byId('menu-audio').addEventListener('click',()=>{
    if(!audio||graphicsLost)return;menuAudio=!menuAudio;
    if(menuAudio)void audio.unlock().then(()=>{if(menuAudio)audio.encounter?.prepareInterface();});
    audio.setPaused(!menuAudio);
    byId('menu-audio').setAttribute('aria-pressed',String(menuAudio));queueFrame();
  });
}

function bindDesktop(){
  const gameplayKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyR','KeyE','KeyG','KeyV','KeyQ','KeyF','KeyN','Space','Digit1','Digit2','Digit3']);
  window.addEventListener('keydown',event=>{
    if(document.querySelector('dialog[open]')||/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName))return;
    if(event.code==='Escape'){
      if(mode==='playing'){event.preventDefault();pauseRun();}else if(mode==='paused'){event.preventDefault();resumeRun();}
      return;
    }
    if(mode!=='playing')return;
    if(gameplayKeys.has(event.code))event.preventDefault();keys.add(event.code);
    if(event.repeat)return;
    if(event.code==='Space')shoot();
    else if(event.code==='KeyR')sim.reload();
    else if(event.code==='KeyE')sim.interact();
    else if(event.code==='KeyG')throwGrenade();
    else if(event.code==='KeyV')sim.melee();
    else if(event.code==='KeyQ')sim.switchWeapon();
    else if(/^Digit[123]$/.test(event.code)){
      const index=Number(event.code.slice(-1))-1;
      if(!sim.weapons[index].owned){audio.event({type:'notice'});notice('FIND THIS WEAPON AT THE ARMORY');}else sim.switchWeapon(index);
    }else if(event.code==='KeyF')toggleFlashlight();
    else if(event.code==='KeyN')toggleNightVision();
  });
  window.addEventListener('keyup',event=>keys.delete(event.code));
  document.addEventListener('pointerlockchange',()=>{
    const wasPending=lockPending;
    if(document.pointerLockElement===canvas){
      lockPending=false;
      if(mode!=='playing'||isTouch){releasePointer();return;}
      dragFallback=false;dragLook.cancel();byId('tutorial').innerHTML=tutorialMarkup;
    }else if(mode==='playing'&&!dragFallback&&!wasPending)pauseRun();
  });
  document.addEventListener('pointerlockerror',()=>{if(lockPending&&mode==='playing')useDragFallback();});
  document.addEventListener('mousemove',event=>{
    if(mode==='playing'&&document.pointerLockElement===canvas)applyLook(event.movementX||0,event.movementY||0);
  });
  window.addEventListener('pointermove', event=>{
    const delta=dragLook.move(event.pointerId,event.clientX,event.clientY);
    if(delta)applyLook(delta.x,delta.y);
  });
  canvas.addEventListener('pointerdown',event=>{
    if(mode!=='playing'||event.pointerType==='touch')return;
    event.preventDefault();void audio.unlock();
    if(document.pointerLockElement!==canvas){
      if(event.button===2)aiming=true;
      if(event.button===0||event.button===2){
        dragLook.begin(event.pointerId,event.clientX,event.clientY);
        try{canvas.setPointerCapture(event.pointerId);}catch{/* Window still receives uncaptured motion. */}
      }
      return;
    }
    if(event.button===0){mouseFireHeld=true;shoot();}else if(event.button===2)aiming=true;
  });
  window.addEventListener('pointerup',event=>{
    if(event.pointerType==='touch')return;
    if(event.button===0)mouseFireHeld=false;if(event.button===2)aiming=false;
    const click=dragLook.finish(event.pointerId,event.clientX,event.clientY);
    if(click&&event.button===0&&mode==='playing')shoot();
  });
  function cancelMouse(event){if(event.pointerType!=='touch'){mouseFireHeld=false;aiming=false;dragLook.cancel();}}
  window.addEventListener('pointercancel',cancelMouse);
  canvas.addEventListener('lostpointercapture',cancelMouse);
  document.addEventListener('contextmenu',event=>{if(mode==='playing')event.preventDefault();});
  window.addEventListener('blur',()=>{if(mode==='playing')pauseRun();else resetInput();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(mode==='playing')pauseRun();audio?.setPaused(true);}
    else {if(mode==='menu'&&!graphicsLost)audio?.setPaused(!menuAudio);last=performance.now();queueFrame();}
  });
  window.addEventListener('resize',()=>{
    if(graphicsLost)return;
    try{if(engine?.resize())updateTargetStatus();queueFrame();}catch(error){showError(error);}
  });
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    if(mode==='error')return;
    graphicsGeneration++;
    if(!graphicsRecovery){
      let resolve;
      const promise=new Promise(done=>{resolve=done;});
      graphicsRecovery={promise,resolve};
    }
    graphicsLost=true;
    combatPreparation?.abort();
    for(const job of qualityWarmups.values())job.controller.abort();
    qualityWarmups.clear();
    if(mode==='playing')pauseRun();
    else {resetInput();releasePointer();audio?.setPaused(true);}
    if(frameRequest)cancelAnimationFrame(frameRequest);
    frameRequest=0;
    setGraphicsPhase('lost');
    byId('error-message').textContent='The graphics device is reconnecting. Reload the page if the connection does not return.';
    hide('error-screen',false);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    // Three restores its GL state during this event. Rebuild from CPU assets
    // on the next frame, with live runs safely paused for manual resumption.
    const generation=graphicsGeneration;
    requestAnimationFrame(async()=>{
      if(!engine||mode==='error'||!graphicsLost||generation!==graphicsGeneration||engine.contextLost)return;
      try{
        setGraphicsPhase('restoring');
        byId('error-message').textContent='Restoring bunker graphics…';
        engine.readLimits();engine.resize();updateTargetStatus();
        world?.releaseShadowMaps();world?.setQuality(settings.quality);
        world?.resetDistantSurfacePreparation();
        if(ready&&!engine.contextLost){
          bakeStaticShadows();engine.render(renderTime,damage*(settings.reducedMotion?.3:1));
          await prepareCombatEffects();
        }
        if(generation!==graphicsGeneration||engine.contextLost)return;
        if(ready&&engine.resize()){
          updateTargetStatus();engine.render(renderTime,damage*(settings.reducedMotion?.3:1));
          if(engine.contextLost)return;
        }
        graphicsLost=false;last=performance.now();
        setGraphicsPhase(ready?'ready':'loading');
        hide('error-screen');queueFrame();
        if(mode==='menu'&&menuAudio&&!document.hidden)audio?.setPaused(false);
        finishGraphicsRecovery();
        if(ready&&mode==='paused')prepareQuality(settings.quality,{deferredOnly:true});
        if(ready&&settings.quality!=='low')prepareQuality('low');
      }catch(error){showError(error);}
    });
  });
}

function toggleFlashlight(){
  audio?.event({type:'flashlight'});
  if(sim.nightVisionOn){
    if(!sim.toggleNightVision())return;
    audio.event({type:'goggleMount',lowering:false});
    flashlightOn=true;
  }else flashlightOn=!flashlightOn;
  updateLampStatus();updateHud();queueFrame();
}
function toggleNightVision(){
  if(sim.toggleNightVision()){
    audio.event({type:'goggleMount',lowering:sim.nightVisionOn});
    updateLampStatus();updateHud();
  }
  queueFrame();
}
function updateLampStatus(snap=false){
  const inRun=mode==='playing'||mode==='paused';
  const powered=engine.goggles.infrared;
  engine.goggles.setWorn(inRun&&sim.nightVisionOn,snap||!inRun);
  if(!snap&&inRun&&powered!==engine.goggles.infrared)audio.event({type:'goggleContact',powered:engine.goggles.infrared});
  syncLamp();
  byId('touch-nv').setAttribute('aria-pressed',String(inRun&&sim.nightVisionOn));
}
function syncLamp(){
  const inRun=mode==='playing'||mode==='paused';
  const infrared=inRun&&engine.goggles.infrared;
  const white=inRun&&flashlightOn&&!infrared;
  // The goggles and hand torch share one emitter. White light has a long,
  // narrow throw. The active infrared illuminator covers the optical field.
  // Keep the light list stable when the torch is switched off.
  flashlight.angle=infrared ? .97 : Math.PI/10;
  flashlight.penumbra=infrared ? .55 : .64;
  flashlight.intensity=infrared?25:white?76:0;
  flashlight.decay=infrared?1.32:1.03;
  flashlight.distance=infrared?44:49;
  // Cloth and exposed skin reflect the active illuminator. World depth and
  // occlusion still determine which parts of a contact reach the tubes.
  actors?.setInfrared(infrared);
  weaponView.fill.intensity=white?.56:.22;
  weaponView.key.intensity=white?1.48:.55;
  byId('lamp-status').textContent=infrared?'IR ILLUMINATOR':white?'TORCH ON':'TORCH OFF';
  byId('touch-light').setAttribute('aria-pressed',String(white));
}

function bindTouch(){
  const pad=byId('move-pad'),look=byId('look-pad'),thumb=byId('move-thumb');
  let rect;
  window.addEventListener('resize',()=>{rect=null;});
  function move(event){
    if(!pointers.owns('move-pad',event.pointerId)||mode!=='playing')return;
    rect??=pad.getBoundingClientRect();
    const dx=event.clientX-rect.left-rect.width/2,dy=event.clientY-rect.top-rect.height/2;
    const travel=rect.width*.30,scale=travel/Math.max(travel,Math.hypot(dx,dy));
    touch.strafe=dx*scale/travel;touch.forward=-dy*scale/travel;
    thumb.style.transform=`translate(${dx*scale}px,${dy*scale}px)`;
  }
  pad.addEventListener('pointerdown',event=>{if(mode!=='playing'||!pointers.capture('move-pad',event.pointerId,pad))return;event.preventDefault();rect=null;move(event);});
  pad.addEventListener('pointermove',move);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(type,event=>{
    if(pointers.release('move-pad',event.pointerId)){touch.forward=touch.strafe=0;thumb.style.transform='';rect=null;}
  });
  look.addEventListener('pointerdown',event=>{if(mode!=='playing'||!pointers.capture('look-pad',event.pointerId,look))return;event.preventDefault();lookLast={x:event.clientX,y:event.clientY};});
  look.addEventListener('pointermove',event=>{
    if(!pointers.owns('look-pad',event.pointerId)||!lookLast||mode!=='playing')return;
    applyLook((event.clientX-lookLast.x)*1.45,(event.clientY-lookLast.y)*1.45);lookLast={x:event.clientX,y:event.clientY};
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])look.addEventListener(type,event=>{if(pointers.release('look-pad',event.pointerId))lookLast=null;});
  const actions={'touch-reload':()=>sim.reload(),'touch-interact':()=>sim.interact(),'touch-grenade':throwGrenade,'touch-melee':()=>sim.melee(),'touch-switch':()=>sim.switchWeapon(),'touch-light':toggleFlashlight,'touch-nv':toggleNightVision};
  for(const [id,action] of Object.entries(actions))byId(id).addEventListener('pointerdown',event=>{if(mode!=='playing')return;event.preventDefault();event.stopPropagation();action();});
  const fire=byId('touch-fire');
  fire.addEventListener('pointerdown',event=>{if(mode!=='playing'||!pointers.capture('touch-fire',event.pointerId,fire))return;event.preventDefault();event.stopPropagation();void audio.unlock();shoot();});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])fire.addEventListener(type,event=>pointers.release('touch-fire',event.pointerId));
}

function frame(now){
  frameRequest=0;
  if(mode==='error'||graphicsLost||document.hidden)return;
  const realDt=Math.max(0,(now-last)/1000),dt=Math.min(.1,realDt);last=now;
  try{
    // The illustrated terminal only needs a frame callback while its audio runs.
    if(mode==='menu'){
      if(menuAudio){audio.update(dt,{health:100,round:1,threat:.12,moving:false});queueFrame();}
      return;
    }
    frameTime=frameTime?frameTime+(realDt-frameTime)*.05:realDt;
    if(debugReadout&&mode==='playing')frameSamples.push(realDt*1000);
    const advanceVisuals=mode==='playing';if(advanceVisuals)renderTime+=dt;
    if(mode==='playing'){
      const forward=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)+touch.forward;
      const strafe=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+touch.strafe;
      const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight')||(isTouch&&touch.forward>.88);
      const previousX=sim.player.x,previousZ=sim.player.z;
      sim.update(dt,{forward,strafe,sprint,yaw,pitch,aim:aiming});
      if(mode==='playing'){
        if(engine.goggles.advance(dt)){
          syncLamp();
          audio.event({type:'goggleContact',powered:engine.goggles.infrared});
        }
        updateCamera(dt);
        if(((mouseFireHeld||keys.has('Space'))&&sim.weapon.automatic)||pointers.held('touch-fire'))shoot();
        world.prepareNextDistantSurface(engine.renderer,sim.player.z);
        document.body.classList.toggle('aiming',aiming&&!sim.reloadTimer);
        const handling={weaponId:sim.weapon.id,ammo:sim.weapon.ammo,aiming,moving:sim.player.moving,sprinting:sim.player.sprinting,gogglePosition:engine.goggles.position,goggleGrip:engine.goggles.grip,
          reloading:sim.reloadTimer>0,reloadProgress:sim.reloadTimer?1-sim.reloadTimer/sim.reloadDuration:0,
          reloadRounds,yaw,pitch,time:renderTime};
        weaponView.update(dt,handling);audio.updateWeapon(handling);
        if(audio.encounter && audio.encounter.aiming!==handling.aiming){
          audio.encounter.aiming=handling.aiming;audio.event({type:'aim'});
        }
        audio.encounter?.score.update(sim.elapsed);
        audio.encounter?.update(dt,sim.player,sim.enemies,sim.phase==='wave');
        let nearest=40;for(const e of sim.enemies)if(!e.dead)nearest=Math.min(nearest,Math.hypot(e.x-sim.player.x,e.z-sim.player.z));
        audio.update(dt,{health:sim.player.health,round:sim.round,threat:clamp(1-nearest/14,0,1),moving:Math.hypot(sim.player.x-previousX,sim.player.z-previousZ)>.0001,sprinting:sim.player.sprinting,stamina:sim.player.stamina,surface:()=>world.footSurface(sim.player.x,sim.player.z)});
        hudTimer-=dt;if(hudTimer<=0){updateHud();world.syncStations(sim.stationStates());hudTimer=.08;}
        tutorialTime-=dt;if(tutorialTime<=0)byId('tutorial').classList.add('faded');
        announcementTime-=dt;if(announcementTime<=0)el.announcement.classList.remove('visible');
        hitTime=Math.max(0,hitTime-dt);scoreTime=Math.max(0,scoreTime-dt);damage=Math.max(0,damage-dt*.75);shake=Math.max(0,shake-dt*3);
      }
    }else if(mode==='dead')damage=Math.max(.22,damage-dt*.2);
    const visualDt=advanceVisuals?dt:0;
    const redraw=mode==='playing'||!engine.frameReady;
    if(redraw){
      world.syncBarricades(sim.barricades);
      syncRuptureMarker(ruptureMarker,sim.ruptureZone);
      world.update(visualDt,renderTime,sim.power,settings.reducedMotion,engine.camera.position.z,sim.vault);
      const measure=debugReadout&&mode==='playing',combatStart=measure?performance.now():0;
      actors.update(visualDt,{enemies:sim.enemies,projectiles:sim.projectiles,pickups:sim.pickups,player:sim.player,time:renderTime},engine.camera);
      if(measure)combatSamples.push(performance.now()-combatStart);
      bakeStaticShadows();
    }
    setStyle(el.hitmarker,'opacity',String(clamp(hitTime/.12,0,1)));setStyle(el['score-pop'],'opacity',String(clamp(scoreTime/.25,0,1)));
    setStyle(el['damage-flash'],'opacity',String(damage*(settings.reducedMotion?.06:.18)));
    engine.renderer.info.reset();
    const hurt=damage*(settings.reducedMotion?.3:1);
    if(redraw)engine.render(renderTime,hurt);else engine.present(renderTime,hurt);
    if(debugReadout&&now-lastDebug>=1000){
      const info=engine.renderer.info.render,alive=sim.enemies.filter(enemy=>!enemy.dead).length;
      const sorted=frameSamples.sort((a,b)=>a-b);
      const percentile=p=>sorted[Math.ceil(sorted.length*p)-1]?.toFixed(1);
      const timing=sorted.length?`${Math.round(1/Math.max(.001,frameTime))} FPS · p95 ${percentile(.95)} ms · p99 ${percentile(.99)} ms · `:'';
      const stats=actors.combatStats(),fx=combatSamples.sort((a,b)=>a-b);
      const fxP95=fx.length?` · combat CPU p95 ${fx[Math.ceil(fx.length*.95)-1].toFixed(2)} ms`:'';
      const directorDebug=sim._director?` · ${sim._director.profile.label} ${sim.waveSlot}/${sim._director.budget}`:'';
      const tacticsDebug=sim._specials?.debug();
      const aiDebug=` · routes ${sim._tacticalRoutes.size} · special ${tacticsDebug?.lastSpecial?.kind||'none'}`;
      debugReadout.textContent=`${timing}${info.calls} draws · ${info.triangles.toLocaleString('en-US')} tris · ${alive} active enemies${fxP95} · ${stats.corpses} bodies · ${stats.fragments}/${stats.fragmentCells} fragments/voxels · ${stats.particles+stats.sparks} particles · ${stats.smoke} puffs · ${stats.contactQueries} contact queries${directorDebug}${aiDebug} · ${mode.toUpperCase()}`;
      frameSamples.length=0;combatSamples.length=0;
      lastDebug=now;
    }
    if(mode==='playing'||(mode==='dead'&&damage>.22))queueFrame();
  }catch(error){showError(error);}
}

function prepareHudImages(){
  const files=['panel-readout','reticle','reticle-dot','hit-marker','hit-critical','damage-edges'];
  if(isTouch)files.push('stick-well','stick-cap','touch-button','touch-fire');
  for(const name of files){
    const image=new Image();
    image.fetchPriority='low';
    image.src=assetUrl(`ui/${name}.webp`);
    // Keep the decoded image available until the corresponding CSS first uses it.
    preparedHudImages.push(image);
    void image.decode().catch(()=>{});
  }
}

async function boot(){
  try{
    const modules=await Promise.all([
      import('../vendor/three.module.js'),import('./renderer.js'),import('./world.js'),import('./actors.js'),import('./audio.js'),import('./simulation.js'),
    ]);
    THREE=modules[0];const [{RenderEngine},{BunkerWorld},{ActorSystem,WeaponView},{AudioEngine},{Simulation}]=modules.slice(1);
    byId('load-status').textContent='Establishing the renderer…';
    engine=new RenderEngine(canvas,{quality:settings.quality,brightness:settings.brightness});
    engine.renderer.info.autoReset=false;
    await new Promise(resolve=>requestAnimationFrame(resolve));
    prepareHudImages();
    byId('load-status').textContent='Constructing Kaltvar research bunker…';
    const texturesReady=new Promise(resolve=>{THREE.DefaultLoadingManager.onLoad=resolve;});
    world=new BunkerWorld(engine.scene,{quality:settings.quality,gore:settings.gore});
    ruptureMarker=createRuptureMarker(THREE,engine.scene);
    audio=new AudioEngine();sim=new Simulation({onEvent:onGameEvent,world:world.collision});
    actors=new ActorSystem(engine.scene,{quality:settings.quality,gore:settings.gore,simulation:sim,onContact:event=>audio?.event(event)});weaponView=new WeaponView(engine.camera,engine.viewScene);
    shotDirection=new THREE.Vector3();shotOrigin=new THREE.Vector3();
    flashlight=new THREE.SpotLight(0xdce8db);flashlight.position.set(.09,-.06,.05);flashlight.castShadow=false;
    flashTarget=new THREE.Object3D();flashTarget.position.set(0,-.75,-25);engine.camera.add(flashlight,flashTarget);flashlight.target=flashTarget;flashlight.intensity=0;
    appliedSettings={};applySettings();audio.setPaused(true);
    yaw=sim.player.yaw;updateCamera(0);world.syncStations(sim.stationStates());world.update(0,0,false,settings.reducedMotion);
    byId('load-status').textContent='Preparing bunker lighting and surfaces…';
    await texturesReady;
    THREE.DefaultLoadingManager.onLoad=undefined;
    while(mode!=='error'){
      if(graphicsLost||engine.contextLost){
        await (graphicsRecovery?.promise??new Promise(resolve=>requestAnimationFrame(resolve)));
        continue;
      }
      const finishWarmup=actors.warmup(sim.player);
      try{bakeStaticShadows();engine.render(0,0);}finally{finishWarmup();weaponView.setVisible(false);}
      if(engine.contextLost)continue;
      byId('load-status').textContent='Preparing combat effects…';
      await prepareCombatEffects();
      if(!graphicsLost&&!engine.contextLost&&engine.frameReady)break;
    }
    if(mode==='error')return;
    ready=true;setGraphicsPhase('ready');
    byId('start-label').textContent='Enter the bunker';byId('load-status').textContent=isTouch?'SOLO SURVIVAL · TOUCH CONTROLS':'SOLO SURVIVAL · ENDLESS ROUNDS';
    if(debugReadout)debugReadout.textContent='Renderer ready';
    last=performance.now();queueFrame();
    if(settings.quality!=='low')prepareQuality('low');
  }catch(error){showError(error);}
}

bindUi();bindDesktop();bindTouch();void boot();
