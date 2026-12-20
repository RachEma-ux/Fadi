import { memeComposition, type Composition } from "@parcours/geodata-model";
import { type Dispatch, type SetStateAction, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ErreurGeoData, type CarteRecue, type CoucheRecue, type Fond, type ZoneRecue } from "../client";
import { verifierContour, INCOMPLET } from "../etat/verdict-contour";
import { telecharger } from "../export-png";
import { IconeTabler } from "./IconeTabler";

const CHANGEMENT = "La sélection a changé pendant la vérification. Vérifiez votre choix et réessayez.";
const SOURCE = "La source est indisponible. Actualisez la couche.";
const CONDITIONS = "Choisissez un fond neutre et une seule couche simple, opaque, sans filtre, étiquette ni regroupement.";

export function ExportContour({ composition, carte, zone, couches, fond }: {
  composition: Composition; carte: CarteRecue; zone: ZoneRecue | null; couches: ReadonlyMap<string, CoucheRecue>; fond: Fond | undefined;
}) {
  const [etat, setEtat] = useState<Etat>({ cas: "repos" });
  const visibles = carte.composition.couches.filter(c => c.visible);
  const k = visibles[0];
  const couche = k && couches.get(k.coucheId);
  const simple = carte.etat === "active" && carte.composition.fond === "neutre" && fond?.type === "neutre" &&
    visibles.length === 1 && k && k.filtre === null && k.opacite === 1 && k.style.mode === "simple" && !k.etiquettes && !k.regrouper;
  const identique = memeComposition(carte.composition, composition);
  const disponible = k && couche && carte.disponibilite[k.coucheId]?.etat === "disponible" && couche.version.id === k.versionId && !couche.raster;
  const cle = zone && identique && simple && disponible
    ? JSON.stringify([carte.id, carte.revision, zone.id, zone.revision, k, couche.version, fond]) : null;

  // Le panneau survit au remplacement du sélecteur. Réagir à sa clé, pas au
  // nettoyage des effets que le mode strict rejoue aussi au montage.
  useLayoutEffect(() => {
    setEtat(invalider);
  }, [cle]);

  return <section data-gd-contour className="gd-formulaire">
    <h3 className="gd-case"><IconeTabler nom="vector" />Contour de la zone</h3>
    {!zone ? <p>Dans Études, choisissez Filtrer par cette zone.</p>
      : !identique ? etat.cas !== "changement" && <p>{CHANGEMENT}</p>
      : !simple ? <p>{CONDITIONS}</p>
      : !disponible ? <p>{SOURCE}</p>
      : <ChoixContour key={cle} carte={carte} zone={zone} couche={couche} etat={etat} setEtat={setEtat} />}
    {etat.cas === "changement" && <div role="alert" className="gd-alerte"><IconeTabler nom="alert-triangle" />
      <span>Aucun fichier.</span>{" "}<span>{CHANGEMENT}</span>
      {zone && <div><span>Révision de la zone</span>{" "}{zone.revision}</div>}
    </div>}
  </section>;
}

type Etat = { cas: "repos" | "attente" | "succes" | "changement" } | { cas: "refus"; motif: string };

// Un rechargement ou une pagination ne vaut pas un nouveau choix d'objet.
function invalider(etat: Etat): Etat {
  return etat.cas === "attente" || etat.cas === "changement" ? { cas: "changement" } : { cas: "repos" };
}

function ChoixContour({ carte, zone, couche, etat, setEtat }: {
  carte: CarteRecue; zone: ZoneRecue; couche: CoucheRecue;
  etat: Etat; setEtat: Dispatch<SetStateAction<Etat>>;
}) {
  const [page, setPage] = useState(1);
  const [table, setTable] = useState<Awaited<ReturnType<typeof api.table>> | null>(null);
  const [code, setCode] = useState("");
  const generation = useRef(0);
  // Fermeture, changement de révision ou remplacement de la source : invalider même si
  // le volet est rouvert avec les mêmes identifiants avant le retour du POST.
  useLayoutEffect(() => () => { generation.current++; }, []);

  useEffect(() => {
    let actif = true;
    api.table(couche.id, { zone: zone.id, page, taille: 100, tri: "code", ordre: "asc" })
      .then(t => { if (actif) setTable(t); })
      .catch(() => {
        if (actif) setEtat(precedent => precedent.cas === "changement" ? precedent : { cas: "refus", motif: SOURCE });
      });
    return () => { actif = false; };
  }, [couche.id, zone.id, page, setEtat]);

  function choisir(valeur: string) {
    generation.current++;
    setCode(valeur);
    setEtat(precedent => valeur && precedent.cas !== "attente" ? { cas: "repos" } : invalider(precedent));
  }
  function tourner(n: number) {
    choisir("");
    setTable(null);
    setPage(n);
  }
  async function demander() {
    if (!code || etat.cas === "attente" || !table?.lignes.some(o => o.code === code)) return;
    const demande = ++generation.current;
    setEtat({ cas: "attente" });
    try {
      const r = await api.exporterContour(carte.id, carte.revision, {
        zoneId: zone.id, revision: zone.revision, coucheId: couche.id, objetCode: code, cadre: "rectangle",
      });
      if (generation.current !== demande) return;
      const motif = verifierContour(r, carte, zone, couche);
      if (motif || !r.planSvg) {
        setEtat({ cas: "refus", motif: motif || INCOMPLET });
        return;
      }
      const { contenu, mediaType, nomFichier } = r.planSvg;
      telecharger(new Blob([contenu], { type: mediaType }), nomFichier);
      setEtat({ cas: "succes" });
    } catch (e) {
      if (generation.current === demande) setEtat({ cas: "refus", motif: e instanceof ErreurGeoData ? e.message : INCOMPLET });
    }
  }

  return <>
    <strong translate="no">{zone.nom}</strong>
    <p>Le contour de l’objet doit correspondre exactement à la zone.</p>
    <label><span>Objet source</span>
      <select data-gd-objet-contour value={code} disabled={!table?.lignes.length} onChange={e => choisir(e.target.value)}>
        <option value="">Choisir un objet</option>
        {table?.lignes.map(o => <option translate="no" key={o.code} value={o.code}>{o.nom ? `${o.nom} (${o.code})` : o.code}</option>)}
      </select>
    </label>
    {table && table.total > table.taille && <div className="gd-actions">
      <button type="button" disabled={page === 1} onClick={() => tourner(page - 1)}>Page précédente</button>
      <button type="button" disabled={page * table.taille >= table.total} onClick={() => tourner(page + 1)}>Page suivante</button>
    </div>}
    {table?.lignes.length === 0 && <p>Aucun objet de la couche ne recoupe cette zone.</p>}
    <small>Le serveur vérifie vos droits à chaque demande.</small>
    <button type="button" className="gd-action-style" data-gd-svg disabled={!code || etat.cas === "attente"} onClick={demander}>
      <IconeTabler nom="file-download" />Télécharger le contour SVG
    </button>
    {etat.cas === "attente" && <p role="status"><IconeTabler nom="loader-2" />Vérification en cours</p>}
    {etat.cas === "succes" && <p role="status" className="gd-succes"><IconeTabler nom="circle-check" />Export autorisé. Téléchargement du contour SVG lancé.</p>}
    {etat.cas === "refus" && <div role="alert" className="gd-alerte"><IconeTabler nom="alert-triangle" />
      <span>Aucun fichier.</span>{" "}<span>{etat.motif}</span></div>}
  </>;
}
