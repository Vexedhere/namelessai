import { createClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, type Conversation, type UserSettings } from '../src/types.ts';

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

export function createUserSupabaseClient(token: string) {
  if (!url || !key) throw new Error('Supabase server configuration is missing.');
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export async function getSupabaseUserSettings(uid: string, token: string): Promise<UserSettings> {
  const { data, error } = await createUserSupabaseClient(token).from('user_settings').select('data').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return { ...DEFAULT_SETTINGS, ...(data?.data?.namelessai || {}) };
}

export async function saveSupabaseUserSettings(uid: string, token: string, patch: Partial<UserSettings>): Promise<UserSettings> {
  const client = createUserSupabaseClient(token);
  const { data: existing, error: readError } = await client.from('user_settings').select('data, preferences').eq('user_id', uid).maybeSingle();
  if (readError) throw readError;
  const current = { ...DEFAULT_SETTINGS, ...(existing?.data?.namelessai || {}) };
  const merged: UserSettings = {
    ...current, ...patch,
    aiName: String(patch.aiName ?? current.aiName).trim().slice(0, 60) || 'NamelessAI',
    memoryNotes: String(patch.memoryNotes ?? current.memoryNotes).slice(0, 2000),
  };
  const { error } = await client.from('user_settings').upsert({
    user_id: uid, ai_name: merged.aiName, ai_avatar: merged.avatarStyle, theme: merged.theme,
    persona: merged.personality, model: merged.defaultModel, voice_lang: merged.voiceLanguage,
    data: { ...(existing?.data || {}), namelessai: merged },
    preferences: { ...(existing?.preferences || {}), namelessai: merged },
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
  return merged;
}

export async function listSupabaseConversations(uid: string, token: string): Promise<Conversation[]> {
  const { data, error } = await createUserSupabaseClient(token).from('nameless_conversations')
    .select('conversation').eq('user_id', uid).order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => row.conversation as Conversation);
}

export async function saveSupabaseConversation(uid: string, token: string, conv: Conversation): Promise<Conversation> {
  const safe: Conversation = {
    ...conv, title: String(conv.title || 'New Conversation').slice(0, 140), updatedAt: new Date().toISOString(),
    messages: (conv.messages || []).slice(-120).map(message => ({
      ...message,
      attachments: message.attachments?.map(({ base64: _base64, dataUrl: _dataUrl, ...attachment }) => attachment),
    })),
  };
  const { error } = await createUserSupabaseClient(token).from('nameless_conversations').upsert({
    user_id: uid, id: safe.id, title: safe.title, conversation: safe, updated_at: safe.updatedAt,
  }, { onConflict: 'user_id,id' });
  if (error) throw error;
  return safe;
}

export async function deleteSupabaseConversation(uid: string, token: string, id: string): Promise<boolean> {
  const { data, error } = await createUserSupabaseClient(token).from('nameless_conversations').delete()
    .eq('user_id', uid).eq('id', id).select('id');
  if (error) throw error;
  return Boolean(data?.length);
}
