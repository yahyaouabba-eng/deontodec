# Rapport de tests

Tests exécutés le 29 novembre 2026, puis relancés en entier sur les versions 1.0.1 et 1.0.2 (contenu vérifié v4, défilement express) avec les mêmes résultats, dans l'environnement de développement (Linux), avec Chromium (Playwright) et PostgreSQL 16. **Aucun test n'a été fait sur un vrai iPhone, sur Windows, ni sur un vrai projet Supabase** (voir « Ce qui n'a pas été testé »).

## Résumé

| Série | Fichier | Résultat |
|---|---|---|
| Moteur (FSRS, contenus, séances, maîtrise, erreurs, examens) | `tests/unit.mjs` | **27 / 27 réussis** |
| Parcours complet, écran iPhone 13 émulé + bureau 1366 px | `tests/e2e.mjs` | **11 / 11 réussis** |
| Toutes les pages (25 adresses), erreurs JavaScript | `tests/smoke.mjs` | **25 / 25 affichées, aucune erreur console** |
| Défilement express : geste tactile (toucher, glisser, relâcher) sur iPhone 13 émulé, comptage, retour arrière, chargement continu, filtre | `tests/feed.mjs` | **11 / 11 réussis** |
| Synchronisation entre deux appareils, comptes séparés (faux serveur Supabase) | `tests/sync.mjs` + `tests/mock-supabase.mjs` | **15 / 15 réussis** |
| Schéma Supabase : invitations, plafond, isolement des données (RLS) | `tests/schema_test.sql` | **14 / 14 réussis** |

## Détail

### Moteur (`tests/unit.mjs`)
FSRS : intervalle = stabilité à 90 % de rétention ; R(S) = 0,9 ; stabilité initiale ; hausse après réussite, baisse et retour à 10 min après oubli ; ordre facile > correct > difficile ; plafond 365 j.
Contenus : paquet sans en-tête et identifiants en double refusés ; correction actualisée ajoutée sans toucher la réponse historique ; question sans corrigé non jouable ; sujet scellé exclu ; mode « contenu validé ».
Séance de 5 min : budget respecté, EC et CAC alternés.
Notation et maîtrise : barème des certitudes ; une réussite ne suffit pas ; maîtrise atteinte avec 3 « sûr », 3 jours, stabilité 49,5 j ; XP de maîtrise accordée une seule fois.
Carnet d'erreurs : erreur « sûr mais faux » dangereuse ; corrigée seulement après 2 réussites « sûr » et stabilité ≥ 4 j ; juste « au hasard » traité comme à revoir.
Examens : 1 point par bonne réponse ; question sans clé auto-évaluée ; note « calculée » seulement si tout est QCM ; QRC sur 2 points.

### Parcours complet (`tests/e2e.mjs`, avec le paquet personnel importé)
1. Accueil sans compte ✓ 2. Import du paquet personnel (341 questions) ✓ 3. Séance de 5 min menée jusqu'au bilan (12 exercices : QCM, cartes) ✓ 4. Réponses enregistrées ✓ 5. Progression conservée après rechargement ✓ 6. Examen blanc novembre 2026 : 20 réponses, note calculée 7 / 20 sur 20 points ✓ 7. Jeu « EC ou CAC ? » au clavier ✓ 8. **Réouverture hors ligne** (réseau coupé) ✓ 9. Navigation hors ligne ✓ 10. Barre latérale sur écran de bureau ✓ 11. Aucune erreur JavaScript ✓

### Synchronisation (`tests/sync.mjs`)
Écran de connexion sans session ; code erroné refusé ; connexion par code ; appareil A envoie 11 lignes ; appareil B (navigateur séparé, même compte) récupère les 5 réponses et les réglages, et installe le paquet personnel depuis l'espace privé ; un réglage modifié sur B arrive sur A ; un autre compte a une progression vide et une base locale distincte. Le faux serveur imite uniquement les appels utilisés par l'appli : ce n'est pas un test du service Supabase.

### Schéma (`tests/schema_test.sql`, PostgreSQL 16, imitation du schéma `auth`)
Premier compte administrateur ; adresse non invitée refusée ; 4 invitations au plus (5 comptes) ; l'invité devient membre et l'invitation est marquée acceptée (adresse en majuscules comprise) ; un membre ne peut ni inviter ni lire les invitations ; mise à jour par « upsert » ; l'administrateur ne voit ni les données ni le paquet d'un membre ; écriture dans le compte d'un autre refusée ; magasin inconnu refusé ; visiteur anonyme : aucune donnée.

### Défilement express (`tests/feed.mjs`)
Seules les questions courtes apparaissent (216 sur 350 jouables lors du test) ; un écran = une question ; glisser vers le haut passe à la suivante ; passer sans répondre n'enregistre rien ; une réponse est comptée une seule fois, même après un retour arrière ; afficher la correction sans répondre est compté ; la suite se charge en continu ; le filtre « Chiffres » ; aucune erreur JavaScript. Les gestes sont des événements tactiles simulés, pas un doigt sur un iPhone.

## Défauts trouvés par les tests et corrigés
1. **Débordement horizontal sur téléphone** : une étiquette de rubrique longue élargissait la page et décalait les boutons de certitude hors de l'écran. Corrigé (retour à la ligne des étiquettes).
2. **XP et « ce qui a bougé » de maîtrise jamais accordés** : le niveau « avant » était lu après la mise à jour de la carte. Corrigé.
3. **Récursion infinie dans la règle d'accès des invitations** (le plafond comptait la table protégée par la même règle). Corrigé par une fonction dédiée ; plafond ramené à 4 invitations pour respecter 5 comptes au total.
4. **Examen blanc QCM contenant des questions sans clé** : ces questions étaient comptées 0 sans possibilité de les évaluer. Elles passent désormais par la grille d'auto-évaluation.
5. **Défilement express** : l'écran défilant se positionnait mal (animation de la page) et les flèches rapides visaient toujours le même écran ; « H2A » était pris pour un chiffre. Corrigé.

## Ce qui n'a pas été testé
- Installation et usage sur un **vrai iPhone** (Safari, écran d'accueil, stockage iOS, clavier, encoche).
- **Edge / Chrome sous Windows** et installation de l'appli de bureau.
- Un **vrai projet Supabase** : envoi des codes par e-mail, modèles d'e-mail, limites d'envoi, déclencheurs sur la vraie table `auth.users`.
- La publication sur **GitHub Pages**.
- La lisibilité et l'accessibilité au lecteur d'écran (VoiceOver).
- Le jeu « Chrono 10 » au-delà de l'affichage, les gestes de balayage tactiles réels.

## Relancer les tests
```
python3 -m http.server 8765 &                                   # depuis le dossier de l'appli
node tests/unit.mjs
PACK=chemin/paquet-personnel.json node tests/e2e.mjs            # PACK facultatif
PACK=chemin/paquet-personnel.json node tests/sync.mjs
node tests/smoke.mjs
PACK=chemin/paquet-personnel.json node tests/feed.mjs
psql -d base_vide -v ON_ERROR_STOP=1 -f tests/schema_test.sql   # base PostgreSQL vide
```
Playwright (`npm i playwright` puis `npx playwright install chromium`) est nécessaire pour les tests navigateur.
