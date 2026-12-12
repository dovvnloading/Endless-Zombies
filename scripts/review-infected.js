// Reproducible, real-size actors viewed from the production eye height.
// Kept out of the shipped game. Re-use the route review's single WebGL context.
const person=(id,occupation,decay,offset,range,yaw,seed,pose={})=>({
  id,appearanceSeed:seed,type:'shambler',occupation,decay,
  x:1+offset,y:0,z:12-range,yaw,health:74,maxHealth:74,motion:1,stride:1.71,
  poseTime:1.7,...pose,
});
const porter=(pose={},range=2.55,yaw=1.35)=>person(710,1,2,0,range,yaw,0x455662,pose);
const patient=(pose={},range=1.09,yaw=-.26)=>person(711,4,3,0,range,yaw,0x72b495,pose);
export const infectedViews={
  IntakeLine:[1.01,[
    person(714,0,0,-1.12,2.9,.35,0x1072af),porter({stride:.34},2.61,-.19),
    person(715,5,2,1.16,2.85,-.45,0x74a28f),
  ]],
  Close:[1.59,[patient({motion:.33})]],
  ReceiverFace:[1.61,[person(716,2,2,0,.92,.16,113,{motion:0})]],
  Lurch:[1.01,[porter()]],
  Pursuit:[.97,[person(721,3,2,-.58,2.61,.46,0x68af30,{type:'runner'}),
    person(722,5,3,.71,2.59,-.93,0x1476ce,{type:'runner',variant:'stalker',stride:3.03})]],
  Ground:[.46,[person(719,1,2,-.71,2.13,.89,0x43ab23,{type:'crawler'}),
    person(720,3,1,.66,2.24,-1.0,0x154b56,{type:'k9'})]],
  Heavy:[1.25,[person(723,0,0,-.81,3.22,.55,0x13ad44,{type:'brute',warden:true,variant:'warden'}),
    person(724,3,3,.77,3.42,-.49,0x220e2,{type:'mutant',action:'heave',actionTime:.32})]],
  Drawback:[1.34,[porter({action:'swipe',actionTime:.15,actionDuration:.35,motion:.12},1.8,.92)]],
  Strike:[1.34,[porter({action:'recover',attackPose:.38,motion:0},1.8,.92)]],
  After:[1.34,[porter({action:'recover',attackPose:.19,motion:0},1.8,.92)]],
};
for(let i=0;i<6;i++)infectedViews['Stride'+i]=[1,[porter({stride:i*Math.PI/3,poseTime:1.7+i*.2})]];
