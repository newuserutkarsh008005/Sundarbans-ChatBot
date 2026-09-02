const {
  searchDocumentsLocal,
  retrieveForContext,
  detectQueryType,
} = require("./retrieve-local");

/*
 * ============================================================
 * Sundarbans Context Builder
 * ============================================================
 *
 * Retrieval:
 *   retrieve-local.js
 *
 * Context builder:
 *   Converts retrieved database records into a clean,
 *   controlled context for the answer-generation LLM.
 *
 * Important:
 *   The LLM should answer ONLY from this context.
 * ============================================================
 */

const MAX_CONTEXT_CHARS = 18000;
const DEFAULT_FACT_RESULTS = 5;
const DEFAULT_COLLECTION_RESULTS = 30;


/*
 * ============================================================
 * Query intent
 * ============================================================
 */

function isCollectionQuery(query, queryType) {
  const q = String(query || "")
    .toLowerCase()
    .trim();

  /*
   * Explicit list/collection language.
   */
  if (
    /\b(list|all|every|each|which|what are|show me|give me)\b/.test(
      q
    )
  ) {
    return true;
  }

  /*
   * Some query types naturally represent collections.
   */
  if (queryType === "exam-city") {
    return true;
  }

  /*
   * Resource queries often ask for multiple resources.
   */
  if (
    queryType === "academic-resource" &&
    /\b(resources|notes|lectures|pyq|materials)\b/.test(q)
  ) {
    return true;
  }

  /*
   * Events can also be collection queries.
   */
  if (
    queryType === "community-event" &&
    /\b(events|competitions|hackathons|meetups)\b/.test(q)
  ) {
    return true;
  }

  /*
   * Winners:
   *
   * "Who won X?" is a fact lookup.
   *
   * "List all winners" is a collection query.
   */
  if (
    queryType === "community-winners" &&
    /\b(all|every|list|what are)\b/.test(q)
  ) {
    return true;
  }

  return false;
}


/*
 * ============================================================
 * Retrieval strategy
 * ============================================================
 */

async function retrieveDocuments(query) {
  const queryType = detectQueryType(query);

  const collection = isCollectionQuery(
    query,
    queryType
  );

  /*
   * Normal fact question:
   *
   * Retrieve a small highly relevant set.
   */
  if (!collection) {
    const documents =
      await searchDocumentsLocal(
        query,
        DEFAULT_FACT_RESULTS
      );

    return {
      documents,
      queryType,
      mode: "fact",
    };
  }

  /*
   * Collection/list question:
   *
   * Retrieve a larger candidate pool.
   */
  const documents =
    await retrieveForContext(
      query,
      DEFAULT_COLLECTION_RESULTS
    );

  /*
   * For known structured types, we can supplement
   * semantic retrieval with direct database retrieval.
   *
   * This is especially important for collection questions.
   */
  if (
    queryType === "exam-city"
  ) {
    return {
      documents:
        await retrieveAllByType(
          "exam-city"
        ),
      queryType,
      mode: "collection",
    };
  }

  if (
    queryType === "community-winners" &&
    /\b(all|every|list|what are)\b/i.test(query)
  ) {
    return {
      documents:
        await retrieveAllByType(
          "community-winners"
        ),
      queryType,
      mode: "collection",
    };
  }

  return {
    documents,
    queryType,
    mode: "collection",
  };
}


/*
 * ============================================================
 * Direct structured-data retrieval
 * ============================================================
 */

async function retrieveAllByType(type) {
  const pool = require("./db");

  const result = await pool.query(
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
    WHERE local_embedding IS NOT NULL
      AND metadata->>'type' = $1
    ORDER BY id ASC;
    `,
    [type]
  );

  return result.rows.map(
    (document) => ({
      ...document,
      similarity: Number(
        document.similarity
      ),
      retrievalScore: Number(
        document.retrieval_score
      ),
      retrieval: {
        queryType: type,
        semanticScore: null,
        lexicalScore: null,
        metadataBoost: 1,
      },
    })
  );
}


/*
 * ============================================================
 * Context formatting
 * ============================================================
 */

function formatDocument(document, index) {
  const metadata =
    document.metadata || {};

  const metadataLines = [];

  if (metadata.type) {
    metadataLines.push(
      `Type: ${metadata.type}`
    );
  }

  if (metadata.subject) {
    metadataLines.push(
      `Subject: ${metadata.subject}`
    );
  }

  if (metadata.subject_code) {
    metadataLines.push(
      `Subject Code: ${metadata.subject_code}`
    );
  }

  if (metadata.level) {
    metadataLines.push(
      `Level: ${metadata.level}`
    );
  }

  if (metadata.state) {
    metadataLines.push(
      `State: ${metadata.state}`
    );
  }

  if (metadata.region) {
    metadataLines.push(
      `Region: ${metadata.region}`
    );
  }

  if (metadata.title) {
    metadataLines.push(
      `Title: ${metadata.title}`
    );
  }

  if (metadata.author) {
    metadataLines.push(
      `Author: ${metadata.author}`
    );
  }

  if (metadata.competition) {
    metadataLines.push(
      `Competition: ${metadata.competition}`
    );
  }

  if (metadata.date) {
    metadataLines.push(
      `Date: ${metadata.date}`
    );
  }

  return [
    `SOURCE ${index + 1}`,
    `Page: ${document.page || "unknown"}`,
    `Section: ${document.section || "unknown"}`,
    metadataLines.length
      ? metadataLines.join("\n")
      : null,
    `Content:\n${document.content}`,
  ]
    .filter(Boolean)
    .join("\n");
}


/*
 * ============================================================
 * Build context
 * ============================================================
 */

function buildContext(documents) {
  if (
    !Array.isArray(documents) ||
    documents.length === 0
  ) {
    return {
      context: "",
      sources: [],
      truncated: false,
    };
  }

  const sections = [];
  const sources = [];

  let currentLength = 0;
  let truncated = false;

  for (
    let i = 0;
    i < documents.length;
    i++
  ) {
    const document =
      documents[i];

    const formatted =
      formatDocument(
        document,
        i
      );

    /*
     * Keep context under the configured limit.
     */
    if (
      currentLength +
        formatted.length >
      MAX_CONTEXT_CHARS
    ) {
      truncated = true;
      break;
    }

    sections.push(formatted);

    currentLength +=
      formatted.length;

    sources.push({
      id: document.id,
      page: document.page,
      section: document.section,
      type:
        document.metadata?.type ||
        null,
      similarity:
        document.similarity ?? null,
      source:
        document.source || null,
    });
  }

  return {
    context: sections.join(
      "\n\n---\n\n"
    ),
    sources,
    truncated,
  };
}


/*
 * ============================================================
 * Complete pipeline
 * ============================================================
 *
 * This is the function server.js will eventually call.
 *
 * query
 *   ↓
 * retrieval
 *   ↓
 * context construction
 *
 * It does NOT call the LLM yet.
 * ============================================================
 */

async function getContextForQuery(
  query
) {
  if (
    typeof query !== "string" ||
    !query.trim()
  ) {
    throw new Error(
      "Query is required"
    );
  }

  const retrieval =
    await retrieveDocuments(
      query
    );

  const context =
    buildContext(
      retrieval.documents
    );

  return {
    query,
    queryType:
      retrieval.queryType,
    mode:
      retrieval.mode,
    documents:
      retrieval.documents,
    context:
      context.context,
    sources:
      context.sources,
    truncated:
      context.truncated,
  };
}


module.exports = {
  isCollectionQuery,
  retrieveDocuments,
  buildContext,
  getContextForQuery,
};