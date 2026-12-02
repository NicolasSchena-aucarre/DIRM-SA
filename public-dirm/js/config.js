// Réglages du widget public. Seul fichier à adapter selon l’installation.
export const CONFIG = {
  // Script « API plugin » de Grist. À remplacer par celui de votre instance,
  // par exemple "https://grist.exemple.gouv.fr/grist-plugin-api.js".
  scriptApiGrist: "https://grist.aucarre.tech/grist-plugin-api.js",

  // Tables lues par le widget (identifiants Grist).
  tables: ["Themes", "Sous_themes", "Besoins", "Organismes", "Financements", "Panorama", "Fiches_detaillees", "Appels_a_projets", "Montage_financier", "Textes_communs"],

  // Tables où les deux formulaires du bas de page enregistrent leurs envois.
  tablesEnvoi: { demande: "Demandes_financement", financeur: "Propositions_financeurs" },

  // Envoi des formulaires par un visiteur non connecté : dans Grist, il est en lecture seule et ne peut pas écrire directement.
  // Pour chaque table, créer une vue « Formulaire », la publier, puis recopier ici la clé du lien public
  // (https://…/forms/CLÉ/numéro). adresseApi : l’adresse de l’instance, jusqu’à /o/docs, sans barre finale.
  envoiFormulaires: {
    adresseApi: "https://grist.aucarre.tech/o/docs",
    cles: { Demandes_financement: "bvbM7CVyM57SXsEKgJdfQw", Propositions_financeurs: "cbYd6ApPXxQAFHsQmf9YUW" },
  },

  // Fabrication du PDF : bibliothèque et polices, chargées seulement quand l’usager demande le PDF.
  // Ces deux fichiers sont hébergés avec le widget (dossier vendor/). Une adresse de CDN fonctionnerait aussi,
  // mais chaque visiteur contacterait alors un serveur tiers.
  pdf: { scriptPdfmake: "vendor/pdfmake.min.js", scriptPolices: "vendor/polices-marianne.js" },

  // Une clôture dans ce délai (en jours) donne le statut « Clôture proche ».
  seuilClotureJours: 30,

  // Organismes génériques non affichés devant le nom d’un financement (« Autres – Banque des Territoires » devient « Banque des Territoires »).
  organismesNonAffiches: ["Autres"],

  // Les listes de choix des formulaires (profil, type d’aide, calendrier, type d’organisme, modalité de dépôt) ne sont plus dans ce fichier :
  // elles se gèrent dans Grist, dans les colonnes de type « Choix » des tables Demandes_financement et Propositions_financeurs.
};
