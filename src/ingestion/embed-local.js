require("dotenv").config({
  path: "../../.env",
});

const fs = require("fs");
const path = require("path");

const pool = require("../db");
const {
  createLocalEmbedding,
} = require("../embeddings-local");

const INPUT_FILE = path.join(
  __dirname,
  "output",
  "chunks.json"
);

// Start here.
// If your M4 handles this comfortably, try 64 later.
const CONCURRENCY = 32;

async function findExistingChunks(chunks) {
  const result = await pool.query(`
    SELECT
      id,
      content,
      metadata->>'file' AS file,
      metadata->>'chunk_index' AS chunk_index,
      local_embedding IS NOT NULL AS has_local_embedding
    FROM documents
  `);

  const existing = new Map();

  for (const row of result.rows) {
    const key = `${row.file || ""}|${row.chunk_index || "0"}|${row.content}`;

    existing.set(key, {
      id: row.id,
      hasLocalEmbedding: row.has_local_embedding,
    });
  }

  return existing;
}

function chunkKey(chunk) {
  return `${chunk.metadata?.file || ""}|${String(
    chunk.metadata?.chunk_index ?? 0
  )}|${chunk.content}`;
}

async function processChunk(chunk, existing) {
  const key = chunkKey(chunk);
  const current = existing.get(key);

  try {
    // ----------------------------------------
    // Existing document + local embedding
    // ----------------------------------------

    if (current?.hasLocalEmbedding) {
      return {
        status: "skipped",
        id: chunk.id,
      };
    }

    // ----------------------------------------
    // Generate embedding locally
    // ----------------------------------------

    const embedding =
      await createLocalEmbedding(
        chunk.content
      );

    if (
      !Array.isArray(embedding) ||
      embedding.length !== 768
    ) {
      throw new Error(
        `Invalid embedding dimension: ${
          embedding?.length
        }. Expected 768.`
      );
    }

    // ----------------------------------------
    // Existing DB document:
    // update local embedding
    // ----------------------------------------

    if (current) {
      await pool.query(
        `
        UPDATE documents
        SET local_embedding = $1::vector
        WHERE id = $2;
        `,
        [
          JSON.stringify(embedding),
          current.id,
        ]
      );

      return {
        status: "embedded",
        id: chunk.id,
      };
    }

    // ----------------------------------------
    // New document:
    // insert it
    // ----------------------------------------

    const result = await pool.query(
      `
      INSERT INTO documents
        (
          content,
          source,
          page,
          section,
          metadata,
          local_embedding
        )
      VALUES
        (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6::vector
        )
      RETURNING id;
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

    return {
      status: "inserted",
      id: chunk.id,
      databaseId: result.rows[0].id,
    };
  } catch (error) {
    return {
      status: "failed",
      id: chunk.id,
      error: error.message,
    };
  }
}

async function processBatch(
  batch,
  existing
) {
  return Promise.all(
    batch.map((chunk) =>
      processChunk(
        chunk,
        existing
      )
    )
  );
}

async function main() {
  console.log("\n================================");
  console.log(
    "Sundarbans Local Vector Ingestion"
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
    `Concurrency: ${CONCURRENCY}`
  );

  console.log(
    "Embedding model: nomic-embed-text"
  );

  console.log(
    "Dimension: 768"
  );

  console.log(
    "\nBuilding existing-document index..."
  );

  const existing =
    await findExistingChunks(
      chunks
    );

  console.log(
    `Existing documents found: ${existing.size}`
  );

  let embedded = 0;
  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  const startTime = Date.now();

  for (
    let i = 0;
    i < chunks.length;
    i += CONCURRENCY
  ) {
    const batch = chunks.slice(
      i,
      i + CONCURRENCY
    );

    const batchStart = Date.now();

    console.log(
      `\nProcessing ${i + 1}-${Math.min(
        i + CONCURRENCY,
        chunks.length
      )} / ${chunks.length}`
    );

    const results =
      await processBatch(
        batch,
        existing
      );

    for (const result of results) {
      if (result.status === "skipped") {
        skipped++;
      }

      if (result.status === "embedded") {
        embedded++;
      }

      if (result.status === "inserted") {
        inserted++;
      }

      if (result.status === "failed") {
        failed++;

        console.error(
          `  ✗ Chunk ${result.id}: ${result.error}`
        );
      }
    }

    const elapsed =
      (Date.now() - startTime) / 1000;

    const batchSeconds =
      (Date.now() - batchStart) / 1000;

    const processed =
      embedded +
      inserted +
      skipped +
      failed;

    const rate =
      processed / Math.max(elapsed, 0.001);

    const remaining =
      chunks.length - processed;

    const etaSeconds =
      remaining / Math.max(rate, 0.001);

    console.log(
      `Batch time: ${batchSeconds.toFixed(2)}s`
    );

    console.log(
      `Progress: ${processed}/${chunks.length}`
    );

    console.log(
      `Embedded: ${embedded}`
    );

    console.log(
      `Inserted: ${inserted}`
    );

    console.log(
      `Skipped: ${skipped}`
    );

    console.log(
      `Failed: ${failed}`
    );

    console.log(
      `Speed: ${rate.toFixed(2)} chunks/sec`
    );

    console.log(
      `ETA: ${formatDuration(etaSeconds)}`
    );
  }

  const totalSeconds =
    (Date.now() - startTime) / 1000;

  console.log(
    "\n================================"
  );

  console.log(
    "Local vector ingestion complete"
  );

  console.log(
    "================================"
  );

  console.log(
    `Total chunks: ${chunks.length}`
  );

  console.log(
    `Embedded:     ${embedded}`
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
    `Total time:   ${formatDuration(totalSeconds)}`
  );

  console.log(
    "================================\n"
  );
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) {
    return "unknown";
  }

  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }

  const minutes =
    Math.floor(seconds / 60);

  const remainingSeconds =
    Math.round(seconds % 60);

  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  const hours =
    Math.floor(minutes / 60);

  const remainingMinutes =
    minutes % 60;

  return `${hours}h ${remainingMinutes}m`;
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