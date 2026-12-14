"""Bouw een nieuwe, bewerkbare versie van de voorraadkraam op één hex."""
import bpy
import math
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
art = Path(__file__).resolve().parents[2] / "art"
path = next(p for i in range(1,100) if not (p:=art/f"Stadje_Voedsel_v{i:02}.blend").exists())
colors = {}
for name, rgb in dict(eik="834326", plank="bc733a", rand="e2a861", donker="522e21", linnen="ffedbd", groen="328782", band="375258", goud="ffc14f").items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = tuple((int(rgb[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    colors[name] = mat

def box(name, pos, size, color, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos)
    o=bpy.context.object
    o.name=name
    o.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.rotation_euler.x=angle
    o.data.materials.append(colors[color])
    b=o.modifiers.new("Zachte rand","BEVEL")
    b.width=min(.005,min(size)*.21)
    b.segments=1
    return o

for i in range(9):
    box("Vloer",((i-4)*.085,0,.026),(.082,.52,.045),"plank" if i%2 else "eik")
# Laag verkoopplatform met vrij zicht op de drie voorraadkisten.
for x in [-.342,.342]:
    for y in [-.185,.185]:
        box("Hoekvoet",(x,y,.063),(.049,.049,.072),"band")
        box("Hoekdop",(x,y,.104),(.054,.054,.014),"rand")
for y in [-.25,.25]:
    box("Groene bies",(0,y,.041),(.764,.018,.036),"groen")
for i,x in enumerate([-.214,0,.214]):
    box("Kistbodem",(x,0,.066),(.198,.32,.034),"donker")
    for s in [-1,1]:
        for z in [.103,.153]:
            box("Lat",(x,s*.153,z),(.202,.018,.045),"plank")
            box("Lat",(x+s*.093,0,z),(.017,.30,.045),"rand")
        box("Rand",(x,s*.153,.185),(.205,.023,.019),"rand")
    box("Bord",(x,-.168,.126),(.135,.015,.075),"groen")
    if i==0:
        box("Vis",(x,-.179,.126),(.065,.012,.029),"linnen")
        box("Staart",(x-.041,-.179,.126),(.018,.012,.043),"linnen")
    elif i==1:
        for j in [-1,0,1]:
            box("Aar",(x+j*.025,-.179,.126),(.012,.012,.049),"goud").rotation_euler.y=j*.35
    else:
        box("Brood",(x,-.179,.126),(.085,.012,.04),"goud")
        for j in [-1,0,1]:
            box("Snede",(x+j*.021,-.187,.135),(.006,.006,.02),"linnen").rotation_euler.y=.4
bpy.ops.wm.save_as_mainfile(filepath=str(path))
