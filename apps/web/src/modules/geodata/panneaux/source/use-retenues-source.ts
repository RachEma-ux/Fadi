import { useCallback, useEffect, useRef, useState } from "react";
import { api, ErreurGeoData, type ReferenceRetenueSource, type RetenueSourceRecue } from "../../client";
import { ajouterReference, retirerReference } from "./retenues-source";

export type LectureRetenues =
  | { etat: "chargement" }
  | { etat: "erreur" }
  | { etat: "pret"; revision: number; retenues: RetenueSourceRecue[] };

export type AvisRetenues = "conflit" | "refusee" | "erreur" | null;

/**
 * Sélection retenue lue et écrite par l'API (aucune copie locale tenant lieu de stockage). Les écritures sont faites une
 * à une, à la révision lue ; une révision périmée relit la sélection, et ne le
 * dit qu'une fois la relecture faite.
 */
export function useRetenuesSource() {
  const [lecture, setLecture] = useState<LectureRetenues>({ etat: "chargement" });
  const [avis, setAvis] = useState<AvisRetenues>(null);
  const [ecriture, setEcriture] = useState(false);
  const [essai, setEssai] = useState(0);
  const [essaiLu, setEssaiLu] = useState<number | null>(null);
  const courante = useRef(lecture);
  courante.current = lecture;
  const relectureEnCours = essai !== essaiLu;
  const enRelecture = useRef(relectureEnCours);
  enRelecture.current = relectureEnCours;
  const occupe = useRef(false);

  useEffect(() => {
    let vivant = true;
    api.retenuesSource()
      .then((r) => { if (vivant) setLecture({ etat: "pret", revision: r.revision, retenues: r.retenues }); })
      .catch(() => { if (vivant) setLecture({ etat: "erreur" }); })
      .finally(() => { if (vivant) setEssaiLu(essai); });
    return () => { vivant = false; };
  }, [essai]);

  const ecrire = useCallback((calculer: (retenues: readonly RetenueSourceRecue[]) => ReferenceRetenueSource[]) => {
    const l = courante.current;
    // Pendant une relecture, la révision affichée est périmée : rien n'est enregistré avant la réponse.
    if (l.etat !== "pret" || occupe.current || enRelecture.current) return;
    occupe.current = true;
    setEcriture(true);
    setAvis(null);
    api.ecrireRetenuesSource(l.revision, calculer(l.retenues))
      .then((r) => setLecture({ etat: "pret", revision: r.revision, retenues: r.retenues }))
      .catch((e: unknown) => {
        const statut = e instanceof ErreurGeoData ? e.statut : 0;
        setAvis(statut === 409 ? "conflit" : statut === 422 ? "refusee" : "erreur");
        if (statut === 409) { enRelecture.current = true; setEssai((n) => n + 1); }
      })
      .finally(() => { occupe.current = false; setEcriture(false); });
  }, []);

  return {
    lecture, avis, ecriture, relectureEnCours,
    relire: () => setEssai((n) => n + 1),
    retenir: (ref: ReferenceRetenueSource) => ecrire((r) => ajouterReference(r, ref)),
    retirer: (cle: string) => ecrire((r) => retirerReference(r, cle)),
  };
}
