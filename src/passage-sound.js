// Short positional effects on the existing game bus. No extra loop, decoded
// sample or deferred callback survives a return to the menu.
export function playPassage(audio,event){
  const pan=audio._eventPan(event);
  function scrape(delay,frequency,endFrequency,duration,volume,attack=.006,position=pan,kind='pink'){
    audio._noise({kind,type:'bandpass',frequency,endFrequency,duration,volume,attack,pan:position,delay,wet:.55});
  }
  function ring(delay,hz,end,duration,volume,attack=.009,position=pan){
    audio._tone(hz,{end,duration,volume,attack,delay,pan:position,wet:.7,type:'triangle'});
  }
  switch(event.id){
    case 'trolley':
      scrape(0,740,1860,1.12,.048,.21);
      ring(.08,592,350,.98,.022,.19);
      for(const t of [.28,.57,.81,1,1.14]){
        scrape(t,1150,210,.086,.062);
        ring(t,161,124,.19,.028);
      }
      scrape(1.24,340,77,.57,.13,.01,pan*.53,'brown');
      scrape(1.51,1660,420,1.42,.043,.31);
      break;
    case 'carrier':
      // The second bank answers the first in a slightly lower register.
      for(const [t,p] of [[0,pan],[1.31,-pan*.78]]){
        scrape(t,3420,965,.39,.044,.003,p);
        ring(t+.11,t?427:474,t?403:439,.87,.023,.11,p);
        ring(t+.17,89,69,.78,.032,.22,p);
        scrape(t+.88,1880,380,.11,.076,.006,p);
      }
      break;
    case 'sump':
      scrape(0,1140,330,.95,.092,.18);
      for(const t of [.32,.44,.65,2.22,2.38]){
        ring(t,147,310,.09,.041);
        scrape(t,3200,940,.29,.053);
      }
      scrape(2.27,361,64,.73,.14,.024,pan,'brown');
      break;
    case 'breath':
      scrape(.14,380,1770,1.48,.048,.58);
      ring(.26,101,132,1.37,.017,.61);
      scrape(1.79,1340,285,1.92,.075,.13);
      scrape(2.96,2810,410,.27,.049);
      break;
    case 'cot':
      scrape(.07,1440,350,.64,.056,.12);
      ring(.56,294,178,.52,.026);
      for(const t of [.78,.95,1.89]){
        scrape(t,901,184,.2,.059);
        ring(t,574,528,.48,.015);
      }
      scrape(1.84,310,94,.61,.091,.01,pan,'brown');
      break;
    case 'porter':
      for(const t of [0,.4,1.51]){
        ring(t,117,54,.27,.053);
        scrape(t,265,118,.23,.104,.003,pan,'brown');
        scrape(t+.06,2900,1200,.12,.041);
      }
      ring(1.58,434,768,.42,.018,.12);
      break;
    case 'footfall':
      for(let i=0;i<8;i++){
        const t=i*.31;
        const p=audio._eventPan({x:event.fromEast?10.2+i*.97:17-i*.97,z:-30+(i%2?.12:-.12)});
        scrape(t,429,130,.16,.034+i*.008,.007,p,'brown');
        scrape(t+.08,2100,380,.15,.017+i*.004,.017,p);
      }
      break;
    case 'thunder':
      scrape(.52,1760,268,.78,.076,.019);
      scrape(.64,240,49,4.32,.156,.046,pan,'brown');
      scrape(1.39,154,59,3.81,.132,.42,-pan,'brown');
      ring(1.04,64,38,2.97,.035,.32);
      break;
  }
}
