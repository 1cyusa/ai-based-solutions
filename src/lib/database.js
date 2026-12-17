import { supabase } from './supabase.js';

export async function loadProfile(user) {
  if (!user) return null;
  const result = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}
export async function loadClients() {
  return supabase
    .from('clients')
    .select('*')
    .order('created_at', { ascending: false });
}
export async function saveClient(payload, id) {
  const query = id ? supabase.from('clients').update(payload).eq('id', id).select().single()
    : supabase.from('clients').insert(payload).select().single();
  return query;
}
export async function loadLeads() {
  return supabase
    .from('leads')
    .select('*')
    .order('created_at', { ascending: false });
}
export async function saveLead(payload, id) {
  return id ? supabase.from('leads').update(payload).eq('id', id).select().single()
    : supabase.from('leads').insert(payload).select().single();
}
export async function loadConversations(clientId) {
  let q = supabase.from('conversations').select('*').order('updated_at', { ascending: false });
  if (clientId) q = q.eq('client_id', clientId);
  return q;
}
export async function loadMessages(conversationId) {
  return supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true });
}
export async function sendWhatsApp(conversationId, text) {
  const session = await supabase.auth.getSession();
  if (!session.data.session) throw new Error('Your session has expired. Sign in again.');
  return supabase.functions.invoke('send-whatsapp-message', {
    body: { conversation_id: conversationId, text },
  });
}
export async function updateConversation(id, patch) {
  return supabase.from('conversations').update(patch).eq('id', id).select().single();
}
export async function loadAppointments() { return supabase.from('appointments').select('*').order('starts_at', { ascending: true }); }
export async function saveAppointment(payload, id) {
  return id ? supabase.from('appointments').update(payload).eq('id', id).select().single()
    : supabase.from('appointments').insert(payload).select().single();
}
export async function loadArticles() { return supabase.from('knowledge_articles').select('*').order('updated_at', { ascending: false }); }
export async function saveArticle(payload, id) {
  return id ? supabase.from('knowledge_articles').update(payload).eq('id', id).select().single()
    : supabase.from('knowledge_articles').insert(payload).select().single();
}
export async function deleteArticle(id) { return supabase.from('knowledge_articles').delete().eq('id', id); }
export async function loadChannelConnections() { return supabase.from('channel_connections').select('*'); }
export async function loadClientSettings(clientId) {
  let q = supabase.from('client_settings').select('*');
  return clientId ? q.eq('client_id', clientId).maybeSingle() : q.limit(1).maybeSingle();
}
export async function saveClientSetting(payload, clientId) {
  if (!clientId) {
    return {
      data: null,
      error: new Error('A client ID is required to update client settings.'),
    };
  }
  return supabase
    .from('client_settings')
    .update(payload)
    .eq('client_id', clientId)
    .select()
    .single();
}
export async function saveProfile(payload, id) {
  return supabase.from('profiles').update(payload).eq('id', id).select().single();
}
