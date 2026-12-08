import {surfaceProfile,fragmentContactResponse} from './surface-response.js';
/** Sample library for the Kaltvar bunker. Room beds have their own persistent voices. */
export const productionEffects = [
  'step-stone', 'step-rail', 'step-water', 'step-stone-return', 'step-rail-return', 'step-water-return',
  'vault-playback', 'gear', 'lamp', 'equip', 'player-breath', 'selector', 'manual-paper',
  'repair', 'ammo', 'medic', 'salvage', 'upgrade', 'alert-denied',
  'grenade-cast', 'grenade-bounce', 'wall-chip', 'impact-steel', 'impact-wood', 'impact-canvas', 'blade-hit', 'fall',
  'report-pistol', 'report-smg', 'report-shotgun', 'mag-out', 'mag-seat', 'bolt-travel', 'shell-feed', 'pump-slide',
  'runner', 'shambler', 'brute', 'spawn', 'wave', 'clear', 'signal-loss',
];

export const roomBeds = [
  { key: 'bunker-air', level: .15 },
  { key: 'archive-drive', x: 0, z: -85, reach: 29, level: .27 },
  { key: 'furnace-draft', x: 7, z: -13.9, reach: 16, level: .36 },
  { key: 'generator-drive', x: -14, z: -16, reach: 19, level: .34 },
];
const roomBedFade = .28;
export const roomBedTail = roomBedFade * 5;

export class BunkerAmbience {
  constructor(context, output, buffers) {
    this.context = context;
    this.output = output;
    this.buffers = buffers;
    this.voices = new Map();
  }

  update(player, power, age) {
    for (const bed of roomBeds) {
      if (bed.key === 'generator-drive' && !power) continue;
      const buffer = this.buffers.get(bed.key);
      if (!buffer) continue;
      let voice = this.voices.get(bed.key);
      const dx = (bed.x ?? player.x) - player.x, dz = (bed.z ?? player.z) - player.z;
      const distance = Math.hypot(dx, dz);
      const gain = bed.level * (bed.reach ? Math.max(0, 1 - distance / bed.reach) ** 1.5 : power ? .55 : 1);
      if (!voice) {
        if (gain < .002) continue;
        const source = this.context.createBufferSource(), level = this.context.createGain();
        const pan = this.context.createStereoPanner?.();
        source.buffer = buffer;
        source.loop = true;
        level.gain.value = 0;
        source.connect(level);
        if (pan) level.connect(pan).connect(this.output);
        else level.connect(this.output);
        source.start(0, age % buffer.duration);
        voice = { source, level, pan };
        this.voices.set(bed.key, voice);
      }
      const now = this.context.currentTime;
      if (voice.lastGain !== gain) {
        voice.level.gain.setTargetAtTime(gain, now, roomBedFade);
        voice.lastGain = gain;
        voice.silentSince = gain === 0 ? age : undefined;
      }
      // After five envelope time constants the inaudible room can stop.
      // The global room clock restores its phase if the player returns.
      if (voice.silentSince !== undefined && age - voice.silentSince >= roomBedTail) {
        this.stopVoice(voice);
        this.voices.delete(bed.key);
        continue;
      }
      if (voice.pan && bed.reach) {
        const side = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(distance, 1);
        const pan = side * .76;
        if (voice.lastPan !== pan) { voice.pan.pan.setTargetAtTime(pan, now, .13); voice.lastPan = pan; }
      }
    }
  }

  stopVoice({source, level, pan}) {
    source.stop();
    source.disconnect();
    level.disconnect();
    pan?.disconnect();
  }

  stop() {
    for (const voice of this.voices.values()) this.stopVoice(voice);
    this.voices.clear();
  }
}

const stationSound = {
  ammo: 'ammo', health: 'medic', medic: 'medic', upgrade: 'upgrade', armor: 'gear',
  weapon: 'equip', smg: 'equip', shotgun: 'equip', pistol: 'equip',
};
const pickupSound = { ammo: 'ammo', health: 'medic', points: 'salvage' };

export function playProductionEvent(audio, event) {
  switch (event.type) {
    case 'shoot': {
      const weapon = event.weaponId || event.weapon || 'pistol';
      audio.play('report-' + weapon, weapon === 'smg' ? .34 : .48, null, .045);
      const materials=new Set();
      for(const impact of event.traces||[]){
        if(impact.impact!=='world')continue;
        const key=surfaceProfile(impact.material).cue;
        if(materials.has(key))continue;
        materials.add(key);
        const incidence=impact.contact?.incidence??1;
        audio.play(key,.24+incidence*.09,impact.end,.13,false,1.12-incidence*.12);
        if(materials.size>=2)break;
      }
      break;
    }
    case 'kill': audio.play('fall', .39, event, .28); break;
    case 'fragmentcontact': {
      const response=fragmentContactResponse(event.material,event.speed);
      const mass=Number.isFinite(event.mass)?Math.max(.08,Math.min(2.7,event.mass)):1;
      const gain=response.level*Math.min(1.2,.65+Math.sqrt(mass)*.32);
      audio.play(response.cue,gain,event,.16,false,response.rate);
      break;
    }
    case 'bodycontact': {
      const speed=Math.max(0,Math.min(8.5,event.speed||0));
      audio.play('fall',.12+speed*.035,event,.14,false,.88+speed*.022);
      if(event.kind==='wall'&&speed>1.8)audio.play('wall-chip',.12+speed*.017,event,.16);
      if(event.kind==='body'&&speed>1.4)audio.play('gear',.13+speed*.017,event,.16);
      break;
    }
    case 'spawn': audio.play('spawn', .33, event, 2.3); break;
    case 'melee': if (event.hit) audio.play('blade-hit', .44, null, .22); break;
    case 'grenade': audio.play('grenade-cast', .34); break;
    case 'grenadebounce': audio.play('grenade-bounce', Math.min(.46, .12 + event.speed * .023), event, .105); break;
    case 'vaultact':
      audio.play(event.stationType === 'playback' ? 'vault-playback' : 'bolt-travel',event.stationType === 'playback' ? .72 : .36,event,.2);
      break;
    case 'repair': audio.play('repair', .42, event, .28); break;
    case 'purchase': {
      const key = stationSound[event.stationType] || (event.weapon && 'equip');
      if (key) audio.play(key, .39, null, .23);
      break;
    }
    case 'pickup': audio.play(pickupSound[event.pickupType] || 'salvage', .36, event, .15); break;
    case 'notice': audio.play('alert-denied', .23, null, .75); break;
    case 'switch': audio.play('equip', .30, null, .18); break;
    case 'flashlight': audio.play('lamp', .29, null, .08); break;
    case 'aim': audio.play('gear', .16, null, .38); break;
    case 'wave': audio.play('wave', .30, null, 1.5); break;
    case 'roundclear': audio.play('clear', .29, null, 1.5); break;
  }
}
