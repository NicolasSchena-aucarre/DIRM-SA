// PDF de la sélection (pdfmake, chargé seulement au clic). Reprend les thèmes et besoins cochés.
import { appelsConcernes, calendrierAppel, pluriel } from "./modele.js";
import { analyser } from "./markdown.js";
import { FINE, REGLAGES_DEFAUT } from "./reglages.js";
import { lignesDe, surUneLigne } from "./typo.js";

const BLEU = "#000091";
const GRIS = "#666666";
const FOND = "#f6f6f6";
const TRAIT = "#dddddd";
const COULEURS_STATUT = { "Ouvert": "#18753c", "Clôture proche": "#b34000", "Au fil de l’eau": "#0063cb", "À venir": "#6e445a", "Annoncé": "#6e445a", "Clos": GRIS };

// ---------- Chargement de la bibliothèque et des polices ----------

function chargerScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Impossible de charger ${src}`));
    document.head.append(s);
  });
}

let pret = null;
export function chargerPdfmake(cfg) {
  if (!pret) {
    pret = (async () => {
      if (!window.pdfMake) await chargerScript(cfg.scriptPdfmake);
      if (!window.POLICES_MARIANNE) await chargerScript(cfg.scriptPolices);
      window.pdfMake.addVirtualFileSystem(window.POLICES_MARIANNE);
      window.pdfMake.addFonts({ Marianne: { normal: "Marianne-Regular.ttf", bold: "Marianne-Bold.ttf", italics: "Marianne-Regular_Italic.ttf", bolditalics: "Marianne-Bold_Italic.ttf" } });
    })().catch((e) => { pret = null; throw e; });
  }
  return pret;
}

// ---------- Texte ----------

// Seuls les caractères de la police Marianne embarquée sont conservés (pas de carré vide dans le PDF).
const CARACTERE_OK = /[\n\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u0178\u021b\u2010\u2011\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2192\u202f\u2082\u2083\u2264\u2265]/;
export function nettoyer(s) {
  return Array.from(String(s ?? "").replaceAll("\r", "")).filter((c) => CARACTERE_OK.test(c)).join("");
}

const lien = (texte, url, extra = {}) => ({ text: nettoyer(texte), link: url, color: BLEU, decoration: "underline", ...extra });

// Morceau de texte du Markdown commun (voir markdown.js) → texte pdfmake.
const morceauPdf = (x, base) => (x.saut ? { text: "\n" } : {
  ...base,
  text: nettoyer(x.texte),
  ...(x.gras ? { bold: true } : {}),
  ...(x.italique ? { italics: true } : {}),
  ...(x.souligne ? { decoration: "underline" } : {}),
  ...(x.surligne ? { background: "#fceeac" } : {}),
  ...(x.lien ? { link: x.lien, color: BLEU, decoration: "underline" } : {}),
});

/** Markdown (intertitres, paragraphes, listes, gras, italique, souligné, surligné, liens) → blocs pdfmake. `justifie` : paragraphes justifiés. */
export function blocs(texte, base = {}, marge = [0, 0, 0, 4], { justifie = false } = {}) {
  const alignement = justifie ? { alignment: "justify" } : {};
  return analyser(nettoyer(texte)).map((b) => {
    if (b.type === "titre") return { text: b.morceaux.map((m) => morceauPdf(m, base)), bold: true, fontSize: [11.5, 10.5, 10][b.niveau - 1], margin: [0, 8, 0, 3] };
    if (b.type === "p") return { text: b.morceaux.map((m) => morceauPdf(m, base)), margin: marge, ...alignement };
    return { [b.type]: b.elements.map((e) => ({ text: e.map((m) => morceauPdf(m, base)) })), margin: marge, ...alignement };
  });
}

const cellule = (texte, base = {}) => ({ stack: texte ? blocs(texte, base, [0, 0, 0, 3]) : [{ text: "" }] });
const entete = (texte) => ({ text: texte, bold: true, fillColor: FOND });

const miseEnPageTableau = {
  hLineColor: () => TRAIT,
  vLineColor: () => TRAIT,
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  paddingLeft: () => 6,
  paddingRight: () => 6,
  paddingTop: () => 4,
  paddingBottom: () => 2,
};

// Un titre ne reste jamais seul en bas de page : on le lie à son tableau quand celui-ci est court.
const lier = (titres, tableau, nbLignes) => (nbLignes <= 14 ? [{ stack: [...titres, tableau], unbreakable: true }] : [...titres, tableau]);

function titre(texte, niveau, extra = {}) {
  const styles = { 1: { fontSize: 20, bold: true, margin: [0, 0, 0, 10] }, 2: { fontSize: 14, bold: true, margin: [0, 16, 0, 6], color: BLEU }, 3: { fontSize: 11.5, bold: true, margin: [0, 12, 0, 4] } };
  return { text: nettoyer(texte), ...styles[niveau], ...(niveau > 1 ? { headlineLevel: 1 } : {}), ...extra };
}

// ---------- Sections ----------

function elementFinancement(l) {
  if (l.liens.length === 1) return { text: nettoyer(l.nom), link: l.liens[0].url, color: BLEU, decoration: "underline" };
  if (l.liens.length > 1) {
    return { stack: [{ text: nettoyer(l.nom) }, { ul: l.liens.map((k) => lien(k.libelle, k.url, { fontSize: 8.5 })), margin: [8, 2, 0, 0] }], margin: [0, 0, 0, 2] };
  }
  return { text: nettoyer(l.nom) };
}

function tableFinancements(M, theme, besoinsTheme) {
  const lignes = besoinsTheme.map((b) => {
    const ls = M.lignes.filter((l) => l.theme === theme.id && l.besoins.includes(b.id));
    return [{ text: nettoyer(b.libelle), bold: true }, ls.length ? { ul: ls.map(elementFinancement), margin: [0, 0, 0, 2] } : { text: M.tx("message_aucun_financement_besoin"), color: GRIS }];
  });
  return { table: { headerRows: 1, widths: ["34%", "*"], body: [[entete(M.tx("entete_besoin")), entete(M.tx("entete_financements"))], ...lignes] }, layout: miseEnPageTableau, fontSize: 9.5 };
}

function sectionPanorama(M, lignes, titreSection) {
  const groupes = new Map();
  for (const l of lignes) groupes.set(l.sousTheme, [...(groupes.get(l.sousTheme) ?? []), l]);
  const ordonnes = [...groupes.entries()].sort((a, b) => (M.sousThemes.get(a[0])?.ordre ?? 0) - (M.sousThemes.get(b[0])?.ordre ?? 0));
  return ordonnes.flatMap(([id, ls], i) => lier([...(i === 0 ? [titreSection] : []), titre(M.sousThemes.get(id)?.titre || M.tx("pdf_autres_financements"), 3)],
    { table: { headerRows: 1, widths: ["22%", "26%", "26%", "26%"], body: [[entete(M.tx("libelle_dispositif")), entete(M.tx("libelle_a_utiliser")), entete(M.tx("libelle_fonctionnement")), entete(M.tx("libelle_acces"))],
      ...ls.map((l) => [{ text: nettoyer(l.nom), bold: true }, cellule(l.aUtiliser), cellule(l.fonctionnement), cellule(l.acces)])] }, layout: miseEnPageTableau, fontSize: 8.5 }, ls.length));
}

function tableAppels(M, appels, aujourdhui) {
  const lignes = appels.map((a) => {
    const cal = calendrierAppel(a, aujourdhui, M.tx);
    const clos = a.statut === "Clos";
    const fond = clos ? "#eeeeee" : null;
    return [
      { stack: [a.lien ? lien(a.nom, a.lien) : { text: nettoyer(a.nom) }, ...(a.financeur ? [{ text: nettoyer(`${M.tx("libelle_dispositif")}${FINE}: ${a.financeur}`), fontSize: 8, color: GRIS }] : [])], fillColor: fond },
      { text: nettoyer(a.statut), bold: true, color: COULEURS_STATUT[a.statut] ?? GRIS, fillColor: fond },
      { stack: [{ text: nettoyer(cal.date).replaceAll("\u00a0", " ") }, ...(cal.delai ? [{ text: nettoyer(cal.delai).replaceAll("\u00a0", " "), fontSize: 8, color: GRIS }] : [])], fillColor: fond },
      { stack: [...(a.texte ? blocs(a.texte, { fontSize: 8.5 }, [0, 0, 0, 3]) : []), ...(a.conditions ? [{ text: M.tx("libelle_conditions_pdf"), bold: true, fontSize: 8.5, margin: [0, 2, 0, 2] }, ...blocs(a.conditions, { fontSize: 8.5 }, [0, 0, 0, 3])] : [])], fillColor: fond },
    ];
  });
  return { table: { headerRows: 1, widths: ["26%", "12%", "22%", "*"], body: [[entete(M.tx("entete_appel")), entete(M.tx("entete_statut")), entete(M.tx("entete_calendrier")), entete(M.tx("entete_objet"))], ...lignes] }, layout: miseEnPageTableau, fontSize: 9 };
}

function fichesDetaillees(M, lignes) {
  return lignes.flatMap((l) => {
    const rubriques = l.fiche?.rubriques ?? [];
    const rang = (libelle, contenu) => [{ text: libelle, bold: true, fillColor: FOND }, contenu];
    const lignesFiche = rubriques.filter((r) => r.cle !== "Exemple_de_projet").map((r) => rang(r.libelle, cellule(r.texte)));
    // Mêmes deux espaces que sur la page : sources du financement, puis exemples de projets financés.
    if (l.liens.length) lignesFiche.push(rang(M.tx("libelle_liens"), { ul: l.liens.map((k) => lien(k.libelle, k.url)) }));
    for (const r of rubriques.filter((x) => x.cle === "Exemple_de_projet")) {
      lignesFiche.push(rang(r.libelle, { stack: [...(r.texte ? blocs(r.texte, {}, [0, 0, 0, 3]) : []), ...(r.liens.length ? [{ ul: r.liens.map((k) => lien(k.libelle, k.url)) }] : [])] }));
    }
    if (!lignesFiche.length) return [];
    // Le titre de la fiche est la ligne d’en-tête du tableau : il ne reste pas seul en bas de page et se répète si la fiche change de page.
    const enTete = [{ text: nettoyer(l.nom), bold: true, fontSize: 10.5, colSpan: 2, fillColor: "#e3e3fd" }, {}];
    return [{ table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: [105, "*"], body: [enTete, ...lignesFiche] }, layout: miseEnPageTableau, fontSize: 9, margin: [0, 8, 0, 0] }];
  });
}

function sectionTheme(M, theme, besoinsSel, aujourdhui, premier) {
  const besoinsTheme = (M.besoinsParTheme.get(theme.id) ?? []).filter((b) => besoinsSel.has(b.id));
  const lignes = M.lignes.filter((l) => l.theme === theme.id && l.besoins.some((b) => besoinsSel.has(b)));
  const sigles = String(theme.Sigles_utiles ?? "").split(";").map((s) => s.trim()).filter(Boolean);
  const appels = appelsConcernes(M, new Set([theme.id]), new Set(besoinsTheme.map((b) => b.id)));
  const questions = M.montage.filter((q) => q.theme === theme.id);
  const contenu = [titre(theme.Nom, 1, premier ? { margin: [0, 24, 0, 10] } : { pageBreak: "before" }), ...blocs(String(theme.Description ?? ""), {}, [0, 0, 0, 6], { justifie: true })];
  if (sigles.length) contenu.push({ text: M.tx("libelle_sigles"), bold: true, fontSize: 9, margin: [0, 4, 0, 2] }, { ul: sigles.map((s) => nettoyer(s)), fontSize: 8.5, color: GRIS });
  if (questions.length) {
    const blocsQuestions = questions.map((q) => ({ stack: [{ text: nettoyer(q.question), bold: true, margin: [0, 6, 0, 2] }, ...blocs(q.reponse, { fontSize: 9.5 }, [0, 0, 0, 4], { justifie: true })], unbreakable: true }));
    contenu.push({ stack: [titre(M.tx("libelle_montage"), 2), blocsQuestions[0]], unbreakable: true }, ...blocsQuestions.slice(1));
  }
  contenu.push(...lier([titre(M.tx("pdf_titre_besoins"), 2)], tableFinancements(M, theme, besoinsTheme), besoinsTheme.length));
  if (lignes.length) contenu.push(...sectionPanorama(M, lignes, titre(M.tx("pdf_titre_panorama"), 2)));
  contenu.push(...lier([titre(M.reglage("titre_zoom_appels"), 2), ...(appels.length ? [{ text: nettoyer(M.reglage("intro_zoom_appels")), fontSize: 9, color: GRIS, margin: [0, 0, 0, 6] }] : [])],
    appels.length ? tableAppels(M, appels, aujourdhui) : { text: M.tx("message_aucun_appel"), color: GRIS }, appels.length));
  const fiches = fichesDetaillees(M, lignes);
  if (fiches.length) contenu.push({ stack: [titre(M.tx("pdf_titre_fiches"), 2), fiches[0]], unbreakable: true }, ...fiches.slice(1));
  return contenu;
}

// ---------- Document ----------

const dateFr = (d) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" }).format(d);

async function texteDe(url) {
  try { const r = await fetch(url); return r.ok ? await r.text() : null; } catch { return null; }
}
async function imageDe(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") ?? "image/png").split(";")[0].trim();
    if (!/^image\/(png|jpeg)$/.test(type)) return null; // pdfmake ne lit que le PNG et le JPEG
    const octets = new Uint8Array(await r.arrayBuffer());
    let bin = "";
    for (const o of octets) bin += String.fromCharCode(o);
    return `data:${type};base64,${btoa(bin)}`;
  } catch { return null; }
}

/** Logo du PDF : l'adresse réglée dans Paramétrages (SVG, PNG ou JPEG), sinon le logo livré avec le widget. */
async function logoPdf(url, defaut) {
  for (const u of [url, defaut]) {
    if (!u) continue;
    if (/\.svg(\?|#|$)/i.test(u)) {
      const svg = await texteDe(u);
      if (svg) return { svg };
    } else {
      const image = await imageDe(u);
      if (image) return { image };
    }
  }
  return null;
}
const imagePdf = (logo, largeur) => (logo.svg ? { svg: logo.svg, width: largeur } : { image: logo.image, width: largeur });

export function construireDocument(M, themesSel, besoinsSel, aujourdhui, images = {}, facade = "") {
  const themes = M.themes.filter((t) => themesSel.has(t.id));
  const recap = themes.map((t) => {
    const bes = (M.besoinsParTheme.get(t.id) ?? []).filter((b) => besoinsSel.has(b.id));
    return { stack: [{ text: nettoyer(t.Nom), bold: true, margin: [0, 6, 0, 2] }, { ul: bes.map((b) => nettoyer(b.libelle)), fontSize: 9.5 }] };
  });
  const avert = M.textes.bandeau_avertissement ? [{ stack: [{ table: { widths: ["*"], body: [[{ stack: [{ text: nettoyer(M.reglage("titre_avertissement")), bold: true, margin: [0, 0, 0, 4] }, ...blocs(M.textes.bandeau_avertissement, { fontSize: 8.5 }, [0, 0, 0, 4], { justifie: true })], fillColor: FOND, margin: [6, 6, 6, 3] }]] }, layout: { ...miseEnPageTableau, hLineWidth: () => 0.5 } }], unbreakable: true, margin: [0, 20, 0, 0] }] : [];
  const garde = [
    { columns: [
      { stack: [images.marianne ? imagePdf(images.marianne, 84) : { text: "" }, { text: nettoyer(lignesDe(M.reglage("marque_intitule")).map((s) => s.toUpperCase()).join("\n")), bold: true, fontSize: 11, margin: [0, 4, 0, 0] }], width: "*" },
      images.dsf ? { ...imagePdf(images.dsf, 130), width: 130 } : { text: "", width: 130 },
    ] },
    { text: nettoyer(surUneLigne(M.reglage("titre_page"))), fontSize: 24, bold: true, margin: [0, 40, 0, 10] },
    { text: nettoyer(M.tx("pdf_pied_date", { date: dateFr(aujourdhui) })), color: GRIS, margin: [0, 0, 0, 24] },
    { text: nettoyer(M.tx("pdf_selection")), fontSize: 14, bold: true, color: BLEU, margin: [0, 0, 0, 4] },
    ...(facade ? [{ text: nettoyer(`${M.tx("pdf_facade")}${FINE}: ${facade}`), margin: [0, 4, 0, 0] }] : []),
    ...recap,
    ...avert,
  ];
  const contenu = [...garde, ...themes.flatMap((t, i) => sectionTheme(M, t, besoinsSel, aujourdhui, i === 0))];
  return {
    pageSize: "A4",
    pageMargins: [40, 52, 40, 48],
    defaultStyle: { font: "Marianne", fontSize: 10, lineHeight: 1.15 },
    info: { title: nettoyer(surUneLigne(M.reglage("titre_page"))), subject: "Sélection de thèmes et de besoins", creator: "DIRM Sud-Atlantique", keywords: "financements, appels à projets, DSF, Sud-Atlantique" },
    header: (page) => (page === 1 ? null : { text: nettoyer(M.tx("pdf_entete_page")), fontSize: 8, color: GRIS, margin: [40, 24, 40, 0] }),
    footer: (page, total) => ({ columns: [{ text: nettoyer(M.tx("pdf_pied_date", { date: dateFr(aujourdhui) })), fontSize: 8, color: GRIS }, { text: nettoyer(M.tx("pdf_pied_page", { page, total })), fontSize: 8, color: GRIS, alignment: "right" }], margin: [40, 0, 40, 0] }),
    pageBreakBefore: (noeud, suivants) => Boolean(noeud.headlineLevel === 1 && suivants.length === 0),
    content: contenu,
  };
}

export async function genererPdf({ M, themesSel, besoinsSel, aujourdhui = new Date(), config, facade = "" }) {
  await chargerPdfmake(config);
  const [marianne, dsf] = await Promise.all([logoPdf(M.reglage("logo_marianne_url"), REGLAGES_DEFAUT.logo_marianne_url), logoPdf(M.reglage("logo_dsf_url"), REGLAGES_DEFAUT.logo_dsf_url)]);
  const definition = construireDocument(M, themesSel, besoinsSel, aujourdhui, { marianne, dsf }, facade);
  const blob = await window.pdfMake.createPdf(definition).getBlob();
  const texteBrut = new TextDecoder("latin1").decode(await blob.arrayBuffer());
  const pages = (texteBrut.match(/\/Type\s*\/Page(?![a-z])/g) ?? []).length;
  const jour = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(aujourdhui);
  return { blob, pages, taille: blob.size, nom: `financements-dsf-sud-atlantique-${jour}.pdf`, date: dateFr(aujourdhui), libelle: pluriel(pages, "page", "pages") };
}
