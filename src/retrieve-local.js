const pool = require("./db");
const { createLocalEmbedding } = require("./embeddings-local");

/*
|--------------------------------------------------------------------------
| Query type configuration
|--------------------------------------------------------------------------
*/

const QUERY_TYPES = {
  "exam-city": {
    scopeAllLimit: 100,
    relatedLimit: 10,
  },

  "community-winners": {
    scopeAllLimit: 100,
    relatedLimit: 5,
  },

  "community-event": {
    scopeAllLimit: 100,
    relatedLimit: 8,
  },

  "community-team-member": {
    scopeAllLimit: 100,
    relatedLimit: 5,
  },
  "leadership-member": {
  scopeAllLimit: 100,
  relatedLimit: 8,
},

  "academic-subject": {
    scopeAllLimit: 100,
    relatedLimit: 8,
  },

  "academic-resource": {
    scopeAllLimit: 100,
    relatedLimit: 8,
  },

  "structured-data": {
    scopeAllLimit: 100,
    relatedLimit: 8,
  },
};

/*
|--------------------------------------------------------------------------
| Normalisation
|--------------------------------------------------------------------------
*/

function normalizePlan(plan = {}) {
  const queryType =
    typeof plan.queryType === "string"
      ? plan.queryType
      : null;

  const validScopes = new Set([
    "specific",
    "related",
    "broad",
    "all",
  ]);

  const scope =
    validScopes.has(plan.scope)
      ? plan.scope
      : "related";

  return {
    queryType,
    scope,
  };
}

/*
|--------------------------------------------------------------------------
| Structured retrieval
|--------------------------------------------------------------------------
|
| For exhaustive structured questions, don't use vector similarity.
|
| Example:
|
| "Which cities have IITM BS exam centres?"
|
| planner:
|   queryType = exam-city
|   scope     = all
|
| We simply return every exam-city record.
|
|--------------------------------------------------------------------------
*/

async function retrieveStructured(
  queryType,
  scope,
  query = ""
) {
  const config =
    QUERY_TYPES[queryType];

  if (!config) {
    return null;
  }

  if (
    scope !== "all" &&
    queryType !== "leadership-member"
  ) {
    return null;
  }

  const limit =
    config.scopeAllLimit;

  let whereClause =
    `metadata->>'type' = $1`;

  const params = [
    queryType,
  ];

  // --------------------------------------------------
  // Leadership -> only Community Leads
  // --------------------------------------------------

  // --------------------------------------------------
// Leadership -> Community Leads
// --------------------------------------------------

if (
  queryType === "leadership-member"
) {
  whereClause +=
    ` AND metadata->>'leadership_section' = 'Community Leads'`;

  const q = query.toLowerCase();

  const communities = [
    "technical",
    "cultural",
    "e-sports",
  ];

  const requestedCommunity =
    communities.find(
      (community) =>
        q.includes(community)
    );

  if (requestedCommunity) {
    whereClause +=
      ` AND LOWER(metadata->>'role') = $${params.length + 1}`;

    params.push(requestedCommunity);
  }
}

  // --------------------------------------------------
  // Event status filtering
  // --------------------------------------------------

  if (
    queryType === "community-event"
  ) {
    const q =
      query.toLowerCase();

    const wantsUpcoming =
      /\b(upcoming|future|next|soon)\b/.test(q);

    const wantsPast =
      /\b(past|previous|earlier|held|happened)\b/.test(q);

    if (
      wantsUpcoming &&
      !wantsPast
    ) {
      whereClause +=
        ` AND LOWER(COALESCE(metadata->>'status', '')) = 'upcoming'`;
    }

    if (
      wantsPast &&
      !wantsUpcoming
    ) {
      whereClause +=
        ` AND LOWER(COALESCE(metadata->>'status', '')) = 'past'`;
    }
  }

  const result =
    await pool.query(
      `
      SELECT
        id,
        content,
        source,
        page,
        section,
        metadata,
        1.0 AS similarity,
        1.0 AS retrieval_score
      FROM documents
      WHERE ${whereClause}
      ORDER BY id ASC
      LIMIT $${params.length + 1};
      `,
      [
        ...params,
        limit,
      ]
    );

  return result.rows.map(
    (row) => ({
      ...row,

      similarity:
        Number(row.similarity),

      retrievalScore:
        Number(row.retrieval_score),

      retrieval: {
        queryType,

        semanticScore: 1,

        lexicalScore: 1,

        metadataBoost: 0.15,

        mode:
          "structured-leadership",
      },
    })
  );
}

/*
|--------------------------------------------------------------------------
| Hybrid semantic retrieval
|--------------------------------------------------------------------------
*/

async function retrieveHybrid(
  query,
  queryType,
  limit
) {
  const queryEmbedding =
    await createLocalEmbedding(query);

  /*
   * We retrieve a wider candidate pool first.
   *
   * This is important because lexical scoring can
   * reorder the semantic candidates.
   */

  const candidateLimit = Math.max(
    limit * 5,
    30
  );

  const typeFilter = queryType
    ? `AND metadata->>'type' = $2`
    : "";

  const params = queryType
    ? [
        JSON.stringify(queryEmbedding),
        queryType,
        candidateLimit,
      ]
    : [
        JSON.stringify(queryEmbedding),
        candidateLimit,
      ];

  const result = await pool.query(
    `
    SELECT
      id,
      content,
      source,
      page,
      section,
      metadata,

      1 - (
        local_embedding <=> $1::vector
      ) AS similarity

    FROM documents

    WHERE local_embedding IS NOT NULL
      ${typeFilter}

    ORDER BY
      local_embedding <=> $1::vector

    LIMIT $${queryType ? 3 : 2};
    `,
    params
  );

  const queryWords = query
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      word.replace(/[^\w-]/g, "")
    )
    .filter(Boolean);

  const rows = result.rows.map((row) => {
    const content =
      row.content.toLowerCase();

    /*
     * Basic lexical relevance.
     *
     * Count how many query terms occur
     * in the document.
     */

    const matchedWords =
      queryWords.filter((word) =>
        content.includes(word)
      );

    const lexicalScore =
      queryWords.length > 0
        ? matchedWords.length /
          queryWords.length
        : 0;

    /*
     * Metadata boost.
     */

    let metadataBoost = 0;

    if (
      queryType &&
      row.metadata?.type === queryType
    ) {
      metadataBoost = 0.15;
    }

    const semanticScore =
      Number(row.similarity);

    const retrievalScore =
      semanticScore +
      lexicalScore * 0.1 +
      metadataBoost;

    return {
      ...row,

      similarity: semanticScore,
      retrievalScore,

      retrieval: {
        queryType,
        semanticScore,
        lexicalScore,
        metadataBoost,
        mode: "hybrid",
      },
    };
  });

  rows.sort(
    (a, b) =>
      b.retrievalScore -
      a.retrievalScore
  );

  return rows.slice(0, limit);
}

/*
|--------------------------------------------------------------------------
| RAG relevance gate
|--------------------------------------------------------------------------
|
| A semantic search can return candidates even when the question is
| unrelated to the knowledge base. The chat pipeline therefore uses
| this gate before allowing the RAG answer generator to answer.
|
| Default semantic threshold: 0.55. Override with
| RAG_RELEVANCE_THRESHOLD in the environment when tuning retrieval.
|--------------------------------------------------------------------------
*/

const RAG_RELEVANCE_THRESHOLD = Number(
  process.env.RAG_RELEVANCE_THRESHOLD || 0.55
);

function hasRelevantResults(documents = []) {
  if (!Array.isArray(documents) || documents.length === 0) {
    return false;
  }

  // Structured retrieval applies an explicit metadata filter.
  const hasStructuredResult = documents.some(
    (document) =>
      document?.retrieval?.mode === "structured-leadership"
  );

  if (hasStructuredResult) {
    return true;
  }

  const ranked = [...documents].sort(
    (a, b) =>
      Number(
        b?.retrievalScore ??
        b?.similarity ??
        -Infinity
      ) -
      Number(
        a?.retrievalScore ??
        a?.similarity ??
        -Infinity
      )
  );

  const best = ranked[0];

  const semanticScore = Number(
    best?.retrieval?.semanticScore ??
    best?.similarity ??
    -Infinity
  );

  const lexicalScore = Number(
    best?.retrieval?.lexicalScore ?? 0
  );

  if (semanticScore >= RAG_RELEVANCE_THRESHOLD) {
    return true;
  }

  // Strong lexical overlap can rescue a lower semantic score,
  // but still requires some semantic relationship.
  if (
    lexicalScore >= 0.5 &&
    semanticScore >= 0.35
  ) {
    return true;
  }

  return false;
}


/*
|--------------------------------------------------------------------------
| Main retrieval function
|--------------------------------------------------------------------------
*/

async function searchDocumentsLocal(
  query,
  plan = {},
  limit
) {
  if (!query || !query.trim()) {
    throw new Error("Query is required");
  }

  /*
   * Backwards compatibility:
   *
   * searchDocumentsLocal(query, 5)
   *
   * still works.
   */

  if (typeof plan === "number") {
    limit = plan;

    plan = {};
  }

  const normalizedPlan =
    normalizePlan(plan);

  const {
    queryType,
    scope,
  } = normalizedPlan;


    /*
   * --------------------------------------------------
   * RAG-FIRST BEHAVIOUR
   * --------------------------------------------------
   *
   * queryType = null does NOT mean "general" and does NOT mean
   * "skip retrieval". It means there is no structured metadata
   * filter, so normal unfiltered semantic retrieval is performed.
   * The chat pipeline decides after retrieval whether the results
   * are relevant enough for RAG or whether to use the general-LLM
   * fallback.
   */

  /*
   * --------------------------------------------------
   * STRUCTURED + ALL
   * --------------------------------------------------
   */

  const structuredResults =
  await retrieveStructured(
    queryType,
    scope,
    query
  );

  if (structuredResults) {
    console.log(
      `Structured retrieval: ${queryType} / all`
    );

    return structuredResults;
  }

  /*
   * --------------------------------------------------
   * DETERMINE LIMIT
   * --------------------------------------------------
   */

  let retrievalLimit;

  if (limit) {
    retrievalLimit = limit;
  } else if (
    queryType &&
    QUERY_TYPES[queryType]
  ) {
    retrievalLimit =
      QUERY_TYPES[queryType]
        .relatedLimit;
  } else {
    retrievalLimit = 5;
  }

  /*
   * --------------------------------------------------
   * HYBRID RETRIEVAL
   * --------------------------------------------------
   */

  console.log(
    `Hybrid retrieval: ${
      queryType || "general"
    } / ${scope} / k=${retrievalLimit}`
  );

  return retrieveHybrid(
    query,
    queryType,
    retrievalLimit
  );
}

module.exports = {
  searchDocumentsLocal,
  hasRelevantResults,
  RAG_RELEVANCE_THRESHOLD,
};