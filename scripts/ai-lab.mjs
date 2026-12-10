import { runScenario, SCENARIOS } from './ai-lab-core.mjs';
const args=process.argv.slice(2);
function arg(key,fallback){const i=args.indexOf('--'+key);return i<0?fallback:args[i+1];}
const seconds=Number(arg('seconds','30')),seedList=arg('seeds','77,91,123').split(',').map(Number);
const selected=arg('scenario','all'),scenarios=selected==='all'?SCENARIOS:[selected];
const rounds=arg('round','11').split(',').map(Number),loadout=arg('loadout','standard'),compare=arg('compare','director');
if(rounds.some(r=>!Number.isInteger(r)||r<5||r>100)||seedList.some(n=>!Number.isInteger(n))||!['director','intelligence','authored'].includes(compare))throw Error('invalid arguments');
const rows=[];
for(const round of rounds)for(const seed of seedList)for(const scenario of scenarios)for(const enabled of [false,true]){
  rows.push(runScenario({scenario,seed,seconds,round,loadout,directorEnabled:compare!=='director'||enabled,intelligenceEnabled:compare!=='intelligence'||enabled,authoredEncounters:compare!=='authored'||enabled}));
}
console.log(JSON.stringify({version:2,conditions:{seconds,seeds:seedList,rounds,loadout,scenarios,compare},rows},null,2));
if(rows.some(r=>r.invalidPositions||r.accountingErrors||r.resourceErrors||r.offCameraShots||r.maxAlive>30))process.exitCode=1;
