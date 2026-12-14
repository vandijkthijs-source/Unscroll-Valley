"""blender -b -t 2 -P tools/graan.py. Bouw vier akkers op spelschaal."""
import bpy, math, random, pathlib
from mathutils import Vector
from math import sin, cos, pi

app = pathlib.Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Graan • van zaaibed tot oogst"
materials = {}

def paint(color):
    if color not in materials:
        m = bpy.data.materials.new(color)
        m.diffuse_color = [((c / 255 + .055) / 1.055)**2.4 for c in bytes.fromhex(color)] + [1]
        m.roughness = .92
        shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = m.diffuse_color
        shader.inputs["Roughness"].default_value = .92
        materials[color] = m
    return materials[color]

def stem(a, b, r, s, color, n=5):
    axis = (Vector(b)-Vector(a)).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    base = len(verts)
    for p, radius in [(a,r),(b,s)]:
        for i in range(n):
            angle = 2*pi*i/n
            verts.append(Vector(p)+radius*(cos(angle)*u+sin(angle)*v))
    for i in range(n):
        j = (i+1)%n
        faces.append((base+i, base+j, base+j+n, base+i+n))
    faces.append(tuple(range(base+n,base+n*2)))
    faces.append(tuple(reversed(range(base,base+n))))
    colors.extend([color]*(n+2))

def mesh(name):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    palette = list(dict.fromkeys(colors))
    for c in palette: data.materials.append(paint(c))
    for f,c in zip(data.polygons,colors): f.material_index = palette.index(c)
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    verts.clear(); faces.clear(); colors.clear()
    return obj

verts, faces, colors = [], [], []
names = ['graan_grond','graan_kiem','graan_groen','graan_rijp']
for stage,name in enumerate(names):
    rng = random.Random(17)
    # Een dunne grondlaag onder de voren. De opening aan de voorkant blijft vrij voor het pad.
    verts.extend([(cos(i*pi/3)/math.sqrt(3),sin(i*pi/3)/math.sqrt(3),.002) for i in range(6)])
    faces.append(tuple(range(6)))
    colors.append('AC7948')
    base = mesh(name)
    for i in range(6):
        a = i*pi/3
        p = Vector((.562*cos(a),.562*sin(a),0))
        q = Vector((.562*cos(a+pi/3),.562*sin(a+pi/3),0))
        stem(p,p+Vector((0,0,.126)),.023,.019,'87512F',4)
        stem(p+Vector((0,0,.12)),p+Vector((0,0,.136)),.021,.014,'E0A365',4)
        mesh(f'Paal_{i}_{name}').parent = base
        for z in [.036,.088]:
            dz = Vector((0,0,z))
            stem(p+dz,q+dz,.012,.012,'BC8045',4)
        mesh(f'Hek_{i}_{name}').parent = base
    # Negen rijen per tegel, met een halve tegel verspringing in de volgende kolom.
    for i in range(-4,5):
        x = i*math.sqrt(3)/18
        length = min(.49, 1-abs(x)*math.sqrt(3))-.026
        stem((x,-length,.001),(x,length,.001),.036,.036,'935731' if i%2 else '9F6238',8)
    mesh('Voren_'+name).parent = base
    for i in range(-4,5):
        for j in range(-5,5):
            if abs(i)==4 and (j < -3 or j >= 3): continue
            if abs(i)==3 and (j < -4 or j >= 4): continue
            x = i*math.sqrt(3)/18+rng.uniform(-.009,.009)
            y = (j+.5)*.09+rng.uniform(-.009,.009)
            h = [.035,.081,.174,.207][stage]*rng.uniform(.8,1.08)
            angle = rng.random()*pi
            leaf = ['E6BE73','97C744','70A536','DB9630'][stage]
            if not stage:
                stem((x,y,.036),(x+.008,y,.044),.009,.005,leaf)
                continue
            p = Vector((x,y,.03))
            tip = p+Vector((.017*sin(angle),.017*cos(angle),h))
            stem(p,tip,.008,.005,leaf,4)
            for sign in (-1,1):
                d = Vector((sign*cos(angle),sign*sin(angle),0))
                start = p.lerp(tip,.23)
                mid = start+d*.027+Vector((0,0,.032))
                stem(start,mid,.005,.012,leaf,3)
                stem(mid,mid+d*.028+Vector((0,0,.021)),.012,.001,leaf,3)
            if stage>=2:
                gold = rng.choice(['FED05A','FFE081','F8B637']) if stage==3 else 'B1CC54'
                for k in range(3):
                    a = tip+Vector((.005*k,0,.019*k))
                    stem(a,a+Vector((.005,0,.026)),.018-k*.002,.012-k*.003,gold,5)
                stem(a+Vector((.005,0,.025)),a+Vector((.012,0,.047)),.007,.001,gold,4)
    crop = mesh('Gewas_'+name)
    crop.parent = base
    base.select_set(True)
    for obj in base.children: obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(app/'assets/models'/f'{name}.glb'),use_selection=True,export_format='GLB')
    bpy.ops.object.select_all(action='DESELECT')
    for obj in base.children:
        if obj.name.startswith('Hek_4_'):
            obj.hide_set(True)
            obj.hide_render = True
    base.location.x = (stage-1.5)*1.23

cam = bpy.data.cameras.new("Overzicht")
cam.type = 'ORTHO'
cam.ortho_scale = 5.2
scene.camera = bpy.data.objects.new("Overzicht", cam)
scene.collection.objects.link(scene.camera)
scene.camera.location = (0,-5,4)
scene.camera.rotation_euler = (Vector((0,0,.1))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
sun = bpy.data.lights.new("Zon", "SUN")
sun.energy = 3
light = bpy.data.objects.new("Zon",sun)
scene.collection.objects.link(light)
light.rotation_euler = (.4,-.54,-.2)
scene.world = bpy.data.worlds.new("Lucht")
scene.world.color = (.72,.76,.8)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
scene.cycles.use_denoising = False
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = 1000
scene.render.resolution_y = 222
scene.render.resolution_percentage = 100

folder = app.parent/'art/graan'
version = next(i for i in range(4,100) if not (folder/f'Graanveld_v{i:02}.blend').exists())
bpy.ops.wm.save_as_mainfile(filepath=str(folder/f'Graanveld_v{version:02}.blend'))
