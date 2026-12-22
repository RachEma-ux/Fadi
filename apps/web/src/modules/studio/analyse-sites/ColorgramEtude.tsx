import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { validatePalette, type PaletteV1, type SessionColorgram, type ValidationColorgram } from "@parcours/geodata-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { MESSAGES_COLORGRAM as M } from "./messages";
import {
  appliquerPalettePresentation,
  chargerPalettePresentation,
  deplacerHistoriquePresentation,
  lireCouleurPresentation,
  modifierCouleurPresentation,
  projeterCouleursPresentation,
  reinitialiserPalettePresentation,
  verrouillerCouleurPresentation,
  type ActionPalettePresentation,
  type CouleursPresentation,
  type RolePalettePresentation,
} from "./palette-presentation";
import "./colorgram-etude.css";

const chemin = "/geodata/api/colorgram/palettes";
const longueurNom = 80;
const roles = ["Bâti", "Végétation", "Eau", "Voirie"] as const;

interface Props {
  couleurs: CouleursPresentation;
  modifierCouleurs: (couleurs: CouleursPresentation) => void;
  session: SessionColorgram;
  modifierSession: (session: SessionColorgram) => void;
}

interface PaletteEnregistree {
  id: string;
  nom: string;
  palette: PaletteV1;
}

type Lecture =
  | { etat: "chargement" }
  | { etat: "erreur" }
  | { etat: "prete"; palettes: PaletteEnregistree[]; limite: number };

function lireCollection(valeur: unknown): Extract<Lecture, { etat: "prete" }> {
  if (valeur === null || typeof valeur !== "object" || !("palettes" in valeur) || !Array.isArray(valeur.palettes) ||
      !("limite" in valeur) || typeof valeur.limite !== "number" || !Number.isSafeInteger(valeur.limite) || valeur.limite < 1) {
    throw new Error(M.lectureImpossible);
  }
  const palettes = valeur.palettes.map((item: unknown) => {
    if (item === null || typeof item !== "object" || !("id" in item) || typeof item.id !== "string" ||
        !("nom" in item) || typeof item.nom !== "string" || !("palette" in item)) {
      throw new Error(M.lectureImpossible);
    }
    const palette = validatePalette(item.palette);
    if (!palette.ok) throw new Error(M.lectureImpossible);
    return { id: item.id, nom: item.nom, palette: palette.value };
  });
  return { etat: "prete", palettes, limite: valeur.limite };
}

function action(libelle: string): ActionPalettePresentation {
  return { id: crypto.randomUUID(), at: new Date().toISOString(), action: libelle };
}

export function ColorgramEtude({ couleurs, modifierCouleurs, session, modifierSession }: Props) {
  const { user } = useAuth();
  const connecte = !!user;
  const identifiant = useId();
  const [lecture, setLecture] = useState<Lecture>({ etat: "chargement" });
  const [relecture, relire] = useState(0);
  const [nom, nommer] = useState("");
  const [paletteId, choisir] = useState("");
  const [enregistre, setEnregistre] = useState(false);
  const [sauvegardeEnCours, setSauvegardeEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const requetePOST = useRef<AbortController | null>(null);

  useEffect(() => () => requetePOST.current?.abort(), []);

  useEffect(() => {
    if (!connecte) return;
    const controleur = new AbortController();
    setLecture({ etat: "chargement" });
    void apiRequest<unknown>(chemin, { cache: "no-store", signal: controleur.signal })
      .then(lireCollection)
      .then(collection => {
        if (!controleur.signal.aborted) setLecture(collection);
      })
      .catch(() => {
        if (!controleur.signal.aborted) setLecture({ etat: "erreur" });
      });
    return () => controleur.abort();
  }, [connecte, relecture]);

  const libelles = { Bâti: M.bati, Végétation: M.vegetation, Eau: M.eau, Voirie: M.voirie };
  const apercu = {
    Bâti: lireCouleurPresentation(session, "Bâti").hex,
    Végétation: lireCouleurPresentation(session, "Végétation").hex,
    Eau: couleurs.Eau,
    Voirie: lireCouleurPresentation(session, "Voirie").hex,
  };
  const annulation = deplacerHistoriquePresentation(session, "annuler");
  const retablissement = deplacerHistoriquePresentation(session, "retablir");
  const paletteChoisie = lecture.etat === "prete" ? lecture.palettes.find(palette => palette.id === paletteId) : undefined;
  const limiteAtteinte = lecture.etat === "prete" && lecture.palettes.length >= lecture.limite;

  function modifierBrouillon(resultat: ValidationColorgram<SessionColorgram>) {
    setErreur(resultat.ok ? "" : M.operationImpossible);
    if (resultat.ok) modifierSession(resultat.value);
  }

  function appliquerEtude() {
    const appliquee = appliquerPalettePresentation(session);
    modifierSession(appliquee);
    modifierCouleurs(projeterCouleursPresentation(appliquee, couleurs));
  }

  async function sauvegarder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nomValide = nom.trim();
    if (!connecte || lecture.etat !== "prete" || limiteAtteinte || !nomValide ||
        nomValide.length > longueurNom || requetePOST.current) return;

    const controleur = new AbortController();
    requetePOST.current = controleur;
    setSauvegardeEnCours(true);
    setEnregistre(false);
    setErreur("");
    try {
      await apiRequest<unknown>(chemin, {
        method: "POST",
        cache: "no-store",
        signal: controleur.signal,
        body: JSON.stringify({ nom: nomValide, palette: session.draft }),
      });
      if (controleur.signal.aborted) return;
      nommer("");
      setEnregistre(true);
      relire(essai => essai + 1);
    } catch (err) {
      if (controleur.signal.aborted) return;
      const quota = err instanceof ApiError && err.code === "limite_palettes";
      setErreur(quota ? M.limiteAtteinte : M.enregistrementImpossible);
      if (quota) relire(essai => essai + 1);
    } finally {
      if (requetePOST.current === controleur) {
        requetePOST.current = null;
        if (!controleur.signal.aborted) setSauvegardeEnCours(false);
      }
    }
  }

  function rangRole(role: RolePalettePresentation | "Eau") {
    const lectureSeule = role === "Eau";
    const couleur = lectureSeule ? null : lireCouleurPresentation(session, role);
    const idCouleur = identifiant + "-" + role;
    const idVerrou = idCouleur + "-verrou";
    return (
      <div className="as-colorgram-role" key={role}>
        <label htmlFor={idCouleur} id={idCouleur + "-libelle"}>{libelles[role]}</label>
        <input
          id={idCouleur}
          type="color"
          value={apercu[role]}
          disabled={!couleur?.modifiable}
          aria-describedby={lectureSeule ? identifiant + "-eau-motif" : undefined}
          onChange={event => {
            if (role !== "Eau") {
              modifierBrouillon(modifierCouleurPresentation(session, role, event.currentTarget.value, action(libelles[role])));
            }
          }}
        />
        <label className="as-colorgram-verrou">
          <input
            type="checkbox"
            checked={couleur?.verrouillee ?? false}
            disabled={!couleur || (!couleur.modifiable && !couleur.verrouillee)}
            aria-labelledby={idVerrou + " " + idCouleur + "-libelle"}
            onChange={event => {
              if (role !== "Eau") {
                modifierBrouillon(verrouillerCouleurPresentation(session, role, event.currentTarget.checked, action(M.verrouiller)));
              }
            }}
          />
          <span id={idVerrou}>{M.verrouiller}</span>
        </label>
      </div>
    );
  }

  return (
    <div className="as-colorgram">
      <article className="as-colorgram-carte">
        <h2>{M.titre}</h2>
        {roles.map(rangRole)}
        <p id={identifiant + "-eau-motif"}>{M.eauMotif}</p>
        <div className="as-colorgram-actions">
          <button type="button" onClick={() => modifierBrouillon(reinitialiserPalettePresentation(session, action(M.reinitialiser)))}>
            {M.reinitialiser}
          </button>
          <button type="button" disabled={annulation === session} onClick={() => modifierSession(annulation)}>{M.annuler}</button>
          <button type="button" disabled={retablissement === session} onClick={() => modifierSession(retablissement)}>{M.retablir}</button>
        </div>
        <form className="as-colorgram-sauvegarde" onSubmit={sauvegarder}>
          <label htmlFor={identifiant + "-nom"}>{M.nomPalette}</label>
          <input
            id={identifiant + "-nom"}
            type="text"
            maxLength={longueurNom}
            value={nom}
            disabled={sauvegardeEnCours}
            onChange={event => nommer(event.currentTarget.value)}
          />
          <div className="as-colorgram-actions">
            <button type="submit" disabled={lecture.etat !== "prete" || limiteAtteinte || !nom.trim() || sauvegardeEnCours}>
              {M.enregistrerPalette}
            </button>
          </div>
        </form>
        {connecte && lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
        {(!connecte || lecture.etat === "erreur") && (
          <p>
            <span role="alert">{M.lectureImpossible}</span>{" "}
            {connecte && <button type="button" onClick={() => relire(essai => essai + 1)}>{M.reessayer}</button>}
          </p>
        )}
        {limiteAtteinte && erreur !== M.limiteAtteinte && <p>{M.limiteAtteinte}</p>}
        {enregistre && <p role="status">{M.enregistrementReussi}</p>}
        {erreur && <p role="alert">{erreur}</p>}
        <label htmlFor={identifiant + "-palette"}>{M.choisirPalette}</label>
        <select
          id={identifiant + "-palette"}
          className="as-colorgram-select"
          disabled={lecture.etat !== "prete" || lecture.palettes.length === 0}
          value={paletteChoisie?.id ?? ""}
          onChange={event => choisir(event.currentTarget.value)}
        >
          <option value="">{M.choisirPalette}</option>
          {lecture.etat === "prete" && lecture.palettes.map(palette => (
            <option key={palette.id} value={palette.id} translate="no">{palette.nom}</option>
          ))}
        </select>
        <div className="as-colorgram-actions">
          <button
            type="button"
            disabled={!paletteChoisie}
            onClick={() => {
              if (paletteChoisie) modifierBrouillon(chargerPalettePresentation(session, paletteChoisie.palette, action(M.chargerPalette)));
            }}
          >
            {M.chargerPalette}
          </button>
          <button type="button" className="as-primary" disabled={session.draft === session.applied} onClick={appliquerEtude}>
            {M.appliquerEtude}
          </button>
        </div>
      </article>
      <article className="as-colorgram-carte">
        <h2>{M.apercu}</h2>
        <svg className="as-colorgram-apercu" viewBox="0 0 640 490" role="img" aria-label={M.apercuAccessible}>
          <path d="M450 0h190v490H534z" fill={apercu.Eau} />
          <path d="M0 190h452l14 38H0zM138 0h36v490h-36z" fill={apercu.Voirie} />
          <path d="M31 20h78v151H31zm181 242h206v179H212z" fill={apercu.Végétation} />
          <path d="M206 35h83v123h-83zm104 24h104v98H310zM36 264h70v150H36z" fill={apercu.Bâti} />
        </svg>
        <ul className="as-colorgram-legende" aria-label={M.legende}>
          {roles.map(role => (
            <li key={role}>
              <span style={{ backgroundColor: apercu[role] }} aria-hidden="true" />
              {libelles[role]}
            </li>
          ))}
        </ul>
        <p>{M.noteApercu}</p>
      </article>
    </div>
  );
}
