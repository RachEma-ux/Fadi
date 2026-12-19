"""Transport local du compagnon Planche. Aucune dépendance à bpy."""
from collections import deque
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import secrets
import threading
import time
from urllib.parse import urlsplit

HOTE = "127.0.0.1"
PORT = 41726
LIMITE_GLB = 32 * 1024 * 1024
LIMITE_PNG = 8 * 1024 * 1024
LIMITE_JSON = 8192
DELAI_CODE = 120
DELAI_SESSION = 30 * 60
COMMANDES = {"deposer": "model/gltf-binary", "camera": "application/json",
             "rendre": "application/json", "rapporter": "application/json"}


def origine_valide(origine):
    if not isinstance(origine, str):
        return False
    try:
        u = urlsplit(origine)
        port = u.port
    except ValueError:
        return False
    if u.username is not None or u.password is not None or not u.hostname:
        return False
    if origine != f"{u.scheme}://{u.netloc}" or port == 0:
        return False
    return u.scheme == "https" or (u.scheme == "http" and u.hostname in {"127.0.0.1", "localhost"})


def glb_valide(blob):
    if not (20 <= len(blob) <= LIMITE_GLB and blob[:4] == b"glTF"
            and int.from_bytes(blob[4:8], "little") == 2
            and int.from_bytes(blob[8:12], "little") == len(blob)):
        return False
    longueur_json = int.from_bytes(blob[12:16], "little")
    fin_json = 20 + longueur_json
    if not (0 < longueur_json <= 4 * 1024 * 1024 and longueur_json % 4 == 0
            and fin_json <= len(blob) and blob[16:20] == b"JSON"):
        return False
    if fin_json != len(blob):
        if (fin_json + 8 > len(blob) or blob[fin_json + 4:fin_json + 8] != b"BIN\0"
                or int.from_bytes(blob[fin_json:fin_json + 4], "little") != len(blob) - fin_json - 8):
            return False
    try:
        g = json.loads(blob[20:fin_json])
    except (ValueError, UnicodeError, RecursionError):
        return False
    if not isinstance(g, dict) or not isinstance(g.get("asset"), dict) or g["asset"].get("version") != "2.0":
        return False
    pile = [g]
    while pile:
        n = pile.pop()
        if isinstance(n, list):
            pile.extend(n)
        elif isinstance(n, dict):
            # Un GLB de ce pont contient toutes ses ressources. Pas de lien de fichier/réseau.
            if any(c.casefold() in {"uri", "url"} for c in n):
                return False
            pile.extend(n.values())
    return True


class Pont:
    def __init__(self, origine, horloge=time.monotonic):
        if not origine_valide(origine):
            raise ValueError("Origine Fadi invalide")
        self.origine = origine
        self.horloge = horloge
        self.verrou = threading.Lock()
        self.code = secrets.token_hex(4).upper()
        self.expire_code = horloge() + DELAI_CODE
        self.token = None
        self.expire_session = 0
        self.echecs = 0
        self.file = deque()
        self.etat = {"etat": "pret", "moteur": None, "objets": 0,
                     "revisionImage": 0, "revisionModele": 0, "revisionCommande": 0, "erreur": None}
        self.image = None
        self.modele = None

    def appairer(self, valeur):
        with self.verrou:
            if self.code is None or self.horloge() >= self.expire_code or self.echecs >= 5:
                return None
            if not isinstance(valeur, str) or not valeur.isascii() or len(valeur) != 8 or not secrets.compare_digest(valeur, self.code):
                self.echecs += 1
                return None
            self.code = None
            self.token = secrets.token_urlsafe(32)
            self.expire_session = self.horloge() + DELAI_SESSION
            return self.token

    def autorise(self, entete):
        with self.verrou:
            return (self.token is not None and self.horloge() < self.expire_session
                    and isinstance(entete, str) and entete.isascii()
                    and secrets.compare_digest(entete, "Bearer " + self.token))

    def proposer(self, nom, contenu):
        with self.verrou:
            if self.file or self.etat["etat"] in {"attente", "calcul"}:
                return None
            self.file.append((nom, contenu))
            n = self.etat["revisionCommande"] + 1
            self.etat.update(etat="attente", erreur=None, revisionCommande=n)
            return n

    def retirer(self):
        with self.verrou:
            if not self.file:
                return None
            self.etat["etat"] = "calcul"
            return self.file.popleft()

    def achever(self, moteur, objets, image=None, modele=None, erreur=None):
        with self.verrou:
            if image is not None and len(image) <= LIMITE_PNG and image.startswith(b"\x89PNG\r\n\x1a\n"):
                self.image = image
                self.etat["revisionImage"] += 1
            if modele is not None and len(modele) <= LIMITE_GLB and glb_valide(modele):
                self.modele = modele
                self.etat["revisionModele"] += 1
            self.etat.update(etat="pret" if erreur is None else "erreur",
                             moteur=moteur, objets=objets, erreur=erreur)


def serveur(pont, port=PORT):
    class Requete(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(2)

        def log_message(self, *_):
            pass

        def origine(self):
            return (self.headers.get_all("Origin") == [pont.origine]
                    and self.headers.get_all("Host") == [f"{HOTE}:{self.server.server_port}"])

        def retour(self, code, donnees=b"", mime="application/json"):
            self.send_response(code)
            self.send_header("Content-Length", str(len(donnees)))
            self.send_header("Content-Type", mime)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            if self.origine():
                self.send_header("Access-Control-Allow-Origin", pont.origine)
                self.send_header("Vary", "Origin")
            self.end_headers()
            if donnees:
                self.wfile.write(donnees)

        def repondre(self, code, valeur):
            self.retour(code, json.dumps(valeur, separators=(",", ":")).encode())

        def do_OPTIONS(self):
            if not self.origine() or self.path not in ("/appairer", "/etat", "/image", "/modele", *[f"/{k}" for k in COMMANDES]):
                return self.retour(403)
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", pont.origine)
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Vary", "Origin")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if not self.origine() or not pont.autorise(self.headers.get("Authorization")):
                return self.retour(403)
            with pont.verrou:
                etat, image, modele = dict(pont.etat), pont.image, pont.modele
            if self.path == "/etat":
                return self.repondre(200, etat)
            if self.path == "/image" and image is not None:
                return self.retour(200, image, "image/png")
            if self.path == "/modele" and modele is not None:
                return self.retour(200, modele, "model/gltf-binary")
            return self.retour(404)

        def do_POST(self):
            nom = self.path.removeprefix("/")
            if not self.origine() or (nom != "appairer" and not pont.autorise(self.headers.get("Authorization"))):
                return self.retour(403)
            mime = "application/json" if nom == "appairer" else COMMANDES.get(nom)
            if not mime:
                return self.retour(404)
            try:
                if self.headers.get_all("Content-Type") != [mime] or self.headers.get("Transfer-Encoding"):
                    return self.retour(415)
                longueur = self.headers.get_all("Content-Length", [])
                if len(longueur) != 1:
                    return self.retour(411)
                taille = int(longueur[0])
                if not 0 < taille <= (LIMITE_GLB if nom == "deposer" else LIMITE_JSON):
                    return self.retour(413)
                contenu = self.rfile.read(taille)
                if len(contenu) != taille:
                    return self.retour(400)
                if nom == "deposer":
                    if not glb_valide(contenu):
                        return self.retour(400)
                else:
                    contenu = json.loads(contenu)
                    if not isinstance(contenu, dict):
                        return self.retour(400)
            except (ValueError, UnicodeError, TimeoutError, RecursionError):
                return self.retour(400)
            if nom == "appairer":
                token = pont.appairer(contenu.get("code")) if set(contenu) == {"code"} else None
                return self.repondre(200, {"token": token}) if token else self.retour(403)
            revision = pont.proposer(nom, contenu)
            return self.repondre(202, {"revisionCommande": revision}) if revision is not None else self.retour(409)
    return HTTPServer((HOTE, port), Requete)
