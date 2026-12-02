/**
 * Formats de vidéo du compte. Chaque format apporte ses règles d'écriture, sa durée par défaut, ses
 * ingrédients tirés au hasard (pour varier les sujets) et dit s'il faut chercher des faits réels sur le web.
 * La mise en scène (plans, personnages, caméra) est commune à tous : voir STAGING dans pipeline/story.ts.
 */
export const FORMATS = ["blague", "histoire_vraie", "anecdote", "histoire_inventee", "fantastique"] as const;
export type Format = (typeof FORMATS)[number];

export const STYLES = ["cartoon", "cutout"] as const;
export type Style = (typeof STYLES)[number];

type FormatSpec = {
  label: string;
  /** Durée de voix off visée par défaut (secondes). */
  seconds: number;
  /** Faits réels : Claude cherche sur le web et remplit `sources`. */
  research: boolean;
  /** Style visuel par défaut. */
  style: Style;
  /** Règles d'écriture propres au format (section « L'histoire » du prompt). */
  rules: string;
  /** Ingrédients tirés au hasard quand aucun brief n'est donné. */
  ingredients: (rnd: () => number) => string;
};

const pick = <T,>(list: readonly T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

const JOKE_SITUATIONS = [
  "chez le médecin", "un entretien d'embauche", "un appel au service client", "un repas de famille", "une enceinte connectée qui comprend tout de travers",
  "le GPS de la voiture", "la caisse automatique du supermarché", "un premier rendez-vous", "un cours de sport", "la réunion parents-profs",
  "un vendeur trop insistant", "le contrôleur dans le train", "un voisin bruyant", "un livreur perdu", "le coiffeur", "un escape game",
  "un mariage", "le permis de conduire", "un pharmacien", "une agence immobilière", "la préfecture", "un chat qui juge son maître",
];
const JOKE_KINDS = ["quiproquo", "réponse trop littérale", "renversement final", "escalade absurde", "logique d'enfant imparable", "fausse piste puis punchline", "comique de répétition (3 fois, la 3e dérape)"];

const TRUE_DOMAINS = [
  "une escroquerie historique incroyable", "un exploit de survie", "une coïncidence historique troublante", "une invention née d'une erreur",
  "un animal au destin hors du commun", "une erreur administrative aux conséquences énormes", "un record absurde", "une découverte archéologique inattendue",
  "un sauvetage improbable", "un pari fou tenu", "un objet perdu retrouvé des décennies plus tard", "un personnage historique méconnu",
  "une expérience scientifique qui a mal (ou trop bien) tourné", "une ville ou un village au fonctionnement étrange", "une course ou un match légendaire",
];
const ANECDOTE_DOMAINS = [
  "l'origine surprenante d'un objet du quotidien", "l'origine d'une expression française", "un fait d'histoire de France peu connu", "un fait scientifique contre-intuitif",
  "un animal aux capacités étonnantes", "un fait sur le corps humain", "une loi ancienne absurde", "l'origine d'une marque ou d'un plat", "un fait sur l'espace",
  "un métier disparu étonnant", "une tradition étrange d'un pays", "un détail caché dans un monument célèbre",
];
const STORY_SEEDS = [
  "un mot laissé sur un pare-brise", "un colis livré à la mauvaise adresse", "une photo retrouvée dans un livre d'occasion", "un voisin qu'on n'a jamais vu",
  "un message vocal reçu par erreur", "un objet trouvé dans une veste achetée en friperie", "une place de parking réservée sans raison",
  "un inconnu qui connaît ton prénom", "une dette de 2 euros jamais rendue", "un ticket de caisse avec un message au dos", "un chien qui suit toujours la même personne",
];
const THEMES = [
  "le regret", "la jalousie", "la solitude", "le pardon", "la peur de grandir", "l'avidité", "la honte", "l'amitié",
  "la transmission entre générations", "le deuil", "le besoin d'être vu", "la fierté mal placée", "le courage de dire non", "la gratitude",
];
const MAGIC_OBJECTS = [
  "un ticket de bus", "une machine à laver de laverie", "un répondeur téléphonique", "un parapluie oublié", "une boîte aux lettres",
  "un distributeur de friandises", "une plante verte", "un lampadaire", "un GPS de voiture", "un parcmètre", "une boule à neige",
  "un frigo", "un post-it", "un ascenseur d'immeuble", "un tableau de classe", "un ticket de caisse", "une paire de chaussettes dépareillées",
  "une horloge de gare", "un carnet de coloriage", "un sèche-cheveux", "un baby-foot", "un ticket de loto", "une clé USB",
];
const MAGIC_RULES = [
  "un objet qui exauce, mais prend quelque chose en échange", "le temps qui se comporte bizarrement autour d'un seul endroit",
  "un lieu qui n'existe qu'à une heure précise", "un échange (de voix, d'ombres, de souvenirs, d'années, de chance) entre deux personnes",
  "un petit être qui vit en secret chez quelqu'un", "des ombres ou des reflets qui ont leur propre volonté", "des souvenirs qu'on peut donner, perdre ou vendre",
  "des mots écrits qui deviennent vrais, mais à la lettre", "la météo qui suit les émotions de quelqu'un", "une porte qui ouvre sur un autre moment de la même pièce",
  "des objets perdus qui reviennent avec un message", "un don qui ne marche que pour les autres, jamais pour soi",
  "les gens qui deviennent légèrement transparents quand plus personne ne pense à eux", "une couleur, un son ou une odeur que le héros est le seul à percevoir",
];

export const FORMAT_SPECS: Record<Format, FormatSpec> = {
  blague: {
    label: "Blague / sketch",
    seconds: 35,
    research: false,
    style: "cutout",
    rules: `Une blague jouée en mini-sketch :
- Une situation du quotidien reconnaissable en une seconde, 2 ou 3 personnages, et une chute comique qui surprend (la punchline), éventuellement un petit rebond juste après.
- L'accroche annonce la situation absurde (« Il a voulu se faire rembourser un trognon de pomme. »). Mise en place très rapide, puis escalade. La punchline tombe sur un plan court, seule, avec un cadrage serré ou un effet (shake, flash, sfx impact ou pop).
- Surtout des dialogues entre guillemets, chacun dit par le personnage qui parle (speaker_id). Le narrateur (le premier personnage) ne fait que le lien, en une phrase ou deux.
- Humour bon enfant : pas de vulgarité gratuite, pas de moquerie d'un groupe (origine, religion, handicap, physique), pas de politique. Original : pas une blague connue recopiée, ou alors complètement réinventée.
- Pas de morale obligatoire. Le champ moral résume en une phrase ce qui fait rire ; twist = la punchline.
- La légende (caption) donne envie de taguer quelqu'un.`,
    ingredients: (rnd) => `Situation : ${pick(JOKE_SITUATIONS, rnd)}. Mécanique comique : ${pick(JOKE_KINDS, rnd)}.`,
  },
  histoire_vraie: {
    label: "Histoire vraie",
    seconds: 75,
    research: true,
    style: "cartoon",
    rules: `Une histoire VRAIE, vérifiable, peu connue et surprenante :
- Cherche-la sur le web (WebSearch, WebFetch). Vérifie chaque fait important (dates, lieux, chiffres, noms) sur au moins 2 sources sérieuses. Ne change aucun fait. Ce qui n'est pas documenté (paroles exactes, pensées) est soit évité, soit clairement présenté comme une reconstitution.
- Évite les histoires déjà ultra-virales ; préfère une histoire que la plupart des gens ne connaissent pas.
- Narrateur externe au présent de narration (« En 1932, un fermier australien… »), pas « je ». Les personnages sont les vraies personnes, dessinées en cartoon.
- Pas de personne privée vivante identifiable, pas de drame de moins de 10 ans avec des victimes, rien de diffamatoire : personnes publiques ou historiques, faits établis.
- L'accroche = le fait le plus incroyable, en une phrase. Puis le contexte, les rebondissements, et la fin (ce qu'il est devenu, la leçon ou le chiffre qui laisse sans voix). Le champ moral = la leçon, sans sermon.
- Remplis sources avec les pages réellement consultées (titre et URL). La légende commence par « Histoire vraie » et invite à vérifier en commentaire.`,
    ingredients: (rnd) => `Thème à explorer : ${pick(TRUE_DOMAINS, rnd)}.`,
  },
  anecdote: {
    label: "Anecdote / le saviez-vous",
    seconds: 40,
    research: true,
    style: "cartoon",
    rules: `Une anecdote réelle, courte et surprenante (« le saviez-vous ») :
- Un fait historique, scientifique ou culturel peu connu, vérifié sur le web (WebSearch, WebFetch) sur au moins 2 sources sérieuses. Aucun fait inventé, aucun chiffre approximatif présenté comme exact.
- Racontée comme une mini-histoire : un paradoxe ou un fait étonnant en accroche, le contexte en 3 ou 4 plans, puis le détail qui étonne (la chute).
- Narrateur externe, ton complice et rythmé. Le champ moral = ce qu'on retient en une phrase.
- Remplis sources avec les pages réellement consultées (titre et URL). La légende pose une question pour faire réagir.`,
    ingredients: (rnd) => `Domaine : ${pick(ANECDOTE_DOMAINS, rnd)}.`,
  },
  histoire_inventee: {
    label: "Histoire inventée",
    seconds: 75,
    research: false,
    style: "cartoon",
    rules: `Une histoire inventée, réaliste (pas de magie), racontée comme une anecdote vécue :
- Originale : pas une légende urbaine connue, pas l'intrigue d'un film, d'une série ou d'un livre existants. Imagine en silence 5 idées et garde la plus inattendue.
- Un narrateur raconte à la première personne : étrange, émouvant ou drôle, toujours humain.
- Structure : accroche → mise en place express (2-3 phrases) → montée de tension par petites découvertes concrètes → fausse piste → LA CHUTE → la morale.
- La chute est une vraie révélation préparée par des indices visibles plus tôt (un objet, une phrase, un détail sur une affiche). Pas de « c'était un rêve », pas de fantôme.
- La morale arrive dans les 2 dernières phrases, en une phrase courte, tirée de l'histoire.
- C'est une fiction : la légende le dit (ex. « Histoire inventée… ou pas ? » ou le hashtag #fiction).`,
    ingredients: (rnd) => `Point de départ : ${pick(STORY_SEEDS, rnd)}. Thème de la morale : ${pick(THEMES, rnd)}.`,
  },
  fantastique: {
    label: "Conte fantastique",
    seconds: 80,
    research: false,
    style: "cartoon",
    rules: `Un conte fantastique moderne, raconté comme une anecdote vécue :
- Originale : pas l'intrigue d'un film, d'une série, d'un livre ou d'un conte existants. Imagine en silence 5 idées et garde la plus inattendue.
- Réalisme magique : un quotidien français très concret dans lequel UNE seule chose fantastique existe. Elle a une règle claire (ce qu'elle permet, et son prix ou sa limite), posée dans les 15 premières secondes et respectée jusqu'au bout. Personne n'explique la magie par la science. Remplis magic_rule.
- Interdits, trop vus : le rêve, « il était mort depuis le début », la boucle temporelle classique, les trois vœux, vampires, zombies, sorcières à balai, extraterrestres, « c'était une simulation », le miroir maudit, la poupée hantée.
- Narrateur à la première personne. Le fantastique sert une émotion humaine, pas l'inverse.
- Structure : accroche (une situation impossible en une phrase) → la règle magique → le narrateur s'en sert, ça marche, puis ça déraille → fausse piste → LA CHUTE qui retourne la règle ou sa source, préparée par des indices → la morale en une phrase dans les 2 dernières phrases.
- La magie se voit : fx sur les plans où elle agit, sfx magic quand elle se manifeste. Un être fantastique a look.magic = ghost, tiny ou glow.`,
    ingredients: (rnd) =>
      `Objet du quotidien : ${pick(MAGIC_OBJECTS, rnd)}. Type de magie : ${pick(MAGIC_RULES, rnd)}. Thème de la morale : ${pick(THEMES, rnd)}.`,
  },
};

/** Lit un format écrit librement (« histoire vraie », « Blague »…) ; null si inconnu. */
export function parseFormat(s: string | undefined): Format | null {
  if (!s) return null;
  const k = s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
  if ((FORMATS as readonly string[]).includes(k)) return k as Format;
  const aliases: Record<string, Format> = {
    joke: "blague", sketch: "blague", humour: "blague", vraie: "histoire_vraie", true_story: "histoire_vraie", fait_divers: "histoire_vraie",
    le_saviez_vous: "anecdote", fact: "anecdote", inventee: "histoire_inventee", fiction: "histoire_inventee", story: "histoire_inventee",
    magie: "fantastique", fantasy: "fantastique", conte: "fantastique",
  };
  return aliases[k] ?? null;
}

export function parseStyle(s: string | undefined): Style | null {
  const k = (s ?? "").toLowerCase().trim();
  if ((STYLES as readonly string[]).includes(k)) return k as Style;
  if (/papier|paper|decoup|découp|cut/.test(k)) return "cutout";
  return null;
}
