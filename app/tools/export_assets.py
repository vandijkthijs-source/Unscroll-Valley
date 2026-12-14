"""Exporteer de Stadje-assets uit Blender naar losse GLB-bestanden voor de app.

Gebruik (vanuit de map app/):
    blender -b ../art/Stadje_Molenwaard_v03.blend --python tools/export_assets.py
    (alleen enkele groepen: zet er bijvoorbeeld "-- lindenhuisje kampvuur" achter)

Elk asset wordt:
  * gecentreerd op het midden van zijn hex (oorsprong = hexmidden, z = 0 = maaiveld);
  * 45 graden gedraaid, zodat het Blender-raster (hoekpunten op -45 + 60k graden)
    overeenkomt met het app-raster (hoekpunten op 0 + 60k graden, flat-top);
  * daarna zo gedraaid dat zijn voorkant (deur, brugas) naar app-richting 0 wijst
    (de rand op 30 graden).

Het script schrijft ook src/render/models.generated.ts met de require()-tabel en
metadata (zoals de draaias van de molenwieken).
"""

import json
import math
import os
import shutil
import sys

import bpy
from mathutils import Matrix, Vector

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(APP, "tools"))
from huizen import HUIZEN, bundel, huis_spec

OUT_DIR = os.path.join(APP, "assets", "models")
TS_OUT = os.path.join(APP, "src", "render", "models.generated.ts")
TEUN_SRC = os.path.join(APP, "..", "art", "Teun.glb")
KAMPVUUR_SRC = os.path.join(APP, "..", "art", "Stadje_Kampvuur_v05.blend")
# brandstanden: bronobject -> modelnaam; "kampvuur" (fel) draagt ook de zitplekken
KAMPVUUR = {
    "Kampvuur • Fel": "kampvuur",
    "Kampvuur • Laag": "kampvuur_laag",
    "Kampvuur • Smeulend": "kampvuur_smeulend",
}
HOUTSTAPEL_SRC = os.path.join(APP, "..", "art", "Stadje_Houtstapel_v01.blend")
HOUTSTAPEL = {
    "1 • Klein": "houtstapel_klein",
    "2 • Middel": "houtstapel_middel",
    "3 • Groot": "houtstapel_groot",
}
# studiebodem, rook en vonkjes gaan niet mee: de app tekent de bodem en laat de vlammen flakkeren
KAMPVUUR_WEG = ("Studietegel", "Betreden aarde", "Pluim", "Vonkje")
LINDENHUISJE_SRC = os.path.join(APP, "..", "art", "Stadje_Steiger_v04.blend")

# Lindenhuisje: bouwfases en verbouwing, elk een eigen GLB. Bronobject -> modelnaam.
LINDENHUISJE = {
    "1 Bouwplek": "lindenhuisje_bouwplek",
    "2 Fundering": "lindenhuisje_fundering",
    "3 Skelet": "lindenhuisje_skelet",
    "4 Dak": "lindenhuisje_dak",
    "5 Af • Het Lindenhuisje": "lindenhuisje",
    "6 Verbouwing": "lindenhuisje_verbouwing",
    "7 Lindenhuisje • Uitgebouwd": "lindenhuisje_uitgebouwd",
}
# De deur wijst in de bron naar Blender -y (-90 graden); 45 + 75 = 120 graden draait hem naar app-richting 0.
LINDENHUISJE_DRAAI = 75

GRID_ROT = math.radians(45)
SCENE = bpy.context.scene if "--" in sys.argv and sys.argv[-1] != "--" else bpy.data.scenes["Stadje • Molenwaard"]

# naam -> (bronobjecten, hexmidden in Blender-wereld, extra draaiing in graden, decimeer)
# Het hexmidden is het midden van de tegel waarop het object in de Molenwaard staat.
ASSETS = {
    "huis_trapgevel": (["Huis • De trapgevel"], (-3.88, -1.43), 0, None),
    "bakkerij": (["Bakkerij • Het warme brood"], (0.95, -2.72), 60, None),
    "molen": (["Korenmolen • De Zwaluw"], (-1.307, 2.367), 0, None),
    "molen_wieken": (["Wieken"], (-1.307, 2.367), 0, None),
    "brug": (["Brug • Eikenhout"], (-1.94, -1.94), -120, None),
    "zomereik": (["Zomereik.004", "Kroon • Zomereik.004"], None, 0, None),
    "els": (["Els.004", "Kroon • Els.004"], None, 0, None),
    "linde": (["Linde.005", "Kroon • Linde.005"], None, 0, None),
    "jonge_linde": (["Jonge linde.005", "Kroon • Jonge linde.005"], None, 0, None),
    "jonge_eik": (["Jonge eik.006", "Kroon • Jonge eik.006"], None, 0, None),
    "struweel_els": (["Struweel 1.010"], None, 0, None),
    "struweel_linde": (["Struweel 2.012"], None, 0, None),
    "zwerfkeien": (["Zwerfsteen 1.003", "Zwerfsteen 3.030"], "midden", 0, None),
    "veldbloemen": (["Veldboeket 1.017", "Graspol 2.028"], "midden", 0, None),
    # Graanakker: drie hexen. Anker = Graan • 5 5, buren in app-richting 3 en 2.
    "graanakker": (
        [
            "Graan • 5 5", "Graan • 5 6", "Graan • 6 6",
            "Halmen • Graan • 5 5", "Halmen • Graan • 5 6", "Halmen • Graan • 6 6",
        ],
        # Halmen op volle detail: vereenvoudigen breekt de dunne halmen
        (0.37, 2.82), 0, None,
    ),
}


def append_kampvuur():
    """Haal de drie brandstanden (fel, laag, smeulend) uit het kampvuurbestand.

    Elke stand staat op een eigen hex in het Blender-raster van de Molenwaard.
    Geeft modelnaam -> (meshnamen, hexmidden, extra draaiing, decimeer).
    """
    with bpy.data.libraries.load(KAMPVUUR_SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
    coll = bpy.data.collections.new("__kampvuur")
    # in de scène hangen, zodat ouder-kind-posities (vlammen, zitplekken) berekend worden
    SCENE.collection.children.link(coll)
    for o in dst.objects:
        if o is not None and o.type not in ("CAMERA", "LIGHT"):
            coll.objects.link(o)
    SCENE.view_layers[0].update()
    specs = {}
    for root_name, model in KAMPVUUR.items():
        root = next(o for o in coll.objects if o.name.split(".")[0] == root_name)
        meshes = [c.name for c in root.children_recursive
                  if c.type == "MESH" and not any(w in c.name for w in KAMPVUUR_WEG)]
        loc = root.matrix_world.translation
        specs[model] = (meshes, (loc.x, loc.y), 0, None)
    return specs


def append_steenstapel():
    path = os.path.join(APP, "..", "art", "Stadje_Steenstapel_v01.blend")
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith("Steenstapel •")]
    stone, = dst.objects
    SCENE.collection.objects.link(stone)
    SCENE.view_layers[0].update()
    return {"steenstapel": ([stone.name], (0, 0), -22, None)}


def append_houtstapel():
    """Drie houtstapels (klein, middel, groot), elk op een eigen hex in het Molenwaard-raster.

    Studietegel en betreden aarde gaan niet mee: de app tekent gras en erf zelf.
    """
    with bpy.data.libraries.load(HOUTSTAPEL_SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n.split(" ")[0] in ("1", "2", "3")
                       or n.startswith(("Klein", "Middel", "Groot"))]
    coll = bpy.data.collections.new("__houtstapel")
    SCENE.collection.children.link(coll)
    for o in dst.objects:
        if o is not None:
            coll.objects.link(o)
    SCENE.view_layers[0].update()
    specs = {}
    for root_name, model in HOUTSTAPEL.items():
        root = next(o for o in coll.objects if o.name.split(".")[0] == root_name)
        meshes = [c.name for c in root.children_recursive
                  if c.type == "MESH" and not any(w in c.name for w in ("Studietegel", "Betreden aarde"))]
        loc = root.matrix_world.translation
        specs[model] = (meshes, (loc.x, loc.y), 0, None)
    return specs


def append_molen():
    path = os.path.join(APP, "..", "art", "molen", "De_Zwaluw_v06.blend")
    with bpy.data.libraries.load(path) as (src, dst):
        dst.collections = [n for n in src.collections if n.startswith(("Molen •", "Bakken •"))]
    for collection in dst.collections:
        SCENE.collection.children.link(collection)
    SCENE.frame_set(1)
    parts = [o for c in dst.collections for o in c.all_objects if o.type == "MESH"]
    blades = next(o for o in parts if o.name.startswith("Wieken"))
    return {"molen": ([o.name for o in parts if o != blades], (0, 0), 0, None, None),
            "molen_wieken": ([blades.name], (0, 0), 0, None)}


def append_voedsel():
    path = os.path.join(APP, "..", "art", "Stadje_Voedsel_v03.blend")
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = src.objects
    for obj in dst.objects:
        SCENE.collection.objects.link(obj)
    SCENE.view_layers[0].update()
    return {"voedsel": ([o.name for o in dst.objects if o.type == "MESH"], (0, 0), 75, None, None)}


def append_lindenhuisje():
    """Haal de zeven fases uit het steigerbestand. Elke fase staat op een eigen hex op een rij.

    De zandhex onder elke fase gaat niet mee: de app tekent het erf zelf.
    Geeft modelnaam -> (meshnamen, hexmidden, extra draaiing, decimeer).
    """
    with bpy.data.libraries.load(LINDENHUISJE_SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
    coll = bpy.data.collections.new("__lindenhuisje")
    SCENE.collection.children.link(coll)
    for o in dst.objects:
        if o is not None and o.type not in ("CAMERA", "LIGHT"):
            coll.objects.link(o)
    SCENE.view_layers[0].update()
    specs = {}
    for root_name, model in LINDENHUISJE.items():
        root = next(o for o in coll.objects if o.name.startswith(root_name))
        meshes = [c.name for c in root.children_recursive if c.type == "MESH" and not c.name.startswith("Zandhex")]
        loc = root.matrix_world.translation
        specs[model] = (meshes, (loc.x, loc.y), LINDENHUISJE_DRAAI, None)
    return specs


def app_matrix(center, extra_deg):
    """Wereld -> app: verschuif naar hexmidden, draai 45 graden plus extra."""
    rot = Matrix.Rotation(GRID_ROT + math.radians(extra_deg), 4, "Z")
    return rot @ Matrix.Translation((-center[0], -center[1], 0.0))


def object_center(objs):
    if len(objs) == 1:
        loc = objs[0].matrix_world.translation
        return (loc.x, loc.y)
    xs = [o.matrix_world.translation.x for o in objs]
    ys = [o.matrix_world.translation.y for o in objs]
    return (sum(xs) / len(xs), sum(ys) / len(ys))


def export_asset(name, spec):
    src_names, center, extra_deg, decimate, *hinge = spec
    sources = [bpy.data.objects[n] for n in src_names]
    if center is None or center == "midden":
        center = object_center(sources[:1] if center is None else sources)
    m = app_matrix(center, extra_deg)

    scene = SCENE
    tmp = bpy.data.collections.new("__export_" + name)
    scene.collection.children.link(tmp)
    copies = []
    for src in sources:
        world = src.matrix_world.copy()
        c = src.copy()
        c.data = src.data.copy()
        c.animation_data_clear()
        c.parent = None
        c.matrix_world = m @ world
        tmp.objects.link(c)
        if decimate and src.name.startswith(decimate[0]):
            mod = c.modifiers.new("decimeer", "DECIMATE")
            mod.ratio = decimate[1]
        copies.append(c)

    if hinge:
        copies = bundel(scene, copies, sources, m, hinge[0])
    layer = scene.view_layers[0]
    for o in layer.objects:
        o.select_set(False, view_layer=layer)
    for c in copies:
        c.hide_set(False, view_layer=layer)
        c.select_set(True, view_layer=layer)
    layer.objects.active = copies[0]

    path = os.path.join(OUT_DIR, name + ".glb")
    with bpy.context.temp_override(scene=scene, view_layer=layer):
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            use_selection=True,
            use_active_scene=True,
            export_apply=True,
            export_animations=False,
            export_yup=True,
            export_materials="EXPORT",
            export_extras=False,
            export_cameras=False,
            export_lights=False,
        )

    meta = {}
    if name == "molen_wieken":
        w = copies[0]
        pivot = w.matrix_world.translation
        axis = Vector((0.5608384609222412, -0.8279252648353577, 0.0))
        axis = (Matrix.Rotation(GRID_ROT + math.radians(extra_deg), 3, "Z") @ axis).normalized()
        # Blender (x, y, z) -> glTF/three (x, z, -y)
        meta["pivot"] = [round(pivot.x, 4), round(pivot.z, 4), round(-pivot.y, 4)]
        meta["axis"] = [round(axis.x, 4), round(axis.z, 4), round(-axis.y, 4)]
        # 1 omwenteling per 480 beelden op 60 fps, negatief = met de klok mee
        meta["secondsPerTurn"] = 8.0
        meta["direction"] = -1

    if name == "kampvuur":
        rot = Matrix.Rotation(GRID_ROT + math.radians(extra_deg), 4, "Z")
        seats = []
        for e in sorted((o for o in bpy.data.objects if o.name.startswith("Kampvuur • Zitplek")), key=lambda o: o.name):
            p = (m @ e.matrix_world).translation
            fwd = (rot.to_3x3() @ (e.matrix_world.to_3x3() @ Vector((0, -1, 0)))).normalized()
            seats.append({
                "position": [round(p.x, 4), round(p.z, 4), round(-p.y, 4)],
                # kijkrichting (naar het vuur) in three-assen
                "facing": [round(fwd.x, 4), 0, round(-fwd.y, 4)],
            })
        meta["seats"] = seats

    for c in copies:
        bpy.data.objects.remove(c, do_unlink=True)
    bpy.data.collections.remove(tmp)
    size = os.path.getsize(path)
    print("EXPORT", name, size)
    return meta


def existing_meta():
    """MODEL_META uit het huidige gegenereerde bestand, voor een gedeeltelijke export."""
    if not os.path.exists(TS_OUT):
        return {}
    text = open(TS_OUT).read()
    start = text.find("export const MODEL_META = ")
    if start < 0:
        return {}
    body = text[start + len("export const MODEL_META = "):]
    return json.loads(body[: body.rfind(" as const;")])


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    SCENE.frame_set(1)

    # "-- lindenhuisje kampvuur": alleen die groepen exporteren, de rest blijft zoals hij is
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    groups = {"molen": append_molen, "index": lambda: {}, "voedsel": append_voedsel, "lindenhuisje": append_lindenhuisje, "kampvuur": append_kampvuur, "houtstapel": append_houtstapel, "steenstapel": append_steenstapel}
    for key, label in HUIZEN.items():
        groups[key] = lambda k=key, l=label: {k: huis_spec(SCENE, l)}
    if set(args) - groups.keys():
        raise ValueError("Kies uit " + ", ".join(groups))
    partial = list(dict.fromkeys(args))

    # metadata van modellen uit andere scripts (export_bouw.py) blijft staan
    meta = existing_meta()
    if partial:
        todo = {}
        for g in partial:
            todo.update(groups[g]())
    else:
        for g in groups.values():
            ASSETS.update(g())
        todo = ASSETS

    for name, spec in todo.items():
        m = export_asset(name, spec)
        if m:
            meta[name] = m

    if not partial:
        shutil.copyfile(TEUN_SRC, os.path.join(OUT_DIR, "teun.glb"))

    # alle GLB's in de map, ook die van export_bouw.py
    names = sorted(f[:-4] for f in os.listdir(OUT_DIR) if f.endswith(".glb"))
    lines = [
        "// Gegenereerd door tools/export_assets.py. Niet met de hand bewerken.",
        "",
        "export const MODEL_FILES = {",
    ]
    for n in names:
        lines.append("  %s: require('../../assets/models/%s.glb')," % (n, n))
    lines.append("} as const;")
    lines.append("")
    lines.append("export type ModelName = keyof typeof MODEL_FILES;")
    lines.append("")
    lines.append("export const MODEL_META = %s as const;" % json.dumps(meta, indent=2))
    lines.append("")
    os.makedirs(os.path.dirname(TS_OUT), exist_ok=True)
    with open(TS_OUT, "w") as f:
        f.write("\n".join(lines))
    print("KLAAR", len(names), "modellen")


main()
