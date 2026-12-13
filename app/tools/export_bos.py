"""Vanuit app:
    blender -b ../art/Stadje_Boswerk_v03.blend --python tools/export_bos.py
    blender -b ../art/Stadje_Boomgroei_v02.blend --python tools/export_bos.py

De vijf staande bomen blijven de oorspronkelijke appmodellen.
"""
import os
import sys
import bpy

sys.path.insert(0, os.path.dirname(__file__))
from export_bouw import OUT_DIR, select_only, write_ts


def export(name, objects, animated=False):
    for obj in objects:
        obj.hide_render = False
    select_only(objects)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_DIR, name + '.glb'), export_format='GLB', use_selection=True,
        export_yup=True, export_animations=animated, export_animation_mode='SCENE',
        export_frame_range=True, export_frame_step=3, export_force_sampling=True,
        export_optimize_animation_size=True, export_cameras=False, export_lights=False)


scene = bpy.context.scene
if scene.name == 'Stadje • Van aanplant tot boom':
    scene.frame_set(1)
    crew = bpy.data.objects['Aanplant']
    export('aanplant', [crew, *crew.children_recursive], True)
    for species in ['zomereik', 'els', 'linde', 'jonge_eik', 'jonge_linde']:
        root = bpy.data.objects['Groei • ' + species]
        root.location = (0, 0, 0)
        tree = bpy.data.objects['Plant ' + species]
        export('groei_' + species, [root, tree, *tree.children_recursive], True)
else:
    assert scene.name == 'Stadje • Houtkap'
    scene.frame_set(1)
    for species in ['zomereik', 'els', 'linde', 'jonge_eik', 'jonge_linde']:
        root = bpy.data.objects['Kap • ' + species]
        root.location = (0, 0, 0)
        pivot = bpy.data.objects['Val • ' + species]
        stump = bpy.data.objects['Stronk • ' + species]
        export('stronk_' + species, [root, stump])
        export('kap_' + species, [root, pivot, *pivot.children], True)
        if species in ('zomereik', 'jonge_eik'):
            crew = bpy.data.objects['Boswerk' if species == 'zomereik' else 'Ploeg • jonge_eik']
            export('boswerk' if species == 'zomereik' else 'boswerk_jong', [root, crew, *crew.children_recursive], True)

    mist = bpy.data.objects['Nevelland']
    mist.location = (0, 0, 0)
    export('nevelland', [mist] + [o for o in mist.children if o.name.startswith('Nevelbank')], True)
write_ts()
