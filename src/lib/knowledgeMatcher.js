const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'can', 'do', 'does', 'for', 'from',
  'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please', 'tell',
  'that', 'the', 'there', 'this', 'to', 'us', 'we', 'what', 'when', 'where',
  'which', 'who', 'with', 'you', 'your',
  'au', 'aux', 'avec', 'ce', 'ces', 'comment', 'dans', 'de', 'des', 'du', 'elle',
  'en', 'est', 'et', 'heures', 'la', 'le', 'les', 'moi', 'nos', 'notre', 'ou',
  'par', 'pas', 'pour', 'quel', 'quelle', 'quels', 'quelles', 'qui', 'sur', 'un',
  'une', 'vous', 'votre',
  'amakuru', 'ese', 'gute', 'iki', 'iki', 'iki?', 'ni', 'niba', 'mu', 'na',
  'ku', 'ko', 'wa', 'ya', 'za', 'kuki', 'ryari', 'he', 'mwe',
]);

const LANGUAGE_HINTS = {
  fr: new Set(['bonjour', 'merci', 'combien', 'pourquoi', 'quand', 'comment', 'heures', 'prix', 'ou', 'est']),
  rw: new Set(['amakuru', 'murakoze', 'mufite', 'ndashaka', 'ryari', 'gute', 'iki', 'ese', 'serivisi', 'igiciro']),
};

const FALLBACKS = {
  en: "I don't have enough information to answer that. I'll connect you with a team member for assistance.",
  rw: "Nta makuru ahagije mfite yo gusubiza icyo kibazo. Ndakuhuza n'umukozi kugira ngo agufashe.",
  fr: "Je n’ai pas assez d’informations pour répondre à cette question. Je vais vous mettre en contact avec un membre de l’équipe.",
};

export function normalizeKnowledgeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTokens(value) {
  return normalizeKnowledgeText(value)
    .split(' ')
    .filter(token => token.length > 1 && !STOP_WORDS.has(token));
}

export function detectKnowledgeLanguage(value, preferredLanguage = 'auto') {
  if (['en', 'rw', 'fr'].includes(preferredLanguage)) return preferredLanguage;
  const normalized = normalizeKnowledgeText(value);
  const tokens = new Set(normalized.split(' '));
  let frenchScore = 0;
  let kinyarwandaScore = 0;
  for (const token of tokens) {
    if (LANGUAGE_HINTS.fr.has(token)) frenchScore += 1;
    if (LANGUAGE_HINTS.rw.has(token)) kinyarwandaScore += 1;
  }
  if (frenchScore > kinyarwandaScore && frenchScore > 0) return 'fr';
  if (kinyarwandaScore > 0) return 'rw';
  return 'en';
}

function matchScore(question, candidate) {
  const normalizedQuestion = normalizeKnowledgeText(question);
  const normalizedCandidate = normalizeKnowledgeText(candidate);
  if (!normalizedQuestion || !normalizedCandidate) return 0;
  if (normalizedQuestion === normalizedCandidate) return 1;

  const questionTokens = new Set(getTokens(normalizedQuestion));
  const candidateTokens = new Set(getTokens(normalizedCandidate));
  if (!questionTokens.size || !candidateTokens.size) return 0;

  let overlap = 0;
  for (const token of questionTokens) {
    if (candidateTokens.has(token)) overlap += 1;
  }
  const coverage = overlap / questionTokens.size;
  const dice = (2 * overlap) / (questionTokens.size + candidateTokens.size);
  return coverage >= 0.8 && dice >= 0.72 ? dice : 0;
}

export function findKnowledgeMatch(question, articles, clientId) {
  if (!clientId || !Array.isArray(articles)) return null;
  const eligible = articles.filter(article =>
    article &&
    article.client_id === clientId &&
    article.status === 'published' &&
    typeof article.title === 'string' &&
    typeof article.content === 'string' &&
    article.title.trim() &&
    article.content.trim()
  );

  let best = null;
  for (const article of eligible) {
    const score = matchScore(question, article.title);
    if (score === 1) return { article, score };
    if (score > 0 && (!best || score > best.score)) best = { article, score };
  }
  return best;
}

export function getKnowledgeResponse(question, articles, clientId, preferredLanguage = 'auto') {
  const language = detectKnowledgeLanguage(question, preferredLanguage);
  const match = findKnowledgeMatch(question, articles, clientId);
  if (!match) {
    return {
      reply: FALLBACKS[language],
      matched: false,
      matched_question: null,
      language,
    };
  }
  return {
    reply: match.article.content,
    matched: true,
    matched_question: match.article.title,
    language: match.article.language || language,
  };
}
