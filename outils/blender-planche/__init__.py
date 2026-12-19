"""Compagnon Blender de la Planche Fadi (Blender 4.2 LTS et suivants)."""
bl_info = {
    "name": "Fadi – Compagnon Planche",
    "description": "Aperçu et rendu sur une scène indépendante, sur demande",
    "blender": (4, 2, 0),
    "version": (1, 0, 0),
    "category": "3D View",
}

import math
from pathlib import Path
import tempfile
from threading import Thread

import bpy
from mathutils import Vector
from .transport import Pont, serveur, LIMITE_GLB, LIMITE_PNG, glb_valide

_pont = None
_serveur = None
_fil = None
_scene = None


def _scene_propre():
    scene = bpy.data.scenes.new("Fadi – Planche (aperçu)")
    monde = bpy.data.worlds.new("Fadi – lumière ambiante")
    scene.world = monde
    monde.use_nodes = True
    fond = monde.node_tree.nodes.get("Background")
    if fond is not None:
        fond.inputs[0].default_value = (0.16, 0.16, 0.16, 1)
        fond.inputs[1].default_value = 0.7
    lumiere = bpy.data.lights.new("Fadi – soleil", "SUN")
    lumiere.energy = 2.1
    objet = bpy.data.objects.new(lumiere.name, lumiere)
    scene.collection.objects.link(objet)
    objet.rotation_euler = (0.5, -0.5, -0.3)
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return scene


def _enlever_scene(scene):
    if scene is None or bpy.data.scenes.get(scene.name) != scene:
        return
    objs = list(scene.objects)
    monde = scene.world
    collections = list(scene.collection.children_recursive)
    bpy.data.scenes.remove(scene)
    for collection in reversed(collections):
        if collection.users == 0:
            bpy.data.collections.remove(collection)
    for obj in objs:
        if obj.users != 0:
            continue
        data, genre = obj.data, obj.type
        bpy.data.objects.remove(obj)
        if data is not None and data.users == 0:
            banque = {"MESH": bpy.data.meshes, "CAMERA": bpy.data.cameras, "LIGHT": bpy.data.lights}.get(genre)
            if banque is not None:
                banque.remove(data)
    if monde is not None and monde.users == 0:
        bpy.data.worlds.remove(monde)


def _camera(scene, oeil, visee, champ=35, projection="perspective"):
    d = visee - oeil
    if d.length < 1e-6:
        raise ValueError("camera-invalide")
    if scene.camera is None:
        data = bpy.data.cameras.new("Fadi – caméra")
        scene.camera = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(scene.camera)
    scene.camera.location = oeil
    scene.camera.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    data = scene.camera.data
    data.clip_end = max(1_000, d.length * 12)
    data.sensor_fit = "VERTICAL"
    data.type = "ORTHO" if projection == "parallele" else "PERSP"
    data.angle_y = math.radians(champ)
    data.ortho_scale = d.length * 2 * math.tan(math.radians(champ) / 2)


def _camera_auto(scene):
    pts = [o.matrix_world @ Vector(p) for o in scene.objects if o.type == "MESH" for p in o.bound_box]
    if not pts:
        raise ValueError("modele-vide")
    lo = Vector([min(p[k] for p in pts) for k in range(3)])
    hi = Vector([max(p[k] for p in pts) for k in range(3)])
    c = (lo + hi) * 0.5
    e = max((hi - lo).length, 1.0)
    _camera(scene, c + Vector((1.3, -1.8, 1.2)) * e, c)


def _vec(l):
    if not isinstance(l, list) or len(l) != 3 or not all(type(n) in {int, float} and abs(n) <= 1e9 and math.isfinite(n) for n in l):
        raise ValueError("camera-invalide")
    # Même conversion que l’aller-retour glTF : le repère natif Planche est Z haut,
    # glTF Y haut, puis l’importateur Blender repasse en Z haut.
    return Vector(l)


def _fichier_borne(p, taille):
    if not p.is_file() or p.stat().st_size > taille:
        raise ValueError("fichier-hors-limite")
    return p.read_bytes()


def _executer(nom, donnees):
    # L’exportateur et le rendu peuvent changer la scène courante, même en contexte substitué.
    # Ne jamais laisser la fenêtre personnelle dirigée vers notre scène temporaire.
    fenetre = bpy.context.window
    nom_avant = fenetre.scene.name if fenetre is not None and fenetre.scene is not None else None
    try:
        return _executer_scene(nom, donnees)
    finally:
        avant = bpy.data.scenes.get(nom_avant) if nom_avant else None
        if fenetre is not None and avant is not None and fenetre.scene != avant:
            fenetre.scene = avant


def _executer_scene(nom, donnees):
    global _scene
    scene = _scene
    with tempfile.TemporaryDirectory(prefix="fadi-blender-") as d:
        dossier = Path(d)
        if nom == "deposer":
            source = dossier / "planche.glb"
            source.write_bytes(donnees)
            candidate = _scene_propre()
            try:
                with bpy.context.temp_override(scene=candidate, view_layer=candidate.view_layers[0]):
                    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(source)):
                        raise ValueError("import-refuse")
                    candidate.view_layers[0].update()
                    _camera_auto(candidate)
            except Exception:
                _enlever_scene(candidate)
                raise
            ancien, _scene = _scene, candidate
            _enlever_scene(ancien)
            return None, None
        if scene is None or bpy.data.scenes.get(scene.name) != scene:
            raise ValueError("planche-absente")
        if nom == "camera":
            champ, projection = donnees.get("champ"), donnees.get("projection")
            if (set(donnees) != {"oeil", "visee", "champ", "projection"}
                    or type(champ) not in {int, float} or not 1 <= champ < 170
                    or not isinstance(projection, str) or projection not in {"perspective", "parallele"}):
                raise ValueError("camera-invalide")
            _camera(scene, _vec(donnees["oeil"]), _vec(donnees["visee"]), champ, projection)
            return None, None
        if donnees:
            raise ValueError("parametres-inattendus")
        if nom == "rendre":
            image = dossier / "apercu.png"
            scene.render.filepath = str(image)
            if "FINISHED" not in bpy.ops.render.render(write_still=True, scene=scene.name):
                raise ValueError("rendu-refuse")
            return _fichier_borne(image, LIMITE_PNG), None
        if nom == "rapporter":
            destination = dossier / "modele.glb"
            with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
                r = bpy.ops.export_scene.gltf(filepath=str(destination), export_format="GLB",
                    use_active_scene=True, export_cameras=False, export_lights=False, export_animations=False)
            if "FINISHED" not in r:
                raise ValueError("export-refuse")
            v = _fichier_borne(destination, LIMITE_GLB)
            if not glb_valide(v):
                raise ValueError("export-refuse")
            return None, v
        raise ValueError("commande-inconnue")


def _reveil():
    if _pont is None:
        return None
    commande = _pont.retirer()
    if commande:
        a = m = e = None
        try:
            a, m = _executer(*commande)
        except ValueError as exc:
            codes = {"rendu-refuse", "export-refuse", "import-refuse", "modele-vide", "camera-invalide",
                     "parametres-inattendus", "fichier-hors-limite", "planche-absente"}
            e = str(exc) if str(exc) in codes else "operation-refusee"
        except Exception:
            e = "operation-refusee"
        sc = _scene if _scene is not None and bpy.data.scenes.get(_scene.name) == _scene else None
        _pont.achever(sc.render.engine if sc else None,
                      sum(o.type == "MESH" for o in sc.objects) if sc else 0, a, m, e)
    # Pas de flux continu : au plus deux présentations de résultat par seconde.
    return 0.5


class FADI_OT_demarrer(bpy.types.Operator):
    bl_idname = "fadi.demarrer_pont"
    bl_label = "Démarrer l’appairage"

    def execute(self, context):
        global _pont, _serveur, _fil
        _arreter()
        try:
            p = Pont(context.window_manager.fadi_origine.strip())
            s = serveur(p)
        except (ValueError, OSError):
            self.report({"ERROR"}, "Origine incorrecte ou port local indisponible")
            return {"CANCELLED"}
        _pont, _serveur = p, s
        _fil = Thread(target=s.serve_forever, daemon=True)
        _fil.start()
        bpy.app.timers.register(_reveil, first_interval=0.5)
        return {"FINISHED"}


class FADI_OT_arreter(bpy.types.Operator):
    bl_idname = "fadi.arreter_pont"
    bl_label = "Couper la connexion"

    def execute(self, _context):
        _arreter()
        return {"FINISHED"}


class FADI_PT_pont(bpy.types.Panel):
    bl_label = "Fadi – Planche"
    bl_idname = "FADI_PT_pont_planche"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Fadi"

    def draw(self, context):
        l = self.layout
        l.prop(context.window_manager, "fadi_origine")
        l.operator("fadi.demarrer_pont")
        p = _pont
        if p is not None:
            l.operator("fadi.arreter_pont")
            if p.code is not None and p.horloge() < p.expire_code:
                l.label(text="Code Planche : " + p.code)
            elif p.token is not None and p.horloge() < p.expire_session:
                l.label(text="Planche appairée")
            else:
                l.label(text="Appairage expiré")


def _arreter():
    global _pont, _serveur, _fil
    p, s, t = _pont, _serveur, _fil
    _pont = _serveur = _fil = None
    if bpy.app.timers.is_registered(_reveil):
        bpy.app.timers.unregister(_reveil)
    if p is not None:
        with p.verrou:
            p.token = None
            p.code = None
            p.file.clear()
    if s is not None:
        s.shutdown()
        s.server_close()
    if t is not None:
        t.join(timeout=3)


CLASSES = (FADI_OT_demarrer, FADI_OT_arreter, FADI_PT_pont)


def register():
    for classe in CLASSES:
        bpy.utils.register_class(classe)
    bpy.types.WindowManager.fadi_origine = bpy.props.StringProperty(name="Origine Fadi",
        description="Origine exacte affichée dans le panneau Planche, sans barre finale")


def unregister():
    global _scene
    _arreter()
    _enlever_scene(_scene)
    _scene = None
    del bpy.types.WindowManager.fadi_origine
    for classe in reversed(CLASSES):
        bpy.utils.unregister_class(classe)
