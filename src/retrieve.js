const pool = require("./db");
const { createEmbedding } = require("./embeddings");

async function searchDocuments(query, limit = 3) {
  const queryEmbedding = await createEmbedding(query, "query");

  const result = await pool.query(
    `
    SELECT
      id,
      content,
      source,
      page,
      section,
      1 - (embedding <=> $1::vector) AS similarity
    FROM documents
    WHERE embedding IS NOT NULL
    ORDER BY embedding <=> $1::vector
    LIMIT $2;
    `,
    [JSON.stringify(queryEmbedding), limit]
  );

  return result.rows;
}

module.exports = {
  searchDocuments,
};