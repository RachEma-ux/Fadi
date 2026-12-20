"""Recette réelle : blender -b --factory-startup -t 2 --python-exit-code 1 --python recette-blender.py."""
import importlib.util
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
import tempfile
from threading import Thread

import bpy

dossier = Path(__file__).resolve().parent
s = importlib.util.spec_from_file_location("fadi_blender_recette", dossier / "__init__.py",
                                           submodule_search_locations=[str(dossier)])
p = importlib.util.module_from_spec(s)
sys.modules[s.name] = p
s.loader.exec_module(p)
p.register()
try:
    scene_personnelle = bpy.context.scene
    objets_personnels = sorted(o.name for o in scene_personnelle.objects)
    with tempfile.TemporaryDirectory(prefix="fadi-blender-recette-") as d:
        f = Path(d) / "temoin.glb"
        bpy.ops.export_scene.gltf(filepath=str(f), export_format="GLB", export_cameras=False, export_lights=False)
        v = f.read_bytes()
        assert p.glb_valide(v)
        origine = "https://preprod.fadimmo.com"
        p._pont = p.Pont(origine)
        p._serveur = p.serveur(p._pont, 0)
        p._fil = Thread(target=p._serveur.serve_forever, daemon=True)
        p._fil.start()

        def requete(methode, chemin, corps=None, mime="application/json", token=None):
            h = {"Origin": origine, "Content-Type": mime}
            if token:
                h["Authorization"] = "Bearer " + token
            c = HTTPConnection("127.0.0.1", p._serveur.server_port, timeout=4)
            try:
                c.request(methode, chemin, corps, h)
                r = c.getresponse()
                assert r.getheader("Access-Control-Allow-Origin") == origine
                return r.status, r.read()
            finally:
                c.close()

        assert requete("POST", "/rendre", b"{}")[0] == 403
        a = requete("POST", "/appairer", json.dumps({"code": p._pont.code}))
        assert a[0] == 200
        token = json.loads(a[1])["token"]

        def commander(chemin, corps=b"{}", mime="application/json"):
            r = requete("POST", "/" + chemin, corps, mime, token)
            assert r[0] == 202
            assert json.loads(r[1])["revisionCommande"] >= 1
            assert p._reveil() == 0.5  # exactement le rappel bpy du compagnon.
            code, etat = requete("GET", "/etat", token=token)
            assert code == 200 and json.loads(etat)["etat"] == "pret", etat

        commander("deposer", v, "model/gltf-binary")
        assert p._scene and p._scene != scene_personnelle
        assert sum(o.type == "MESH" for o in p._scene.objects) == 1
        commander("camera", json.dumps({"oeil": [6, -7, 5], "visee": [0, 0, 0], "champ": 35, "projection": "parallele"}))
        assert p._scene.camera.data.type == "ORTHO"
        p._scene.render.engine = "BLENDER_WORKBENCH"
        p._scene.render.resolution_x = 96
        p._scene.render.resolution_y = 96
        commander("rendre")
        code, image = requete("GET", "/image", token=token)
        assert code == 200 and image.startswith(b"\x89PNG\r\n\x1a\n")
        commander("rapporter")
        code, modele = requete("GET", "/modele", token=token)
        assert code == 200 and p.glb_valide(modele)
        assert bpy.context.scene == scene_personnelle
        assert sorted(o.name for o in scene_personnelle.objects) == objets_personnels
        commander("deposer", v, "model/gltf-binary")
        assert sorted(o.name for o in scene_personnelle.objects) == objets_personnels
    print("Compagnon Planche : HTTP/appairage/import/caméra/rendu GLB/PNG et scène personnelle préservée.")
finally:
    p.unregister()
