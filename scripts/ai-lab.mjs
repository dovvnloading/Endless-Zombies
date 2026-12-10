import { runScenario, SCENARIOS } from './ai-lab-core.mjs';
const args=process.argv.slice(2);
function arg(key,fallback){const i=args.indexOf('--'+key);return i<0?fallback:args[i+1];}
const seconds=Number(arg('seconds','30')),seedList=arg('seeds','77,91,123').split(',').map(Number);
const selected=arg('scenario','all'),scenarios=selected==='all'?SCENARIOS:[selected];
const round=Number(arg('round','11')),loadout=arg('loadout','standard');
if(!Number.isInteger(round)||round<11||round>100||seedList.some(n=>!Number.isInteger(n)))throw Error('invalid round or seed');
const rows=[];
for(const seed of seedList)for(const scenario of scenarios)for(const directorEnabled of [false,true]){
  rows.push(runScenario({scenario,seed,seconds,round,directorEnabled,loadout}));
}
console.log(JSON.stringify({version:1,conditions:{seconds,seeds:seedList,round,loadout,scenarios,baseline:'same AI, fixed wave scheduler',treatment:'bounded wave director'},rows},null,2));
if(rows.some(r=>r.invalidPositions||r.accountingErrors||r.maxAlive>30))process.exitCode=1;
