const OLLAMA_URL = "http://127.0.0.1:11434/api/embeddings";
const MODEL = "nomic-embed-text";

async function createLocalEmbedding(text) {
  const response = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      prompt: text,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();

    throw new Error(
      `Ollama embedding failed (${response.status}): ${errorText}`
    );
  }

  const data = await response.json();

  if (!Array.isArray(data.embedding)) {
    throw new Error(
      "Ollama response did not contain an embedding"
    );
  }

  if (data.embedding.length !== 768) {
    throw new Error(
      `Expected 768 dimensions, got ${data.embedding.length}`
    );
  }

  return data.embedding;
}

module.exports = {
  createLocalEmbedding,
};
