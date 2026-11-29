# Publier l'appli sur GitHub Pages

GitHub Pages héberge gratuitement l'appli en HTTPS, ce qui permet de l'installer sur iPhone.

## Ce qui peut être publié, et ce qui ne doit jamais l'être

| Élément | Public ? |
|---|---|
| Code de l'appli (`index.html`, `css/`, `js/`, `sw.js`, `icons/`, `manifest.webmanifest`) | oui |
| `content/officiel.json` (programme, règles lues sur les textes officiels avec leurs références, fiches et questions rédigées pour l'appli) | oui |
| `supabase/schema.sql`, `docs/`, `tools/`, `tests/` | oui |
| **`paquet-personnel.json`** (annales + corrigés reviser-dec) | **NON, jamais** |
| `corrections-annales.json` (contient les corrigés reviser-dec) | **NON, jamais** |
| Sauvegardes de progression `deontodec-sauvegarde-*.json` | non (données personnelles) |

Les corrigés reviser-dec portent la mention « reproduction et diffusion interdites, usage strictement personnel ». Un dépôt GitHub Pages gratuit est **public** : n'y mettez que le contenu de la première partie du tableau. Le `.gitignore` fourni exclut les fichiers personnels, mais vérifiez avant chaque envoi (`git status`).

Les énoncés des sujets officiels sont publiés par le SIEC, mais ils voyagent dans le paquet personnel avec les corrigés : ils ne sont donc pas publiés non plus.

## Étapes

1. Sur github.com : **New repository**, par exemple `deontodec`, visibilité **Public** (GitHub Pages gratuit l'exige pour un compte personnel).
2. Envoyer le dossier de l'appli (sans le paquet personnel) :
   ```
   cd deontodec
   git init
   git add .
   git status            # vérifier qu'aucun fichier personnel n'apparaît
   git commit -m "DéontoDEC 1.0.0"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/deontodec.git
   git push -u origin main
   ```
   Sans ligne de commande : sur la page du dépôt, « Add file > Upload files » et glisser les dossiers, toujours sans le paquet personnel.
3. Dépôt > **Settings > Pages** > Source : « Deploy from a branch », branche `main`, dossier `/ (root)` > Save.
4. Après une à deux minutes, l'appli est en ligne à `https://<votre-compte>.github.io/deontodec/`.
5. Sur iPhone, ouvrir cette adresse dans Safari et l'ajouter à l'écran d'accueil (voir le guide d'installation).

## Mettre à jour l'appli publiée

1. Modifier les fichiers, puis **augmenter la version** dans `sw.js` (`const VERSION = 'deca-1.0.1'`) et dans `js/config.js` (`appVersion`). Sans changement de version, les appareils gardent l'ancienne version en cache.
2. `git add . && git commit -m "…" && git push`.
3. Sur les appareils, l'appli affiche « Mise à jour disponible » : la fermer complètement puis la rouvrir.

## Alternative sans dépôt public

Pour un usage strictement personnel, l'appli peut aussi tourner sur un ordinateur (`python3 -m http.server`) ; l'installation sur iPhone exige en revanche une adresse HTTPS. D'autres hébergeurs statiques gratuits (Cloudflare Pages, Netlify) acceptent un dépôt privé ; les mêmes règles de diffusion s'appliquent.
