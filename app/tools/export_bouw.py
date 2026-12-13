"""Exporteer bouwreeksen en werklussen naar GLB voor de app.

Gebruik (vanuit de map app/), per bronbestand:
    blender -b ../art/Stadje_Molen_en_brug_v03.blend --python tools/export_bouw.py -- brug
    blender -b ../art/Stadje_Steiger_v05.blend --python tools/export_bouw.py -- lindenhuisje_werk

Het bronbestand wordt alleen gelezen, nooit opgeslagen.

* brug: de zeven brugfases (B1 t/m B7) als losse GLB's plus de werklus bij de draagbalken.
  Rivier, kabbeling, oevers en zandpad gaan niet mee: die tekent de app zelf.
* lindenhuisje_werk: de werklus "Samen timmeren" bij het skelet van het Lindenhuisje.

Elke GLB staat op zijn hexmidden met de voorkant naar app-richting 0 (zie export_assets.py).
Daarna wordt src/render/models.generated.ts bijgewerkt; bestaande metadata blijft staan.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Matrix

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(APP, "assets", "models")
TS_OUT = os.path.join(APP, "src", "render", "models.generated.ts")

# Brugbestand: hexhoeken liggen al op 0 + 60k graden (zoals de app). De landhoofden liggen
# op 150 en -30 graden; 60 graden draaien legt ze op app-richting 0 en 3.
BRUG_DRAAI = 60
BRUG = {
    "B1 • Uitzetten": "brug_uitzetten",
    "B2 • Landhoofden": "brug_landhoofden",
    "B3 • Draagbalken": "brug_draagbalken",
    "B4 • Brugdek": "brug_dek",
    "B5 • Eikenbrug": "brug_eiken",
    "B6 • Verbouwing": "brug_verbouwing",
    "B7 • Lantaarnbrug": "brug_lantaarn",
}
BRUG_GROND = ("Rivier", "Kabbeling", "Oever", "Zandpad")

# Steigerbestand: hexhoeken op -15 + 60k, deur naar Blender -y; 120 graden draait de deur
# naar app-richting 0 (zelfde als LINDENHUISJE_DRAAI + 45 in export_assets.py).
HUIS_DRAAI = 120

WERK = "Samen timmeren"


def app_matrix(root, deg):
    c = root.matrix_world.translation.copy()
    return Matrix.Rotation(math.radians(deg), 4, "Z") @ Matrix.Translation((-c.x, -c.y, 0.0))


def select_only(objs):
    layer = bpy.context.view_layer
    for o in layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
    layer.objects.active = objs[0]


def gltf(path, animations):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_animations=animations,
        export_yup=True,
        export_materials="EXPORT",
        export_extras=False,
        export_cameras=False,
        export_lights=False,
        **({"export_animation_mode": "ACTIONS", "export_force_sampling": True} if animations else {}),
    )
    print("EXPORT", os.path.basename(path), os.path.getsize(path))


def export_static(root, name, deg, skip):
    """Alle meshes onder root (behalve grond en werklus) als losse kopieën op app-positie."""
    m = app_matrix(root, deg)
    werk = next((c for c in root.children if c.name.startswith(WERK)), None)
    in_werk = set(werk.children_recursive) if werk else set()
    tmp = bpy.data.collections.new("__export_" + name)
    bpy.context.scene.collection.children.link(tmp)
    copies = []
    for src in root.children_recursive:
        if src.type != "MESH" or src in in_werk or src.name.startswith(skip):
            continue
        c = src.copy()
        c.data = src.data.copy()
        c.animation_data_clear()
        c.parent = None
        c.matrix_world = m @ src.matrix_world
        tmp.objects.link(c)
        copies.append(c)
    bpy.context.view_layer.update()
    select_only(copies)
    gltf(os.path.join(OUT_DIR, name + ".glb"), False)
    for c in copies:
        bpy.data.objects.remove(c, do_unlink=True)
    bpy.data.collections.remove(tmp)


def export_werk(root, name, deg):
    """De werklus met bewoners, hamer en werkstuk, met animaties (5 s, herhalend)."""
    werk = next(c for c in root.children if c.name.startswith(WERK))
    m = app_matrix(root, deg)
    # Eén werkploeg op aansluiting 0. De app draait de hele groep voor aansluiting 3.
    if name == "brug_werk":
        werk.constraints.clear()
        bpy.context.view_layer.update()
    world = werk.matrix_world.copy()
    werk.parent = None
    werk.matrix_world = m @ world
    bpy.context.view_layer.update()
    objs = [werk] + [o for o in werk.children_recursive]
    select_only(objs)
    gltf(os.path.join(OUT_DIR, name + ".glb"), True)


def existing_meta():
    if not os.path.exists(TS_OUT):
        return {}
    text = open(TS_OUT).read()
    start = text.find("export const MODEL_META = ")
    if start < 0:
        return {}
    body = text[start + len("export const MODEL_META = "):]
    return json.loads(body[: body.rfind(" as const;")])


def write_ts():
    meta = existing_meta()
    names = sorted(f[:-4] for f in os.listdir(OUT_DIR) if f.endswith(".glb"))
    lines = [
        "// Gegenereerd door tools/export_assets.py. Niet met de hand bewerken.",
        "",
        "export const MODEL_FILES = {",
    ]
    for n in names:
        lines.append("  %s: require('../../assets/models/%s.glb')," % (n, n))
    lines += ["} as const;", "", "export type ModelName = keyof typeof MODEL_FILES;", ""]
    lines.append("export const MODEL_META = %s as const;" % json.dumps(meta, indent=2))
    lines.append("")
    with open(TS_OUT, "w") as f:
        f.write("\n".join(lines))
    print("KLAAR", len(names), "modellen")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.context.scene.frame_set(1)
    if "brug" in args:
        for root_name, name in BRUG.items():
            export_static(bpy.data.objects[root_name], name, BRUG_DRAAI, BRUG_GROND)
        export_werk(bpy.data.objects["B3 • Draagbalken"], "brug_werk", BRUG_DRAAI)
    if "brug_werk" in args:
        export_werk(bpy.data.objects["B3 • Draagbalken"], "brug_werk", BRUG_DRAAI)
        return
    if "lindenhuisje_werk" in args:
        export_werk(bpy.data.objects["3 Skelet"], "lindenhuisje_werk", HUIS_DRAAI)
    write_ts()


if __name__ == "__main__":
    main()
