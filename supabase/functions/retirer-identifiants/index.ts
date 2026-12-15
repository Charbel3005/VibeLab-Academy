import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Public function: the caller proves identity with the registration email and the
// MoMo reference of a payment that an administrator has validated. Works once per payment.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const repondre = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return repondre({ etat: 'erreur' }, 405);
  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const corps = await req.json().catch(() => ({}));
  const email = String(corps.email || '').trim().toLowerCase();
  const reference = String(corps.reference || '').trim();
  const mdp = String(corps.mot_de_passe || '');
  if (!email || reference.length < 4 || reference.length > 60) return repondre({ etat: 'introuvable' });
  if (mdp.length < 8 || mdp.length > 72) return repondre({ etat: 'mot_de_passe' });

  const { data: p } = await service.from('paiements')
    .select('id, statut, identifiants_retires_le, inscriptions(email, nom_complet)')
    .eq('reference_momo', reference).maybeSingle();
  const insc = p?.inscriptions as unknown as { email: string; nom_complet: string } | undefined;
  if (!p || !insc || insc.email.trim().toLowerCase() !== email) return repondre({ etat: 'introuvable' });
  if (p.statut === 'en_attente') return repondre({ etat: 'en_attente' });
  if (p.statut !== 'valide') return repondre({ etat: 'rejete' });
  if (p.identifiants_retires_le) return repondre({ etat: 'deja_retire' });

  const { data: trouves, error: e1 } = await service.rpc('etat_compte', { p_email: email });
  if (e1) return repondre({ etat: 'erreur' }, 500);
  const existant = trouves && trouves[0];
  if (existant && (existant.deja_connecte || existant.est_admin)) return repondre({ etat: 'deja_un_compte' });

  // Claim the payment first so two simultaneous requests cannot both succeed.
  const { data: pris } = await service.from('paiements').update({ identifiants_retires_le: new Date().toISOString() })
    .eq('id', p.id).is('identifiants_retires_le', null).select('id');
  if (!pris || !pris.length) return repondre({ etat: 'deja_retire' });
  const annuler = async () => {
    await service.from('paiements').update({ identifiants_retires_le: null }).eq('id', p.id);
    return repondre({ etat: 'erreur' }, 500);
  };

  let id: string;
  if (existant) {
    const { error } = await service.auth.admin.updateUserById(existant.id, { password: mdp, email_confirm: true });
    if (error) return await annuler();
    id = existant.id;
  } else {
    const { data, error } = await service.auth.admin.createUser({ email, password: mdp, email_confirm: true, user_metadata: { nom: insc.nom_complet } });
    if (error || !data.user) return await annuler();
    id = data.user.id;
  }
  const { data: matricule, error: e2 } = await service.rpc('attribuer_matricule', { p_user: id, p_nom: insc.nom_complet });
  if (e2) return await annuler();
  return repondre({ etat: 'ok', email, matricule });
});
