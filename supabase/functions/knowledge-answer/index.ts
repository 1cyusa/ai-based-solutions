import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { getKnowledgeResponse } from "../../../src/lib/knowledgeMatcher.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Authentication is required." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ error: "Supabase server configuration is missing." }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return json({ error: "Your Supabase session is invalid or expired." }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Request body must contain valid JSON." }, 400);
  }

  const clientId = typeof payload.client_id === "string" ? payload.client_id.trim() : "";
  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  const language = typeof payload.language === "string" ? payload.language : "auto";
  if (!clientId) return json({ error: "A client ID is required." }, 400);
  if (!message) return json({ error: "Question cannot be empty." }, 400);
  if (message.length > 2000) return json({ error: "Question is too long." }, 400);

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", clientId)
    .maybeSingle();
  if (clientError) {
    return json({ error: `Could not verify access to this client: ${clientError.message}` }, 403);
  }
  if (!client) return json({ error: "You do not have permission to access this client." }, 403);

  const { data: articles, error: knowledgeError } = await supabase
    .from("knowledge_articles")
    .select("client_id,title,content,category,language,status")
    .eq("client_id", clientId)
    .eq("status", "published");
  if (knowledgeError) {
    return json({ error: `Could not load published Knowledge Base entries: ${knowledgeError.message}` }, 500);
  }

  return json(getKnowledgeResponse(message, articles || [], clientId, language));
});
