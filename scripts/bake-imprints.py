"""Build the environmental transfer sheet on the art runner. No input images."""
from math import sin, cos, pi, exp
from random import Random
from PIL import Image, ImageDraw, ImageFilter

r = Random(117)
N = 384
atlas = Image.new('L', (4*N, 4*N))


def noise(n, m):
    a = Image.new('L', (n, m))
    a.putdata([r.randrange(256) for _ in range(n*m)])
    return a.resize((N, N), Image.Resampling.BICUBIC).tobytes()


def start():
    global shape, pen
    shape = Image.new('L', (N, N))
    pen = ImageDraw.Draw(shape)


def store(slot, grit=0, blur=0):
    raw = shape.filter(ImageFilter.GaussianBlur(blur)) if blur else shape
    if grit:
        grain = noise(320, 320)
        fleck = noise(91, 91)
        wash = noise(21, 30)
        pixels = bytearray(raw.tobytes())
        for i, v in enumerate(pixels):
            k = (grain[i] + fleck[i] + wash[i]) / 510
            pixels[i] = min(255, int(v*max(0, 1+grit*(k-1.14))))
        raw = Image.frombytes('L', (N, N), bytes(pixels))
    atlas.paste(raw, (slot % 4*N, slot // 4*N))


def smear(slot, func):
    a, b, c, d = (noise(*dims) for dims in [(9, 11), (33, 27), (163, 6), (N, N)])
    pixels = bytearray(N*N)
    for i in range(N*N):
        x, y = (i % N)/N, (i // N)/N
        edge = min(1, 15*min(x, y, 1-x, 1-y))
        grain = (.48*a[i] + .31*b[i] + .21*d[i])/255 - .5
        v = func(x, y, grain, c[i]/255, d[i]/255)
        pixels[i] = int(255*edge*max(0, min(v, 1)))
    atlas.paste(Image.frombytes('L', (N, N), bytes(pixels)), (slot % 4*N, slot // 4*N))


# Capillary stains, salt line, boot, hand and pull marks.
smear(0, lambda x,y,g,c,d: (1.06-y-abs(x-.5)+g*1.4+c*.55-.26)*(.29+c*.93))
smear(1, lambda x,y,g,c,d: (y-abs(g)*.9+c*.09)**2.7 if y>abs(g)*.9 else 0)
start()
pen.rounded_rectangle((98, 18, 283, 223), 82, fill=164)
pen.polygon([(104,166),(136,259),(267,252),(281,150)], fill=157)
pen.rounded_rectangle((120, 262, 267, 362), 42, fill=217)
for i in range(7):
    y = 37+27*i
    x = int(55+28*sin(i*.48))
    pen.line([(191-x, y), (191, y+17), (191+x, y)], fill=243, width=10)
for i in range(5):
    pen.line((136,276+13*i,254,276+13*i),fill=76,width=5)
store(2, 1.35, 1)
for slot in [3, 14]:
    start()
    for j, (x,y,a,b) in enumerate([(61,160,106,228),(106,52,132,160),(171,23,177,146),
                                  (232,39,223,160),(305,87,268,179)]):
        span = 28 if j else 43
        pen.line((x,y,a,b),fill=178,width=span)
        for t in (0, .42, .68, 1):
            X=x+t*(a-x)
            Y=y+t*(b-y)
            pen.ellipse((X-span*.58,Y-19,X+span*.58,Y+19),fill=227)
        if slot==3:
            for _ in range(29):
                off = r.gauss(0,10)
                pen.line([(x+off,y),(a+off,b),(a+off-34,r.randint(285,374))],fill=r.randint(24,193),width=r.randint(1,4))
    pen.ellipse((97,138,282,260),fill=202)
    pen.ellipse((103,167,194,310),fill=240)
    pen.ellipse((177,160,278,298),fill=166)
    pen.arc((135,178,287,257),156,297,fill=38,width=6)
    store(slot, 1.43, 1.75)

start()
def crack(x, y, angle, n):
    for i in range(n):
        a = angle+r.gauss(0,.42)
        X, Y = x+9*cos(a), y+9*sin(a)
        if not (10<X<373 and 10<Y<373): break
        pen.line((x,y,X,Y),fill=212,width=1+int(4*(1-i/n)))
        if n>13 and r.random()<.18:
            crack(X, Y, angle+r.choice((-1,1)), 11)
        x,y = X,Y
for a in (.14, 1.9, 3.96, 5.25):
    crack(189,188,a,25)
store(4,.28,.56)
start()
for _ in range(3200):
    x,y = r.randint(9,373),r.randint(9,373)
    s = r.uniform(2,11)*min(1,x/56,(384-x)/56,y/44,(384-y)/44)
    pts = [(x+s*r.uniform(.7,1.35)*cos(i*1.257),y+s*sin(i*1.257)) for i in range(5)]
    pen.polygon(pts, fill=r.randint(42,170),outline=246)
store(5,.34,.68)

# Asymmetric Black Forest firs. Make branches in whorls with drooping secondary sprays.
for slot in [6, 7]:
    start()
    top = 10 if slot==6 else 26
    pen.polygon([(185,375),(189,top),(194,top),(201,375)], fill=255)
    for i in range(103):
        side = r.choice((-1, 1))
        t = r.random()
        width = (6+166*t**.78)*r.uniform(.31,1)
        h = top+t*301
        slope = r.uniform(-.22,.49) if slot==6 else r.uniform(-.05,.68)
        branch = [(193+side*width*j/15, h+slope*width*j/15+width*.118*sin(pi*j/15)) for j in range(16)]
        pen.line(branch,fill=255,width=3)
        for j in range(2,16):
            x,y = branch[j]
            s = (6+26*t)*r.uniform(.39,1.24)
            pen.line((x,y,x+side*.48*s,y+s),fill=248,width=3)
            for k in range(14):
                f = r.random()
                X,Y = x+side*.48*s*f,y+s*f
                pen.line((X,Y,X+r.uniform(-7,7),Y+r.uniform(1,13)),fill=241,width=2)
    store(slot, 0, .55)

smear(8, lambda x,y,g,c,d: (.49+g*7.4+.8*d-2.7*((x-.5)**2+(y-.5)**2))*(.44+.71*d))
smear(9, lambda x,y,g,c,d: .75+g*2.96-2*((x-.5)**2+(y-.5)**2))
smear(10, lambda x,y,g,c,d: (.96-abs(x-.5)*2+g*1.23)*(.42+.83*c))
smear(11, lambda x,y,g,c,d: exp(-7.3*y)*(1+.56*g))
start()
def branch(x,y,angle,length,n):
    X,Y=x+length*cos(angle), y+length*sin(angle)
    pen.line((x,y,X,Y),fill=242,width=max(1,2*n-1))
    if n:
        for a in [-.47,.36]:
            branch(X,Y,angle+a+r.gauss(0,.19),length*r.uniform(.57,.86),n-1)
branch(191,369,-1.59,107,7)
store(12,0,.46)
start()
for i in range(158):
    x = r.uniform(41,342)
    w = r.uniform(-62,62)
    h = r.uniform(57,328)
    pen.line([(x+w*t*t,369-h*(t-.16*t**3)) for t in (0,.3,.5,.7,.9,1)], fill=r.randint(161,255),width=r.randint(1,4))
store(13, 0, .36)
start()
for i in range(58):
    t=r.uniform(-pi,pi)
    x,y=192+130*cos(t),192+130*sin(t)
    a=t+r.uniform(-.41,.41)
    s=r.uniform(8,45)
    pen.line((x,y,x+cos(a)*s,y+sin(a)*s),fill=r.randint(125,236),width=r.randint(1,5))
pen.ellipse((48,48,336,336),fill=191)
store(15,1.07,4)
# A gutter keeps pale fibres and dark edges from bleeding into neighbours.
out=Image.new('L', atlas.size)
for y in range(4):
    for x in range(4):
        cell=atlas.crop((x*N,y*N,(x+1)*N,(y+1)*N))
        out.paste(cell.resize((N-16,N-16),Image.Resampling.LANCZOS),(x*N+8,y*N+8))
out.save('assets/bunker-materials/imprints.png', optimize=True)
