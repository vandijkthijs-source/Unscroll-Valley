"""Huizen uit de rij. Het anker staat op maaiveld, de voorgevel kijkt naar -Y."""
import os

import bpy
from mathutils import Matrix

BRON = "Stadje_Huizen_rij_v08_Woonhuizen.blend"
HUIZEN = {"sprokkelhut": "Sprokkelhut"}


def huis_spec(scene, naam):
    pad = os.path.join(os.path.dirname(__file__), "..", "..", "art", BRON)
    with bpy.data.libraries.load(pad) as (src, dst):
        if naam not in src.collections:
            raise ValueError(f"{naam} ontbreekt in {pad}")
        dst.collections = [naam]
    collectie = dst.collections[0]
    scene.collection.children.link(collectie)
    scene.frame_set(1)
    objects = list(collectie.all_objects)
    anker = next(o for o in objects if o.name == naam)
    scharnier = next(o for o in objects if o.name.endswith("Deurscharnier"))
    meshes = [o for o in objects if o.type == "MESH"]
    deur = set(scharnier.children_recursive)
    if not any(o in deur for o in meshes):
        raise ValueError(f"{naam} heeft geen deur aan het scharnier")
    return ([o.name for o in meshes], anker.matrix_world.translation.xy, 75, None, scharnier)


def bundel(scene, copies, sources, transform, scharnier):
    """Bak modifiers en bundel per materiaal. Houd het deurblad apart."""
    layer = scene.view_layers[0]
    layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    deur = set(scharnier.children_recursive) if scharnier else set()
    pivot = (transform @ scharnier.matrix_world).translation if scharnier else None
    parts = []
    for moving in ((False, True) if scharnier else (False,)):
        group = [c for c, s in zip(copies, sources) if (s in deur) == moving]
        for o in layer.objects:
            o.select_set(False)
        for obj in group:
            obj.data = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
            obj.modifiers.clear()
            obj.select_set(True)
        root = group[0]
        layer.objects.active = root
        if len(group) > 1:
            bpy.ops.object.join()
        origin = Matrix.Translation(pivot) if moving else Matrix.Identity(4)
        root.data.transform(origin.inverted() @ root.matrix_world)
        root.matrix_world = origin
        root.name = "Deurscharnier" if moving else "Gebouw"
        parts.append(root)
    return parts
