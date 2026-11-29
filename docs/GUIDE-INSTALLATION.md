# Guide d'installation

## 1. Utiliser l'appli

L'appli doit être servie en HTTPS (ou `http://localhost`) pour que l'installation et le mode hors ligne fonctionnent. Deux possibilités :

- **En ligne** : publier le dossier sur GitHub Pages (gratuit), voir [GUIDE-PUBLICATION-GITHUB-PAGES.md](GUIDE-PUBLICATION-GITHUB-PAGES.md). C'est ce qu'il faut pour l'iPhone.
- **Sur un ordinateur** : dans le dossier de l'appli, lancer `python3 -m http.server 8000`, puis ouvrir http://localhost:8000.

Ouvrir le fichier `index.html` directement (double-clic, `file://`) ne fonctionne pas : les navigateurs bloquent les modules JavaScript dans ce cas.

## 2. Installer sur iPhone

1. Ouvrir l'adresse de l'appli dans **Safari**.
2. Bouton Partager, puis **« Sur l'écran d'accueil »**, puis Ajouter.
3. Ouvrir DéontoDEC depuis l'icône : elle s'affiche en plein écran, sans barre d'adresse.
4. La première ouverture doit se faire avec du réseau ; ensuite l'appli fonctionne hors ligne.

Points propres à l'iPhone :
- L'appli installée et Safari ont des **stockages séparés** : la progression faite dans Safari n'apparaît pas dans l'appli installée. Utilisez toujours l'icône.
- iOS peut effacer les données d'un site web inutilisé pendant plusieurs semaines. Une appli installée sur l'écran d'accueil est mieux protégée, mais par prudence : activez la synchronisation, ou exportez une sauvegarde régulièrement (Plus > Compte et synchro > Exporter).
- Ces étapes n'ont **pas** pu être testées sur un vrai iPhone pendant le développement (voir le rapport de tests).

## 3. Installer sur Windows

Ouvrir l'adresse dans Edge ou Chrome, puis menu ⋯ > **Applications > Installer DéontoDEC** (ou l'icône d'installation dans la barre d'adresse). L'appli s'ouvre dans sa propre fenêtre et apparaît dans le menu Démarrer.

## 4. Importer le paquet personnel (annales et corrigés)

Plus > **Base pédagogique** > **Importer un paquet…** > choisir `paquet-personnel.json`. Sur iPhone, mettez d'abord le fichier dans l'app Fichiers (iCloud Drive, par exemple).

Si la synchronisation est active, le bouton ☁︎ copie ce paquet dans votre espace privé : il s'installera tout seul sur vos autres appareils à la connexion. Il n'est jamais visible des autres comptes.

## 5. Synchronisation et comptes (facultatif)

Sans synchronisation, l'appli marche entièrement en local. Pour retrouver sa progression sur plusieurs appareils et inviter des proches (5 comptes au plus) :

### 5.1 Créer le projet Supabase (gratuit)
1. Créer un compte sur supabase.com, puis **New project**. Choisir une région dans l'Union européenne (par exemple Frankfurt ou Paris si proposée).
2. **SQL Editor** > New query > coller tout le contenu de `supabase/schema.sql` > Run.
3. **Authentication > Sign In / Providers > Email** : laisser Email activé et les inscriptions autorisées (le schéma refuse lui-même les adresses non invitées).
4. **Authentication > Email Templates > Magic Link** : remplacer le contenu par un message qui contient le code, par exemple :
   ```
   <h2>Votre code DéontoDEC</h2>
   <p>Code de connexion : <strong>{{ .Token }}</strong></p>
   <p>Il expire dans une heure.</p>
   ```
   Faire de même pour le modèle **Confirm signup** (utilisé à la toute première connexion d'une adresse).
5. **Project Settings > API** : copier l'**URL du projet** et la clé **anon public**. Ne jamais utiliser la clé `service_role` dans l'appli.

### 5.2 Brancher l'appli
Deux possibilités :
- dans l'appli : Plus > Compte et synchro > « Configurer la synchronisation », coller l'URL et la clé anon (à refaire sur chaque appareil) ;
- ou une fois pour toutes : renseigner `supabaseUrl` et `supabaseAnonKey` dans `js/config.js` avant publication. La clé anon est publique par conception ; la sécurité repose sur les règles d'accès (RLS) du schéma.

### 5.3 Premier compte et invitations
- **Le premier compte créé devient administrateur.** Connectez-vous donc vous-même en premier.
- Pour inviter un proche : Plus > Compte et synchro > « Inviter un proche », saisir son adresse. Il ouvre l'appli, saisit cette adresse et reçoit un code. 4 invitations au plus (5 comptes avec l'administrateur).
- Chaque compte a sa propre progression, invisible des autres, et sa propre base locale sur l'appareil.

### 5.4 Limites de l'offre gratuite
- L'envoi d'e-mails par le service intégré de Supabase est limité à quelques messages par heure : suffisant pour quelques comptes. Au-delà, configurer un serveur SMTP (Authentication > Emails > SMTP).
- Un projet gratuit inactif pendant une longue période peut être mis en pause par Supabase ; il se réactive depuis le tableau de bord. Les données locales restent sur vos appareils.
