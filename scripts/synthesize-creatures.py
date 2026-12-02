"""Render the bunker creatures' short mono movement and attack cues offline."""
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

RATE = 32000
TAU = 2*np.pi
rng = np.random.default_rng(909)
destination = Path(__file__).resolve().parents[1] / "assets" / "audio"


def time(seconds):
    return np.arange(round(seconds*RATE))/RATE


def band(signal, low, high):
    return sosfilt(butter(2, [low, high], btype="bandpass", fs=RATE, output="sos"), signal)


def rasp(t, pitch, throat, snout):
    air = rng.standard_normal(t.size)
    jitter = sosfilt(butter(1, 23, fs=RATE, output="sos"), air)
    phase = np.cumsum(pitch*(1+jitter*.58+.042*np.sin(TAU*27*t)))/RATE
    folds = np.maximum(0, np.sin(TAU*phase))**5
    folds *= .67+.33*np.sin(TAU*phase*.49+.4)
    drive = folds+.065*air
    return (band(drive, 64, 450)*.70 + band(drive, throat*.73, throat*1.27)*1.1
            + band(drive, snout*.84, snout*1.16)*.54 + band(air, 1350, 4700)*.037)


def burst(t, start, attack, tail):
    age = np.maximum(0, t-start)
    return (1-np.exp(-age/attack))*np.exp(-age/tail)


def write(name, voice):
    voice = band(voice, 44, 10400)
    for delay, gain in ((.041,.12),(.078,.07)):
        n = round(delay*RATE)
        voice[n:] += voice[:-n]*gain
    voice *= np.minimum(1,np.arange(voice.size)/160)*np.minimum(1,np.arange(voice.size)[::-1]/700)
    voice = .81*voice/max(np.max(abs(voice)),.01)
    sf.write(destination / (name+".ogg"), voice, RATE, format="OGG", subtype="VORBIS")


t = time(1.25)
air = rng.standard_normal(t.size)
grit = band(air, 740, 2800)*(.20+.80*np.maximum(0,np.sin(TAU*(26*t+19*t*t)))**2)
canvas = band(air, 115, 820)
drag = (.54*grit+.31*canvas)*(burst(t,.07,.026,.13)+.82*burst(t,.58,.04,.20))
for at in (.025,.064,.51,.555,.62):
    age = np.maximum(0,t-at)
    drag += .20*np.sin(TAU*(165*age+1300*age**2))*burst(t,at,.0017,.020)
write("crawler-drag", drag+rasp(t,54+4*np.sin(t*8),410,1180)*burst(t,.16,.12,.36)*.35)

t = time(.74)
growl = rasp(t,98+34*np.exp(-((t-.27)/.11)**2)-27*t, 620, 1700)
write("kennel-snarl", growl*(.36*burst(t,.006,.018,.19)+1.8*burst(t,.14,.009,.104)
                             +1.34*burst(t,.36,.006,.128)))

t = time(1.15)
strain = rasp(t,42+47*np.sin(np.minimum(1,t/.79)*1.5)**2,365,980)
strain += .38*rasp(t,53+12*t,530,1490)
age = np.maximum(0,t-.66)
iron = (.25*np.sin(TAU*382*age)+.10*np.sin(TAU*913*age))*burst(t,.66,.003,.075)
write("mutant-strain", strain*(.75*burst(t,.005,.11,.55)+1.3*burst(t,.55,.065,.17))+iron)
