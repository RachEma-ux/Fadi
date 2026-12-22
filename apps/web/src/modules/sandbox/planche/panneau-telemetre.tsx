/**
 * Panneau « Télémètre laser » et pastille « Télémètre connecté » (cas 4, lot C1, étape 3 : D1-F19-028 ; maquettes
 * `c1-etape-3a-telemetre-appairage.png`, `c1-etape-3b-telemetre-mesure.png`, puis toute marque :
 * `c1-etape-3c-telemetre-apprentissage.png` et `c1-etape-3d-telemetre-reconnu.png`, validées le 28.11.2026).
 *
 * Appareil sans profil en base : parcours en quatre étapes (1 Canal, 2 Premier tir, 3 Confirmation, 4 Profil). Au premier
 * tir, la personne tape la valeur affichée par l'appareil ; les lectures possibles de la trame sont essayées, celles qui
 * redonnent la valeur sont gardées ; le second tir départage et confirme, puis le profil appris est rangé en base. Le
 * format peut aussi être saisi depuis la notice ; il est vérifié sur un tir avant d'être rangé.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import {
  ECART_LECTURE,
  UNITES_TRAME,
  chercherLectures,
  choisirLecture,
  decoderTir,
  departager,
  type FormatTrame,
  type LectureTrame,
  type ProfilTelemetre,
  type UniteTrame,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_TELEMETRE } from "./commandes-objets";
import type { CanalTelemetre } from "./telemetre-bluetooth";

export interface TrameTelemetre {
  readonly canal: CanalTelemetre;
  readonly octets: Uint8Array;
  /** Numéro d'ordre de la trame depuis la connexion. */
  readonly numero: number;
}

export interface EtatTelemetre {
  readonly connecte: boolean;
  /** Nom de l'appareil connecté. */
  readonly appareil: string | null;
  /** Dernier tir reçu, déjà mis en forme (« 3,482 m »), sinon `null` (« non évalué »). */
  readonly dernierTir: string | null;
  /** Profil qui reconnaît l'appareil ; `null` : appareil sans profil (apprentissage). */
  readonly profil: ProfilTelemetre | null;
  /** Caractéristiques écoutées. */
  readonly canaux: readonly CanalTelemetre[];
  /** Dernière trame reçue hors profil (apprentissage, vérification d'un format saisi). */
  readonly trame: TrameTelemetre | null;
}

export const ETAT_TELEMETRE_INITIAL: EtatTelemetre = { connecte: false, appareil: null, dernierTir: null, profil: null, canaux: [], trame: null };

type Famille = "texte" | "float32" | "uint32" | "uint16";
const FAMILLES: readonly Famille[] = ["texte", "float32", "uint32", "uint16"];
const famille = (f: FormatTrame): Famille => (f === "texte" ? "texte" : (f.slice(0, -3) as Famille));
const virgule = (n: number) => n.toFixed(3).replace(".", ",");

/** Libellé d'une lecture : « entier 32 bits, octet 2, en mm ». */
export function libelleLecture(l: LectureTrame): string {
  const parties = [t(`planche.telemetre.format.${famille(l.format)}`)];
  if (l.format.endsWith("-be")) parties.push(t("planche.telemetre.boutisme.be"));
  if (l.format !== "texte" || l.decalage > 0) parties.push(t("planche.telemetre.octet", { n: String(l.decalage) }));
  if (l.format !== "texte") parties.push(t("planche.telemetre.en", { unite: l.unite }));
  return parties.join(", ");
}

/** Valeur d'une lecture sur une trame : « 3,482 m », « illisible » ou « non plausible ». */
function valeurLecture(l: LectureTrame, octets: Uint8Array): string {
  const r = decoderTir(l as ProfilTelemetre, octets);
  if (!r.ok) return t(r.motif === "valeur-invalide" ? "planche.telemetre.non-plausible" : "planche.telemetre.illisible");
  // Une valeur nulle au millimètre n'est pas une distance relevée.
  return r.metres < 0.0005 ? t("planche.telemetre.non-plausible") : `${virgule(r.metres)} m`;
}

/** Lignes du tableau « Lecture de la trame reçue » : par famille, la lecture retenue, sinon la lecture à l'octet 0. */
function lignesTrame(retenues: readonly LectureTrame[]): { lecture: LectureTrame; retenue: boolean }[] {
  return FAMILLES.map((f) => {
    const l = choisirLecture(retenues.filter((x) => famille(x.format) === f));
    if (l) return { lecture: l, retenue: true };
    const format = (f === "texte" ? "texte" : `${f}-le`) as FormatTrame;
    return { lecture: { format, decalage: 0, unite: f === "texte" || f === "float32" ? "m" : "mm" }, retenue: false };
  });
}

const memeCanal = (a: CanalTelemetre, b: CanalTelemetre) => a.service === b.service && a.caracteristique === b.caracteristique;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function PanneauTelemetre({
  etat,
  message,
  onEnregistrer,
  onOublier,
  onAjouterService,
  onAnnuler,
}: {
  etat: EtatTelemetre;
  message: string | null;
  onEnregistrer: (lecture: LectureTrame, canal: CanalTelemetre, origine: "appris" | "saisi") => void;
  onOublier: () => void;
  onAjouterService: (service: string) => void;
  onAnnuler: () => void;
}) {
  const [etape, setEtape] = useState<"canal" | "premier-tir" | "confirmation">("canal");
  const [valeur, setValeur] = useState("");
  const [unite, setUnite] = useState<UniteTrame>("m");
  const [premier, setPremier] = useState<{ lectures: readonly LectureTrame[]; canal: CanalTelemetre; numero: number } | null>(null);
  const [formulaire, setFormulaire] = useState(false);
  const [service, setService] = useState("");
  const [canalSaisi, setCanalSaisi] = useState(0);
  const [familleSaisie, setFamilleSaisie] = useState<Famille>("texte");
  const [boutisme, setBoutisme] = useState<"le" | "be">("le");
  const [octet, setOctet] = useState("0");
  const [uniteSaisie, setUniteSaisie] = useState<UniteTrame>("m");
  const [verification, setVerification] = useState<{ lecture: LectureTrame; canal: CanalTelemetre; numero: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Nouvelle connexion ou profil changé : le parcours reprend à son début.
  const cle = `${etat.connecte}|${etat.appareil ?? ""}|${etat.profil?.id ?? ""}`;
  useEffect(() => {
    setEtape("canal");
    setValeur("");
    setPremier(null);
    setVerification(null);
    setNote(null);
    setFormulaire(false);
  }, [cle]);
  // Premier tir reçu : étape 2.
  useEffect(() => {
    if (etat.trame && etape === "canal" && !etat.profil) setEtape("premier-tir");
  }, [etat.trame, etape, etat.profil]);

  const metresTapes = (): number | null => {
    const n = Number(valeur.trim().replace(",", "."));
    return valeur.trim() && Number.isFinite(n) && n > 0 ? n * UNITES_TRAME[unite] : null;
  };
  const trameVue = etat.trame && (!premier || etat.trame.numero > premier.numero) && (!verification || etat.trame.numero > verification.numero) ? etat.trame : null;
  const metres = metresTapes();
  const retenues: readonly LectureTrame[] = !trameVue || metres === null ? [] : premier ? (memeCanal(premier.canal, trameVue.canal) ? departager(premier.lectures, trameVue.octets, metres) : []) : chercherLectures(trameVue.octets, metres);

  const valider = () => {
    if (!trameVue || metres === null) return;
    setNote(null);
    if (verification) {
      const r = decoderTir(verification.lecture as ProfilTelemetre, trameVue.octets);
      if (!memeCanal(verification.canal, trameVue.canal) || !r.ok || Math.abs(r.metres - metres) > ECART_LECTURE) return setNote(t("planche.telemetre.saisie.ecart"));
      onEnregistrer(verification.lecture, verification.canal, "saisi");
      return;
    }
    if (!premier) {
      if (retenues.length === 0) return setNote(t("planche.telemetre.non-reconnu"));
      setPremier({ lectures: retenues, canal: trameVue.canal, numero: trameVue.numero });
      setEtape("confirmation");
      setValeur("");
      return;
    }
    const l = choisirLecture(retenues);
    if (!l) {
      // Aucune lecture ne redonne les deux valeurs : l'apprentissage reprend sur ce tir.
      setNote(t("planche.telemetre.non-reconnu"));
      setPremier(null);
      setEtape("premier-tir");
      return;
    }
    onEnregistrer(l, premier.canal, "appris");
  };

  const verifier = () => {
    setNote(null);
    const s = service.trim().toLowerCase();
    if (s && !UUID.test(s)) return setNote(t("planche.telemetre.saisie.service-invalide"));
    if (s && !etat.canaux.some((c) => c.service === s)) {
      onAjouterService(s);
      return;
    }
    const canal = etat.canaux[canalSaisi];
    const d = Number(octet);
    if (!canal) return setNote(t("planche.telemetre.saisie.sans-canal"));
    if (!Number.isInteger(d) || d < 0 || d > 512) return setNote(t("planche.telemetre.saisie.octet"));
    const format = (familleSaisie === "texte" ? "texte" : `${familleSaisie}-${boutisme}`) as FormatTrame;
    setVerification({ lecture: { format, decalage: d, unite: uniteSaisie }, canal, numero: etat.trame?.numero ?? 0 });
    setValeur("");
    setNote(t("planche.telemetre.saisie.tirez"));
  };

  if (!etat.connecte) {
    return (
      <div className="planche-controle planche-nuage" data-planche-telemetre>
        <dl className="planche-nuage-fiche" data-planche-telemetre-fiche>
          <dt>{t("planche.telemetre.etat")}</dt>
          <dd data-planche-telemetre-etat="deconnecte">
            <b>{t("planche.telemetre.deconnecte")}</b>
          </dd>
          <dt>{t("planche.telemetre.appareil")}</dt>
          <dd data-planche-telemetre-appareil>{t("planche.telemetre.aucun")}</dd>
          <dt>{t("planche.telemetre.dernier-tir")}</dt>
          <dd data-planche-telemetre-tir>{etat.dernierTir ?? t("planche.telemetre.non-evalue")}</dd>
        </dl>
        {message && <p className="planche-message" role="alert" data-planche-telemetre-message>{message}</p>}
        <p className="inspecteur-aide">{t("planche.telemetre.note.profils")}</p>
        <p className="inspecteur-aide">{t("planche.telemetre.note.navigateur")}</p>
        <p className="inspecteur-aide">{t("planche.telemetre.note.deconnecter")}</p>
      </div>
    );
  }

  const numeroEtape = etat.profil ? 4 : etape === "canal" ? 1 : etape === "premier-tir" ? 2 : 3;
  const etapes = (
    <ol className="planche-telemetre-etapes" data-planche-telemetre-etape={numeroEtape}>
      {(["canal", "premier-tir", "confirmation", "profil"] as const).map((e, i) => (
        <li key={e} aria-current={i + 1 === numeroEtape ? "step" : undefined} className={i + 1 === numeroEtape ? "actif" : i + 1 < numeroEtape ? "fait" : undefined}>
          {i + 1} {t(`planche.telemetre.etape.${e}`)}
        </li>
      ))}
    </ol>
  );
  const champValeur = (
    <label className="planche-telemetre-valeur">
      {t("planche.telemetre.valeur-lue")}
      <ChampNombre
        type="text"
        inputMode="decimal"
        value={valeur}
        onChange={(e) => setValeur(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            valider();
          }
        }}
        data-planche-telemetre-valeur
      />
      <select value={unite} onChange={(e) => setUnite(e.target.value as UniteTrame)} aria-label={t("planche.telemetre.unite")} data-planche-telemetre-valeur-unite>
        {(Object.keys(UNITES_TRAME) as UniteTrame[]).map((u) => (
          <option key={u} value={u}>{u}</option>
        ))}
      </select>
      {/* Écran tactile sans touche Entrée : la même validation par un bouton (revue de #563). */}
      <button type="button" onClick={valider} disabled={!trameVue || metres === null} data-planche-telemetre-valider>{t("planche.telemetre.valider")}</button>
    </label>
  );
  const tableau = trameVue && (
    <table className="planche-telemetre-lectures" data-planche-telemetre-lectures>
      <thead>
        <tr>
          <th>{t("planche.telemetre.lecture-trame")}</th>
          <th>{t("planche.telemetre.valeur")}</th>
        </tr>
      </thead>
      <tbody>
        {(verification ? [{ lecture: verification.lecture, retenue: true }] : lignesTrame(retenues)).map(({ lecture, retenue }) => (
          <tr key={`${lecture.format}-${lecture.decalage}-${lecture.unite}`} className={retenue ? "retenue" : undefined} data-planche-telemetre-lecture={retenue ? "retenue" : "essayee"}>
            <td>{libelleLecture(lecture)}</td>
            <td>{valeurLecture(lecture, trameVue.octets)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const sectionFormat = (
    <div data-planche-telemetre-saisie>
      <h3 className="planche-telemetre-titre">{t("planche.telemetre.saisie.titre")}</h3>
      <dl className="planche-telemetre-fiche planche-telemetre-formulaire">
        <dt>{t("planche.telemetre.saisie.service")}</dt>
        <dd>
          <input type="text" value={service} placeholder={t("planche.telemetre.saisie.service-aide")} onChange={(e) => setService(e.target.value)} data-planche-telemetre-saisie-service />
        </dd>
        <dt>{t("planche.telemetre.saisie.caracteristique")}</dt>
        <dd>
          <select value={canalSaisi} onChange={(e) => setCanalSaisi(Number(e.target.value))} data-planche-telemetre-saisie-canal>
            {etat.canaux.length === 0 && <option value={0}>{t("planche.telemetre.saisie.aucune")}</option>}
            {etat.canaux.map((c, i) => (
              <option key={`${c.service}/${c.caracteristique}`} value={i}>{c.caracteristique}</option>
            ))}
          </select>
        </dd>
        <dt>{t("planche.telemetre.saisie.lecture")}</dt>
        <dd>
          <select value={familleSaisie} onChange={(e) => setFamilleSaisie(e.target.value as Famille)} data-planche-telemetre-saisie-format>
            {FAMILLES.map((f) => (
              <option key={f} value={f}>{t(`planche.telemetre.format.${f}`)}</option>
            ))}
          </select>
          <select value={boutisme} onChange={(e) => setBoutisme(e.target.value as "le" | "be")} disabled={familleSaisie === "texte"} data-planche-telemetre-saisie-boutisme>
            <option value="le">{t("planche.telemetre.boutisme.le")}</option>
            <option value="be">{t("planche.telemetre.boutisme.be")}</option>
          </select>
        </dd>
        <dt>{t("planche.telemetre.saisie.octet-depart")}</dt>
        <dd>
          <input type="number" min={0} max={512} value={octet} onChange={(e) => setOctet(e.target.value)} data-planche-telemetre-saisie-octet />
        </dd>
        <dt>{t("planche.telemetre.unite")}</dt>
        <dd>
          <select value={uniteSaisie} onChange={(e) => setUniteSaisie(e.target.value as UniteTrame)} data-planche-telemetre-saisie-unite>
            {(Object.keys(UNITES_TRAME) as UniteTrame[]).map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </dd>
      </dl>
      <p className="inspecteur-aide">{t("planche.telemetre.saisie.note")}</p>
      {verification && (
        <>
          {champValeur}
          {tableau}
        </>
      )}
      <div className="planche-telemetre-actions">
        {etat.profil && etat.profil.origine !== undefined && etat.profil.origine !== "fabricant" && (
          <button type="button" onClick={onOublier} data-planche-telemetre-oublier>{t("planche.telemetre.oublier")}</button>
        )}
        <button type="button" className="primaire" onClick={verifier} data-planche-telemetre-verifier>{t("planche.telemetre.verifier")}</button>
      </div>
    </div>
  );
  const messages = (
    <>
      {message && <p className="planche-message" role="alert" data-planche-telemetre-message>{message}</p>}
      {note && <p className="planche-message" role="status" data-planche-telemetre-note>{note}</p>}
    </>
  );

  if (etat.profil) {
    return (
      <div className="planche-controle planche-nuage" data-planche-telemetre>
        {etapes}
        <dl className="planche-telemetre-fiche" data-planche-telemetre-fiche>
          <dt>{t("planche.telemetre.etat")}</dt>
          <dd data-planche-telemetre-etat="connecte">
            <b>{t("planche.telemetre.connecte")}</b>
          </dd>
          <dt>{t("planche.telemetre.appareil")}</dt>
          <dd data-planche-telemetre-appareil>{etat.appareil ?? t("planche.telemetre.aucun")}</dd>
          <dt>{t("planche.telemetre.profil")}</dt>
          <dd data-planche-telemetre-profil>{etat.profil.source}</dd>
          <dt>{t("planche.telemetre.saisie.lecture")}</dt>
          <dd data-planche-telemetre-lecture-profil>{libelleLecture(etat.profil)}</dd>
          <dt>{t("planche.telemetre.dernier-tir")}</dt>
          <dd data-planche-telemetre-tir>{etat.dernierTir ?? t("planche.telemetre.non-evalue")}</dd>
        </dl>
        <p className="inspecteur-aide">{t("planche.telemetre.note.profil-base")}</p>
        {messages}
        {sectionFormat}
      </div>
    );
  }

  return (
    <div className="planche-controle planche-nuage" data-planche-telemetre data-planche-telemetre-apprentissage>
      <span hidden data-planche-telemetre-etat="connecte" />
      {etapes}
      <p className="inspecteur-aide">{t("planche.telemetre.inconnu", { n: String(etat.canaux.length) })}</p>
      {etat.canaux.length === 0 ? (
        <p className="inspecteur-aide">{t("planche.telemetre.sans-canal")}</p>
      ) : (
        !formulaire && (
          <>
            <p className="inspecteur-aide">
              <b>{t(etape === "confirmation" ? "planche.telemetre.consigne.second" : "planche.telemetre.consigne.premier")}</b>
            </p>
            {champValeur}
            {tableau}
            <p className="inspecteur-aide">{t("planche.telemetre.note.lectures")}</p>
            <p className="inspecteur-aide">{t("planche.telemetre.note.etape-suivante")}</p>
          </>
        )
      )}
      {messages}
      {(formulaire || etat.canaux.length === 0) && sectionFormat}
      <div className="planche-telemetre-actions">
        {!formulaire && etat.canaux.length > 0 && (
          <button type="button" onClick={() => setFormulaire(true)} data-planche-telemetre-saisir>{t("planche.telemetre.saisir-format")}</button>
        )}
        <button type="button" onClick={onAnnuler} data-planche-telemetre-annuler>{t("planche.telemetre.annuler")}</button>
      </div>
    </div>
  );
}

/** Pastille posée près de Mesures tant que l'appareil est connecté ; un toucher ouvre le panneau Télémètre. */
export function PastilleTelemetre({ onOuvrir }: { onOuvrir: () => void }) {
  const c = COMMANDES_TELEMETRE[0]!;
  return (
    <button type="button" className="planche-telemetre-pastille" onClick={onOuvrir} data-planche-telemetre-pastille>
      <Pictogramme picto={c.picto} /> {t("planche.telemetre.pastille")}
    </button>
  );
}
