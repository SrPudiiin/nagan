import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { ADMIN_SESSION_MS, recordSchema } from './player-rules';

export const getPlayerWorld = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const [records, members, profile, role, sheets] = await Promise.all([
    context.supabase.from('player_records').select('*').order('created_at'),
    context.supabase.from('player_party_members').select('*'),
    context.supabase.from('profiles').select('username').eq('id',context.userId).maybeSingle(),
    context.supabase.from('user_roles').select('expires_at').eq('user_id',context.userId).maybeSingle(),
    context.supabase.from('player_character_sheets').select('id,record_id').eq('status','active'),
  ]);
  if(records.error || members.error || profile.error || role.error) throw new Error('Não foi possível consultar o sistema.');
  return {records:records.data ?? [], members:members.data ?? [], sheets:sheets.data??[], username:profile.data?.username ?? 'Jogador', userId:context.userId, adminUntil:role.data?.expires_at ?? null};
});

export const unlockPlayerAdmin = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({password:z.string().max(200)})).handler(async ({data,context}) => {
    const expected = process.env['PLAYER_ADMIN_PASSWORD'];
    if(!expected) throw new Error('Acesso administrativo ainda não configurado.');
    const {supabaseAdmin} = await import('@/integrations/supabase/client.server');
    const attempt = await supabaseAdmin.rpc('consume_player_admin_attempt',{_user_id:context.userId});
    if(attempt.error) throw new Error(`Não foi possível verificar a tentativa no banco: ${attempt.error.code ? `[${attempt.error.code}] ` : ''}${attempt.error.message}. Confira as migrações e as variáveis do servidor no Lovable Cloud.`);
    if(!attempt.data) throw new Error('Limite de tentativas atingido. Aguarde 15 minutos.');
    // Fixed-size digests avoid a timing comparison of the configured credential.
    const encode = new TextEncoder();
    const [left,right] = await Promise.all([crypto.subtle.digest('SHA-256',encode.encode(expected)), crypto.subtle.digest('SHA-256',encode.encode(data.password))]);
    let difference = 0; const a = new Uint8Array(left); const b = new Uint8Array(right);
    for(let i=0;i<a.length;i++) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
    if(difference !== 0) throw new Error('Acesso negado. Senha incorreta.');
    const expires_at = new Date(Date.now()+ADMIN_SESSION_MS).toISOString();
    const {error} = await supabaseAdmin.from('user_roles').upsert({user_id:context.userId,role:'admin',expires_at},{onConflict:'user_id,role'});
    if(error) throw new Error(`Não foi possível abrir a sessão administrativa: ${error.code ? `[${error.code}] ` : ''}${error.message}`);
    return {expires_at};
  });

export const lockPlayerAdmin = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const {supabaseAdmin} = await import('@/integrations/supabase/client.server');
  const {error} = await supabaseAdmin.from('user_roles').update({expires_at:new Date(0).toISOString()}).eq('user_id',context.userId);
  if(error) throw new Error('Não foi possível encerrar a sessão.');
  return {ok:true};
});

export const savePlayerRecord = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(recordSchema).handler(async ({data,context}) => {
  const {data:isAdmin,error:authError} = await context.supabase.rpc('has_player_admin');
  if(authError || !isAdmin) throw new Error('Sessão administrativa bloqueada ou expirada.');
  const {id,...values}=data;
  const result = id ? await context.supabase.from('player_records').update(values).eq('id',id).select().single() : await context.supabase.from('player_records').insert(values).select().single();
  if(result.error) throw new Error('Não foi possível salvar. Verifique os valores e números de andar.');
  return result.data;
});
export const deletePlayerRecord = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async ({data,context}) => {
  const {data:admin} = await context.supabase.rpc('has_player_admin');
  if(!admin) throw new Error('Acesso negado.');
  const {data:sheet} = await context.supabase.from('player_character_sheets').select('id').eq('record_id',data.id).maybeSingle();
  if(sheet) throw new Error('Este registro tem ficha de personagem: exclua pela categoria Fichas da ADM, com confirmação forte e auditoria.');
  const {error} = await context.supabase.from('player_records').delete().eq('id',data.id);
  if(error) throw new Error('Não foi possível excluir.');
  return {ok:true};
});
export const createPlayerParty = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({name:z.string().trim().min(1).max(120)})).handler(async ({data,context}) => {
  const {data:party,error} = await context.supabase.from('player_records').insert({kind:'party',name:data.name,owner_id:context.userId,visibility:'public'}).select().single();
  if(error) throw new Error('Não foi possível criar a Party.');
  return party;
});
export const changePartyMember = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({partyId:z.string().uuid(),characterId:z.string().uuid(),remove:z.boolean()})).handler(async ({data,context}) => {
  const result = data.remove ? await context.supabase.from('player_party_members').delete().eq('party_id',data.partyId).eq('character_id',data.characterId) : await context.supabase.from('player_party_members').insert({party_id:data.partyId,character_id:data.characterId});
  if(result.error) throw new Error('Não foi possível alterar a Party. Verifique suas permissões.');
  return {ok:true};
});