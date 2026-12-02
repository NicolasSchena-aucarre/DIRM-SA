// Markdown limité, partagé par la page (rendu DOM) et le PDF (voir pdf.js).
// Syntaxe prise en charge :
//   # Intertitre, ## Intertitre, ### Intertitre
//   paragraphes (ligne vide entre deux) ; un simple retour à la ligne reste un retour à la ligne
//   - élément de liste, * élément de liste, 1. élément de liste numérotée
//   **gras**, *italique* ou _italique_, ++souligné++, ==surligné==
//   [libellé](https://adresse) ; les adresses https://… et les courriels nus deviennent des liens
// Le texte n'est jamais interprété comme du HTML : seuls des éléments sûrs sont construits.
import { h, lienExterne } from "./dom.js";

const STYLES = ["gras", "italique", "souligne", "surligne"];
const FIN_URL = /[.,;:!?»”’'")\]]+$/;

/** Découpe une ligne en morceaux de texte avec leur mise en forme. */
export function analyserLigne(texte) {
  const sortie = [];
  const actif = { gras: false, italique: false, souligne: false, surligne: false };
  let tampon = "";
  const styles = () => Object.fromEntries(STYLES.filter((s) => actif[s]).map((s) => [s, true]));
  const vider = () => {
    if (tampon) sortie.push({ texte: tampon, ...styles() });
    tampon = "";
  };
  const t = String(texte ?? "");
  const debutMot = (i) => i === 0 || /[\s([«“"'’]/.test(t[i - 1]);
  const finMot = (i) => i >= t.length || /[\s)\].,;:!?»”"'’]/.test(t[i]);
  let i = 0;
  while (i < t.length) {
    const reste = t.slice(i);
    // [libellé](https://adresse)
    let m = reste[0] === "[" ? /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/.exec(reste) : null;
    if (m) {
      vider();
      sortie.push({ texte: m[1], lien: m[2], ...styles() });
      i += m[0].length;
      continue;
    }
    // adresse nue
    if (reste.startsWith("http") && debutMot(i)) {
      m = /^https?:\/\/[^\s<>]+/.exec(reste);
      if (m) {
        const url = m[0].replace(FIN_URL, "");
        if (/^https?:\/\/[^\s/]+\.[^\s/]+/.test(url)) {
          vider();
          sortie.push({ texte: url, lien: url, ...styles() });
          i += url.length;
          continue;
        }
      }
    }
    // courriel nu
    if (/[A-Za-z0-9]/.test(reste[0]) && debutMot(i)) {
      m = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/.exec(reste);
      if (m) {
        vider();
        sortie.push({ texte: m[0], lien: `mailto:${m[0]}`, ...styles() });
        i += m[0].length;
        continue;
      }
    }
    // marqueurs de mise en forme : ouverts seulement si un marqueur de fermeture suit
    let trouve = false;
    for (const [marque, cle] of [["**", "gras"], ["++", "souligne"], ["==", "surligne"], ["*", "italique"], ["_", "italique"]]) {
      if (!reste.startsWith(marque)) continue;
      const apres = i + marque.length;
      if (actif[cle]) {
        if (marque === "_" && !finMot(apres)) continue; // « _ » ne ferme qu'en fin de mot
        vider();
        actif[cle] = false;
      } else {
        if (marque === "_" && !(debutMot(i) && apres < t.length && !/\s/.test(t[apres]))) continue;
        if (marque === "*" && (apres >= t.length || /\s/.test(t[apres]))) continue; // « * » suivi d'une espace : pas un marqueur
        if (t.indexOf(marque, apres + 1) === -1) continue;
        vider();
        actif[cle] = true;
      }
      i = apres;
      trouve = true;
      break;
    }
    if (trouve) continue;
    if (reste.startsWith("  \n")) {
      vider();
      sortie.push({ saut: true });
      i += 3;
      continue;
    }
    tampon += t[i];
    i += 1;
  }
  vider();
  return sortie;
}

/** Texte Markdown -> blocs : { type: "titre", niveau, morceaux } | { type: "p", morceaux } | { type: "ul" | "ol", elements: [morceaux] }. */
export function analyser(texte) {
  const lignes = String(texte ?? "").replace(/\r/g, "").split("\n");
  const blocs = [];
  let para = [];
  let liste = null;
  const finPara = () => {
    if (para.length) {
      // Un retour à la ligne dans un paragraphe est conservé (comme dans le champ de saisie de Grist).
      const t = para.map(({ s }, i) => s + (i < para.length - 1 ? "  \n" : "")).join("");
      blocs.push({ type: "p", morceaux: analyserLigne(t) });
    }
    para = [];
  };
  const finListe = () => {
    if (liste) blocs.push(liste);
    liste = null;
  };
  for (const brute of lignes) {
    if (!brute.trim()) {
      finPara();
      finListe();
      continue;
    }
    let m = /^(#{1,3})\s+(.+)$/.exec(brute.trim());
    if (m) {
      finPara();
      finListe();
      blocs.push({ type: "titre", niveau: m[1].length, morceaux: analyserLigne(m[2].trim()) });
      continue;
    }
    m = /^\s*(?:([-*•])|(\d+)[.)])\s+(.+)$/.exec(brute);
    if (m) {
      finPara();
      const type = m[2] ? "ol" : "ul";
      if (!liste || liste.type !== type) {
        finListe();
        liste = { type, elements: [] };
      }
      liste.elements.push(analyserLigne(m[3].trim()));
      continue;
    }
    finListe();
    para.push({ s: brute.trim(), dur: /\S {2,}$/.test(brute) });
  }
  finPara();
  finListe();
  return blocs;
}

/** Morceaux -> noeuds DOM (liens https dans un nouvel onglet, courriels en « mailto: »). */
export function noeuds(morceaux) {
  return morceaux.map((x) => {
    if (x.saut) return h("br");
    let n = x.lien ? (x.lien.startsWith("mailto:") ? h("a", { href: x.lien }, x.texte) : lienExterne(x.lien, x.texte)) : x.texte;
    if (x.surligne) n = h("mark", { class: "pub-md-surligne" }, n);
    if (x.souligne) n = h("span", { class: "pub-md-souligne" }, n);
    if (x.italique) n = h("em", {}, n);
    if (x.gras) n = h("strong", {}, n);
    return n;
  });
}

/**
 * Markdown -> liste de noeuds DOM. `niveauTitre` = niveau du premier intertitre (# donne h{niveauTitre}).
 * Les classes sont à poser par l'appelant sur le conteneur.
 */
export function rendre(texte, { niveauTitre = 3, classeParagraphe = false } = {}) {
  return analyser(texte).map((b) => {
    if (b.type === "titre") return h(`h${Math.min(6, niveauTitre + b.niveau - 1)}`, { class: "pub-md-titre" }, noeuds(b.morceaux));
    if (b.type === "p") return h("p", { class: classeParagraphe }, noeuds(b.morceaux));
    return h(b.type, {}, b.elements.map((e) => h("li", {}, noeuds(e))));
  });
}
