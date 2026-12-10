import test from 'node:test';
import assert from 'node:assert/strict';
import { runScenario, SCENARIOS } from '../scripts/ai-lab-core.mjs';
test('lab runs six genuine movement/combat fixtures against both schedulers with fixed seeds',()=>{
  for(const scenario of SCENARIOS)for(const directorEnabled of [false,true]){
    const r=runScenario({scenario,seed:77,seconds:4,directorEnabled});
    assert.ok(r.spawned>0,scenario);
    assert.equal(r.accountingErrors,0,scenario);
    assert.equal(r.invalidPositions,0,scenario);
    assert.ok(r.maxAlive<=30);
    assert.equal(r.spawned+r.unspawned,r.budget);
    assert.ok(Number.isFinite(r.blockedMotionPercent+r.meanNearby+r.routeSearches));
  }
});
test('lab results are deterministic for a repeated seed and no combat is fabricated by the ghost',()=>{
  const options={scenario:'ghost',seed:91,seconds:6,directorEnabled:true};
  const a=runScenario(options),b=runScenario(options);
  assert.deepEqual(a,b);
  assert.equal(a.shots,0);assert.equal(a.kills,0);
  assert.ok(a.displacement>0);
});

test('runner fixture really traverses the authored loop rather than holding against a wall',()=>{
  const r=runScenario({scenario:'runner',seed:77,seconds:12,directorEnabled:false,loadout:'upgraded'});
  assert.ok(r.travelled>30);
  assert.ok(r.waypointVisits>=3);
  assert.ok(r.playerBlockedPercent<5);
});

test('the previously failing Dead Frequency fatal-tick pilot preserves wave accounting',()=>{
  const r=runScenario({scenario:'aggressor',seed:77,round:13,seconds:25,directorEnabled:true});
  assert.equal(r.accountingErrors,0);
  assert.equal(r.remaining,r.budget-r.kills);
});


test('paired round-fifteen intelligence comparison obeys budgets and camera limits',()=>{
  for(const scenario of ['runner','camper','doorway','ghost'])for(const intelligenceEnabled of [false,true]){
    const r=runScenario({scenario,seed:77,round:15,seconds:12,intelligenceEnabled});
    assert.equal(r.accountingErrors+r.invalidPositions+r.resourceErrors+r.offCameraShots,0,scenario);
    assert.ok(r.maxCutoffs<=2&&r.maxRoutes<=4&&r.maxObservations<=24);
  }
});

test('authored vs legacy pacing comparison exercises the same bounded AI lab and milestone variants',()=>{
  for(const authoredEncounters of [false,true]){
    const r=runScenario({scenario:'ghost',seed:77,round:10,seconds:12,authoredEncounters});
    assert.equal(r.accountingErrors+r.invalidPositions+r.resourceErrors+r.offCameraShots,0);
    assert.equal(r.authored,authoredEncounters);
    if(authoredEncounters){assert.equal(r.encounter,'containment');assert.ok(r.variants.warden>=1);assert.ok(r.maxSpecials<=1);}
    else {assert.equal(r.encounter,'fixed');assert.equal(r.variants.warden,undefined);}
  }
});
