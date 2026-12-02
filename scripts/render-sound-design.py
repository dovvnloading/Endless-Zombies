"""Render Dead Signal's ambient mixes and mechanical Foley. Requires numpy, scipy, soundfile."""
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'audio'
RATE = 32000
rng = np.random.default_rng(1945)


def timeline(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def noise(t, low, high):
    filt = butter(2, [low, high], btype='bandpass', fs=RATE, output='sos')
    signal = sosfilt(filt, rng.standard_normal(len(t)))
    return signal / max(.001, np.std(signal))


def strike(seconds, modes, grit, band, decay, attack=.002):
    t = timeline(seconds)
    body = sum(weight * np.sin(2*np.pi*freq*t) * np.exp(-t/tail) for freq, weight, tail in modes)
    return (1-np.exp(-t/attack)) * (body + grit*noise(t, *band)*np.exp(-t/decay))


def place(track, source, when, gain=1., pan=0.):
    # Wrap room reflections and tails across the loop boundary.
    indices = (round(when*RATE) + np.arange(len(source))) % len(track)
    if track.ndim == 1:
        track[indices] += gain*source
    else:
        angle = (pan+1)*np.pi/4
        track[indices] += gain*source[:, None]*np.array([np.cos(angle), np.sin(angle)])


def save(name, track, peak=.67):
    result = track * peak / np.max(np.abs(track))
    channels = 1 if result.ndim == 1 else result.shape[1]
    with sf.SoundFile(ROOT / (name+'.ogg'), 'w', RATE, channels, format='OGG', subtype='VORBIS') as output:
        for start in range(0, len(result), 4096):
            output.write(result[start:start+4096])


def echo(track, source, when, level, pan):
    for delay, amount, side in [(0, 1, pan), (.061, .23, -pan), (.139, .12, pan*.5), (.245, .055, -pan*.6)]:
        place(track, source, when+delay, level*amount, side)


def field(name):
    signal, rate = sf.read(ROOT.parents[1] / 'production' / 'audio-sources' / (name+'.ogg'))
    assert rate == RATE and signal.ndim == 1
    return signal


def room(name, seconds):
    t = timeline(seconds)
    stereo = np.zeros((len(t), 2))
    phase = 2*np.pi*t/seconds
    for channel, shift in enumerate([0., .38]):
        if name == 'bunker-air':
            # Roof wind and two modes of a long, unpowered service duct.
            layer = .052*noise(t, 61, 430)*(.64+.24*np.cos(2*phase+shift))
            layer += .034*np.sin(2*np.pi*53*t+.26*np.sin(phase+shift))
            layer += .013*np.sin(2*np.pi*107*t+.5*np.sin(3*phase+shift))
        elif name == 'furnace-draft':
            convection = .64+.18*np.cos(3*phase+shift)+.13*np.sin(7*phase)
            layer = convection*(.12*noise(t, 55, 280)+.025*noise(t, 710, 2100))
            layer += .022*np.sin(2*np.pi*77*t+.7*np.sin(2*phase))
        else:
            # The motor's shaft, fan blades and a loose bearing have separate periods.
            motor = 2*np.pi*25*t+.6*np.sin(3*phase)+shift*.2
            layer = .056*np.sin(2*motor)+.036*np.sin(4*motor)+.015*np.sin(8*motor)
            layer += .04*noise(t, 140, 830)*(.8+.2*np.sin(5*motor))
            layer += .011*noise(t, 1300, 2800)*np.maximum(0, np.sin(motor))**15
        # Quiet only the wideband seam over 20 ms; the room's accents wrap naturally.
        edge = round(.020*RATE)
        layer[:edge] *= np.linspace(0, 1, edge)
        layer[-edge:] *= np.linspace(1, 0, edge)
        stereo[:, channel] = layer
    if name == 'bunker-air':
        for sec, pan in [(2.3,-.76),(11.1,.4),(11.75,.36),(25.7,-.25),(39.2,.70)]:
            echo(stereo, field('pipe-drop'), sec, .23, pan)
        for sec, pan in [(6,-.6),(29,.35),(45,-.2)]:
            echo(stereo, field('door-wind'), sec, .18, pan)
    elif name == 'furnace-draft':
        for sec, pan, gain in [(1,-.3,.33),(7,.4,.21),(18,.1,.38),(27,-.45,.28),(33,.05,.14)]:
            echo(stereo, field('kiln-ash'), sec, gain, pan)
    else:
        for sec, pan in [(3.8,.4),(17.4,-.3),(31.2,.2)]:
            echo(stereo, field('cabinet'), sec, .31, pan)
    save(name, stereo, .65)


def mechanical(name, duration, parts):
    track = np.zeros(len(timeline(duration)))
    for when, modes, amount, band, decay in parts:
        tone = strike(min(duration-when, max(.10, decay*7)), modes, amount, band, decay)
        place(track, tone, when)
    track[-160:] *= np.linspace(1, 0, 160)
    save(name, track, .68)


def render_foley():
    # Tune the contacts by material and mass. Each gesture has its own contact sequence.
    steel = [(780,.33,.019),(1355,.19,.035),(2740,.12,.029)]
    latch = [(375,.46,.028),(1280,.21,.021)]
    spring = [(1150,.22,.041),(2240,.19,.025)]
    brass = [(2440,.32,.046),(3950,.22,.039)]
    hollow = [(188,.34,.053),(528,.23,.029)]
    def part(at, modes, amount, low, high, decay):
        return at, modes, amount, (low, high), decay
    mechanical('mag-out',.24,[part(0,latch,.32,600,2900,.012),part(.045,[],.17,900,2500,.037)])
    mechanical('mag-seat',.18,[part(0,hollow,.32,220,1700,.019),part(.035,steel,.22,1200,3900,.01)])
    mechanical('bolt-travel',.21,[part(0,spring,.30,1250,4300,.037),part(.081,latch,.29,400,3000,.015)])
    mechanical('shell-feed',.14,[part(0,brass,.20,1300,3900,.014),part(.043,spring,.16,2000,5400,.009)])
    mechanical('pump-slide',.35,[part(0,hollow,.29,380,1350,.041),part(.115,steel,.24,700,2300,.028),part(.21,latch,.25,510,3200,.015)])
    mechanical('selector',.10,[part(0,latch,.16,880,3000,.009),part(.018,spring,.09,1400,2800,.007)])
    mechanical('manual-paper',.27,[part(0,[],.26,1250,4300,.024),part(.054,[],.19,710,2900,.040),part(.11,[],.08,1900,5100,.023)])
    mechanical('impact-steel',.32,[part(0,[(490,.22,.055),(1106,.30,.068),(2537,.19,.042)],.54,1300,6400,.009)])
    mechanical('impact-wood',.23,[part(0,hollow,.48,280,1350,.018),part(.026,[],.32,1450,5300,.024)])
    mechanical('impact-canvas',.19,[part(0,[(83,.4,.04)],.41,170,690,.035),part(.018,[],.13,650,1560,.023)])
    for name, modes, band in [('stone',[(96,.59,.042),(215,.18,.035)],(950,3950)),
                             ('rail',[(154,.41,.041),(564,.29,.067),(1303,.16,.062)],(850,3300)),
                             ('water',[(86,.32,.036),(252,.14,.028)],(480,2400))]:
        parts=[part(0,modes,.35,*band,.024),part(.055,[],.25,*band,.039)]
        if name=='water':
            parts.extend(part(at,[(770+idx*125,.25,.017)],.12,650,1900,.013) for idx,at in enumerate([.088,.112,.17]))
        mechanical('step-'+name+'-return',.34,parts)


if __name__ == '__main__':
    for title, length in [('bunker-air',48),('furnace-draft',36),('generator-drive',40)]:
        room(title,length)
    render_foley()
