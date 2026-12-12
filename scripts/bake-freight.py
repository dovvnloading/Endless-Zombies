"""Offline tileable bunker finishes. Requires Pillow and numpy, never shipped."""
from pathlib import Path
import numpy as np
from PIL import Image

out = Path(__file__).resolve().parents[1] / 'assets' / 'bunker-materials'
rng = np.random.default_rng(1945)


def grid(size):
    return np.meshgrid(*(2 * [(np.arange(size) + .5) / size]))


def field(u, v, w, h=None):
    """Periodic interpolated value noise, including the last half-texel."""
    h = h or w
    tile = rng.normal(size=(h, w))
    x, y = (u * w) % w, (v * h) % h
    i, j = x.astype(int), y.astype(int)
    a, b = x - i, y - j
    a, b = a*a*(3-2*a), b*b*(3-2*b)
    return (1-b)*((1-a)*tile[j, i] + a*tile[j, (i+1) % w]) + \
        b*((1-a)*tile[(j+1) % h, i] + a*tile[(j+1) % h, (i+1) % w])


def write(name, rgb):
    pic = Image.fromarray(np.clip(rgb, 0, 255).astype('uint8'))
    pic.save(out / (name + '.webp'), quality=89, method=6)


def masonry():
    # 2 metres, eight stretchers by twenty-four courses. Chipped arrises
    # and recessed pointing have independent colour and relief values.
    u, v = grid(1024)
    sand = rng.normal(size=u.shape)
    fine = field(u, v, 394)
    pits = field(u, v, 184)
    bloom = field(u, v, 42)
    damp = field(u, v, 5, 3) + field(u, v, 33, 6)*.4
    course = 24*v + .012*field(u, v, 14) + .008*pits
    row = np.floor(course).astype(int)
    joint = 8*u + .5*(row % 2) + .01*field(u, v, 10, 27)
    brick = rng.normal(size=(24, 8))[row % 24, np.floor(joint).astype(int) % 8]
    edge = np.minimum((.5-abs(joint % 1-.5))*128, (.5-abs(course % 1-.5))*1024/24)
    edge += .57*fine + .33*sand - np.maximum(0., pits+.48*bloom-.45)*2.7
    clay = np.clip((edge-1.9)/1.6, 0, 1)
    ridge = np.clip((edge-1.3)/4.3, 0, 1)
    salt = np.clip((.85*bloom+.62*pits+.3*fine-damp-1.65)*1.6, 0, 1)
    value = 15*brick + 9*bloom + 9*pits + 8*fine + 11*sand - 19*np.maximum(damp, 0)
    stone = np.stack([125+value, 91+value*.89, 72+value*.77], axis=-1)
    mortar = (83 + 17*fine + 9*pits + 13*sand - 11*damp)[..., None]*[1., .993, .91]
    color = (stone*clay[..., None] + mortar*(1-clay[..., None]))*(.73+.27*ridge[..., None])
    write('clinker', color*(1-salt[..., None]*.65) + (salt*(99+13*fine))[..., None])
    write('pointing', 56 + 136*ridge + 7*sand + 12*fine + 13*pits + 6*bloom + 8*brick*clay)


def hessian():
    u, v = grid(512)
    dirt = field(u, v, 8)
    grit = field(u, v, 43)
    warp = u*104 + .09*field(u, v, 42, 8)
    weft = v*96 + .08*field(u, v, 11, 41)
    a, b = np.cos(2*np.pi*warp), np.cos(2*np.pi*weft)
    over = np.cos(np.pi*warp)*np.cos(np.pi*weft)
    weave = 14*(a+b) + 19*over*(a-b) + 6*field(u, v, 258, 14)
    luminance = weave + 8*grit + 14*dirt + 12*rng.normal(size=u.shape)
    stain = np.clip(-dirt-.36*grit-.3, 0, 1)
    write('sacking', np.stack([145+luminance, 132+luminance, 98+luminance*.84], axis=-1)
          * (1-.44*stain)[..., None])


masonry()
hessian()
