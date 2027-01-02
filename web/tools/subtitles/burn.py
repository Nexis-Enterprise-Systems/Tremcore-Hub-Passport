import sys,subprocess,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from text import get
R='/home/claude/tremcore-hub-passport/web/public/'; M=R+'media/'; f=ImageFont.truetype(R+'fonts/tcserif-700.ttf',66); W,H=1080,1920; TOP=1300; HH=H-TOP
SRC=dict([('red-lion','/home/claude/film2/out/master.mp4'),('passport','/home/claude/pass/vid.mp4'),('unboxing','/home/claude/unbox/vid.mp4'),('guide','/home/claude/guide/master.mp4'),('landlord','/home/claude/llfilm/Tremcore landlord hub film.mp4')])
NOTE=[(31.4,34.0),(34.7,36.2),(39.1,41.9),(51.6,57.5)]
DY={('red-lion',32.85):165,('red-lion',34.61):165,('red-lion',36.28):165}   # the pub film shows its own label where the words normally go
def sm(t,a,b): x=min(max((t-a)/(b-a),0),1); return x*x*(3-2*x)
def rule():
    S=4; X=W*S//2; Y=(1545-TOP)*S; r=Image.new('L',(W*S,HH*S)); ImageDraw.Draw(r).polygon([(X-9*S,Y),(X,Y-9*S),(X+9*S,Y),(X,Y+9*S)],fill=255); g=np.asarray(r.resize((W,HH),Image.LANCZOS)).astype(np.float32)
    xs=np.abs(np.arange(W)-W/2); ln=np.clip((250-xs)/230,0,1)*(xs>24)*255; g[1544-TOP:1547-TOP]=np.maximum(g[1544-TOP:1547-TOP],ln); return g/255
def txt(L):
    m=Image.new('L',(W,HH)); d=ImageDraw.Draw(m); y=1640-TOP
    for l in L:
        assert f.getlength(l)<=960,(l,f.getlength(l)); d.text((W/2,y),l,font=f,anchor='ms',fill=255); y+=78
    s=np.asarray(m.transform(m.size,Image.AFFINE,(1,0,0,0,1,-4)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32)/255; return np.asarray(m).astype(np.float32)/255,np.clip(s*1.9,0,1)
RU=rule(); y=np.clip((np.arange(TOP,H)-1330)/270,0,1); SH=(.86*(y*y*(3-2*y))).astype(np.float32)[:,None,None]; IV=np.array([255,249,235],np.float32); GO=np.array([240,202,124],np.float32)
def note():
    n=ImageFont.truetype(R+'fonts/tcsans-500.ttf',32); s='Example price. Yours is agreed with you.'; w=int(n.getlength(s)); im=Image.new('RGBA',(w+60,64)); d=ImageDraw.Draw(im); d.rounded_rectangle([0,0,w+59,63],32,fill=(10,9,7,255)); d.text((30,32),s,font=n,anchor='lm',fill=(244,239,226,255)); return np.asarray(im).astype(np.float32)
def dn(a,d): return a if d==0 else np.concatenate([np.zeros_like(a[:d]),a[:-d]])
class B:
    def __init__(s,v):
        s.v=v; s.c=get(v); s.d=[DY.get((v,c[0]),0) for c in s.c]; s.t=[txt(c[2]) for c in s.c]; s.b=[]
        for (a,z,_),d in zip(s.c,s.d):
            if s.b and a-s.b[-1][1]<1.1 and s.b[-1][2]==d: s.b[-1][1]=z
            else: s.b.append([a,z,d])
        s.n=note()
    def go(s,fr,t):
        K=[(sm(t,a-.12,a+.28)*(1-sm(t,z,z+.35)),d) for a,z,d in s.b]; K=[x for x in K if x[0]>0]
        if not K: return fr
        fr=fr.copy(); b=fr[TOP:].astype(np.float32); sh=0
        for k,d in K: sh=np.maximum(sh,dn(SH,d)*k)
        b*=1-sh
        for (a,z,_),(m,sh),d in zip(s.c,s.t,s.d):
            q=sm(t,a-.05,a+.17)*(1-sm(t,z-.07,z+.09))
            if q>0:
                o=int(round(8*(1-sm(t,a-.05,a+.25)))); mm=dn(m,o+d); b*=1-(dn(sh,o+d)*.95*q)[...,None]; e=(mm*q)[...,None]; b=b*(1-e)+IV*e
        for k,d in K: e=(dn(RU,d)*k)[...,None]; b=b*(1-e)+GO*e
        if s.v=='landlord':
            q=max(sm(t,a,a+.35)*(1-sm(t,z-.35,z)) for a,z in NOTE)
            if q>0: h,w=s.n.shape[:2]; y0=1850-h//2-TOP; x0=(W-w)//2; e=s.n[...,3:]/255*q; b[y0:y0+h,x0:x0+w]=b[y0:y0+h,x0:x0+w]*(1-e)+s.n[...,:3]*e
        fr[TOP:]=np.clip(b,0,255).astype(np.uint8); return fr
if __name__=='__main__':
    v=sys.argv[2]; S=B(v); w=M+v+'-film.mp4'
    if sys.argv[1]=='pk':
        c=S.c; n=len(c); cols=11; rows=-(-n//cols); o=Image.new('RGB',(216*cols,384*rows))
        for i,(a,z,_) in enumerate(c):
            t=(a+z)/2; r=subprocess.run(['ffmpeg','-loglevel','error','-ss',f'{t:.3f}','-i',w,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout; im=Image.fromarray(S.go(np.frombuffer(r,np.uint8).reshape(H,W,3),t)); o.paste(im.resize((216,384),Image.LANCZOS),((i%cols)*216,(i//cols)*384))
        o.save(f'/tmp/b-{v}.png')
    else:
        d=subprocess.Popen(['ffmpeg','-loglevel','error','-i',SRC[v],'-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE,bufsize=W*H*3)
        e=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','30','-i','-','-i',w,'-map','0:v','-map','1:a','-vf','scale=out_color_matrix=bt709:out_range=tv','-c:v','libx264','-crf','20','-preset','medium','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','copy','-movflags','+faststart',f'/home/claude/subs/{v}.tmp.mp4'],stdin=subprocess.PIPE); i=0
        while True:
            r=d.stdout.read(W*H*3)
            if len(r)<W*H*3: break
            e.stdin.write(S.go(np.frombuffer(r,np.uint8).reshape(H,W,3),i/30).tobytes()); i+=1
        e.stdin.close(); assert e.wait()==0; subprocess.run(['mv',f'/home/claude/subs/{v}.tmp.mp4',f'/home/claude/subs/{v}.mp4']); print(v,i)
