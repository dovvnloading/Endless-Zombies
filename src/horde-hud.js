// Pure HUD copy: keep the finite budget distinct from contacts actually in play.
export function hordeHud(horde,next) {
  if (!horde) return { primary:null,secondary:next?`NEXT · ${next.name}`:'',phase:'preview' };
  const suffix={
    lull:`LULL ${horde.seconds}s`,warning:`INBOUND ${horde.seconds}s`,surge:'SURGE',
    holding:'HOLD',blocked:'RETRY',cleanup:'SWEEP'
  }[horde.phase];
  return { primary:`${horde.active+horde.pending} LEFT · ${horde.active} ACTIVE`,
    secondary:`${horde.short} ${horde.group}/${horde.groups} · ${suffix}`,phase:horde.phase,
    ...(horde.warden?{warden:{
      queued:'WARDEN INBOUND',active:'WARDEN ACTIVE',signaling:'SIGNAL · INTERRUPT',
      jammed:'SIGNAL DISRUPTED',spent:'SIGNAL SENT',eliminated:'WARDEN DOWN',absent:'NO WARDEN CONTACT'
    }[horde.warden],wardenState:horde.warden}:{}) };
}

export function hordeWarningText(horde,reason) {
  return reason==='capacity'
    ? `${horde.name}: reinforcements resuming, group ${horde.group} of ${horde.groups}. ${horde.pending} ${horde.pending===1?'contact':'contacts'} still to arrive this wave.`
    : `${horde.name}: group ${horde.group} of ${horde.groups} inbound.`;
}
