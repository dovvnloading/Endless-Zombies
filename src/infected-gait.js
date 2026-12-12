// Distance drives the support phase. Only the simulation advances distance or
// time. A second sample for a shot, a paused frame or a shadow is identical.
const tau=2*Math.PI;
const unit=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{x=unit(x);return x*x*(3-2*x);};
const mix=(a,b,w)=>a+(b-a)*w;
const wrap=x=>x-Math.floor(x);
const sides=['left','right'];

// Toe breaks last and heel strikes first. In between, keep a sole fixed in
// world space, including the change in ankle height as the boot rolls.
function footPath(out,u,length,duty,weight,reach,clearance,rest,drag,run){
  const t=unit((u-duty)/(1-duty));
  const air=Math.sin(Math.PI*t);
  const push=smooth((u-duty+.13)/.13)*(1-smooth(t/.78));
  const heel=(1-smooth(u/.105))+smooth((t-.75)/.25);
  const pitch=(push*(run?.77:.48)+air*(run?.54:.23)-.16*heel)*(drag?.45:1)*weight;
  // Cubic Hermite return with the same backwards velocity at both endpoints.
  const step=length*(duty*.47-u+smooth(t));
  const edge=pitch>0?.183:-.079;
  const c=Math.cos(pitch),s=Math.sin(pitch);
  out.z=mix(rest,step+reach,weight)+.097*s+edge*(1-c);
  out.height=.097*c+edge*s+clearance*air*air*weight;
  out.pitch=pitch;
}

// Positive flexion folds a human knee backwards. The ankle pivot sits a
// little ahead of the shank. Account for that offset instead of lengthening
// the shin, and solve in the pelvis frame so hip rotation doesn't drag feet.
function placeLeg(thigh,shin,boot,target,root){
  const a=-shin.y,b=Math.hypot(boot.y,boot.z);
  const drop=root.y+thigh.y-target.height;
  const z=target.forward,x=target.lateral;
  const flex=Math.acos(Math.min(1,Math.max(-1,(drop*drop+z*z+x*x-a*a-b*b)/(2*a*b))));
  const along=a+b*Math.cos(flex);
  thigh.rz=Math.asin(Math.max(-.46,Math.min(.46,x/Math.max(.13,along))));
  thigh.rx=-Math.atan2(z,drop)-Math.atan2(b*Math.sin(flex),along*Math.cos(thigh.rz));
  shin.rx=flex+Math.atan2(boot.z,-boot.y);
  // Counter-rotate the foot in the local frame. Correct roll on the loaded
  // foot first, then allow a small natural toe-out on the unloaded side.
  boot.rx=target.pitch-shin.rx-thigh.rx;
  boot.ry=Math.sign(thigh.x)*.072-root.ry+thigh.rz*Math.sin(thigh.rx-target.pitch);
  boot.rz=-thigh.rz*Math.cos(thigh.rx-target.pitch);
}

export function poseBiped(model,enemy,p,t,moving,breath,load,drive,follow) {
  const root=p('pelvis'),chest=p('torso'),neck=p('neck'),head=p('head'),jaw=p('jaw');
  const fast=model.type==='runner',heavy=model.type==='brute',mutant=model.type==='mutant';
  const style=model.gaitStyle,side=model.side;
  const lame=enemy.lameSide||0, drag=lame||(!fast&&!heavy&&!mutant&&style===1?side:0);
  const length=(fast?1.66:heavy?1.13:mutant?1.19:drag?1.03:style===3?1.27:1.16)*(.95+.05*model.build);
  const duty=fast?.411:drag?.619:heavy?.602:.573;
  const u=wrap(model.phase/tau+(enemy.stride||0)/(4.2*model.scale*length));
  const a=tau*u;
  const sway=Math.sin(a-.17)*moving, twist=Math.cos(a-.16)*moving;
  const loadSide=drag?Math.max(0,-sway*drag):0;
  const turn=enemy.turnLean||0;
  const striking=mutant&&enemy.weakArm!==1?1:enemy.weakArm?-enemy.weakArm:
    ((enemy.strikeIndex||0)&1)?-side:side;
  const emerging=smooth((enemy.arrival||0)/.46);
  const stalk=enemy.action==='stalkhold'?smooth((.75-enemy.actionTime)/.17)*smooth(enemy.actionTime/.17):0;
  const weight=moving*(1-drive*.74);
  const burst=fast?smooth(moving):0;
  const drop=fast?.098:heavy?.055:.036;
  const compression=.5+.5*Math.sin(a*2+(fast?-.48:1.48));
  root.y=.862-.006*breath-moving*(drop*compression+(fast?.034:0))
    -loadSide*(lame?.091:.052)-.085*stalk-.13*emerging-.062*load-.043*drive-.048*follow;
  root.x=-(heavy?.043:fast?.019:.031)*sway+.014*turn-.023*striking*load;
  root.z=-.025-.035*burst-.046*load+.088*drive+.031*follow;
  root.ry=(fast?.155:.107)*twist+.07*turn+striking*(.17*load-.145*drive);
  const targets=model.footTargets??=[{},{}],cos=Math.cos(root.ry),sin=Math.sin(root.ry);
  for(let i=0;i<2;i++){
    const name=sides[i],s=i*2-1,thigh=p(name+'Thigh'),target=targets[i];
    const bad=s===drag;
    const rest=s*side*(heavy?.128:.095)+s*striking*(.052*load+.068*drive);
    const clearance=bad?.022:fast?.238:heavy?.087:.113;
    footPath(target,wrap(u+.5*i),length,duty,weight,bad?-.055:fast?.023:0,clearance,rest,bad,fast);
    const x=s*(heavy?.168:mutant?.142:fast?.084:.117)-root.x;
    const z=target.z-root.z;
    target.lateral=x*cos-z*sin-thigh.x;
    target.forward=x*sin+z*cos;
    const leg=-p(name+'Shin').y+Math.hypot(p(name+'Foot').y,p(name+'Foot').z)-.001;
    root.y=Math.min(root.y,target.height-thigh.y+
      Math.sqrt(Math.max(.04,leg*leg-target.forward**2-target.lateral**2)));
  }
  for(let i=0;i<2;i++){
    const name=sides[i];
    placeLeg(p(name+'Thigh'),p(name+'Shin'),p(name+'Foot'),targets[i],root);
  }

  // A loaded hip leads the rib cage. Shoulder girdle, neck and head oppose
  // the twist with different delays, keeping the eyes level during pursuit.
  const hunch=fast?.24:mutant?.315:heavy?.20:[.31,.20,.245,.16][style];
  const pitch=hunch+.18*burst+.26*stalk+.34*emerging+.023*breath+
    .041*moving*Math.sin(2*a-.58)+.11*loadSide-.145*load+.195*drive+.17*follow;
  chest.rx=pitch;
  chest.ry=-(fast?.386:heavy?.156:.225)*Math.cos(a-.39)*moving+.105*turn+
    side*(style===2?.09:.026)+striking*(.44*load-.325*drive-.37*follow);
  chest.rz=model.cant*.7+(mutant?-.143:.0)+.052*sway-.095*turn+drag*.115*loadSide+
    striking*(-.085*load+.075*follow);
  chest.z+=.027+.052*drive+.017*follow;
  chest.y-=.018*burst+.021*load;
  neck.rx=.24+.13*burst+.08*breath+.12*emerging;
  neck.ry=-.27*chest.ry+.07*turn;
  neck.rz=-.35*chest.rz;
  neck.z+=.036+.029*drive+.015*burst;
  head.rx=-.86*pitch-neck.rx+.043*breath+.042*moving*Math.sin(a*2-1.04)
    -.09*drive+.135*follow+(style===0?.061:0);
  head.ry=-(root.ry+chest.ry+neck.ry)*.83+.155*turn+.047*Math.sin(t*.87+model.phase);
  head.rz=side*(style===1?.138:style===2?-.071:.047)-.51*chest.rz+.034*Math.sin(a-.59)*moving;
  jaw.rx=.119+model.rot*.038+.047*breath+.072*burst+.195*load+.285*drive+.13*follow;
  if(model.injury==='tornJaw'||model.second==='tornJaw'){jaw.rz=side*.149;jaw.rx+=.12;}
  const crooked=model.injury==='brokenWrist'||model.second==='brokenWrist';
  const hammer=mutant&&enemy.action==='heave';
  for(let i=0;i<2;i++){
    const name=sides[i],s=2*i-1,arm=p(name+'Arm'),fore=p(name+'Forearm'),hand=p(name+'Hand');
    const lead=s===striking,weak=enemy.weakArm===s||(crooked&&side===s);
    const same=s===side,dragging=weak||(!fast&&same&&(style===2||style===1));
    const swing=Math.cos(a-.28)*s*moving,lag=Math.cos(a-.69)*s*moving;
    // Arms swing against the loaded leg. One is often guarding an injury,
    // searching ahead, or hanging loose. Never mirror the two wrists.
    const reach=fast?.27:heavy?.24:mutant?(s>0?.10:.64):same?[.84,.06,.11,.46][style]:[.18,.62,.74,.32][style];
    arm.y+=.011*sway*s-(dragging?.041:0)-.015*breath+.021*lead*drive;
    arm.z+=.019+.025*swing+(lead?.06:-.018)*drive;
    arm.rx=-pitch*.77-(dragging?.025:reach)-swing*(dragging?.16:fast?.93:heavy?.31:.375)
      -.05*breath+.21*stalk;
    arm.rz=s*((fast?.23:.135)-.069*lag+(dragging?-.044:.045)+.07*stalk);
    arm.ry=-s*(.106+.085*lag+.08*breath);
    fore.rx=dragging?-.19-.085*lag:fast?-1.23-.23*lag:heavy?-.55-.14*lag:
      -(same?.37:style===3?.96:.61)-.19*lag-.04*breath;
    fore.rz=-s*(dragging?.073:.115);
    hand.rx=(dragging?.55:fast?.12:.32)+.16*s*moving*Math.cos(a-.97)+.077*breath;
    hand.rz=s*(dragging?.34:.084);hand.ry=s*(dragging?.52:.26);
    if(lead){
      arm.rx=mix(arm.rx,hammer?-2.79:-.09-pitch,load);
      arm.rz=mix(arm.rz,s*(hammer?.65:1.01),load);
      arm.ry=mix(arm.ry,s*.37,load);
      fore.rx=mix(fore.rx,hammer?-.61:-1.12,load);
    }else{
      arm.rx-=.65*load;arm.rz+=s*.13*load;
    }
    // At contact aim along +Z, *after* the spine pitch. The trailing arm
    // arrests the fall. The wrist continues across the body on the recoil.
    arm.rx=mix(arm.rx,-pitch-(lead?1.51:1.19),drive);
    arm.rz=mix(arm.rz,s*(lead?.08:.44),drive);
    arm.ry=mix(arm.ry,s*(lead?.11:.42),drive)-s*.39*follow;
    fore.rx=mix(fore.rx,lead?-.102:-.39,drive)-.29*follow;
    fore.rz=mix(fore.rz,-s*.07,drive);
    hand.rx=mix(hand.rx,-.12,drive)+.43*follow;
    hand.rz+=s*.19*follow;
  }
}
