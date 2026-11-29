// Configuration de la synchronisation (facultative).
// Renseignez ici l'URL et la clé publique « anon » de votre projet Supabase (voir docs/GUIDE-INSTALLATION.md),
// ou saisissez-les dans l'application : Compte > Synchronisation > Configurer.
// La clé « anon » est publique par conception : la sécurité repose sur les règles d'accès (RLS) du fichier supabase/schema.sql.
// Ne mettez JAMAIS la clé « service_role » ici.
export const CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  maxAccounts: 5,
  appVersion: '1.0.3',
};
