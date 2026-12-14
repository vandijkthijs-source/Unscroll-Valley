"""Render pictogrammen voor het bouwmenu uit de geëxporteerde GLB-bestanden.

Gebruik (vanuit de map app/, na export_assets.py):
    blender -b --factory-startup --python tools/render_icons.py

Zelfde kijkrichting en zon als in de app. Rendert ook drie terreintegels
(gras, water, zandpad) met de kleuren uit de V2-materialen.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS = os.path.join(APP, "assets", "models")
OUT = os.path.join(APP, "assets", "icons")
SIZE = 160
sys.path.insert(0, os.path.join(APP, "tools"))
from huizen import HUIZEN

ITEMS = [
    "huis_trapgevel", "bakkerij", "molen", "brug", "zomereik", "els", "linde",
    "jonge_eik", "jonge_linde", "struweel_els", "struweel_linde", "zwerfkeien",
    "veldbloemen", "graanakker", "kampvuur", "lindenhuisje", "voedsel", "steenstapel", *HUIZEN,
]

# kijkrichting van de app-camera, in Blender-assen (three (x, y, z) -> (x, -z, y))
VIEW = Vector((6.93, 0.0, 4.32)).normalized()
SUN = Vector((-1.9, -6.6, 8.0)).normalized()


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def color(hex_color):
    n = int(hex_color[1:], 16)
    return tuple(srgb_to_linear(((n >> s) & 255) / 255) for s in (16, 8, 0)) + (1.0,)


def material(name, hex_color):
    m = bpy.data.materials.new(name)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color(hex_color)
    bsdf.inputs["Roughness"].default_value = 0.8
    return m


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = SIZE
    scene.render.resolution_y = SIZE
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("lucht")
    world.color = (0.75, 0.78, 0.72)
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.72, 0.76, 0.70, 1)
        bg.inputs["Strength"].default_value = 0.9

    sun_data = bpy.data.lights.new("zon", "SUN")
    sun_data.energy = 3.2
    sun_data.angle = math.radians(8)
    sun = bpy.data.objects.new("zon", sun_data)
    sun.rotation_euler = SUN.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new("camera")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("camera", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def clear_meshes():
    for o in list(bpy.data.objects):
        if o.type not in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)


def frame(cam, objs):
    pts = []
    for o in objs:
        if o.type == "MESH":
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    center = sum(pts, Vector()) / len(pts)
    cam.location = center + VIEW * 20
    cam.rotation_euler = (-VIEW).to_track_quat("-Z", "Y").to_euler()
    # breedte en hoogte van het beeld bepalen in camera-assen
    inv = cam.matrix_world.inverted()
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    local = [inv @ p for p in pts]
    w = max(p.x for p in local) - min(p.x for p in local)
    h = max(p.y for p in local) - min(p.y for p in local)
    cx = (max(p.x for p in local) + min(p.x for p in local)) / 2
    cy = (max(p.y for p in local) + min(p.y for p in local)) / 2
    cam.location = cam.matrix_world @ Vector((cx, cy, 0))
    cam.data.ortho_scale = max(w, h) * 1.12


def render(scene, name):
    scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("ICOON", name)


def hex_prism(name, top_hex, side_hex, z_top=0.0, depth=0.18, radius=0.5773):
    verts = []
    for z in (z_top, z_top - depth):
        for i in range(6):
            a = math.radians(60 * i)
            verts.append((radius * math.cos(a), radius * math.sin(a), z))
    faces = [list(range(5, -1, -1)), list(range(6, 12))]
    for i in range(6):
        j = (i + 1) % 6
        faces.append([i, j, j + 6, i + 6])
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(material(name + "_top", top_hex))
    me.materials.append(material(name + "_side", side_hex))
    for p in me.polygons:
        p.material_index = 0 if p.index == 0 else 1
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def strip(name, hex_color, length, width, z):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, z))
    ob = bpy.context.object
    ob.name = name
    ob.scale = (length, width, 1)
    ob.data.materials.append(material(name, hex_color))
    return ob


def main():
    os.makedirs(OUT, exist_ok=True)
    scene, cam = setup_scene()
    if sys.argv[-1] in HUIZEN or sys.argv[-1] in ("voedsel", "graanakker", "molen", "steenstapel"):
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 12
        scene.cycles.use_denoising = False

    # "-- naam ...": alleen die items, zonder terreintegels
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for name in args or ITEMS:
        clear_meshes()
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, ("graan_rijp" if name == "graanakker" else name) + ".glb"))
        objs = list(bpy.context.selected_objects)
        if name == "graanakker":
            for obj in objs:
                if obj.name.startswith("Hek_4_"):
                    obj.hide_render = True
        if name == "molen":
            bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, "molen_wieken.glb"))
            objs += list(bpy.context.selected_objects)
        frame(cam, objs)
        render(scene, name)

    if args:
        return

    # terreintegels
    clear_meshes()
    g = hex_prism("gras", "#93bd61", "#a97650")
    frame(cam, [g])
    render(scene, "gras")

    clear_meshes()
    w = hex_prism("water", "#42b3be", "#376f81")
    frame(cam, [w])
    render(scene, "water")

    clear_meshes()
    p = hex_prism("pad", "#8bb85d", "#a97650")
    rim = strip("rand", "#e3bb7b", 1.0, 0.26, 0.002)
    s = strip("zand", "#f2cd91", 1.0, 0.2, 0.004)
    rim.rotation_euler.z = s.rotation_euler.z = math.radians(30)
    frame(cam, [p])
    render(scene, "pad")


main()
