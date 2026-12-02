"""Bake the bunker blood, roughness, and casualty garment atlases."""
from pathlib import Path
import math
import random

import numpy as np
from PIL import Image, ImageDraw

N = 512
rng = random.Random(4109)
noise = np.random.default_rng(1945)


def drop(draw, x, y, rx, ry, value, angle=0):
    # Ragged liquid edge with one continuous contour.
    outline = []
    for i in range(30):
        a = i * math.tau / 30
        r = rng.uniform(.86, 1.13)
        u, v = rx * r * math.cos(a), ry * r * math.sin(a)
        outline.append((x + u * math.cos(angle) - v * math.sin(angle),
                        y + u * math.sin(angle) + v * math.cos(angle)))
    draw.polygon(outline, fill=value)


def spray(d, cx, cy, sx, sy, count, tilt=0):
    for _ in range(count):
        dx, dy = rng.gauss(0, sx), rng.gauss(0, sy)
        x, y = cx + dx, cy + dy + dx * tilt
        if not (12 < x < N - 12 and 12 < y < N - 12):
            continue
        size = min(rng.paretovariate(1.5) * 1.1, 9)
        drop(d, x, y, size, size * rng.uniform(.55, 1.1), rng.randint(105, 248))


def impact(d):
    spray(d, 244, 202, 81, 43, 1150, -.27)
    for _ in range(180):
        x, y = rng.gauss(230, 38), rng.gauss(197, 17)
        drop(d, x, y - (x - 230) * .32, rng.uniform(6, 26), rng.uniform(2, 11), rng.randint(157, 255), -.35)
    for _ in range(47):
        x = rng.gauss(234, 55)
        y = 203 - (x - 230) * .33 + rng.gauss(0, 8)
        length = min(247, 12 + rng.expovariate(.018))
        w = rng.uniform(.8, 3.4)
        dx = rng.uniform(-3, 3)
        d.polygon([(x-w,y),(x+w,y),(x+dx+1,y+length),(x+dx-1,y+length)],fill=rng.randint(158, 235))
        drop(d, x+dx, y+length, w*.8, w*1.3, 238)


def castoff(d):
    for i in range(3):
        for j in range(108):
            t = j / 107
            x = 28 + 452*t + rng.gauss(0, 4)
            y = 338 - 244*t + 80*t*t + 34*i + rng.gauss(0, 6 + 7*t)
            drop(d, x, y, rng.uniform(1, 8)*(1.2-.55*t), rng.uniform(.9, 4), rng.randint(130, 249), -.4)
    spray(d, 185, 290, 78, 35, 450, -.46)


def drag(d):
    for _ in range(370):
        side = rng.choice([-1, 1])
        offset = rng.gauss(side * 50, 23)
        start, end = rng.uniform(16, 167), rng.uniform(310, 495)
        width = rng.choices([1, 2, 3, 5, 7], [3, 6, 4, 2, 1])[0]
        points = []
        for j in range(19):
            y = start + (end-start)*j/18
            x = 246 + offset + 24*math.sin(y/86+.5) + .1*(y-260) + rng.uniform(-2, 2)
            points.append((x,y))
        d.line(points, fill=rng.randint(58, 245), width=width)
    spray(d, 246, 126, 53, 32, 260)


def pooled(d):
    for cx, cy, rx, ry in [(228,244,96,65),(269,232,68,59),(158,290,60,27),
                           (315,235,53,20),(337,287,27,14),(156,225,30,21)]:
        for _ in range(80):
            a, r = rng.uniform(0, math.tau), math.sqrt(rng.random())
            x, y = cx+rx*math.cos(a)*r, cy+ry*math.sin(a)*r
            drop(d, x, y, rng.uniform(8, 24), rng.uniform(5, 13), rng.randint(206,255), -.23)
    spray(d, 244, 256, 82, 57, 490, -.19)


def palm(d):
    # Thenar pad, heel, four articulated fingers and a thumb pulled sideways.
    drop(d, 236, 254, 60, 50, 234, .16)
    drop(d, 214, 291, 37, 27, 222, -.38)
    drop(d, 265, 272, 28, 28, 227)
    for x,y,length,angle in [(182,213,63,-.32),(207,195,91,-.17),(239,189,104,-.035),
                             (271,198,84,.11),(291,247,59,.83)]:
        for t,size in [(.19,11),(.50,10),(.86,9)]:
            cx, cy = x+math.sin(angle)*length*t, y-math.cos(angle)*length*t
            drop(d, cx, cy, size, length*.18, rng.randint(199,245), angle)
        for _ in range(16):
            dx=rng.gauss(0,5)
            d.line([(x+dx,y),(x+dx+7,y+rng.uniform(25,112))],fill=rng.randint(65,149),width=rng.randint(1,3))
    for _ in range(75):
        x=rng.gauss(239,28); y=rng.gauss(283,12)
        d.line([(x,y),(x+11,y+46),(x+15,y+rng.uniform(59,149))],fill=rng.randint(68,150),width=rng.randint(1,3))
    # Creases preserve negative space in the palm.
    for _ in range(75):
        x,y=rng.gauss(237,27),rng.gauss(259,26)
        d.line([(x,y),(x+3,y-4),(x+9,y-6)],fill=rng.randint(35,130),width=1)


def boot(d):
    for y in range(121,284,21):
        t=(y-117)/170
        width=43+21*math.sin(t*math.pi)
        for sign in [-1,1]:
            x=249+sign*width
            d.polygon([(x,y),(x-sign*8,y+13),(250+sign*6,y+26),(250+sign*6,y+13)],fill=rng.randint(144,225))
    for y in [317,338,359]:
        d.polygon([(216,y),(279,y-3),(276,y+12),(219,y+15)],fill=rng.randint(160,229))
    spray(d, 248, 232, 30, 57, 82)


def sliding_transfer(d):
    # A forearm hits first. Its weight lifts as the sleeve slips to the right.
    for i in range(250):
        y = rng.gauss(222, 29)
        start, end = rng.uniform(32, 146), rng.uniform(270, 481)
        length = end - start
        path = [(start+length*t/14, y+30*math.sin(t/10)+.0017*(length*t/14)**2*.27
                 +rng.uniform(-2,2)) for t in range(15)]
        d.line(path, fill=rng.randint(82,245), width=rng.choice([1,2,3,5,8]))
    for x,y in [(157,266),(188,250),(322,270)]:
        d.line([(x,y),(x+1,y+46),(x+3,y+77)],fill=157,width=2)
    spray(d,122,222,31,38,180)


def fall_pattern(d):
    # Six contact lobes and several heavy, unequal runs rather than a symmetric burst.
    for x,y,w,h in [(132,182,61,37),(190,175,76,47),(233,197,58,29),
                     (271,166,48,21),(316,144,27,13),(354,133,19,9)]:
        for _ in range(49):
            dx,dy = rng.gauss(0,w*.45),rng.gauss(0,h*.48)
            drop(d,x+dx,y+dy,rng.uniform(4,18),rng.uniform(2,10),rng.randint(144,252),-.37)
    for x,y,length,w in [(107,184,136,4),(137,187,172,5),(154,189,235,7),(186,184,117,4),
                         (206,193,214,4),(219,201,175,6),(248,194,93,3),(278,171,143,3),(315,151,59,2)]:
        for j in range(4):
            phase=rng.uniform(0,3)
            path=[(x+rng.uniform(-1,1)+3*math.sin(phase+t*.32),y+length*t/20) for t in range(21)]
            d.line(path,fill=rng.randint(154,245),width=max(1,w-j-2))
        drop(d,*path[-1],w*.41,w*.74,225)
    for x,y,length in [(112,187,174),(146,184,220),(165,198,103),(201,197,244),
                       (234,191,133),(264,183,91),(288,178,128),(325,155,47)]:
        d.line([(x,y),(x+1,y+length*.24),(x-1,y+length*.67),(x,y+length)],
               fill=133,width=1)
    spray(d,237,169,96,40,600,-.29)


def runoff(d):
    # A shallow fan pools behind a lip, then drains in several narrow channels.
    for j in range(92):
        x,y = rng.gauss(171,31),rng.gauss(143,22)
        drop(d,x,y,rng.uniform(6,35),rng.uniform(3,13),rng.randint(158,249),-.31)
    for offset,length in [(-19,249),(-8,312),(1,330),(14,195),(27,124),(39,81)]:
        path=[]
        for j in range(33):
            t=j/32
            x=174+offset+52*math.sin(t*3.1)+108*t+14*math.sin(t*7)
            y=156+length*t
            path.append((x,y))
            if j:
                d.line(path[-2:],fill=rng.randint(160,231),width=max(1,int((1-t)*8)+2))
        drop(d,*path[-1],rng.uniform(3,8),4,182)
    spray(d,180,158,42,25,110)


def cloth_print(d):
    for y in range(125,352,3):
        bend=18*math.sin(y*.036)+.23*(y-250)
        left=111+bend+rng.uniform(0,39); right=370+bend-rng.uniform(0,71)
        d.line([(left,y),(206+bend,y+9),(right,y-20)],fill=rng.randint(70,225),width=rng.randint(1,4))
    for i in range(117):
        x,y=rng.uniform(120,320),rng.uniform(155,304)
        d.line([(x,y),(x+4,y+12),(x+10,y+25)],fill=rng.randint(75,178),width=2)
    spray(d,161,201,34,39,130)


def settled_pool(d):
    contour=[]
    for j in range(210):
        a=j*math.tau/210
        r=1+.16*math.sin(a*3+.8)+.08*math.cos(a*5)+.048*math.sin(a*11)+rng.uniform(-.025,.025)
        contour.append((235+142*math.cos(a)*r,254+82*math.sin(a)*r+.19*(142*math.cos(a))))
    d.polygon(contour,fill=232)
    for _ in range(70):
        x,y=rng.choice(contour)
        drop(d,x,y,rng.uniform(3,14),rng.uniform(1.5,7),rng.randint(153,245),-.26)
    for x,y,rx,ry in [(379,266,36,8),(404,274,21,5),(89,206,18,6),(108,328,28,9)]:
        drop(d,x,y,rx,ry,188,-.15)
    spray(d,233,257,92,55,250,.16)


def heel_skid(d):
    for _ in range(132):
        x,y=rng.gauss(193,23),rng.uniform(92,200)
        end=rng.uniform(.55,1)
        p=[(x+82*(t/16*end)**1.8,y+243*t/16*end+rng.uniform(-2,2)) for t in range(17)]
        d.line(p,fill=rng.randint(72,229),width=rng.randint(1,5))
    for j in range(5):
        y=101+j*17
        d.polygon([(144,y),(188,y-4),(201,y+8),(152,y+15)],fill=rng.randint(158,240))
    spray(d,245,313,32,48,137,-.1)


def grain(size):
    pixels=noise.integers(0,256,(size,size),dtype=np.uint8)
    return np.asarray(Image.fromarray(pixels).resize((N,N),Image.Resampling.BICUBIC),dtype=float)/255


def paint(painter):
    mask=Image.new('L',(N,N))
    painter(ImageDraw.Draw(mask))
    mass=np.asarray(mask,dtype=float)/255
    coarse, medium, fine=grain(12),grain(51),grain(175)
    surface=.45*coarse+.36*medium+.19*fine
    density=np.clip(mass*(.75+.42*surface),0,1)
    # Thick centres are claret-black. Thin drying edges pick up the warmer iron colour.
    red=67+55*(1-density)+72*surface
    green=5+18*(1-density)+12*coarse
    blue=10+10*(1-density)+8*medium
    alpha=255*density*np.clip((.24+fine)*1.53,.15,1)
    # Keep a clean transparent gutter even where airborne flecks touch the edge.
    edge=np.minimum(np.arange(N),np.arange(N)[::-1])
    alpha*=np.clip((np.minimum.outer(edge,edge)-5)/12,0,1)
    rgba=np.dstack((red,green,blue,alpha)).astype(np.uint8)
    rgba[rgba[:,:,3]==0]=0
    # Serum and dense pools catch the travelling torch. Broken, dry borders scatter it.
    rough=np.clip(238-151*density**1.7+30*(coarse-.5)+16*(fine-.5),64,250).astype(np.uint8)
    return Image.fromarray(rgba),Image.fromarray(rough)


atlas=Image.new('RGBA',(4*N,3*N))
finish=Image.new('L',atlas.size,238)
for i,painter in enumerate([impact,castoff,drag,pooled,palm,boot,sliding_transfer,
                            fall_pattern,runoff,cloth_print,settled_pool,heel_skid]):
    position=((i%4)*N,(i//4)*N)
    pigment,roughness=paint(painter)
    atlas.paste(pigment,position)
    finish.paste(roughness,position)
assets=Path(__file__).resolve().parents[1]/'assets'
atlas.save(assets/'blood-traces.png',optimize=True)
finish.resize((atlas.width//2,atlas.height//2),Image.Resampling.LANCZOS).save(assets/'blood-roughness.png',optimize=True)


def cut_cloth(kind):
    # Tailored UV panels. The visible front of a sleeve or coat falls at u=.75.
    # A cross-section can wrap through either edge; keep a fabric gutter there.
    y,x=np.mgrid[:N,:N]
    coarse,mid,fine=grain(13),grain(58),grain(220)
    warp=(np.sin(x*1.58+.9*np.sin(y*.065))+np.cos(y*2.12+.6*np.sin(x*.06)))*.5
    dyed=132+39*coarse+27*mid+26*fine+11*warp
    if kind==3: dyed=106+60*coarse+37*mid+17*fine+8*np.sin(y*.25+3*mid)
    if kind==4: dyed=158+39*coarse+16*mid+14*fine
    if kind==6: dyed=106+43*coarse+39*mid+24*fine
    pigment=np.dstack((dyed*1.03,dyed,dyed*.965))
    if kind in (0,1,2,5,7):
        # Felled seams, an intermittent double row of stitches, and rubbed hems.
        seams={0:[.31,.64,.86],1:[.24,.77],2:[.30],5:[.035,.96],7:[.47,.53]}[kind]
        for u in seams:
            dist=x-N*u-2.2*np.sin(y*.018)
            pigment*= (1-.32*np.exp(-(dist/3.5)**2))[:,:,None]
            stitches=(np.abs(dist-4)<1.4)&((y%12)<5)
            pigment[stitches]*=1.25
        pigment*= (1-.20*np.exp(-((y-N*.93)/3.2)**2))[:,:,None]
    stains={
        0:[(.72,.30,.16,.24),(.78,.48,.11,.17),(.24,.78,.09,.12)],
        1:[(.68,.14,.17,.20),(.42,.66,.11,.12)],
        2:[(.72,.86,.24,.28),(.46,.61,.11,.19)],
        3:[(.62,.87,.19,.15)],
        4:[(.70,.41,.23,.19),(.79,.70,.14,.16)],
        5:[(.20,.47,.21,.39),(.61,.80,.27,.30),(.84,.12,.16,.21)],
        6:[(.34,.4,.22,.32)],
        7:[(.69,.46,.19,.34),(.54,.80,.08,.13)],
    }[kind]
    wet=np.zeros((N,N))
    for cx,cy,rx,ry in stains:
        wet=np.maximum(wet,np.exp(-((x/N-cx)/rx)**2-((y/N-cy)/ry)**2))
    wet=np.clip((wet+.41*(mid-.5)+.29*(coarse-.5)+.16*(fine-.5)-.17)*1.53,0,1)
    drops=Image.new('L',(N,N)); d=ImageDraw.Draw(drops)
    cx,cy,rx,ry=stains[0]
    spray(d,cx*N,cy*N,rx*N*1.45,ry*N*1.1,360,-.44)
    wet=np.maximum(wet,np.asarray(drops)/255*.91)
    pigment=pigment*(1-wet[:,:,None])+np.dstack((95+66*mid,15+21*coarse,22+18*fine))*wet[:,:,None]
    return Image.fromarray(np.uint8(np.clip(pigment,0,255)))


cloth=Image.new('RGB',(N*4,N*2))
for i in range(8):
    cloth.paste(cut_cloth(i),(i%4*N,i//4*N))
cloth.save(assets/'casualty-fabric.jpg',quality=86,subsampling=0,optimize=True)
