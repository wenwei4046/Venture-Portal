# All pieces of out/ on one sheet (home-pieces.webp), and where each one is (where-each-piece-is.json)
import json, os
from PIL import Image
H0=os.path.dirname(os.path.abspath(__file__)); D=H0+'/out/'; at=json.load(open(D+'at.json')); W=2560; pad=6
names=[n for n in at]; ims={n:Image.open(D+n+'.png').convert('RGBA') for n in names}
# what is empty at the edges is cut off, the table keeps where it stood
cut={}
for n,im in ims.items():
    box=im.getchannel('A').point(lambda v:255 if v>2 else 0).getbbox(); l,r,b,t=at[n]; cut[n]=(im.crop(box),l+box[0]/96,t-box[1]/96)
order=sorted(names,key=lambda n:-cut[n][0].height); x=y=row=0; T={}; place=[]
for n in order:
    im,l,t=cut[n]
    if x+im.width+pad>W: x=0; y+=row+pad; row=0
    place.append((n,x,y)); T[n]=[x,y,im.width,im.height,round(l,3),round(t,3)]; x+=im.width+pad; row=max(row,im.height)
H=y+row; s=Image.new('RGBA',(W,H),(0,0,0,0))
for n,px,py in place: s.paste(cut[n][0],(px,py))
s.save(H0+'/home-pieces.webp',quality=88,alpha_quality=92,method=6)
json.dump({'w':W,'h':H,'t':T},open(H0+'/where-each-piece-is.json','w')); print(W,H,os.path.getsize(H0+'/home-pieces.webp')//1024,'KB'); print(json.dumps(T)[:900])
