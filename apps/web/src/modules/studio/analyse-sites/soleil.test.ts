import { describe, expect, it } from "vitest";
import { joursCivils } from "./course-affichage";
import { anneeSite, courseSite, dureeSoleil, instantsCivils, type MasqueRecepteur } from "./soleil";

const site={latitude:39.742476,longitude:-105.1786,nord:0};
const debut=Date.parse("2003-10-17T19:30:30Z");
const minute=60000;
const masque=(obstrue:boolean):MasqueRecepteur=>({
  revisionObstacles:"obstacles-1",revisionRecepteur:"recepteur-2",repereVertical:"local-z-1",
  silhouette:{pas:360,hauteurs:[obstrue?90:0],intervalles:[obstrue?[[0,90]]:[]]}
});
describe("Étude solaire 05",()=>{
  it("résout l’heure civile en incluant les deux occurrences et les lacunes",()=>{
    expect(instantsCivils("2024-10-27T02:30","Europe/Paris").map(t=>new Date(t).toISOString()))
      .toEqual(["2024-10-27T00:30:00.000Z","2024-10-27T01:30:00.000Z"]);
    expect(instantsCivils("2024-03-31T02:30","Europe/Paris")).toEqual([]);
    expect(instantsCivils("2024-02-30T12:00","UTC")).toEqual([]);
    expect(instantsCivils("2024-02-29T12:00","bad/zone")).toEqual([]);
    expect(instantsCivils("2024-02-29T12:00","Asia/Kathmandu")).toEqual([Date.parse("2024-02-29T06:15Z")]);
  });
  it("refuse les fuseaux ambigus et les décalages signés",()=>{
    for(const z of ["CST","IST","EST","CST6CDT","+05:30","-05:00","UTC+1","GMT+1","Etc/GMT+5"])
      expect(instantsCivils("2024-02-29T12:00",z),z).toEqual([]);
    expect(instantsCivils("2024-02-29T12:00","UTC")).toEqual([Date.parse("2024-02-29T12:00Z")]);
  });
  it("à un pôle, garde la hauteur et ne donne ni azimut, ni visibilité, ni durée",()=>{
    for(const latitude of [90,-90]){
      const r=courseSite({latitude,longitude:0},debut,debut+minute,1,masque(false));
      expect(r.position.azimut).toBeNull();
      expect(Math.abs(r.position.hauteur)).toBeCloseTo(9.6,0);
      expect(r.points.every(p=>p.azimut===null&&p.visible===null)).toBe(true);
      expect(r.minutesExposees).toBeNull();
    }
    expect(courseSite({latitude:89.9,longitude:0},debut,debut+minute,1).position.azimut).not.toBeNull();
  });
  it("retrouve le cas SPA et conserve l’azimut vrai en tournant le modèle",()=>{
    const r=courseSite(site,debut,debut+minute,1);
    expect(Math.abs(r.position.azimut!-194.34024)).toBeLessThan(.05);
    expect(Math.abs(90-r.position.hauteur-50.11162-.013)).toBeLessThan(.05);
    const tourne=courseSite({...site,nord:90},debut,debut+minute,1);
    expect(tourne.position.azimut).toBe(r.position.azimut);
    expect(tourne.position.direction).not.toEqual(r.position.direction);
    const sansNord=courseSite({latitude:site.latitude,longitude:site.longitude},debut,debut+minute,1);
    expect(sansNord.position.azimut).toBe(r.position.azimut);
    expect(sansNord.provenance.site).not.toHaveProperty("nord");
  });
  it("pondère le dernier pas partiel et distingue données manquantes et occultation",()=>{
    const fin=debut+13*minute;
    const libre=courseSite(site,debut,fin,10,masque(false));
    expect(libre.minutesExposees).toBe(13);
    expect(libre.points).toHaveLength(2);
    expect(courseSite(site,debut,fin,10,masque(true)).minutesExposees).toBe(0);
    expect(courseSite(site,debut,fin,10).minutesExposees).toBeNull();
    expect(()=>courseSite(site,debut,fin,10,{...masque(true),silhouette:{pas:2,intervalles:[],hauteurs:[]}})).toThrow();
    expect(()=>courseSite(site,debut,fin,10,{...masque(true),revisionObstacles:""})).toThrow();
  });
  it("exclut le soleil sous l’horizon et les fenêtres incompatibles",()=>{
    const nuit=Date.parse("2003-10-17T06:00Z");
    expect(courseSite(site,nuit,nuit+minute,1,masque(false)).minutesExposees).toBe(0);
    expect(()=>courseSite(site,debut,debut,1)).toThrow();
    expect(()=>courseSite({...site,latitude:91},debut,debut+minute,1)).toThrow();
  });
});

describe("Provenance et échantillonnage",()=>{
  it("échantillonne six pas de dix minutes sur une heure et cite le site et les révisions",()=>{
    const reference={id:"site-1",revision:2,source:"adresse",hypothese:false};
    const r=courseSite({...site,reference},debut,debut+60*minute,10,masque(false));
    expect(r.methode).toBe("f17-noaa/1");
    expect(r.points.map(p=>p.utc-debut)).toEqual([5,15,25,35,45,55].map(m=>m*minute));
    expect(r.provenance).toEqual({site:{...site,reference},debut,fin:debut+60*minute,pasMinutes:10,
      revisionObstacles:"obstacles-1",revisionRecepteur:"recepteur-2",repereVertical:"local-z-1"});
    expect(courseSite(site,debut,debut+minute,1).provenance).not.toHaveProperty("revisionObstacles");
  });
  it("refuse un pas non entier ou une fenêtre de plus de vingt-cinq heures",()=>{
    expect(()=>courseSite(site,debut,debut+minute,1.5)).toThrow(RangeError);
    expect(()=>courseSite(site,debut,debut+26*60*minute,60)).toThrow(RangeError);
    expect(()=>courseSite({...site,nord:Number.NaN},debut,debut+minute,1)).toThrow(RangeError);
  });
  it("l’année est la somme de ses journées civiles, changements d’heure compris",()=>{
    const jours=joursCivils(2026,"Europe/Zurich")!;
    expect(jours.map(j=>(j.fin-j.debut)/(60*minute)).filter(h=>h!==24)).toEqual([23,25]);
    expect([jours[0]!.mois,jours[31]!.mois,jours[364]!.mois,jours.length]).toEqual([1,2,12,365]);
    const annee=anneeSite(site,jours,60,masque(false));
    const juin=jours.filter(j=>j.mois===6).map(j=>courseSite(site,j.debut,j.fin,60,masque(false)));
    expect(annee.mois[5]).toEqual({mois:6,minutesSoleil:juin.reduce((t,c)=>t+dureeSoleil(c),0),minutesExposees:juin.reduce((t,c)=>t+c.minutesExposees!,0)});
    expect(annee.minutesSoleil).toBe(annee.mois.reduce((t,m)=>t+m.minutesSoleil,0));
    expect(annee.minutesExposees).toBe(annee.minutesSoleil);
    expect(anneeSite(site,jours,60,masque(true)).minutesExposees).toBe(0);
    expect(anneeSite(site,jours,60).minutesExposees).toBeNull();
    // Au pôle, l'azimut n'existe pas : des obstacles saisis ne donnent ni zéro ni durée.
    const pole=anneeSite({...site,latitude:90},jours,60,masque(true));
    expect([pole.minutesExposees,...pole.mois.map(m=>m.minutesExposees)].every(v=>v===null)).toBe(true);
    expect(joursCivils(2026,"bad/zone")).toBeNull();
  });
  it("la durée du soleil pondère le dernier pas partiel",()=>{
    expect(dureeSoleil(courseSite(site,debut,debut+13*minute,10))).toBe(13);
  });
});
