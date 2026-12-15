# Audit de sécurité Supabase — 15 décembre 2026

Projet audité : `klviqwjlttmghffgcvmw` (eu-west-1).

## Constats des Security Advisors
- 10 tables avec RLS activé sans policy, incluant des tables de suivi, admins et des archives du schéma `sauvegarde`. Vérifier les accès attendus avant d'ajouter des policies.
- 5 fonctions `SECURITY DEFINER` exécutables par `anon` : `creer_inscription`, `declarer_acompte`, `declarer_paiement`, `declarer_solde`, `preuve_autorisee`.
- 12 fonctions `SECURITY DEFINER` exécutables par `authenticated`, dont des opérations administratives et de parcours.
- Protection contre les mots de passe compromis désactivée dans Supabase Auth.

## Constats de performance
- Clé étrangère non indexée dans `public.temoignages` : `temoignages_auteur_id_fkey`.
- 18 situations de policies permissives multiples détectées. Certaines peuvent être des accès distincts admin/utilisateur.
- 7 tables d'archive sans clé primaire et un index signalé comme inutilisé.

## Décision
Aucune modification de sécurité n'a été appliquée pendant cet audit. Les fonctions `SECURITY DEFINER` peuvent être intentionnelles ; examiner leur corps, les rôles, les policies et les flux métier avant tout changement. Les archives du schéma `sauvegarde` ne doivent pas être exposées publiquement.

Références :
- https://supabase.com/docs/guides/database/database-linter
- https://supabase.com/docs/guides/auth/password-security
