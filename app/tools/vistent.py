"""Blender -b --factory-startup --python tools/vistent.py. Lokale +Y wijst naar water."""
import bpy, math, pathlib
from mathutils import Vector
app=pathlib.Path(__file__).resolve().parents[1]
src=next(p for i in range(1,100) if not (p:=app.parent/'art'/f'Stadje_Visserstent_v{i:02}.blend').exists())
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.name='De Dobber • Visserstentje'
def paint(name,c):
 m=bpy.data.materials.new(name);m.use_nodes=True
 rgba=tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
 m.diffuse_color=rgba
 bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 bs.inputs['Base Color'].default_value=rgba;bs.inputs['Roughness'].default_value=.86
 return m
wood=paint('Eiken','9b5936'); oak=paint('Honing','d28c50');light=paint('Es','e9af70')
dark=paint('Schaduw','493033');cloth=paint('Zeegras','238785');mint=paint('Zeil','43b5a1')
cream=paint('Linnen','fff0c2');red=paint('Koraal','ed5934');iron=paint('Zink','435565');gold=paint('Lamp','ffc348')
def finish(n,m):
 o=bpy.context.object;o.name=n;o.data.materials.append(m);return o
def box(n,p,d,m,b=.004):
 bpy.ops.mesh.primitive_cube_add(size=1,location=p);o=finish(n,m);o.dimensions=d
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if b:
  mod=o.modifiers.new('Randen','BEVEL');mod.width=b;mod.segments=1
 return o
def pole(a,b,r,m,n='Stok'):
 v=Vector(b)-Vector(a)
 bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=r,depth=v.length,location=(Vector(a)+Vector(b))/2)
 o=finish(n,m);o.rotation_euler=v.to_track_quat('Z','Y').to_euler();return o
def panel(n,pts,m):
 mesh=bpy.data.meshes.new(n);mesh.from_pydata(pts,[],[list(range(len(pts)))])
 o=bpy.data.objects.new(n,mesh);s.collection.objects.link(o);mesh.materials.append(m)
 mod=o.modifiers.new('Doek','SOLIDIFY');mod.thickness=.009
# Vissers lopen over het midden van de tegel, steiger op 0.035.
for i in range(8):
 box('Steigerplank',(0,.154+i*.069,.018),(.51+(i%3)*.008,.065,.034),[oak,light,oak,wood][i%4])
for x in [-.222,.222]:
 box('Bint',(x,.39,-.018),(.045,.57,.047),wood)
 for y in [.18,.606]:
  pole((x,y,-.19),(x,y,.095),.027,wood,'Meerpaal')
  pole((x,y,.095),(x,y,.101),.025,light)
  for z in [.056,.069]:pole((x,y,z),(x,y,z+.009),.029,cream,'Touw')
# Kleine open A-tent op de landhelft
for i in range(6):box('Vlonder',(0,-.344+i*.066,.017),(.62,.061,.03),oak)
for y in [-.345,.035]:
 for j in [-1,1]:pole((.29*j,y,.03),(-.022*j,y,.483),.014,wood)
pole((0,-.404,.45),(0,.105,.45),.017,oak,'Nok')
panel('Achterwand',[(-.284,-.339,.03),(.284,-.339,.03),(0,-.339,.45)],cloth)
for j in [-1,1]:
 for i in range(6):
  y=-.38+i*.074
  panel('Tentdoek',[(0,y,.461),(j*.312,y,.034),(j*.312,y+.074,.034),(0,y+.074,.461)],cream if i in (0,5) else mint if i%2 else cloth)
 panel('Open flap',[(0,.048,.449),(j*.284,.048,.036),(j*.19,.053,.16)],cloth)
 pole((j*.28,.06,.092),(j*.394,.145,.01),.004,cream,'Scheerlijn')
 pole((j*.394,.145,0),(j*.394,.145,.055),.009,wood)
box('Kist',(-.117,-.155,.099),(.16,.18,.13),wood)
for x in [-.17,-.07]:box('Band',(x,-.155,.103),(.018,.19,.135),iron)
for z,r,m in [(.03,.065,wood),(.065,.067,iron),(.084,.073,oak),(.152,.069,iron),(.169,.064,oak)]:
 pole((.347,-.07,z),(.347,-.07,z+(.07 if m==oak else .034)),r,m,'Ton')
pole((0,.083,.446),(0,.083,.362),.004,iron)
box('Lantaarn',(0,.083,.338),(.054,.055,.067),gold)
for z in [.3,.375]:box('Kap',(0,.083,z),(.068,.066,.013),iron)
pole((-.29,-.18,.03),(-.29,-.18,.564),.009,oak)
panel('Wimpel',[(-.29,-.18,.558),(-.29,-.18,.464),(-.46,-.18,.529)],red)
for i in range(12):
 a=i*math.pi/6;b=a+math.pi/6
 pole((-.338,.002+.077*math.cos(a),.105+.077*math.sin(a)),(-.338,.002+.077*math.cos(b),.105+.077*math.sin(b)),.018,cream if i%3==0 else red,'Reddingsboei')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(app/'assets/models/vistent.glb'),use_selection=True,export_apply=True,export_format='GLB')
bpy.ops.object.camera_add(location=(1.35,2.4,1.8));cam=s.camera=bpy.context.object
cam.rotation_euler=(Vector((0,.095,.16))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=1.28
bpy.ops.object.light_add(type='AREA',location=(-1,1,2.5));l=bpy.context.object;l.data.energy=125;l.data.size=3
s.world=bpy.data.worlds.new('Dag');s.world.color=(.64,.69,.8)
s.render.engine='CYCLES';s.cycles.samples=6;s.cycles.use_denoising=True
s.render.film_transparent=True;s.render.resolution_x=s.render.resolution_y=256;s.render.resolution_percentage=100
s.render.filepath=str(app/'assets/icons/vistent.png')
bpy.ops.wm.save_as_mainfile(filepath=str(src))
bpy.ops.wm.open_mainfile(filepath=str(src))
assert bpy.context.scene.camera and len(bpy.context.scene.objects)>50
bpy.ops.render.render(write_still=True)
