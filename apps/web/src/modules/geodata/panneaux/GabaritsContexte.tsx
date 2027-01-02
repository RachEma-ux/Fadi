/**
 * T12-4 · écran « Gabarits de contexte » de l'administrateur GeoData (maquette v2, écran 4), ouvert depuis ☰ ›
 * Administration GeoData de la page GeoData (le module reste autonome : aucune autre page ne l'importe). Gabarits pliés
 * avec leur résumé d'une ligne, création, modification à révision attendue (409 rechargé), archivage et réactivation.
 * L'écran ne s'affiche que si le serveur dit le compte administrateur ; le serveur refuse de toute façon l'écriture (403)
 * et ne rend archivés et nombre de jeux qu'à l'administrateur. Aucune donnée ici : tout vient de l'API.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LIMITES_LECTURE_EMPRISE, type GabaritContexte } from "@parcours/geodata-model";
import { apiContexte, ErreurGeoData } from "../client";
import {
  corpsDeSaisie, COUCHE_VIDE, coteLimiteServeurM, GEOMETRIES, LIBELLES_GEOMETRIE, libelleMotifGabarit, resumeGabarit, SAISIE_VIDE,
  saisieDeGabarit, type SaisieGabarit,
} from "../gabarits-contexte-ops";
import { nombreFr } from "../jeu-contexte-ops";
import { IconeTabler } from "./IconeTabler";

interface Lu { readonly gabarits: readonly GabaritContexte[]; readonly utilisations: Readonly<Record<string, number>> }

/** Formulaire d'un gabarit (nouveau ou existant). */
function FormulaireGabarit(p: {
  readonly initial: SaisieGabarit; readonly gabarit: GabaritContexte | null;
  readonly onEnregistre: (g: GabaritContexte, avis: string) => void; readonly onConflit: (g: GabaritContexte) => void;
}) {
  const [s, setS] = useState<SaisieGabarit>(p.initial);
  const [motifs, setMotifs] = useState<readonly string[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const cle = p.gabarit?.id ?? "nouveau";
  const archivable = p.gabarit?.etat === "actif", raisonId = `gd-gabarit-saisie-${cle}`;
  // Archiver ou réactiver ferait perdre la saisie en cours : le geste attend qu'elle soit enregistrée, et le dit.
  const enCours = p.gabarit !== null && JSON.stringify(s) !== JSON.stringify(saisieDeGabarit(p.gabarit));
  const attente = { disabled: envoi || enCours, ...(enCours ? { "aria-describedby": raisonId } : {}) };
  const couche = (i: number, champ: Partial<SaisieGabarit["couches"][number]>) =>
    setS({ ...s, couches: s.couches.map((c, j) => (j === i ? { ...c, ...champ } : c)) });

  const envoyer = async (etat?: "actif" | "archive") => {
    // Archiver ou réactiver ne change que l'état : le gabarit part tel qu'il est enregistré, sans la saisie en cours.
    const v = corpsDeSaisie(etat && p.gabarit ? saisieDeGabarit(p.gabarit) : s);
    if (!v.ok) return setMotifs(v.motifs);
    setMotifs([]); setEnvoi(true);
    try {
      const g = p.gabarit
        ? await apiContexte.enregistrerGabarit(p.gabarit.id, { ...v.corps, revisionAttendue: p.gabarit.revision, ...(etat ? { etat } : {}) })
        : await apiContexte.creerGabarit(v.corps);
      p.onEnregistre(g, etat === "archive" ? `« ${g.nom} » archivé.` : etat === "actif" ? `« ${g.nom} » réactivé.` : p.gabarit ? `« ${g.nom} » enregistré.` : `« ${g.nom} » créé.`);
    } catch (e) {
      if (e instanceof ErreurGeoData && e.statut === 409 && e.corps["gabarit"]) {
        const actuel = e.corps["gabarit"] as GabaritContexte;
        setS(saisieDeGabarit(actuel));
        setMotifs(["Le gabarit a été modifié ailleurs : la version courante est rechargée, reprenez vos changements."]);
        p.onConflit(actuel);
      } else if (e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"])) setMotifs(e.corps["motifs"] as string[]);
      else setMotifs([e instanceof Error ? e.message : String(e)]);
    } finally { setEnvoi(false); }
  };
  const soumettre = (e: FormEvent) => { e.preventDefault(); void envoyer(); };

  return (
    <form className="gd-gabarit-formulaire" onSubmit={soumettre} data-gabarit-formulaire={cle}>
      <label>Nom<input value={s.nom} maxLength={120} onChange={(e) => setS({ ...s, nom: e.target.value })} data-gabarit-nom /></label>
      <label>Description (facultative)<input value={s.description} maxLength={2000} onChange={(e) => setS({ ...s, description: e.target.value })} data-gabarit-description /></label>
      <div className="gd-jeu-rangee">
        <label>Côté par défaut (m)<input inputMode="decimal" value={s.coteDefautM} onChange={(e) => setS({ ...s, coteDefautM: e.target.value })} data-gabarit-cote-defaut /></label>
        <label>Côté maximal (m)<input inputMode="decimal" value={s.coteMaxM} onChange={(e) => setS({ ...s, coteMaxM: e.target.value })} data-gabarit-cote-max /></label>
      </div>
      <fieldset className="gd-jeu-filtre">
        <legend>Couches et plafonds</legend>
        {s.couches.map((c, i) => (
          <div className="gd-jeu-rangee gd-gabarit-couche" key={i} data-gabarit-couche={i}>
            <label>Couche désignée par la propriété exposée<input value={c.propriete} maxLength={64} spellCheck={false} placeholder="highway"
              onChange={(e) => couche(i, { propriete: e.target.value })} data-gabarit-propriete /></label>
            <label>Géométrie
              <select value={c.geometrie} onChange={(e) => couche(i, { geometrie: e.target.value as typeof c.geometrie })} data-gabarit-geometrie>
                {GEOMETRIES.map((g) => <option key={g} value={g}>{LIBELLES_GEOMETRIE[g]}</option>)}
              </select>
            </label>
            <label>Plafond d'objets<input inputMode="numeric" value={c.plafond} onChange={(e) => couche(i, { plafond: e.target.value })} data-gabarit-plafond /></label>
            <button type="button" disabled={s.couches.length <= 1} onClick={() => setS({ ...s, couches: s.couches.filter((_, j) => j !== i) })}
              data-gabarit-retirer-couche={i}><IconeTabler nom="row-remove" /> Retirer la couche</button>
          </div>
        ))}
        <button type="button" disabled={s.couches.length >= 20} onClick={() => setS({ ...s, couches: [...s.couches, COUCHE_VIDE] })}
          data-gabarit-ajouter-couche><IconeTabler nom="row-insert-bottom" /> Ajouter une couche</button>
      </fieldset>
      <p className="gd-discret">{libelleMotifGabarit("plafond-au-dela-de-la-limite")}</p>
      {motifs.length > 0 && <ul role="alert" className="gd-alerte">{motifs.map((m) => <li key={m}>{libelleMotifGabarit(m)}</li>)}</ul>}
      <div className="gd-actions">
        <button type="submit" disabled={envoi} data-gabarit-enregistrer><IconeTabler nom="device-floppy" /> Enregistrer le gabarit</button>
        {archivable && <button type="button" {...attente} onClick={() => void envoyer("archive")} data-gabarit-archiver>
          <IconeTabler nom="archive" /> Archiver le gabarit</button>}
        {p.gabarit?.etat === "archive" && <button type="button" {...attente} onClick={() => void envoyer("actif")} data-gabarit-reactiver>
          <IconeTabler nom="archive-off" /> Réactiver le gabarit</button>}
      </div>
      {enCours && <p className="gd-discret" role="status" id={raisonId} data-gabarit-saisie-en-cours>{archivable
        ? "Saisie non enregistrée. Enregistrez le gabarit avant de l'archiver, ou revenez à la carte pour abandonner la saisie."
        : "Saisie non enregistrée. Enregistrez le gabarit avant de le réactiver, ou revenez à la carte pour abandonner la saisie."}</p>}
    </form>
  );
}

export function GabaritsContexte(p: { readonly onFermer: () => void }) {
  const [lu, setLu] = useState<Lu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refuse, setRefuse] = useState(false);
  const [nouveau, setNouveau] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  // Clé de remontage du seul formulaire enregistré : la saisie commencée dans un autre gabarit reste.
  const [generations, setGenerations] = useState<Readonly<Record<string, number>>>({});

  const charger = useCallback(async () => {
    try {
      const r = await apiContexte.gabarits();
      setLu(r.administrateur ? { gabarits: r.gabarits, utilisations: r.utilisations ?? {} } : null);
      setRefuse(!r.administrateur);
      setErreur(null);
    } catch (e) {
      // Un échec se voit dès l'ouverture, avec de quoi recommencer ; après une lecture, la dernière liste lue reste visible.
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => { void charger(); }, [charger]);

  // Compte que le serveur ne dit pas administrateur : aucun écran.
  if (refuse) return null;
  const enregistre = (g: GabaritContexte, texte: string) => {
    // Le formulaire est remonté tout de suite : il lit la réponse du serveur, pas la liste d'avant.
    setLu((l) => l && { ...l, gabarits: l.gabarits.map((x) => (x.id === g.id ? g : x)) });
    setAvis(texte); setGenerations((n) => ({ ...n, [g.id]: (n[g.id] ?? 0) + 1 })); void charger();
  };
  const cree = (g: GabaritContexte, texte: string) => { setNouveau(false); enregistre(g, texte); };
  const conflit = () => { void charger(); };

  return (
    <section className="gd-ecran-gabarits" role="dialog" aria-modal="false" aria-labelledby="gd-gabarits-titre" data-gd-gabarits-contexte>
      <div className="gd-gabarits-entete">
        <h2 id="gd-gabarits-titre"><IconeTabler nom="template" /> Gabarits de contexte</h2>
        <button type="button" onClick={p.onFermer} data-gabarit-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">
        {`Réservé à l'administrateur GeoData. Un gabarit préremplit un jeu de contexte ; ses valeurs restent sous les limites du serveur (côté d'environ ${nombreFr(Math.max(1, Math.round(coteLimiteServeurM() / 1000)))} km, ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)} objets par couche).`}
      </p>
      <p className="gd-discret">
        Une couche est désignée par une propriété qu'elle expose, jamais par son nom. Un gabarit archivé reste lisible dans les jeux qui l'utilisent.
      </p>
      {erreur && <p role="alert" className="gd-alerte" data-gabarits-erreur>{`Gabarits illisibles : ${erreur}`}</p>}
      {erreur && <button type="button" onClick={() => void charger()} data-gabarits-relire><IconeTabler nom="rotate-clockwise" /> Réessayer</button>}
      {!lu && !erreur && <p className="gd-discret" role="status">Lecture des gabarits…</p>}
      {lu?.gabarits.length === 0 && <p className="gd-discret">Aucun gabarit.</p>}
      <ul className="gd-liste gd-gabarits">
        {lu?.gabarits.map((g) => (
          <li key={`${g.id}:${generations[g.id] ?? 0}`} className="gd-carte-couche" data-gabarit={g.id} data-gabarit-etat={g.etat}>
            <details>
              <summary className="gd-jeu-sommaire">
                <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
                <span className="gd-jeu-texte"><span className="gd-jeu-titre">{g.nom}</span><span className="gd-discret">{resumeGabarit(g, lu.utilisations[g.id])}</span></span>
              </summary>
              {g.description && <p className="gd-discret">{g.description}</p>}
              <FormulaireGabarit initial={saisieDeGabarit(g)} gabarit={g} onEnregistre={enregistre} onConflit={conflit} />
            </details>
          </li>
        ))}
      </ul>
      {lu && !nouveau && <button type="button" onClick={() => { setNouveau(true); setAvis(null); }} data-gabarit-nouveau>
        <IconeTabler nom="file-plus" /> Nouveau gabarit</button>}
      {lu && nouveau && (
        <div className="gd-carte-couche gd-gabarit-nouveau">
          <h3>Nouveau gabarit</h3>
          <FormulaireGabarit initial={SAISIE_VIDE} gabarit={null} onEnregistre={cree} onConflit={conflit} />
          <button type="button" onClick={() => setNouveau(false)} data-gabarit-annuler><IconeTabler nom="x" /> Fermer sans enregistrer</button>
        </div>
      )}
      {avis && <p className="gd-discret" role="status">{avis}</p>}
    </section>
  );
}
