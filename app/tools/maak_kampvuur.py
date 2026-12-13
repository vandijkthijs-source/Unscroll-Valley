"""Bouwt de kampvuurtegel in Blender.

    blender -b ../art/Stadje_Molenwaard_v03.blend --python tools/maak_kampvuur.py

Opent de Molenwaard (alleen voor de V2-materialen en de studie-opzet), bouwt
scène "07 • Kampvuur" en bewaart die als ../art/Stadje_Kampvuur_v01.blend.
Het Molenwaard-bestand zelf wordt niet aangepast.

Opbouw volgens de spelregels:
  * de grond en het erf (zandplek, 12-hoek r 0,455) komen in het spel uit de
    terreingenerator, net als bij de huizen. Hier staan ze alleen in de studie;
  * paden sluiten aan in app-richting 0, 2, 3 en 5 en lopen tot de stenen kring
    (r 0,2), in de vorm en kleur van de gewone paden;
  * de zitstammen staan in richting 1 en 4: links en rechts in beeld;
  * vuur mat en vlak gefacetteerd, in de dorpskleuren, zoals de rest van het dorp.

Raster: buurafstand 1, app-hoek a = Blender-hoek + 45°. App-richting d ligt op 30 + 60d.
"""
import bpy, bmesh, math, os, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'art', 'Stadje_Kampvuur_v01.blend'))
SCENE = '07 • Kampvuur'
LOOP = 120
rng = random.Random(11)

# kampvuur-ontwerp
PAD_RICHTINGEN = (0, 2, 3, 5)
ZIT_RICHTINGEN = (1, 4)
KRING = 0.165         # straal van de stenen kring (hart van de stenen)
PAD_BEGIN = 0.22      # padarm begint net buiten de stenen


def app_angle(deg):
    """App-hoek (graden) -> Blender-hoek (radialen)."""
    return math.radians(deg - 45)


def dir_angle(d):
    return app_angle(30 + 60 * d)


def radial(t, r, z=0.0):
    return Vector((r * math.cos(t), r * math.sin(t), z))


def tangent(t):
    return Vector((-math.sin(t), math.cos(t), 0))


# ---------------------------------------------------------------- scène
src = bpy.data.scenes['03 • Bakkerij']
sc = bpy.data.scenes.new(SCENE)
sc.render.engine = src.render.engine
sc.render.resolution_x = sc.render.resolution_y = 768
sc.render.film_transparent = True
sc.render.fps = 60
sc.eevee.taa_render_samples = 32
sc.view_settings.view_transform = src.view_settings.view_transform
sc.world = src.world
sc.frame_start, sc.frame_end = 1, LOOP
col = bpy.data.collections.new('Kampvuur')
sc.collection.children.link(col)
studie = bpy.data.collections.new('Kampvuur • Studie')
sc.collection.children.link(studie)

camera = None
for o in src.objects:
    if o.type in ('CAMERA', 'LIGHT'):
        c = o.copy(); c.data = o.data.copy()
        c.name = 'Diorama • Kampvuur' if o.type == 'CAMERA' else 'Daglicht • Kampvuur'
        studie.objects.link(c)
        if o.type == 'CAMERA':
            camera = c
            c.data.ortho_scale = 1.45
sc.camera = camera


# ---------------------------------------------------------------- materialen
def mat(name):
    return bpy.data.materials[name]


def vuur(name, palette_name, glow):
    """Vuurkleur uit het dorpspalet, mat zoals de rest, met een zweem eigen licht."""
    m = mat(palette_name).copy()
    m.name = name
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = b.inputs['Base Color'].default_value
    b.inputs['Emission Color'].default_value = c
    b.inputs['Emission Strength'].default_value = glow
    return m


VUUR_ROOD = vuur('V2 Vuur0', 'V2 Dorp17', 0.35)
VUUR_ORANJE = vuur('V2 Vuur1', 'V2 Dorp11', 0.45)
VUUR_GEEL = vuur('V2 Vuur2', 'V2 Dorp16', 0.6)


# ---------------------------------------------------------------- helpers
def obj(name, bm, mats, coll=None, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(name, me)
    (coll or col).objects.link(o)
    if parent:
        o.parent = parent
    return o


def log(bm, a, b, r, n=6, bark=0, end=1, twist=0.0):
    a, b = Vector(a), Vector(b)
    q = (b - a).normalized().to_track_quat('Z', 'Y')
    ring = lambda c: [bm.verts.new(c + q @ Vector((r * math.cos(twist + 2 * math.pi * i / n), r * math.sin(twist + 2 * math.pi * i / n), 0))) for i in range(n)]
    A, B = ring(a), ring(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((A[i], A[j], B[j], B[i])).material_index = bark
    bm.faces.new(B).material_index = end
    bm.faces.new(list(reversed(A))).material_index = end
    return A + B


def steen(bm, c, sx, sy, sz, rot, mi):
    vs = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)['verts']
    cr, sr = math.cos(rot), math.sin(rot)
    for v in vs:
        x, y, z = v.co.x * sx * rng.uniform(0.9, 1.1), v.co.y * sy * rng.uniform(0.9, 1.1), max(v.co.z, -0.3) * sz
        v.co = Vector((c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, c[2] + z))
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mi


def plat(bm, pts, z, mi):
    f = bm.faces.new([bm.verts.new((p[0], p[1], z)) for p in pts])
    f.material_index = mi


root = bpy.data.objects.new('Kampvuur', None)
root.empty_display_type = 'PLAIN_AXES'; root.empty_display_size = 0.1
col.objects.link(root)

# ---------------------------------------------------------------- studie: grond, erf en paden zoals in het spel
bm = bmesh.new()
cr = 1 / math.sqrt(3)
plat(bm, [radial(app_angle(60 * k), cr) for k in range(6)], 0.0, 0)
# erf: dezelfde 12-hoek als bij de huizen in het spel
plat(bm, [radial(app_angle(60 * k + off), 0.455) for k in range(6) for off in (-11, 11)], 0.002, 1)
# één aansluitend pad in richting 0 (rechtsvoor in beeld), tot aan de rand van de tegel
for half, z, mi in ((0.13, 0.004, 2), (0.10, 0.006, 3)):
    t = dir_angle(0)
    a, b, s = radial(t, PAD_BEGIN), radial(t, 0.5), tangent(t) * half
    plat(bm, [a - s, b - s, b + s, a + s], z, mi)
obj('Kampvuur • Studietegel', bm, [mat('V2 Weide3'), mat('V2 Erf0'), mat('V2 Oogst7'), mat('V2 Oogst8')], studie)

# ---------------------------------------------------------------- as
bm = bmesh.new()
plat(bm, [radial(2 * math.pi * i / 8, 0.135) for i in range(8)], 0.005, 0)
obj('Kampvuur • As', bm, [mat('V2 Dorp3')], parent=root)

# ---------------------------------------------------------------- stenen kring (zoals de zwerfkeien)
bm = bmesh.new()
for i in range(9):
    t = 2 * math.pi * i / 9 + 0.2
    k = rng.uniform(0.9, 1.15)
    steen(bm, radial(t, KRING, 0.004), 0.056 * k, 0.044 * k, 0.042 * k, t + rng.uniform(-0.3, 0.3), (1, 2, 0, 3, 2, 1, 3, 0, 2)[i])
obj('Kampvuur • Stenen', bm, [mat('V2 Steen0'), mat('V2 Steen1'), mat('V2 Steen2'), mat('V2 Steen3')], parent=root)

# ---------------------------------------------------------------- brandhout: twee gekruiste blokken
bm = bmesh.new()
t0 = dir_angle(0) + math.pi / 6
for t, z in ((t0, 0.024), (t0 + math.pi / 2, 0.05)):
    log(bm, radial(t, 0.115, z), radial(t + math.pi, 0.115, z), 0.025, n=6, twist=t)
obj('Kampvuur • Brandhout', bm, [mat('V2 Tak1'), mat('V2 Haver3')], parent=root)


# ---------------------------------------------------------------- vlammen: druppels, vlak gefacetteerd
def vlam(name, h, r, m, rot, lean, offset=(0, 0)):
    bm = bmesh.new()
    n = 6
    prof = [(0.0, 0.55), (0.22, 1.0), (0.48, 0.82), (0.74, 0.42)]
    rings = []
    for k, (zf, rf) in enumerate(prof):
        dx = lean * zf * zf * h
        rings.append([bm.verts.new((offset[0] + dx + r * rf * math.cos(rot + k * 0.5 + 2 * math.pi * i / n),
                                    offset[1] + r * rf * math.sin(rot + k * 0.5 + 2 * math.pi * i / n), zf * h)) for i in range(n)])
    tip = bm.verts.new((offset[0] + lean * h, offset[1], h))
    for A, B in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((A[i], A[j], B[j], B[i]))
    for i in range(n):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % n], tip))
    bm.faces.new(list(reversed(rings[0])))
    o = obj(name, bm, [m], parent=root)
    o.location.z = 0.04   # oorsprong op de voet: daar omheen flakkert hij in de app
    return o


vlammen = [
    # rood achter, oranje en geel ervoor (de camera kijkt vanaf Blender-hoek -45°)
    vlam('Kampvuur • Vlam rood', 0.25, 0.068, VUUR_ROOD, 0.0, 0.08, (-0.012, 0.012)),
    vlam('Kampvuur • Vlam tong', 0.15, 0.04, VUUR_ROOD, 0.5, 0.22, (-0.045, -0.03)),
    vlam('Kampvuur • Vlam oranje', 0.175, 0.05, VUUR_ORANJE, 0.9, -0.12, (0.024, -0.014)),
    vlam('Kampvuur • Vlam geel', 0.1, 0.03, VUUR_GEEL, 1.7, 0.06, (0.036, -0.04)),
]


def flakker(o, period, seed):
    r = random.Random(seed)
    pts = [(1 + r.uniform(-0.12, 0.12), 1 + r.uniform(-0.05, 0.05), r.uniform(-0.25, 0.25)) for _ in range(6)]
    for rep in range(LOOP // period + 1):
        for k in range(7):
            f = 1 + rep * period + k * period / 6
            sz, sxy, rz = pts[k % 6]
            o.scale = (sxy, sxy, sz); o.rotation_euler = (0, 0, rz)
            o.keyframe_insert('scale', frame=f); o.keyframe_insert('rotation_euler', frame=f)


for i, v in enumerate(vlammen):
    flakker(v, (60, 40, 40, 30)[i], i)

# ---------------------------------------------------------------- rook (alleen in Blender; zoals de schoorsteenpluimen)
for i in range(3):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    p = obj(f'Kampvuur • Pluim {i + 1}', bm, [mat('V2 Bries2')], parent=root)
    off = i * LOOP / 3
    for rep in (-1, 0, 1):
        for t, z, s in ((0.0, 0.31, 0.0), (0.15, 0.35, 0.022), (0.6, 0.48, 0.032), (1.0, 0.6, 0.0)):
            f = 1 + off + (rep + t) * LOOP
            p.location = (-0.04 * t, 0.04 * t, z); p.scale = (s, s, s * 0.85); p.rotation_euler = (0, 0, t * 2 + i)
            for path in ('location', 'scale', 'rotation_euler'):
                p.keyframe_insert(path, frame=f)

# ---------------------------------------------------------------- houtstapeltje achter het vuur, tussen de padrichtingen 2 en 3
bm = bmesh.new()
t = app_angle(180)            # recht achter het vuur, gezien vanuit de camera
c0 = radial(t, 0.37)
for laag, aantal in enumerate((2, 1)):
    for i in range(aantal):
        # dwars op de kijkrichting, zodat je de blokken in de lengte ziet liggen
        c = c0 + radial(t, (i - (aantal - 1) / 2) * 0.05) + Vector((0, 0, 0.024 + laag * 0.042))
        d = tangent(t) * 0.075
        log(bm, c - d, c + d, 0.024, n=6, twist=0.3 * i + laag, bark=(i + laag) % 2, end=2)
obj('Kampvuur • Houtstapel', bm, [mat('V2 Tak1'), mat('V2 Tak2'), mat('V2 Haver3')], parent=root)

# ---------------------------------------------------------------- zitstammen in richting 1 en 4
for naam, d in zip('AB', ZIT_RICHTINGEN):
    t = dir_angle(d)
    c = radial(t, 0.31, 0.032)
    bm = bmesh.new()
    # 30° uit de raaklijn: anders wijst de stam recht naar de camera en lijkt hij een paaltje
    ax = Vector((-math.sin(t + 0.52), math.cos(t + 0.52), 0))
    log(bm, c - ax * 0.1, c + ax * 0.1, 0.032, n=7, twist=0.25)
    for v in bm.verts:                     # zitvlak iets afgeplat
        if v.co.z > 0.054:
            v.co.z = 0.054 + (v.co.z - 0.054) * 0.25
    obj(f'Kampvuur • Zitstam {naam}', bm, [mat('V2 Tak1'), mat('V2 Haver3')], parent=root)
    # zitplek voor de personages: op het zitvlak, lokale -Y kijkt naar het vuur
    e = bpy.data.objects.new(f'Kampvuur • Zitplek {naam}', None)
    e.empty_display_type = 'SINGLE_ARROW'; e.empty_display_size = 0.08
    e.location = radial(t, 0.31, 0.058)
    e.rotation_euler = (0, 0, t - math.pi / 2)
    e.parent = root
    col.objects.link(e)

# ---------------------------------------------------------------- cyclisch en weergave
for o in col.objects:
    ad = o.animation_data
    if not ad or not ad.action:
        continue
    a = ad.action
    try:
        curves = a.fcurves
    except AttributeError:
        curves = [fc for l in a.layers for s in l.strips for cb in s.channelbags for fc in cb.fcurves]
    for fc in curves:
        fc.modifiers.new('CYCLES')

for m in bpy.data.materials:
    if m.use_nodes and m.node_tree:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b:
            m.diffuse_color = tuple(b.inputs['Base Color'].default_value)

# ---------------------------------------------------------------- opruimen en bewaren
for s in list(bpy.data.scenes):
    if s != sc:
        bpy.data.scenes.remove(s)
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
sc.camera = camera
bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=False)
print('KAMPVUUR', OUT, len(col.objects), 'objecten')
