
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'can', 'do', 'does', 'for', 'from',
  'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please', 'tell',
  'that', 'the', 'there', 'this', 'to', 'us', 'we', 'what', 'when', 'where',
  'which', 'who', 'with', 'you', 'your',
  'au', 'aux', 'avec', 'ce', 'ces', 'comment', 'dans', 'de', 'des', 'du', 'elle',
  'en', 'est', 'et', 'heures', 'la', 'le', 'les', 'moi', 'nos', 'notre', 'ou',
  'par', 'pas', 'pour', 'quel', 'quelle', 'quels', 'quelles', 'qui', 'sur', 'un',
  'une', 'vous', 'votre',
  'amakuru', 'ese', 'gute', 'iki', 'ni', 'niba', 'mu', 'na',
  'ku', 'ko', 'wa', 'ya', 'za', 'kuki', 'ryari', 'he', 'mwe',
]);

const LANGUAGE_HINTS = {
  fr: new Set([
    'bonjour', 'merci', 'combien', 'pourquoi', 'quand',
    'comment', 'heures', 'prix', 'ou', 'est',
  ]),
  rw: new Set([
    'amakuru', 'murakoze', 'mufite', 'ndashaka', 'ryari',
    'gute', 'iki', 'ese', 'serivisi', 'igiciro',
  ]),
};

const FALLBACKS = {
  en: "I don't have enough information to answer that. I'll connect you with a team member for assistance.",
  rw: "Nta makuru ahagije mfite yo gusubiza icyo kibazo. Ndakuhuza n'umukozi kugira ngo agufashe.",
  fr: "Je n’ai pas assez d’informations pour répondre à cette question. Je vais vous mettre en contact avec un membre de l’équipe.",
};

const TOKEN_ALIASES = {
  services: 'service',
  amenities: 'amenity',
  facilities: 'facility',
  offers: 'offer',
  offering: 'offer',
  offered: 'offer',
  provide: 'offer',
  provides: 'offer',
  providing: 'offer',
  rooms: 'room',
  prices: 'price',
  costs: 'cost',
  bookings: 'booking',
  reservations: 'reservation',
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
    .filter(token => token.length > 1 && !STOP_WORDS.has(token))
    .map(token => TOKEN_ALIASES[token] || token);
}

export function detectKnowledgeLanguage(value, preferredLanguage = 'auto') {
  if (['en', 'rw', 'fr'].includes(preferredLanguage)) {
    return preferredLanguage;
  }

  const tokens = new Set(normalizeKnowledgeText(value).split(' '));

  let frenchScore = 0;
  let kinyarwandaScore = 0;

  for (const token of tokens) {
    if (LANGUAGE_HINTS.fr.has(token)) frenchScore++;
    if (LANGUAGE_HINTS.rw.has(token)) kinyarwandaScore++;
  }

  if (frenchScore > kinyarwandaScore && frenchScore > 0) {
    return 'fr';
  }

  if (kinyarwandaScore > 0) {
    return 'rw';
  }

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
    if (candidateTokens.has(token)) overlap++;
  }

  const coverage = overlap / questionTokens.size;
  const dice = (2 * overlap) /
    (questionTokens.size + candidateTokens.size);

  // Allow short article sections to match simple questions.
  if (
    questionTokens.size === 1 &&
    overlap === 1 &&
    candidateTokens.size <= 4
  ) {
    return 0.76;
  }

  // Allow a short category or title to match a longer question.
  if (
    candidateTokens.size === 1 &&
    overlap === 1 &&
    questionTokens.size <= 4
  ) {
    return 0.76;
  }

  if (coverage >= 0.7 && dice >= 0.5) {
    return Math.min(0.95, Math.max(dice, coverage * 0.8));
  }

  return 0;
}

function getArticleCandidates(article) {
  const candidates = [
    article.title,
    article.category,
  ];

  const contentParts = String(article.content ?? '')
    .split(/[.!?;\n]+/)
    .map(part => part.trim())
    .filter(Boolean);

  candidates.push(...contentParts);

  return candidates.filter(
    candidate =>
      typeof candidate === 'string' &&
      candidate.trim()
  );
}

export function findKnowledgeMatch(question, articles, clientId) {
  if (!clientId || !Array.isArray(articles)) {
    return null;
  }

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
    const candidates = getArticleCandidates(article);

    const score = Math.max(
      0,
      ...candidates.map(candidate =>
        matchScore(question, candidate)
      )
    );

    if (score === 1) {
      return { article, score };
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { article, score };
    }
  }

  return best;
}

export function getKnowledgeResponse(
  question,
  articles,
  clientId,
  preferredLanguage = 'auto'
) {
  const language = detectKnowledgeLanguage(
    question,
    preferredLanguage
  );

  const match = findKnowledgeMatch(
    question,
    articles,
    clientId
  );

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
