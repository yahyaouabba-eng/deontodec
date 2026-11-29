# DéontoDEC

Application de révision de l'**épreuve 1 du DEC** (réglementation professionnelle et déontologie de l'expert-comptable et du commissaire aux comptes), session de mai 2027.

- Application web installable (PWA) : iPhone (Safari, « Sur l'écran d'accueil »), Windows (Edge ou Chrome, « Installer »), tout navigateur récent.
- Fonctionne **hors ligne** après la première ouverture. Gratuite, sans publicité, sans IA au quotidien.
- Progression enregistrée sur l'appareil (IndexedDB), synchronisation facultative entre appareils et comptes sur invitation (Supabase, offre gratuite).
- Aucune dépendance, aucune étape de compilation : HTML, CSS et JavaScript (modules ES).

## Démarrer

```
python3 -m http.server 8000      # dans ce dossier
```
puis ouvrir http://localhost:8000. Voir [docs/GUIDE-INSTALLATION.md](docs/GUIDE-INSTALLATION.md).

## Contenus

| Paquet | Fichier | Diffusion |
|---|---|---|
| Programme officiel, 110 règles (107 vérifiées), 44 fiches, 94 questions nouvelles | `content/officiel.json` (intégré) | partageable |
| Annales 2018-2026 (341 questions) avec corrigés reviser-dec et couche de vérification | `paquet-personnel.json` (importé dans l'appli) | **personnel : ne jamais publier** |

Le paquet personnel n'est **pas** dans ce dossier et ne doit jamais être ajouté à un dépôt public : les corrigés reviser-dec portent la mention « reproduction et diffusion interdites, usage strictement personnel ». Le fichier `.gitignore` l'exclut.

## Documentation

- [Installation (iPhone, Windows, synchronisation)](docs/GUIDE-INSTALLATION.md)
- [Publication sur GitHub Pages](docs/GUIDE-PUBLICATION-GITHUB-PAGES.md)
- [Mettre à jour les contenus](docs/GUIDE-CONTENUS.md)
- [Guide d'utilisation et calcul des indicateurs](docs/GUIDE-UTILISATEUR.md)
- [Rapport de tests](docs/RAPPORT-TESTS.md)
- [Traçabilité des sources](docs/TRACABILITE-SOURCES.md)
- [Limites connues](docs/LIMITES.md)

## Structure

```
index.html, manifest.webmanifest, sw.js   coquille de l'appli, installation, hors ligne
css/app.css                                styles (clair / sombre, téléphone / bureau)
js/app.js                                  démarrage, routage, navigation
js/engine.js                               moteur : séances, notation, maîtrise, erreurs, examens, XP
js/fsrs.js                                 répétition espacée FSRS-4.5
js/content.js                              chargement et fusion des paquets de contenu
js/db.js, js/sync.js, js/config.js         stockage local, synchronisation Supabase, configuration
js/views/*.js                              écrans
content/                                   paquets intégrés (partageables)
supabase/schema.sql                        tables et règles d'accès de la synchronisation
tools/                                     génération des paquets à partir des fichiers de vérification
tests/                                     tests automatisés (Chromium, PostgreSQL)
docs/                                      guides et rapports
```
