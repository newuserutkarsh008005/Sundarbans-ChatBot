const fs = require("fs");
const path = require("path");

const INPUT_FILE = path.join(
  __dirname,
  "output",
  "knowledge.json"
);

const OUTPUT_FILE = path.join(
  __dirname,
  "output",
  "chunks.json"
);

const MAX_CHARS = 1800;
const OVERLAP_CHARS = 250;

function splitText(text) {
  if (text.length <= MAX_CHARS) {
    return [text.trim()];
  }

  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(
      start + MAX_CHARS,
      text.length
    );

    // Prefer breaking at a paragraph
    // or sentence boundary.
    if (end < text.length) {
      const paragraphBreak =
        text.lastIndexOf("\n", end);

      const sentenceBreak =
        text.lastIndexOf(". ", end);

      const bestBreak = Math.max(
        paragraphBreak,
        sentenceBreak
      );

      if (
        bestBreak > start + 500
      ) {
        end =
          bestBreak +
          (text[bestBreak] === "." ? 1 : 0);
      }
    }

    const chunk = text
      .slice(start, end)
      .trim();

    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= text.length) {
      break;
    }

    start = Math.max(
      end - OVERLAP_CHARS,
      start + 1
    );
  }

  return chunks;
}

function createChunks(documents) {
  const chunks = [];
  let chunkId = 1;

  for (const document of documents) {
    const text = String(
      document.content || ""
    ).trim();

    if (!text) {
      continue;
    }

    const pieces = splitText(text);

    pieces.forEach(
      (content, index) => {
        chunks.push({
          id: chunkId++,

          source:
            document.source,

          page:
            document.page,

          section:
            document.section,

          content,

          metadata: {
            ...document.metadata,

            chunk_index: index,

            chunk_count:
              pieces.length,
          },
        });
      }
    );
  }

  return chunks;
}

function main() {
  console.log(
    "\n================================"
  );

  console.log(
    "Sundarbans Knowledge Chunking"
  );

  console.log(
    "================================\n"
  );

  if (!fs.existsSync(INPUT_FILE)) {
    console.error(
      `❌ Input file not found: ${INPUT_FILE}`
    );

    process.exit(1);
  }

  const documents =
    JSON.parse(
      fs.readFileSync(
        INPUT_FILE,
        "utf8"
      )
    );

  console.log(
    `Documents loaded: ${documents.length}`
  );

  const chunks =
    createChunks(documents);

  fs.writeFileSync(
    OUTPUT_FILE,
    JSON.stringify(
      chunks,
      null,
      2
    ),
    "utf8"
  );

  console.log(
    `Chunks created: ${chunks.length}`
  );

  console.log(
    `Output: ${OUTPUT_FILE}`
  );

  console.log(
    "\n================================\n"
  );
}

main();