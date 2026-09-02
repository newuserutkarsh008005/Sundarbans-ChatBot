async function createEmbedding(text, inputType = "document") {
  const response = await fetch(
    "https://api.voyageai.com/v1/embeddings",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
      },
      body: JSON.stringify({
        input: [text],
        model: "voyage-4-lite",
        input_type: inputType,
      }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Voyage API error: ${error}`);
  }

  const data = await response.json();

  return data.data[0].embedding;
}

module.exports = {
  createEmbedding,
};