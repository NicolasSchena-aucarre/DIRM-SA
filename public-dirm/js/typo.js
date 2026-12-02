// Typographie française et sauts de ligne des textes réglés dans Grist (titre, sous-titre, nom de la direction, titres…).
// Une cellule Grist ne permet pas de saisir une espace insécable : le code la place automatiquement.
export const NBSP = "\u00a0";
export const FINE = "\u202f";

// Mots courts qui ne doivent pas rester seuls en fin de ligne (« les financements », « à projets »…), en plus des mots de 1 ou 2 lettres.
const MOTS_COURTS = new Set(["les", "des", "une", "aux", "ces", "ses", "mes", "tes", "nos", "vos", "mon", "ton", "son", "sur", "par"]);

/** Espaces insécables avant « : ; ? ! » et autour des guillemets, et mots courts collés au mot suivant. Idempotent. */
export function typographieFr(texte) {
  let t = String(texte ?? "");
  t = t.replace(/[ \u00a0\u202f]+([?!;])/g, `${FINE}$1`).replace(/[ \u00a0\u202f]+:/g, `${NBSP}:`);
  t = t.replace(/[ \u00a0\u202f]+»/g, `${NBSP}»`).replace(/«[ \u00a0\u202f]+/g, `«${NBSP}`);
  // un mot court (début de texte ou précédé d'une espace, d'une parenthèse ou d'une apostrophe) est collé au mot suivant
  // (deux passages : « de la mer » enchaîne plusieurs mots courts, dont l'espace de gauche est déjà consommée par le mot précédent)
  for (let passe = 0; passe < 2; passe++) {
    t = t.replace(/(^|[\s\u00a0\u202f(«'’])(\p{L}{1,3}) (?=[\p{L}\p{N}])/gu, (m, avant, mot) => (mot.length <= 2 || MOTS_COURTS.has(mot.toLowerCase()) ? `${avant}${mot}${NBSP}` : m));
  }
  return t;
}

/** « a | b » ou un vrai retour à la ligne (Alt+Entrée dans une cellule Grist) = saut de ligne forcé. */
export const lignesDe = (texte) => String(texte ?? "").split(/\s*\|\s*|\r?\n/).map((s) => s.trim()).filter(Boolean);

/** Le même texte sur une seule ligne (titre de l'onglet, PDF…). */
export const surUneLigne = (texte) => typographieFr(lignesDe(texte).join(" "));
