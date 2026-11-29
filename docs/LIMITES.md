# Limites connues

## Non testé faute de matériel ou de compte
- **Aucun test sur un vrai iPhone.** Les tests ont été faits dans Chromium avec un écran de la taille d'un iPhone 13. Safari iOS peut se comporter autrement (installation, stockage, clavier, zone de sécurité). À vérifier à la première installation.
- **Aucun test sur un vrai projet Supabase.** Le schéma a été testé sur PostgreSQL 16 avec une imitation du schéma `auth`, et la synchronisation contre un faux serveur qui imite l'interface de Supabase. L'envoi réel du code par e-mail, le modèle d'e-mail et les limites d'envoi n'ont pas été vérifiés.
- **Aucune publication réelle** sur GitHub Pages.
- Windows : testé dans Chromium sous Linux en fenêtre de bureau, pas dans Edge sous Windows.

## Contenu
- 95 questions d'annales restent « à vérifier » et 23 « contestées » : elles sont jouables (statut affiché) mais exclues du parcours validé. 40 questions n'ont pas de corrigé.
- Plusieurs rubriques du programme ont peu ou pas de contenu : textes européens de déontologie (P-B3), textes européens sur le contrôle (P-C3), responsabilité administrative (P-D4) n'ont encore ni fiche ni question, faute de texte vérifié.
- Le classement des annales par rubrique est automatique et peut contenir des erreurs.
- Le découpage automatique des corrigés en « réponse » et « explication » est imparfait sur certaines QRC.
- Les fiches de cours couvrent 44 notions : ce n'est pas encore un cours complet de tout le programme.
- Les moyennes et rapports du jury ne sont pas intégrés dans l'appli.

## Défilement express
- Le geste de glissement a été testé avec des événements tactiles simulés dans Chromium, pas sur un vrai iPhone : la sensation du défilement (inertie, aimantation d'un écran à l'autre) peut différer dans Safari.
- Une question de moins de 300 caractères est jugée « courte » ; le repérage « chiffre / délai » est automatique (nombres et mots de durée) et peut se tromper.

## Technique
- Synchronisation « la plus récente gagne », élément par élément : deux modifications du même élément sur deux appareils hors ligne gardent la plus récente.
- La remise à zéro laisse des lignes vides marquées « supprimées » (nécessaires pour propager l'effacement aux autres appareils).
- Les données locales créées sans compte ne sont pas fusionnées automatiquement dans un compte : passer par Exporter puis Importer.
- Le paquet personnel doit être importé sur chaque appareil (ou récupéré via l'espace privé de synchronisation).
- L'estimation du temps de séance repose sur des coûts fixes (carte 20 s, QCM 40 s, QRC 150 s).
- Les polices Inter et Fraunces ne sont pas embarquées : l'appli utilise les polices système proches.
- Les paramètres FSRS sont les valeurs par défaut publiées, non personnalisés à votre historique.
