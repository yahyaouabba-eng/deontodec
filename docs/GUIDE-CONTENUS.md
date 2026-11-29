# Mettre à jour les contenus

## Principe

Les contenus sont des **paquets** JSON. L'appli fusionne :
- les paquets intégrés, listés dans `content/index.json` (aujourd'hui `content/officiel.json`, partageable) ;
- les paquets importés par l'utilisateur (Base pédagogique > Importer), stockés sur l'appareil (aujourd'hui le paquet personnel des annales).

Un paquet importé avec le même `pack.id` qu'un paquet déjà présent le remplace. La progression est liée aux identifiants des questions : **ne jamais renuméroter un identifiant existant.**

## Format d'un paquet

```json
{
  "pack": { "id": "officiel-programme", "titre": "…", "version": "2026.11.29", "licence": "partageable | personnel", "avertissement": "…" },
  "programme": [{ "id": "P-A", "titre": "Exercice de la profession", "sous_themes": ["P-A1", "…"] }],
  "chapitres": [{ "id": "P-A1", "titre": "…", "partie": "EC | CAC | commun", "ordre": 1, "theme_id": "P-A", "theme": "…" }],
  "notions":   [{ "id": "N-…", "chapitre_id": "P-A3", "partie": "EC", "titre": "…", "essentiel": "…", "regle": "…",
                 "exceptions": [], "pieges": [], "exemple": "…", "approfondissement": "…", "regles": ["R-…"], "statut": "valide" }],
  "items": [{
    "id": "QN-…", "chapitre_id": "P-A3", "notion_id": "N-…", "partie": "EC", "type": "qcm | qcm_multi | vf | qrc | carte",
    "enonce": "…", "options": [{ "lettre": "A", "texte": "…", "correct": true }],
    "reponse": "…", "grille": ["élément attendu 1", "…"], "explication": "…", "pourquoi_faux": { "A": "…" },
    "refs": [{ "texte": "C. com., art. …", "url": "https://…" }], "regles": ["R-…"],
    "origine": "annale | reformulee | nouvelle", "correction_source": "officielle | autre | pedagogique",
    "statut": "valide | corrige | conteste | a_verifier | sans_corrige | obsolete", "date_verification": "AAAA-MM-JJ",
    "session": { "id": "S-2026N", "label": "Novembre 2026", "n": 3, "format": "QCM" }
  }],
  "sessions": [{ "id": "S-2026N", "label": "Novembre 2026", "annee": 2026, "mois": "N", "format": "QCM", "items": ["Q-2026N-1"] }],
  "regles": [{ "id": "R-…", "texte": "…", "ref_actuelle": "…", "ref_ancienne": "…", "source_url": "…", "date_lecture": "…", "statut": "valide" }],
  "corrections": [{ "id": "Q-2018N-13", "correction_actualisee": "…", "justification": "…", "regles": ["R-…"], "statut": "corrige", "date_verification": "…" }]
}
```

Règles :
- **Statuts** : seuls `valide` et `corrige` entrent dans le parcours validé (réglage « Uniquement le contenu validé »). `sans_corrige` et `obsolete` ne sont jamais proposés à l'entraînement.
- **Corrections** : la couche `corrections` n'écrase jamais la réponse historique (`reponse`, `explication`). L'appli affiche les deux, séparément : « Correction historique » puis « Correction actualisée ».
- Une question QCM n'est jouable que si au moins une option a `"correct": true`. Une QRC ou une carte a besoin d'une `reponse` ou d'une `grille`.

## Régénérer les paquets

Les fichiers de vérification (dossier `contenu/` : `programme-officiel.json`, `registre-verification.json`, `notions-nouvelles.json`, `couverture.json`, `corrections-annales.json`) sont produits par le travail de vérification sur les textes officiels. Pour reconstruire :

```
# Paquet partageable (n'utilise PAS corrections-annales.json)
python3 tools/build_content.py --verif chemin/contenu --out content/officiel.json

# Paquet personnel (annales + corrigés reviser-dec + couche de vérification) : à garder hors du dépôt
python3 tools/build_personal_pack.py --corriges dossier/corriges_txt --sujets dossier/sujets_txt \
        --themes themes.json --verif chemin/contenu --out prive/paquet-personnel.json
```

`build_content.py` s'arrête avec un message si une notion vise une rubrique ou une règle inconnue, si un statut est inconnu ou si un QCM n'a pas de bonne réponse.

Après une régénération : augmenter la version dans `sw.js`, publier, puis réimporter le paquet personnel sur chaque appareil (ou via ☁︎).

## Ajouter une question à la main

1. Choisir la rubrique `P-…` du programme et, si possible, une notion `N-…`.
2. Lire la règle sur le texte officiel en vigueur, l'ajouter au registre (`R-…`, référence actuelle, URL, date de lecture).
3. Écrire la question avec `origine: "nouvelle"`, `correction_source: "pedagogique"`, `statut: "valide"` seulement si la réponse a été vérifiée sur le texte ; sinon `a_verifier`.
4. Régénérer le paquet.

## Signalements

Dans l'appli, le drapeau ⚑ d'une question enregistre un signalement. Base pédagogique > Signalements > Exporter donne un fichier JSON à traiter lors de la prochaine mise à jour.
