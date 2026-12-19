"""Génère un témoin synthétique CC0 Blender : trois instances, dont une non rigide."""
import bpy
from math import radians
import sys

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
bpy.ops.mesh.primitive_cube_add(size=2)
a = bpy.context.object
a.name = "Rigide A"
a.location.x = -3
bleu = bpy.data.materials.new("Teinte bleue")
bleu.diffuse_color = (0.08, 0.32, 0.74, 1.0)
a.data.materials.append(bleu)
b = a.copy()
b.name = "Rigide B"
b.location.x = 3
b.rotation_euler.z = radians(30)
bpy.context.collection.objects.link(b)
c = a.copy()
c.name = "Non rigide"
c.location.x, c.location.z = 0, 3
c.scale = (2, 1, 0.5)
bpy.context.collection.objects.link(c)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1
destination = sys.argv[sys.argv.index("--") + 1]
bpy.ops.export_scene.fbx(filepath=destination, object_types={"MESH"},
                         apply_unit_scale=True, axis_forward="-Z", axis_up="Y",
                         bake_anim=False, use_mesh_modifiers=False, path_mode="STRIP")
