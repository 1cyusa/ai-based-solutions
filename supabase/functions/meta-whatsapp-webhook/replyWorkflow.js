import { getKnowledgeResponse } from "../../../src/lib/knowledgeMatcher.js";

const UUID_NAMESPACE = Uint8Array.from([
  0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1,
  0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8,
]);

export async function createDeterministicUuid(value) {
  const name = new TextEncoder().encode(value);
  const input = new Uint8Array(UUID_NAMESPACE.length + name.length);
  input.set(UUID_NAMESPACE);
  input.set(name, UUID_NAMESPACE.length);

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;

  const hex = Array.from(digest.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function insertInboundMessageOnce({
  clientId,
  externalMessageId,
  row,
  findExisting,
  insertMessage,
  onInserted,
}) {
  if (await findExisting(clientId, externalMessageId)) return false;

  const id = await createDeterministicUuid(`whatsapp-message:${clientId}:${externalMessageId}`);
  const { error } = await insertMessage({ ...row, id });
  if (error?.code === "23505") return false;
  if (error) throw error;

  await onInserted();
  return true;
}

export function getSupportedQuestion(message) {
  let value = null;
  switch (message?.type) {
    case "text":
      value = message.text?.body;
      break;
    case "button":
      value = message.button?.text;
      break;
    case "interactive":
      value = message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title;
      break;
    case "image":
    case "video":
      value = message[message.type]?.caption;
      break;
    default:
      return null;
  }

  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function runKnowledgeReply({
  message,
  articles,
  clientId,
  onHandover,
  sendAnswer,
  saveAnswer,
  onAutomatedReply,
}) {
  if (!message) {
    await onHandover("unsupported_message");
    return { status: "unsupported" };
  }

  const result = getKnowledgeResponse(message, articles, clientId, "auto");
  if (!result.matched) {
    await onHandover("no_knowledge_match");
    return { status: "unmatched" };
  }

  let externalMessageId;
  try {
    externalMessageId = await sendAnswer(result.reply);
    if (typeof externalMessageId !== "string" || !externalMessageId.trim()) {
      throw new Error("Meta did not return an outgoing message ID.");
    }
  } catch (error) {
    await onHandover("send_failed", error);
    return { status: "send_failed", error };
  }

  try {
    await saveAnswer(result.reply, externalMessageId);
    await onAutomatedReply();
  } catch (error) {
    await onHandover("reply_persistence_failed", error);
    return { status: "persistence_failed", error };
  }

  return {
    status: "sent",
    externalMessageId,
    matchedQuestion: result.matched_question,
  };
}
