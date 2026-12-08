import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import * as THREE from '../vendor/three.module.js';
import {Simulation} from '../src/simulation.js';
import {ActorSystem} from '../src/actors.js';
import {SPECIES} from '../src/infected-anatomy.js';

test('mixed-horde blast stress stays within combat budgets across presets',t=>{
  // Fixed encounter; wall-clock timing is informational rather than a
  // machine-dependent CI assertion. No WebGL/GPU is used by this fixture.
  for(const quality of ['low','high']){
    const sim=new Simulation({random:()=>.5,world:{bounds:{minX:-24,maxX:24,minZ:-24,maxZ:24},
      playerStart:{x:0,z:18},obstacles:[{minX:4,maxX:4.2,minY:0,maxY:3,minZ:-4,maxZ:4}]}});
    const actors=new ActorSystem(new THREE.Scene(),{simulation:sim,quality});
    sim.onEvent=e=>actors.event(e);sim.start();sim.phase='wave';sim.round=6;sim.unspawned=0;
    const types=Object.keys(SPECIES),samples=[],peak={};
    for(let i=0;i<24;i++){
      const type=types[i%types.length],profile=SPECIES[type];
      sim.enemies.push({...profile,id:i+100,type,x:(i%6-2.5)*1.4,z:Math.floor(i/6)*1.4-2,y:0,yaw:0,
        maxHealth:profile.health,health:profile.health,arrival:0,poseTime:0,phase:i*.13,appearanceSeed:i+21,
        hitFlash:0,stagger:0,impactTime:0,attackTimer:3,attackPose:0,action:null,actionTime:0,specialCooldown:0,
        stride:0,motion:0,deathAge:0,dead:false,wounds:[],woundVersion:0});
    }
    try{
      actors.update(0,{enemies:sim.enemies,player:sim.player});
      for(let tick=0;tick<90;tick++){
        if(tick===0||tick===20||tick===40){
          const x=tick===0?-2:tick===20?2:0;
          sim._explode({id:tick+500,x,y:.55,z:0});
        }
        const start=performance.now();
        sim._updateEnemies(.04);
        actors.update(.04,{enemies:sim.enemies,player:sim.player});
        samples.push(performance.now()-start);
        const stats=actors.combatStats();
        for(const [key,value] of Object.entries(stats)){
          assert.ok(Number.isFinite(value),key);peak[key]=Math.max(peak[key]||0,value);
        }
        assert.ok(stats.fragments<=actors.fragments.limit);
        assert.ok(stats.fragmentCells<=actors.fragments.renderLimit);
        assert.ok(stats.particles<=actors.maxParticles&&stats.sparks<=actors.maxSparks&&stats.smoke<=actors.maxSmoke);
        assert.ok(stats.contactQueries<=(quality==='low'?48:136));
        for(const piece of actors.fragments.pieces)assert.ok(Number.isFinite(piece.position.x+piece.position.y+piece.position.z));
      }
      assert.ok(sim.kills>0);assert.ok(peak.fragments>0);
      samples.sort((a,b)=>a-b);
      t.diagnostic(JSON.stringify({quality,frames:samples.length,headlessCPUmsP50:Number(samples[44].toFixed(2)),
        headlessCPUmsP95:Number(samples[Math.ceil(samples.length*.95)-1].toFixed(2)),peak}));
      actors.reset();assert.equal(actors.combatStats().actors,0);assert.equal(actors.combatStats().fragments,0);
    }finally{actors.dispose();}
  }
});
