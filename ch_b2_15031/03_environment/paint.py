"""Offline pixel original plates. Rebuild both art folders with Python 3."""
from pathlib import Path
import math, random, struct, zlib, binascii

ROOT = Path(__file__).resolve().parents[1]
rng = random.Random(731)
rr = rng.randrange

def rgba(c):
    if isinstance(c,tuple): return c
    return tuple(bytes.fromhex(c))+(255,)

def mix(a,b,t):
    t=max(0,min(t,1))
    return tuple(int(x+(y-x)*t) for x,y in zip(rgba(a),rgba(b)))

def start(w=48,h=48):
    global W,H,im
    W,H=w,h
    im=[[(0,0,0,0)]*w for _ in range(h)]

def px(x,y,c):
    if 0<=x<W and 0<=y<H: im[y][x]=rgba(c)

def box(x,y,w,h,c):
    l=max(x,0); r=min(W,x+w)
    if r<=l: return
    fill=[rgba(c)]*(r-l)
    for i in range(max(y,0),min(H,y+h)): im[i][l:r]=fill

def line(c,*pts):
    for (x,y),(a,b) in zip(pts,pts[1:]):
        n=max(1,abs(x-a),abs(y-b))
        for k in range(n+1): px(round(x+(a-x)*k/n),round(y+(b-y)*k/n),c)

def poly(c,*pts):
    for y in range(min(p[1] for p in pts),max(p[1] for p in pts)+1):
        cut=[]
        for (x,a),(z,b) in zip(pts,pts[1:]+pts[:1]):
            if min(a,b)<=y<max(a,b): cut.append(x+(z-x)*(y-a)/(b-a))
        cut.sort()
        for l,r in zip(cut[::2],cut[1::2]): box(math.ceil(l),y,math.floor(r)-math.ceil(l)+1,1,c)
    line(c,*pts,pts[0])

def disc(x,y,r,c,ry=None):
    ry=ry or r
    for i in range(-ry,ry+1):
        a=round(r*math.sqrt(max(0,1-(i/ry)**2)))
        box(x-a,y+i,2*a+1,1,c)

def outline():
    rim=set()
    for y,row in enumerate(im):
        for x,v in enumerate(row):
            if not v[-1]: continue
            for a,b in [(x+1,y),(x-1,y),(x,y+1),(x,y-1)]:
                if 0<=a<W and 0<=b<H and not im[b][a][-1]: rim.add((a,b))
    for x,y in rim: px(x,y,'161323')

def save(name):
    def chunk(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',binascii.crc32(tag+data))
    raw=b''.join(b'\0'+bytes(v for p in row for v in p) for row in im)
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',W,H,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    for folder in ['02_starter','04_reference_solution']:
        (ROOT/folder/'art'/(name+'.png')).write_bytes(png)

# Broken viaducts, slag fields and a ring of fire behind the expedition.
start(720,450)
for y in range(H):
    c=mix('252037','b15451',y/65) if y<65 else mix('b15451','141628',(y-65)/230)
    box(0,y,W,1,c)
    for x in range(430,695):
        r=math.hypot(x-528,y-40)
        if r<115: px(x,y,mix(c,'ffab53',.85*(1-r/115)**2))
for j in range(190):
    x,y=rr(W),rr(115); w=rr(8,78)
    c=mix(im[y][x],'201b32',rr(10,38)/100)
    box(x,y,w,rr(1,4),c); box(x+7,y-1,w//3,2,c)
disc(528,43,33,'ff9c52'); disc(528,43,30,'ffe48b'); disc(531,40,28,'693549')
for i in range(9):
    x=rr(475,557); y=rr(35,73); box(x,y,rr(10,53),1,'ffaf66')
for k in range(3):
    base=92+32*k; col=['68374b','482a41','281f35'][k]
    for x in range(-30,W+30,17):
        h=rr(4,45)
        poly(col,(x-44,base),(x,base-h),(x+50,base))
    for x in range(0,W,13):
        if rr(4): continue
        y=base-rr(24,78)
        box(x,y,9,base-y,col);box(x-2,y-2,13,3,col)
        for dx in [0,4,8]: box(x-1+dx,y-5,3,4,col)
        if rr(2): poly(col,(x,y),(x+4,y-21),(x+9,y))
        for dy in [6,14,23]:box(x+rr(2,7),y+dy,1,3,'f88a54')
    box(0,base,W,300,col)
for x in [9,122,592,695]:
    y=rr(15,100); box(x,y,14,330,'201a2f');box(x,y,3,290,'553045')
    for i in range(y,365,25):box(x-2,i,18,4,'18172b'); box(x-2,i,18,1,'6f3a47')
    for i in range(14):box(x+i,y-rr(2,12),1,15,'281e34')
for x in range(W):
    y=int(305+24*math.sin(x/73)+rr(-9,9)); box(x,y,1,H-y,'151626')
for i in range(620):
    x=rr(W);y=rr(16,H);box(x,y,rr(1,3),1,rng.choice(['fb9551','a44b43','e35e36','774651']))
    if i%7==0: line('ffc572',(x,y),(x+1,y-2))
save('cinder')

# Ash-glazed basalt. Each plate is drawn at twice its native size in game.
for idx in range(6):
    start(54,54)
    a=['454052','403e51','494254','444353','433f52','464254'][idx]
    box(0,1,54,53,'171626');box(1,2,52,51,'262636');box(2,1,50,48,a)
    box(3,1,48,1,'797083');box(1,2,1,46,'635968');box(52,2,1,47,'302e42')
    box(2,49,50,1,'575266');box(4,51,46,1,'343346')
    for k in range(135):
        x,y=rr(3,49),rr(3,49); box(x,y,rr(1,6),rr(1,3),mix(a,rng.choice(['231f33','9a8896']),rr(6,23)/100))
    for k in range(3):
        x=rr(4,51); y=1 if k==1 else 48; d=1 if y==1 else -1
        for i in range(rr(2,6)):
            dx=rr(-5,6);dy=d*rr(1,4);line('363547',(x,y),(x+dx,y+dy));x+=dx;y+=dy
            px(x,y+1,'625667')
    for x,y in [(4,4),(48,4),(4,46),(48,46)]: box(x,y,2,1,'82707a');px(x,y+1,'292639')
    if idx%2:
        for i in range(16):
            x,y=rr(34,50),rr(38,48);line(rng.choice(['906450','634a4e','af6b45']),(x,y),(x+rr(-2,3),y-rr(1,5)))
    save('stone'+str(idx))

ink='211b32'; white='fff2c7'; gold='ffc266'; orange='db6c39'; red='ff5345'
# Heroes share a scale, light direction and boots, each with a distinct silhouette.
for idx,name in enumerate(['tide','arc','wall','archer','seer','king']):
    start()
    dark,mid,lit,shine=[('123347','11617a','25bfbc','91fff1'),('36234f','634296','a275f4','ebceff'),('632638','b1422e','f97833','ffda77'),('481e35','802e42','ca4453','ff7951'),('502442','812852','d23371','ff94b1'),('511e2a','972633','f2582d','ffc143')][idx]
    boss=name=='king'; steel=name in ['wall','king']; foe=idx>=3
    # Split cloak and hem
    poly(dark,(17,19),(31,20),(35,30),(42,39),(33,38),(33,41),(16,37),(6,40),(11,32))
    poly(mid,(18,20),(26,26),(15,36),(9,37),(14,30));line(lit,(16,22),(11,33),(7,37),(15,35))
    poly(mid,(28,23),(33,29),(39,37),(31,34));line(lit,(32,29),(39,37))
    for x in [16,26]:
        box(x,33,6,10,ink);box(x+1,34,4,6,'554359');box(x,39,6,2,'382e45');box(x,37,5,1,gold);box(x,42,8,2,ink);box(x+1,41,5,1,'826361')
    poly(dark,(17,22),(31,22),(34,36),(24,38),(14,36));poly(mid,(18,24),(26,25),(23,34),(15,34));line(gold,(14,36),(24,38),(33,36))
    box(17,29,14,3,ink);box(18,30,12,1,'bb7047');box(22,29,4,3,gold);box(23,29,2,2,white)
    for x in [14,31]:
        box(x,23,4,9,dark);box(x,25,4,5,mid);box(x,28,4,1,gold);box(x,30,4,3,'c77b60');box(x,30,3,2,'ffce92')
    if not steel:
        # Wind-swept hair, face, fringe and scarf.
        poly(dark,(13,10),(22,7),(30,9),(34,15),(32,22),(38,27),(29,25),(22,17),(14,25),(7,29),(12,20))
        poly(mid,(13,12),(21,10),(17,19),(11,26),(5,26),(11,22))
        line(lit,(16,11),(13,19),(8,24),(4,24))
        box(17,12,15,10,'b46655');box(18,13,14,8,'ffd09b');box(21,19,9,4,'ed9f71');box(22,19,8,3,'ffc596')
        box(19,17,3,3,ink);box(28,17,2,3,ink);px(20,17,white);px(29,17,white);box(17,20,3,1,'f48b75')
        poly(mid,(13,16),(15,9),(21,6),(29,7),(34,12),(33,17),(28,13),(26,17),(22,13),(17,18),(15,21))
        poly(lit,(13,14),(16,9),(22,6),(28,7),(32,10),(23,9),(17,14),(18,10))
        line(shine,(15,11),(21,7),(26,7));line(lit,(22,10),(21,14),(26,11),(30,13))
        poly(lit,(18,22),(26,24),(32,21),(29,25),(23,26));line(shine,(18,22),(24,24),(30,22))
    if name in ['tide','seer']:
        if name=='tide':
            poly(dark,(9,14),(15,6),(11,4),(24,3),(30,7),(35,14),(25,10),(17,12))
            poly(mid,(10,12),(16,6),(13,4),(24,4),(32,11),(23,8));line(lit,(13,4),(23,4),(29,8))
            line(gold,(9,14),(18,10),(27,9),(35,14));poly(shine,(20,9),(23,6),(25,9),(23,12))
        else:
            poly(dark,(9,21),(14,7),(23,2),(33,9),(36,23),(28,20),(19,20));poly(mid,(11,18),(16,7),(23,3),(32,10),(23,7));line(gold,(12,19),(17,11),(23,8),(30,11),(35,19))
            box(17,14,14,7,ink);box(19,17,4,2,shine);box(26,17,4,2,shine);line(lit,(20,21),(24,23),(28,21))
            for x in [6,39]: poly(shine,(x,3),(x+2,7),(x,10),(x-2,7))
        line('764344',(33,41),(39,12));line(gold,(34,41),(40,12));line(white,(34,36),(36,25))
        poly(gold,(39,7),(45,13),(39,20),(34,13));poly(dark,(39,9),(43,13),(39,18),(35,13));poly(shine,(39,8),(41,13),(39,16),(37,13));box(38,11,2,3,white)
        line(shine,(5,31),(10,32),(13,30));px(7,29,white)
    if name in ['arc','archer']:
        if name=='arc':
            poly(lit,(15,11),(9,8),(4,10),(8,5),(14,4),(20,9));line(shine,(5,9),(10,5),(14,5))
            poly(gold,(14,15),(12,7),(16,11),(19,10));line(white,(14,13),(16,11))
            line(shine,(41,8),(37,14),(41,13),(36,19))
        else:
            poly(dark,(8,20),(11,9),(18,5),(30,6),(35,14),(30,21),(25,26),(16,21));poly(mid,(9,18),(12,9),(19,5),(29,6),(33,12),(23,9),(17,13));line(lit,(9,18),(13,10),(20,6),(28,6));poly(ink,(15,17),(24,10),(33,14),(31,22),(20,21))
            line(red,(19,16),(23,18),(20,18));line(red,(30,16),(27,18),(30,18));line('ffbf78',(21,17),(22,18));line(lit,(16,20),(23,23),(32,20))
            poly('ac9274',(14,12),(9,9),(7,5),(8,13),(14,15))
        line(shine,(32,14),(34,39));line(gold,(32,14),(38,18),(42,25),(39,33),(34,39));line(orange,(33,17),(39,22),(40,28),(36,36));line(white,(25,27),(45,27));poly(lit,(41,24),(46,27),(41,30))
    if steel:
        poly(ink,(13,10),(21,7),(30,8),(35,14),(32,23),(25,26),(14,22))
        poly('75617a',(13,13),(16,8),(27,7),(33,12),(33,15),(24,13),(13,16));line('d6b190',(14,13),(17,9),(26,8),(33,12))
        poly('474059',(14,16),(19,18),(23,17),(24,25),(16,22));line(gold,(14,15),(23,17),(33,14));box(22,12,3,12,'b58453');box(23,12,1,11,white)
        for x in [18,27]:box(x,17,4,2,lit);box(x+1,17,2,1,white)
        if boss:
            poly(orange,(12,13),(6,3),(16,9),(16,4),(21,8),(24,1),(28,9),(34,4),(32,10),(42,3),(36,14),(26,11),(22,12));line(gold,(8,5),(15,11),(21,10),(24,3),(27,10),(35,11),(40,5));poly(red,(23,7),(26,11),(23,14),(21,11))
        else:
            poly(mid,(18,8),(16,4),(10,4),(5,8),(8,7),(4,13),(10,11),(14,8),(20,10),(25,7),(23,4))
            poly(lit,(6,9),(10,4),(17,3),(22,5),(12,6));line(shine,(9,5),(15,3),(20,4))
        for x in [10,28]:
            poly(dark,(x,27),(x+1,21),(x+7,19),(x+12,24),(x+11,28));poly(mid,(x+1,25),(x+2,21),(x+7,20),(x+11,24));line(gold,(x,25),(x+2,21),(x+7,19),(x+11,23))
        poly('665568',(37,32),(37,13),(42,7),(44,13),(41,32));poly('ffd497',(38,28),(38,14),(42,8),(40,27));line(white,(38,14),(42,8));box(34,29,11,2,orange);box(38,31,3,7,gold)
        poly(gold,(5,24),(14,21),(23,24),(21,36),(14,42),(7,36));poly(dark,(7,25),(14,23),(21,25),(19,35),(14,39),(9,35));poly(mid,(8,25),(14,24),(14,38),(10,35));poly(lit,(14,25),(18,31),(14,36),(10,31));poly(white,(14,28),(16,31),(14,33),(12,31))
    if foe:
        im=[row[::-1] for row in im]
    outline();save(name)

start()
poly('44233a',(4,32),(9,23),(10,12),(16,18),(22,15),(33,17),(39,24),(44,19),(45,11),(46,24),(41,32),(35,33),(41,41),(34,41),(28,33),(19,34),(17,41),(9,41),(12,36),(11,32))
poly('803042',(18,27),(23,13),(28,17),(34,14),(37,23),(29,21));poly('ba3b42',(22,20),(25,11),(27,18),(32,13),(31,20),(37,18),(34,25));line('ff7847',(22,21),(25,12),(26,19),(32,14),(30,21))
poly('292036',(5,34),(8,24),(8,15),(15,20),(23,17),(19,27),(15,34));poly('6d3951',(6,28),(10,22),(10,17),(14,21),(19,20),(14,24));poly('b8544b',(12,29),(14,25),(20,22),(16,28));box(11,26,4,2,'ff723c'); box(11,26,2,2,'fff070');box(4,30,6,2,'211526')
for x in [7,11,14]:poly(white,(x,32),(x+2,32),(x,35))
for x in [11,33]:line('eb845b',(x,40),(x+4,40));line(red,(x+2,37),(x+4,33))
line('fa6141',(25,26),(31,24),(34,28),(35,25));line('e54431',(38,24),(43,20),(45,13));outline();save('hound')
