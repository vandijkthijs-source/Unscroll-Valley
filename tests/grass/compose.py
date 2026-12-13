from PIL import Image
from collections import Counter
rows=["0100020","3001001","0210010","1000300","0001201","2010001","1301020"]
print(Counter(''.join(rows)))
tiles=[]
for i,n in enumerate(['base','natural','flowers','wild']):
 t=Image.open('raw%d.png'%i).convert('RGBA')
 for y in range(64):
  for x in range(128):
   inside=abs(x-63.5)+2*abs(y-31.5)<64
   r,g,b,a=t.getpixel((x,y))
   if inside:
    assert a>0
    if a<255:r,g,b=t.getpixel((64,1))[:3]
   t.putpixel((x,y),(r,g,b,255) if inside else (0,0,0,0))
 assert sum(t.getchannel('A').tobytes())==4096*255
 t.save('../../app/assets/terrain/grass_0%d_%s.png'%(i+1,n))
 tiles.append(Image.open('../../app/assets/terrain/grass_0%d_%s.png'%(i+1,n)))
out=Image.new('RGBA',(896,448))
for y,row in enumerate(rows):
 for x,k in enumerate(row):
  out.alpha_composite(tiles[int(k)],(384+64*(x-y),32*(x+y)))
assert sum(out.getchannel('A').tobytes())==49*4096*255
out.save('sprites.png')
