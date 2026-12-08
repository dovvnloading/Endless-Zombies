/* DEAD SIGNAL — modular voxel damage, AGPL-3.0. Fictional game balancing units. */
export const partBit=index=>1<<index;
export function partMissing(model,state,name){
  const part=model.bones[model.parts[name]];
  return !!(part && (part.mask & (state.lostParts||0)));
}
export function cellPresent(cell,state,gore=true,ray=false){
  return !(cell.mask & (state.lostParts||0)) && !(cell.gear & (state.brokenGear||0)) &&
    !(cell.hand & (state.lostHands||0)) &&
    (!cell.stump || !!(cell.stump & (state.lostHands||0))) &&
    (!cell.cap || !!(cell.cap & (state.lostParts||0))) && (!cell.gore || gore&&!ray);
}
export function snapshotDamage(enemy){
  return {lostParts:enemy.lostParts||0,lostHands:enemy.lostHands||0,brokenGear:enemy.brokenGear||0,
    lameSide:enemy.lameSide,weakArm:enemy.weakArm,lastImpact:enemy.lastImpact,impactTime:enemy.impactTime,
    action:enemy.action,actionTime:enemy.actionTime,attackPose:enemy.attackPose,
    damagePoseBlend:enemy.damagePoseBlend,damagePoseFrom:enemy.damagePoseFrom,damageGaitMode:enemy.damageGaitMode,
    damageHeightFrom:enemy.damageHeightFrom};
}
const isDigit=name=>/Finger[0-3]$|Thumb$/.test(name);
const isLeg=name=>/Thigh$|Shin$|Foot$/.test(name);
const isArm=name=>/Arm$|Forearm$|Hand$/.test(name);
const threshold=name=>isDigit(name)?20:/Hand$|Foot$/.test(name)?46:/Forearm$|Shin$/.test(name)?68:/Arm$|Thigh$/.test(name)?91:name==='jaw'?62:name==='tail'||name==='tailTip'?38:Infinity;
function select(enemy,model,name,roots){
  const index=model.parts[name],part=model.bones[index];
  if(!part||partMissing(model,enemy,name)||!part.cells.some(c=>!c.cap&&!c.stump&&!c.gore))return;
  enemy.lostParts=(enemy.lostParts||0)|partBit(index);roots.push(index);
  if(name==='leftHand')enemy.lostHands=(enemy.lostHands||0)|1;
  if(name==='rightHand')enemy.lostHands=(enemy.lostHands||0)|2;
  if(isLeg(name)||(model.type==='k9'&&isArm(name)))enemy.lameSide=name.startsWith('left')?-1:1;
  if(isArm(name))enemy.weakArm=name.startsWith('left')?-1:1;
}
export function applyPartDamage(enemy,model,amount,{contact,source,exposure=1,lethal=false,blastDistance=Infinity,previous}={}){
  const roots=[];
  if(!Number.isFinite(amount)||amount<=0)return roots;
  if(contact){
    const part=model.bones[contact.bone];
    if(part&&!partMissing(model,enemy,part.name)){
      const trauma=enemy.partTrauma??={};
      const scale=source==='shotgun'?1.28:source==='melee'?.6:1;
      trauma[contact.bone]=Math.min(350,(trauma[contact.bone]||0)+amount*scale);
      const resistance=model.type==='brute'?1.45:model.type==='mutant'?1.25:1;
      if(trauma[contact.bone]>=threshold(part.name)*resistance)select(enemy,model,part.name,roots);
      if(lethal&&contact.region==='head'&&(amount>=115||source==='shotgun'&&trauma[contact.bone]>=68))select(enemy,model,'head',roots);
    }
  }
  const newHands=(enemy.lostHands||0)&~(previous?.lostHands||0);
  if(newHands&1)select(enemy,model,'leftHand',roots);
  if(newHands&2)select(enemy,model,'rightHand',roots);
  if(source==='grenade'&&exposure>.5&&Number.isFinite(blastDistance)){
    const force=amount/(model.type==='brute'?1.35:model.type==='mutant'?1.2:1);
    const side=(enemy.id||0)%2?'left':'right',other=side==='left'?'right':'left';
    if(lethal&&blastDistance<1.45&&force>=185){
      enemy.shattered=true;
      for(const name of ['jaw','head','neck','leftHand','rightHand','leftForearm','rightForearm','leftArm','rightArm',
        'leftFoot','rightFoot','leftShin','rightShin','leftThigh','rightThigh','tailTip','tail','torso','pelvis'])select(enemy,model,name,roots);
    }else if(force>=110&&blastDistance<3.8){
      select(enemy,model,side+'Forearm',roots);
      if(force>=145)select(enemy,model,other+'Foot',roots);
      if(lethal&&force>=160)select(enemy,model,other+'Arm',roots);
      if(lethal&&force>=195)select(enemy,model,side+'Shin',roots);
    }else if(force>=78&&blastDistance<4.5)select(enemy,model,side+'Hand',roots);
  }
  if(roots.length)enemy.partVersion=(enemy.partVersion||0)+1;
  return roots;
}
export function limbMovementScale(model,enemy){
  let missing=0;
  for(const side of ['left','right']){
    if(partMissing(model,enemy,side+'Shin'))missing++;
    else if(partMissing(model,enemy,side+'Foot'))missing+=.5;
    if(model.type==='k9'&&partMissing(model,enemy,side+'Forearm'))missing+=.5;
  }
  const g=damageGait(model,enemy);
  if(model.type==='crawler'||g.mode==='crawl')return Math.max(.075,Math.min(1,(model.type==='crawler'?1:.32)*(.20+.40*g.support)));
  if(g.mode==='kneel')return .43;
  return Math.max(.26,1-missing*.34);
}
export function limbAttackScale(model,enemy){
  let missing=0;
  for(const side of ['left','right'])if(partMissing(model,enemy,side+'Hand'))missing++;
  return model.type==='k9'?1:missing===2?.45:missing===1?.78:1;
}

// Damaged movement is derived from the actual remaining hierarchy rather
// than the most recent hit side. These values are fictional gameplay tuning.
export function damageGait(model,enemy){
  const legs=['left','right'].map(side=>partMissing(model,enemy,side+'Shin')?2:partMissing(model,enemy,side+'Foot')?1:0);
  const arms=['left','right'].map(side=>partMissing(model,enemy,side+'Forearm')?0:partMissing(model,enemy,side+'Hand')?.5:1);
  const loss=legs[0]+legs[1],support=arms[0]+arms[1];
  if(model.type==='k9')return {mode:loss+(2-support)>=3?'low':'walk',legs,arms,support};
  if(model.type==='crawler')return {mode:'crawl',legs,arms,support};
  const mode=loss>=3?'crawl':loss>=2&&legs.includes(2)?'kneel':loss>0?'limp':'walk';
  return {mode,legs,arms,support};
}
export function canUseCreatureSpecial(model,enemy){
  const g=damageGait(model,enemy);
  if(model.type==='mutant')return !partMissing(model,enemy,'rightHand')&&g.mode!=='crawl'&&g.mode!=='kneel';
  if(model.type==='k9')return g.legs[0]+g.legs[1]<2&&g.support>=1.5;
  return true;
}

// Effective stance height for coarse blast targeting and body contact. The
// detailed live shot intersection still uses the shared articulated pose.
export function stanceHeight(enemy){
  const height=enemy.height||1.88,mode=enemy.damageGaitMode;
  const target=mode==='crawl'?Math.min(height,.70):mode==='kneel'?height*.75:mode==='low'?height*.73:height;
  const from=enemy.damageHeightFrom??height;
  const t=Math.max(0,Math.min(1,enemy.damagePoseBlend??1));
  const blend=t*t*(3-2*t);
  return from+(target-from)*blend;
}

// A single classification drives the baked surface atlas and contact FX.
// Keep existing authored material palettes and atlas indices stable.
export function infectedSurfaceTile(model,cell){
  if(cell.gore)return 6;
  const skin=model.skin.includes(cell.color)||(model.type==='k9'&&cell.finish>=.7);
  return skin?(model.type==='k9'?5:1+model.rot):cell.finish<.58?7:0;
}
export function infectedSurfaceMaterial(model,cell){
  const tile=infectedSurfaceTile(model,cell);
  return cell.gear||tile===7?'gear':tile===0?'fabric':tile===5?'hide':tile===6?'exposed':'skin';
}
