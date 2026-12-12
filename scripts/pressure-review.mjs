// Compare time to contact, local crowding and damage on the full bunker.
// Stationary, default health, no input. Times start at the wave announcement.
import { Simulation } from '../src/simulation.js';
import { seededRandom,runScenario } from './ai-lab-core.mjs';
import { productionMap } from './bunker-fixture.mjs';

const world = productionMap();
const sim = new Simulation({world});
for(const round of [1,2,3,4,5,7,10,15]) {
  for (const seed of [77,91,123]) {
    sim.random = seededRandom(seed);
    sim.start();
    sim.round=round-1;
    sim._nextWave();
    let firstClose=null,firstHit=null,peakClose=0,peakLiving=0,peakFront=0;
    for(let frame=0;frame<1500&&sim.phase==='wave';frame++){
      sim.update(.04);
      let living=0,close=0,front=0;
      for(const e of sim.enemies) {
        if(e.dead)continue;
        living++;
        const dx=e.x-sim.player.x,dz=sim.player.z-e.z;
        if(!e.arrival && dz>Math.abs(dx) && dz<15 && sim._lineOpen(e,sim.player,.05))front++;
        if(!e.arrival && Math.hypot(e.x-sim.player.x,e.z-sim.player.z)<=5 && sim._lineOpen(e,sim.player,.05))close++;
      }
      if(living>30 || sim.waveSlot+sim.unspawned!==sim.remaining) throw Error('Invalid idle encounter');
      peakLiving=Math.max(peakLiving,living);
      peakFront=Math.max(peakFront,front);
      peakClose=Math.max(peakClose,close);
      if(close)firstClose??=sim.elapsed.toFixed(2);
      if(sim.player.health<100)firstHit??=sim.elapsed.toFixed(2);
    }
    console.log('Pressure',round,seed,firstClose,firstHit,peakClose,peakLiving,sim.phase,sim.elapsed.toFixed(2),'front',peakFront);
    // The existing lab's firing camper has a standard mid-game loadout.
    // Measure wave length and cleanup separately from idle contact time.
    const lab=runScenario({world,round,seed,scenario:'camper',seconds:90});
    if(lab.accountingErrors||lab.invalidPositions||lab.resourceErrors||lab.maxAlive>30)
      throw Error('Invalid camper encounter');
    console.log('Camper',round,seed,lab.maxAlive,lab.kills,lab.damage,lab.outcome,lab.duration);
  }
}
