import assert from "node:assert/strict";
import test from "node:test";
import {
  createDeterministicUuid,
  getSupportedQuestion,
  insertInboundMessageOnce,
  runKnowledgeReply,
} from "./replyWorkflow.js";

const clientId = "client-1";
const articles = [
  {
    client_id: clientId,
    title: "What time does the hotel open?",
    content: "The hotel reception is open 24 hours a day.",
    language: "en",
    status: "published",
  },
  {
    client_id: "client-2",
    title: "What time does the hotel open?",
    content: "The other hotel's reception closes at 6 PM.",
    language: "en",
    status: "published",
  },
];

test("sends and stores the exact published answer for a reliable match", async () => {
  const sent = [];
  const saved = [];
  let automated = false;
  let handedOver = false;

  const result = await runKnowledgeReply({
    message: "What time does the hotel open?",
    articles,
    clientId,
    sendAnswer: async answer => {
      sent.push(answer);
      return "wamid.reply-1";
    },
    saveAnswer: async (body, externalMessageId) => saved.push({ body, externalMessageId }),
    onAutomatedReply: async () => { automated = true; },
    onHandover: async () => { handedOver = true; },
  });

  assert.equal(result.status, "sent");
  assert.deepEqual(sent, ["The hotel reception is open 24 hours a day."]);
  assert.deepEqual(saved, [{
    body: "The hotel reception is open 24 hours a day.",
    externalMessageId: "wamid.reply-1",
  }]);
  assert.equal(result.matchedQuestion, "What time does the hotel open?");
  assert.equal(automated, true);
  assert.equal(handedOver, false);
});

test("hands unmatched questions to staff without sending the fallback", async () => {
  let sends = 0;
  const handovers = [];
  const result = await runKnowledgeReply({
    message: "Can the hotel arrange a private helicopter?",
    articles,
    clientId,
    sendAnswer: async () => { sends += 1; return "unexpected"; },
    saveAnswer: async () => assert.fail("An unmatched answer must not be stored as an AI reply."),
    onAutomatedReply: async () => assert.fail("An unmatched question must not be attributed to AI."),
    onHandover: async reason => handovers.push(reason),
  });

  assert.equal(result.status, "unmatched");
  assert.equal(sends, 0);
  assert.deepEqual(handovers, ["no_knowledge_match"]);
});

test("does not use another client's answer", async () => {
  let sends = 0;
  const handovers = [];
  const result = await runKnowledgeReply({
    message: "What time does the hotel open?",
    articles: [articles[1]],
    clientId,
    sendAnswer: async () => { sends += 1; return "unexpected"; },
    saveAnswer: async () => assert.fail("A cross-client article must not be sent."),
    onAutomatedReply: async () => assert.fail("A cross-client article must not be attributed to AI."),
    onHandover: async reason => handovers.push(reason),
  });

  assert.equal(result.status, "unmatched");
  assert.equal(sends, 0);
  assert.deepEqual(handovers, ["no_knowledge_match"]);
});

test("does not reply to unsupported message placeholders", async () => {
  let sends = 0;
  const handovers = [];
  assert.equal(getSupportedQuestion({ type: "audio", audio: { id: "media-1" } }), null);

  const result = await runKnowledgeReply({
    message: getSupportedQuestion({ type: "audio", audio: { id: "media-1" } }),
    articles,
    clientId,
    sendAnswer: async () => { sends += 1; return "unexpected"; },
    saveAnswer: async () => assert.fail("Unsupported media must not be stored as an AI reply."),
    onAutomatedReply: async () => assert.fail("Unsupported media must not be attributed to AI."),
    onHandover: async reason => handovers.push(reason),
  });

  assert.equal(result.status, "unsupported");
  assert.equal(sends, 0);
  assert.deepEqual(handovers, ["unsupported_message"]);
});

test("uses a deterministic, client-scoped UUID for inbound message identity", async () => {
  const first = await createDeterministicUuid("whatsapp-message:client-1:wamid.123");
  const repeated = await createDeterministicUuid("whatsapp-message:client-1:wamid.123");
  const otherClient = await createDeterministicUuid("whatsapp-message:client-2:wamid.123");

  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(first, repeated);
  assert.notEqual(first, otherClient);
});

test("duplicate inbound deliveries do not run the reply workflow", async () => {
  const stored = new Map();
  let replies = 0;
  const callbacks = {
    findExisting: async (id, externalId) => stored.has(`${id}:${externalId}`),
    insertMessage: async row => {
      const key = `${row.client_id}:${row.external_message_id}`;
      if (stored.has(key)) return { error: { code: "23505" } };
      stored.set(key, row);
      return { error: null };
    },
  };

  const handle = () => insertInboundMessageOnce({
    clientId,
    externalMessageId: "wamid.inbound-1",
    row: { client_id: clientId, external_message_id: "wamid.inbound-1" },
    ...callbacks,
    onInserted: async () => { replies += 1; },
  });

  assert.equal(await handle(), true);
  assert.equal(await handle(), false);
  assert.equal(replies, 1);
});

test("a concurrent duplicate primary-key conflict is treated as already processed", async () => {
  let replies = 0;
  const inserted = await insertInboundMessageOnce({
    clientId,
    externalMessageId: "wamid.inbound-race",
    row: { client_id: clientId, external_message_id: "wamid.inbound-race" },
    findExisting: async () => false,
    insertMessage: async () => ({ error: { code: "23505" } }),
    onInserted: async () => { replies += 1; },
  });

  assert.equal(inserted, false);
  assert.equal(replies, 0);
});

test("a failed Meta send hands the conversation to staff and stores no AI reply", async () => {
  let saved = false;
  let automated = false;
  const handovers = [];
  const result = await runKnowledgeReply({
    message: "What time does the hotel open?",
    articles,
    clientId,
    sendAnswer: async () => { throw new Error("Meta API unavailable"); },
    saveAnswer: async () => { saved = true; },
    onAutomatedReply: async () => { automated = true; },
    onHandover: async reason => handovers.push(reason),
  });

  assert.equal(result.status, "send_failed");
  assert.equal(saved, false);
  assert.equal(automated, false);
  assert.deepEqual(handovers, ["send_failed"]);
});
