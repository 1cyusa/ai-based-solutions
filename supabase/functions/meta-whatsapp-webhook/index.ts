import { createClient } from "npm:@supabase/supabase-js@2";
import {
  createDeterministicUuid,
  getSupportedQuestion,
  insertInboundMessageOnce,
  runKnowledgeReply,
} from "./replyWorkflow.js";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validMetaSignature(rawBytes: ArrayBuffer, header: string, appSecret: string) {
  if (!header.startsWith("sha256=")) return false;

  const providedHex = header.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, rawBytes),
  );

  const expectedHex = Array.from(signature, (b) => b.toString(16).padStart(2, "0")).join("");
  return safeEqual(expectedHex, providedHex);
}

function extractBody(message: any): string {
  const supportedQuestion = getSupportedQuestion(message);
  if (supportedQuestion) return supportedQuestion;
  if (message?.type === "unsupported") return "[Unsupported WhatsApp message]";
  const type = typeof message?.type === "string" ? message.type : "message";
  return `[WhatsApp ${type}]`;
}

function isBusinessMessage(message: any, metadata: any) {
  const sender = String(message?.from ?? "").replace(/\D/g, "");
  if (!sender) return false;
  return [metadata?.display_phone_number, metadata?.phone_number_id]
    .some(number => String(number ?? "").replace(/\D/g, "") === sender);
}

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const supabaseAdmin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

Deno.serve(async (req: Request) => {
  try {
    const url = new URL(req.url);

    if (req.method === "GET") {
      const mode = url.searchParams.get("hub.mode") ?? url.searchParams.get("hub_mode");
      const token = url.searchParams.get("hub.verify_token") ?? url.searchParams.get("hub_verify_token");
      const challenge = url.searchParams.get("hub.challenge") ?? url.searchParams.get("hub_challenge");
      const expected = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN");
      if (mode === "subscribe" && expected && token && safeEqual(token, expected) && challenge) {
        return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
      }
      return new Response("Forbidden", { status: 403 });
    }

    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const rawBytes = await req.arrayBuffer();
    const appSecret = Deno.env.get("META_APP_SECRET");
    const signature = req.headers.get("x-hub-signature-256") ?? "";

    if (!appSecret) {
      console.error("META_APP_SECRET is not configured");
      return json({ error: "Webhook signature verification is not configured" }, 503);
    }

    if (!await validMetaSignature(rawBytes, signature, appSecret)) {
      console.warn("Rejected webhook with invalid Meta signature", {
        hasSignatureHeader: Boolean(signature),
        hasSha256Prefix: signature.startsWith("sha256="),
        rawByteLength: rawBytes.byteLength,
        secretLength: appSecret.length,
        secretHasOuterWhitespace: appSecret.trim().length !== appSecret.length,
      });
      return json({ error: "Invalid Meta webhook signature" }, 401);
    }

    if (!supabaseAdmin) {
      console.error("Supabase server credentials are not available to this function");
      return json({ error: "Supabase server credentials are not configured" }, 503);
    }

    const rawBody = new TextDecoder().decode(rawBytes);

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid JSON payload" }, 400);
    }

    if (payload.object !== "whatsapp_business_account") return json({ received: true, ignored: true });

    for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
      for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
        if (change.field !== "messages") continue;
        const value = change.value ?? {};
        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) continue;

        const { data: connection, error: connectionError } = await supabaseAdmin
          .from("channel_connections")
          .select("id, client_id, external_account_id, connection_status")
          .eq("channel", "whatsapp")
          .eq("external_account_id", String(phoneNumberId))
          .maybeSingle();

        if (connectionError) throw new Error(`WhatsApp connection lookup failed: ${connectionError.message}`);
        if (!connection) {
          console.warn("WhatsApp webhook received for an unmapped phone number ID", phoneNumberId);
          continue;
        }

        const contactByWaId = new Map<string, string>();
        for (const contact of Array.isArray(value.contacts) ? value.contacts : []) {
          const waId = String(contact?.wa_id ?? "");
          const name = contact?.profile?.name;
          if (waId && name) contactByWaId.set(waId, String(name));
        }

        for (const message of Array.isArray(value.messages) ? value.messages : []) {
          const sender = String(message?.from ?? "");
          const externalMessageId = String(message?.id ?? "");
          if (!sender || !externalMessageId || isBusinessMessage(message, value.metadata)) continue;

          const { data: existingConversation, error: conversationLookupError } = await supabaseAdmin
            .from("conversations")
            .select("id")
            .eq("client_id", connection.client_id)
            .eq("channel", "whatsapp")
            .eq("external_thread_id", sender)
            .maybeSingle();

          if (conversationLookupError) throw new Error(`WhatsApp conversation lookup failed: ${conversationLookupError.message}`);

          let conversationId = existingConversation?.id;
          const timestamp = Number(message.timestamp);
          const receivedAt = Number.isFinite(timestamp) && timestamp > 0
            ? new Date(timestamp * 1000).toISOString()
            : new Date().toISOString();

          if (!conversationId) {
            const deterministicConversationId = await createDeterministicUuid(
              `whatsapp-conversation:${connection.client_id}:${sender}`,
            );
            const { data: createdConversation, error: createConversationError } = await supabaseAdmin
              .from("conversations")
              .insert({
                id: deterministicConversationId,
                client_id: connection.client_id,
                channel: "whatsapp",
                external_thread_id: sender,
                contact_name: contactByWaId.get(sender) ?? null,
                contact_phone: sender,
                status: "open",
                assistance_type: "unassigned",
                last_message_at: receivedAt,
              })
              .select("id")
              .single();

            if (createConversationError?.code === "23505") {
              const { data: racedConversation, error: racedConversationError } = await supabaseAdmin
                .from("conversations")
                .select("id")
                .eq("id", deterministicConversationId)
                .eq("client_id", connection.client_id)
                .eq("channel", "whatsapp")
                .eq("external_thread_id", sender)
                .maybeSingle();
              if (racedConversationError) throw new Error(`WhatsApp conversation race lookup failed: ${racedConversationError.message}`);
              if (!racedConversation) throw new Error("WhatsApp conversation ID conflicted with an unrelated row.");
              conversationId = racedConversation.id;
            } else if (createConversationError) {
              throw new Error(`WhatsApp conversation creation failed: ${createConversationError.message}`);
            } else {
              conversationId = createdConversation.id;
            }
          } else {
            const { error: updateConversationError } = await supabaseAdmin
              .from("conversations")
              .update({ last_message_at: receivedAt, updated_at: new Date().toISOString() })
              .eq("id", conversationId);
            if (updateConversationError) throw new Error(`WhatsApp conversation update failed: ${updateConversationError.message}`);
          }

          const stored = await insertInboundMessageOnce({
            clientId: connection.client_id,
            externalMessageId,
            row: {
              client_id: connection.client_id,
              conversation_id: conversationId,
              sender_type: "contact",
              body: extractBody(message),
              delivery_status: "stored",
              external_message_id: externalMessageId,
              created_at: receivedAt,
            },
            findExisting: async (clientId: string, messageId: string) => {
              const { data: duplicate, error: duplicateError } = await supabaseAdmin
                .from("messages")
                .select("id")
                .eq("client_id", clientId)
                .eq("external_message_id", messageId)
                .limit(1)
                .maybeSingle();
              if (duplicateError) throw new Error(`WhatsApp duplicate check failed: ${duplicateError.message}`);
              return Boolean(duplicate);
            },
            insertMessage: (row: Record<string, unknown>) => supabaseAdmin.from("messages").insert(row),
            onInserted: async () => {
              const saveNotification = async (row: Record<string, unknown>, eventLabel: string) => {
                try {
                  const { error: notificationError } = await supabaseAdmin
                    .from("notifications")
                    .insert(row);
                  if (notificationError && notificationError.code !== "23505") {
                    console.error(`Could not create WhatsApp ${eventLabel} notification:`, notificationError.message);
                  }
                } catch (notificationError) {
                  console.error(`Could not create WhatsApp ${eventLabel} notification:`, notificationError);
                }
              };

              await saveNotification({
                client_id: connection.client_id,
                title: "New WhatsApp message",
                message: `New message from ${contactByWaId.get(sender) ?? sender}.`,
                category: "staff",
                target_path: "Unified Inbox",
                entity_id: String(conversationId),
                source_event_id: `whatsapp-message:${externalMessageId}`,
              }, "message");

              const handover = async (reason: string, error?: unknown) => {
                if (error) {
                  console.error("WhatsApp automatic reply needs staff assistance:", {
                    reason,
                    error: error instanceof Error ? error.message : String(error),
                  });
                }
                const now = new Date().toISOString();
                const { error: handoverError } = await supabaseAdmin
                  .from("conversations")
                  .update({
                    status: "open",
                    assistance_type: "staff_assisted",
                    updated_at: now,
                  })
                  .eq("id", conversationId);
                if (handoverError) throw new Error(`Could not hand over WhatsApp conversation: ${handoverError.message}`);

                await saveNotification({
                  client_id: connection.client_id,
                  title: "Staff assistance needed",
                  message: `A WhatsApp conversation from ${contactByWaId.get(sender) ?? sender} needs staff assistance.`,
                  category: "conversations",
                  target_path: "Human Handover",
                  entity_id: String(conversationId),
                  source_event_id: `whatsapp-handover:${externalMessageId}`,
                }, "handover");
              };

              try {
                const question = getSupportedQuestion(message);
                let articles: any[] = [];
                if (question) {
                  const { data, error: knowledgeError } = await supabaseAdmin
                    .from("knowledge_articles")
                    .select("client_id, title, content, category, language, status")
                    .eq("client_id", connection.client_id)
                    .eq("status", "published");
                  if (knowledgeError) throw new Error(`Could not load published Knowledge Base articles: ${knowledgeError.message}`);
                  articles = data ?? [];
                }

                const outcome = await runKnowledgeReply({
                  message: question,
                  articles,
                  clientId: connection.client_id,
                  onHandover: handover,
                  sendAnswer: async (answer: string) => {
                    if (answer.length > 4096) throw new Error("The published answer exceeds WhatsApp's text-message limit.");
                    if (!connection.connection_status || connection.connection_status !== "connected") {
                      throw new Error("The WhatsApp connection is not active.");
                    }

                    const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
                    const configuredPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
                    if (!accessToken || !configuredPhoneId) {
                      throw new Error("WhatsApp sending credentials are not configured.");
                    }
                    if (connection.external_account_id !== configuredPhoneId || String(phoneNumberId) !== configuredPhoneId) {
                      throw new Error("The configured WhatsApp phone number does not match this client connection.");
                    }

                    const { data: lastInbound, error: inboundError } = await supabaseAdmin
                      .from("messages")
                      .select("created_at")
                      .eq("conversation_id", conversationId)
                      .eq("sender_type", "contact")
                      .order("created_at", { ascending: false })
                      .limit(1)
                      .maybeSingle();
                    if (inboundError) throw new Error(`Could not verify the WhatsApp service window: ${inboundError.message}`);
                    if (!lastInbound?.created_at || Date.now() - new Date(lastInbound.created_at).getTime() > 24 * 60 * 60 * 1000) {
                      throw new Error("The 24-hour WhatsApp customer-service window has expired.");
                    }

                    const graphResponse = await fetch(
                      `https://graph.facebook.com/v27.0/${configuredPhoneId}/messages`,
                      {
                        method: "POST",
                        headers: {
                          Authorization: `Bearer ${accessToken}`,
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                          messaging_product: "whatsapp",
                          recipient_type: "individual",
                          to: sender,
                          type: "text",
                          text: { preview_url: false, body: answer },
                        }),
                      },
                    );

                    const graphResult = await graphResponse.json().catch(() => ({}));
                    if (!graphResponse.ok) {
                      console.error("Meta WhatsApp automatic reply failed:", {
                        status: graphResponse.status,
                        code: graphResult?.error?.code,
                        subcode: graphResult?.error?.error_subcode,
                        message: graphResult?.error?.message,
                      });
                      throw new Error(`Meta WhatsApp send failed with status ${graphResponse.status}.`);
                    }

                    const replyId = graphResult?.messages?.[0]?.id;
                    if (typeof replyId !== "string" || !replyId.trim()) {
                      throw new Error("Meta accepted an unexpected response without a message ID.");
                    }
                    return replyId;
                  },
                  saveAnswer: async (answer: string, replyId: string) => {
                    const now = new Date().toISOString();
                    const { error: saveError } = await supabaseAdmin.from("messages").insert({
                      client_id: connection.client_id,
                      conversation_id: conversationId,
                      sender_type: "ai",
                      sender_id: null,
                      body: answer,
                      delivery_status: "sent",
                      external_message_id: replyId,
                      created_at: now,
                    });
                    if (saveError) throw new Error(`WhatsApp was sent but could not be saved to conversation history: ${saveError.message}`);
                  },
                  onAutomatedReply: async () => {
                    const now = new Date().toISOString();
                    const { error: updateError } = await supabaseAdmin
                      .from("conversations")
                      .update({
                        status: "open",
                        assistance_type: "ai_assisted",
                        last_message_at: now,
                        updated_at: now,
                      })
                      .eq("id", conversationId);
                    if (updateError) throw new Error(`Could not update AI assistance attribution: ${updateError.message}`);
                  },
                });

                if (outcome.status === "send_failed" || outcome.status === "persistence_failed") {
                  console.warn("WhatsApp automatic reply was handed to staff", outcome.status);
                }
              } catch (error) {
                console.error("WhatsApp Knowledge Base processing failed:", error instanceof Error ? error.message : String(error));
                try {
                  await handover("knowledge_processing_failed");
                } catch (handoverError) {
                  console.error("WhatsApp human handover update failed:", handoverError instanceof Error ? handoverError.message : String(handoverError));
                }
              }
            },
          });

          if (!stored) continue;
        }

        for (const status of Array.isArray(value.statuses) ? value.statuses : []) {
          if (!status?.id || !status?.status) continue;
          const { error: statusError } = await supabaseAdmin
            .from("messages")
            .update({ delivery_status: String(status.status) })
            .eq("external_message_id", String(status.id));
          if (statusError) throw new Error(`WhatsApp delivery status update failed: ${statusError.message}`);
        }
      }
    }

    return json({ received: true });
  } catch (error) {
    console.error("meta-whatsapp-webhook failed:", error instanceof Error ? error.message : String(error));
    return json({ error: "Webhook processing failed" }, 500);
  }
});
