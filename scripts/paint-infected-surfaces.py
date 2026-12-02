"""Paint eight repeatable material fields for the infected at 256 texels per tile.

R stores relief/grain, G stores staining, and B stores fibres, fissures or veins.
The game supplies the individual's colours and directional light.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

SIZE = 256
rng = np.random.default_rng(19450817)
y, x = np.mgrid[:SIZE, :SIZE]


def field(radius):
    a = gaussian_filter(rng.standard_normal((SIZE, SIZE)), radius, mode="wrap")
    return (a-a.mean()) / max(a.std(), 0.00001)


def packed(relief, stain, fibre):
    return (np.clip(np.dstack((relief, stain, fibre)), 0, 1)*255).astype("uint8")


def weave():
    warp = np.sin(x*np.pi/2 + field(7)*.42)*np.cos(y*np.pi/4)
    weft = np.cos(y*np.pi/2 + field(9)*.26)*np.sin(x*np.pi/4)
    twill = (np.sin((x-y)*np.pi/5.82 + field(4)*.28)+1)*.5
    salt = np.clip(field(20)*.64-.21, 0, 1)
    fray = np.clip(field(1)*.54+.09, 0, 1)*np.clip(field(11)-.25, 0, 1)
    return packed(.47+warp*.17+weft*.13+twill*.10+field(.6)*.055,
                  .30+salt*.5+field(6)*.09, fray)


def dermis(stage):
    # Warp larger vessels first, then branch smaller capillaries off them.
    channels = field(12-stage*1.6)+field(4)*.27
    thin = np.exp(-np.abs(channels)*12)
    tributaries = np.exp(-np.abs(field(4)+channels*.67)*9)*np.clip(1-np.abs(channels), 0, 1)
    mottling = field(20)*.17 + field(6)*.09
    pores = np.minimum(field(.58), 0)*.074
    vein = thin*.70+tributaries*.52
    grain = .56 + field(2)*.065 + pores - vein*.13
    if stage == 1:
        grain += np.maximum(field(6), 0)*.09
    if stage == 3:
        crease = np.exp(-np.abs(field(5)+field(16)*.51)*5)
        grain -= crease*.19
        vein = vein*.25+crease*.75
    return packed(grain, .46+mottling+stage*.021, vein)


def pelt():
    noise = rng.standard_normal((SIZE, SIZE))
    fibres = gaussian_filter(noise, (.85, 5.4), mode="wrap")
    fibres = map_coordinates(fibres, [y+field(11)*4+x*.19, x+field(17)*3], order=1, mode="grid-wrap")
    fibres /= fibres.std()
    bald = np.clip(field(13)*.64+.1, 0, 1)
    return packed(.50+fibres*.13+field(2)*.052, bald, np.maximum(fibres*.32, 0)*(1-bald*.7))


def tissue():
    cords = np.sin(x*.69+y*.37+field(8)*2.7+field(2)*.34)
    sinew = np.maximum(cords-.24, 0)*np.clip(field(9)*.37+.6, 0, 1)
    return packed(.50+cords*.15+field(1)*.067, .46+field(11)*.17, sinew)


def patina():
    pits = np.clip(field(1)*.6-.3, 0, 1)*np.clip(field(9)*.5+.5, 0, 1)
    return packed(.58-pits*.48+field(.8)*.04,.42+field(11)*.23,pits)


tiles = [weave(), *(dermis(n) for n in range(4)), pelt(), tissue(), patina()]
# Keep tile zero at the bottom left in texture coordinates.
atlas = np.vstack((np.hstack(tiles[4:]), np.hstack(tiles[:4])))
target = Path(__file__).resolve().parents[1] / "assets" / "infected-surfaces.png"
Image.fromarray(atlas).save(target, optimize=True)
