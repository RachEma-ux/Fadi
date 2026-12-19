from http.client import HTTPConnection
from threading import Thread
import json
import unittest
from transport import Pont, serveur


class TransportTest(unittest.TestCase):
    def setUp(self):
        self.pont = Pont("https://preprod.fadimmo.com")
        self.serveur = serveur(self.pont, 0)
        self.fil = Thread(target=self.serveur.serve_forever, daemon=True)
        self.fil.start()

    def tearDown(self):
        self.serveur.shutdown()
        self.serveur.server_close()
        self.fil.join(timeout=2)

    def requete(self, methode, chemin, corps=None, token=None, origine="https://preprod.fadimmo.com"):
        entetes = {"Origin": origine, "Content-Type": "application/json"}
        if token:
            entetes["Authorization"] = "Bearer " + token
        c = HTTPConnection("127.0.0.1", self.serveur.server_port, timeout=3)
        try:
            c.request(methode, chemin, json.dumps(corps) if corps is not None else None, entetes)
            r = c.getresponse()
            return r.status, r.read(), r.getheader("Access-Control-Allow-Origin")
        finally:
            c.close()

    def test_appairage_unique_et_commande_explicite(self):
        code = self.pont.code
        self.assertEqual(self.requete("GET", "/etat")[0], 403)
        statut, corps, cors = self.requete("POST", "/appairer", {"code": code})
        self.assertEqual((statut, cors), (200, self.pont.origine))
        token = json.loads(corps)["token"]
        self.assertEqual(self.requete("POST", "/appairer", {"code": code})[0], 403)
        self.assertIsNone(self.pont.retirer())
        self.assertEqual(self.requete("POST", "/rendre", {}, token)[0], 202)
        self.assertEqual(self.requete("POST", "/rapporter", {}, token)[0], 409)
        self.assertEqual(self.pont.retirer(), ("rendre", {}))
        self.pont.achever("CYCLES", 3)
        self.assertEqual(json.loads(self.requete("GET", "/etat", token=token)[1])["objets"], 3)

    def test_refus_origine_et_expiration(self):
        code = self.pont.code
        statut, _, cors = self.requete("POST", "/appairer", {"code": code}, origine="https://unrelated.example")
        self.assertEqual((statut, cors), (403, None))
        self.pont.expire_code = 0
        self.assertEqual(self.requete("POST", "/appairer", {"code": code})[0], 403)
        self.assertIsNone(self.pont.retirer())


if __name__ == "__main__":
    unittest.main()
