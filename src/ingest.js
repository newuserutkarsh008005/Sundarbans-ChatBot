
const pool = require("./db");
const { createEmbedding } = require("./embeddings");

async function addDocument({
  content,
  source,
  page,
  section,
  metadata = {},
}) {
  const embedding = await createEmbedding(content, "document");

  const result = await pool.query(
    `
    INSERT INTO documents
      (content, source, page, section, metadata, embedding)
    VALUES
      ($1, $2, $3, $4, $5, $6)
    RETURNING id, content, source, page, section;
    `,
    [
      content,
      source,
      page,
      section,
      metadata,
      JSON.stringify(embedding),
    ]
  );

  return result.rows[0];
}

module.exports = {
  addDocument,
};