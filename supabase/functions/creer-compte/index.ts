import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const repondre = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function motDePasse() {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const n = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(n, (x) => a[x % a.length]).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return repondre({ erreur: 'methode' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: appelant, error: e1 } = await service.auth.getUser(jeton);
  if (e1 || !appelant.user) return repondre({ erreur: 'non connecte' }, 401);
  const { data: admin } = await service.from('admins').select('user_id').eq('user_id', appelant.user.id).maybeSingle();
  if (!admin) return repondre({ erreur: 'acces refuse' }, 403);

  const corps = await req.json().catch(() => ({}));
  let email = String(corps.email || '').trim().toLowerCase();
  let nom = String(corps.nom || '').trim();
  let telephone = '';
  if (corps.inscription_id) {
    const { data: i } = await service.from('inscriptions').select('email, nom_complet, telephone, statut').eq('id', Number(corps.inscription_id)).maybeSingle();
    if (!i || i.statut !== 'payee') return repondre({ erreur: 'inscription non payee' }, 400);
    email = i.email.trim().toLowerCase(); nom = i.nom_complet; telephone = i.telephone || '';
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return repondre({ erreur: 'email invalide' }, 400);

  const { data: trouves, error: e2 } = await service.rpc('utilisateur_par_email', { p_email: email });
  if (e2) return repondre({ erreur: 'recherche impossible' }, 500);
  const existant = trouves && trouves[0];
  let id: string; let mdp: string | null = null;

  if (!existant) {
    mdp = motDePasse();
    const { data, error } = await service.auth.admin.createUser({ email, password: mdp, email_confirm: true, user_metadata: { nom } });
    if (error || !data.user) return repondre({ erreur: 'creation impossible' }, 500);
    id = data.user.id;
  } else {
    id = existant.id;
    if (corps.reinitialiser || !existant.confirme) {
      if (existant.est_admin) return repondre({ erreur: 'compte administrateur' }, 400);
      mdp = motDePasse();
      const { error } = await service.auth.admin.updateUserById(id, { password: mdp, email_confirm: true });
      if (error) return repondre({ erreur: 'mise a jour impossible' }, 500);
    }
  }

  const { data: matricule, error: e3 } = await service.rpc('attribuer_matricule', { p_user: id, p_nom: nom });
  if (e3) return repondre({ erreur: 'matricule impossible' }, 500);
  return repondre({ email, nom, telephone, matricule, mot_de_passe: mdp });
});
