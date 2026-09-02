require("dotenv").config({
  path: "../../.env",
});

const fs = require("fs");
const path = require("path");

const pool = require("../db");
const { createEmbedding } = require("../embeddings");

const INPUT_FILE = path.join(
  __dirname,
  "output",
  "chunks.json"
);

// Voyage free tier: 3 requests/minute.
// 22 seconds gives us a safe margin.
const DELAY_MS = 22000;

const MAX_RETRIES = 5;

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRateLimitError(error) {
  const message = String(
    error?.message || ""
  ).toLowerCase();

  return (
    message.includes("429") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("rpm")
  );
}

async function createEmbeddingWithRetry(
  content,
  chunkId
) {
  for (
    let attempt = 1;
    attempt <= MAX_RETRIES;
    attempt++
  ) {
    try {
      return await createEmbedding(
        content,
        "document"
      );
    } catch (error) {
      const rateLimited =
        isRateLimitError(error);

      if (
        !rateLimited ||
        attempt === MAX_RETRIES
      ) {
        throw error;
      }

      const waitTime =
        DELAY_MS * attempt;

      console.log(
        `  ⏳ Rate limited on chunk ${chunkId}.`
      );

      console.log(
        `     Waiting ${Math.round(
          waitTime / 1000
        )}s before retry ${attempt + 1}/${MAX_RETRIES}...`
      );

      await sleep(waitTime);
    }
  }
}

async function chunkAlreadyExists(chunk) {
  const result = await pool.query(
    `
    SELECT id
    FROM documents
    WHERE metadata->>'file' = $1
      AND metadata->>'chunk_index' = $2
      AND content = $3
    LIMIT 1;
    `,
    [
      chunk.metadata?.file || "",
      String(
        chunk.metadata?.chunk_index ?? 0
      ),
      chunk.content,
    ]
  );

  return result.rowCount > 0;
}

async function insertChunk(
  chunk,
  embedding
) {
  await pool.query(
    `
    INSERT INTO documents
      (
        content,
        source,
        page,
        section,
        metadata,
        embedding
      )
    VALUES
      ($1, $2, $3, $4, $5, $6::vector);
    `,
    [
      chunk.content,
      chunk.source,
      chunk.page,
      chunk.section,
      chunk.metadata || {},
      JSON.stringify(embedding),
    ]
  );
}

async function main() {
  console.log("\n================================");
  console.log(
    "Sundarbans Vector Ingestion"
  );
  console.log("================================\n");

  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(
      `Chunks file not found: ${INPUT_FILE}`
    );
  }

  const chunks = JSON.parse(
    fs.readFileSync(
      INPUT_FILE,
      "utf8"
    )
  );

  console.log(
    `Chunks loaded: ${chunks.length}`
  );

  console.log(
    `Delay between requests: ${DELAY_MS / 1000}s`
  );

  console.log(
    `Maximum retries: ${MAX_RETRIES}`
  );

  console.log(
    "\nResumable mode enabled."
  );

  console.log(
    "Existing chunks will be skipped.\n"
  );

  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  for (
    let i = 0;
    i < chunks.length;
    i++
  ) {
    const chunk = chunks[i];

    console.log(
      `[${i + 1}/${chunks.length}] Chunk ${chunk.id}`
    );

    try {
      // --------------------------------
      // Check whether this chunk already
      // exists in PostgreSQL.
      // --------------------------------

      const exists =
        await chunkAlreadyExists(
          chunk
        );

      if (exists) {
        skipped++;

        console.log(
          "  ↳ Already exists — skipped"
        );

        continue;
      }

      // --------------------------------
      // Generate Voyage embedding
      // --------------------------------

      console.log(
        "  ↳ Generating embedding..."
      );

      const embedding =
        await createEmbeddingWithRetry(
          chunk.content,
          chunk.id
        );

      if (
        !Array.isArray(embedding) ||
        embedding.length !== 1024
      ) {
        throw new Error(
          `Invalid embedding dimension: ${
            embedding?.length
          }. Expected 1024.`
        );
      }

      // --------------------------------
      // Insert into PostgreSQL
      // --------------------------------

      await insertChunk(
        chunk,
        embedding
      );

      inserted++;

      console.log(
        "  ✓ Embedded + inserted"
      );

      // --------------------------------
      // Wait before next API request.
      //
      // Don't wait after the final chunk.
      // --------------------------------

      if (i < chunks.length - 1) {
        console.log(
          `  ⏳ Waiting ${DELAY_MS / 1000}s...`
        );

        await sleep(DELAY_MS);
      }
    } catch (error) {
      failed++;

      console.error(
        `  ✗ Failed chunk ${chunk.id}:`
      );

      console.error(
        `    ${error.message}`
      );

      /*
       * Continue so one permanent failure
       * doesn't kill the entire ingestion.
       */
    }

    console.log(
      `  Progress → inserted: ${inserted}, skipped: ${skipped}, failed: ${failed}\n`
    );
  }

  console.log(
    "================================"
  );

  console.log(
    "Vector ingestion complete"
  );

  console.log(
    "================================"
  );

  console.log(
    `Total chunks: ${chunks.length}`
  );

  console.log(
    `Inserted:     ${inserted}`
  );

  console.log(
    `Skipped:      ${skipped}`
  );

  console.log(
    `Failed:       ${failed}`
  );

  console.log(
    "================================\n"
  );
}

main()
  .catch((error) => {
    console.error(
      "\n❌ Fatal error:"
    );

    console.error(error);

    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });