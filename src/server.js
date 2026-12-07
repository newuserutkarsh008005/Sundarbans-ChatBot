require("dotenv").config({
  path: "../.env",
});

const express = require("express");
const cors = require("cors");

const pool = require("./db");

const {
  createEmbedding,
} = require("./embeddings");

const {
  addDocument,
} = require("./ingest");

const {
  searchDocuments,
} = require("./retrieve");

const {
  searchDocumentsLocal,
  hasRelevantResults,
  RAG_RELEVANCE_THRESHOLD,
} = require("./retrieve-local");

const {
  generateGeneralAnswer,
  generateAnswer,
  planRetrieval,
} = require("./llm");

const app = express();


// ========================================
// Middleware
// ========================================

app.use(cors());
app.use(express.json());


// ========================================
// Health
// ========================================

app.get("/", (req, res) => {
  res.json({
    message: "Sundarbans Chatbot API is running",
    status: "ok",
  });
});


// ========================================
// Database test
// ========================================

app.get("/db-test", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      status: "ok",
      database: result.rows[0],
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: "Database connection failed",
    });
  }
});


// ========================================
// Cloud embedding test
// ========================================

app.get("/embedding-test", async (req, res) => {
  try {
    const text =
      "Sundarbans House is a vibrant student community under the IIT Madras BS Degree Programme.";

    const embedding = await createEmbedding(
      text,
      "document"
    );

    res.json({
      status: "ok",
      dimensions: embedding.length,
      firstFiveValues: embedding.slice(0, 5),
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});


// ========================================
// Ingest test
// ========================================

app.get("/ingest-test", async (req, res) => {
  try {
    const document = await addDocument({
      content:
        "Sundarbans House is a vibrant student community under the IIT Madras BS Degree Programme.",

      source: "sundarbans-frontend",

      page: "/",

      section: "About Sundarbans",

      metadata: {
        type: "website",
      },
    });

    res.json({
      status: "ok",
      document,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});


// ========================================
// Old cloud search test
// ========================================

app.get("/search-test", async (req, res) => {
  try {
    const query = req.query.q;

    if (!query) {
      return res.status(400).json({
        status: "error",
        message: "Query is required",
      });
    }

    const plan = await planRetrieval(query);

    const results =
      await searchDocumentsLocal(
        query,
        plan
      );

    res.json({
      status: "ok",
      query,
      plan,
      results,
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});


// ========================================
// LLM test
// ========================================

app.get("/llm-test", async (req, res) => {
  try {
    const result = await generateAnswer(
      "What is Sundarbans House?",
      `
Sundarbans House is a vibrant student
community under the IIT Madras BS Degree
Programme.
`
    );

    res.json({
      status: "ok",
      provider: result.provider,
      answer: result.answer,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});


// ========================================
// Planner test
// ========================================

app.get("/planner-test", async (req, res) => {
  try {
    const question = req.query.q;

    if (!question || !question.trim()) {
      return res.status(400).json({
        status: "error",
        message: "Question is required",
      });
    }

    const start = Date.now();

    const plan = await planRetrieval(
      question.trim()
    );

    res.json({
      status: "ok",
      question: question.trim(),
      plan,
      latency_ms: Date.now() - start,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});


// ========================================
// Production Chat
// ========================================

app.get("/chat", async (req, res) => {
  const requestStarted = Date.now();

  try {
    const question = req.query.q;

    if (!question || !question.trim()) {
      return res.status(400).json({
        status: "error",
        message: "Question is required",
      });
    }

    const cleanQuestion = question.trim();


    // ====================================
    // 1. RAG FIRST — DIRECT KNOWLEDGE SEARCH
    // ====================================
    //
    // There is intentionally NO general-vs-Sundarbans classifier.
    // The first operation is a normal, unfiltered semantic search.
    // Only after we know that the knowledge base has a relevant hit
    // do we optionally use the retrieval planner to refine a
    // structured/exhaustive RAG request.

    const initialPlan = {
      queryType: null,
      scope: "related",
    };

    let documents = [];
    let retrievalError = null;

    try {
      documents = await searchDocumentsLocal(
        cleanQuestion,
        initialPlan
      );
    } catch (error) {
      retrievalError = error;

      console.error(
        "Initial RAG retrieval failed:",
        error.message
      );
    }

    console.log(
      `Initial RAG retrieval: ${documents.length} candidate documents`
    );

    // ====================================
    // 2. RELEVANCE GATE
    // ====================================

    let ragRelevant = hasRelevantResults(
      documents
    );

    console.log(
      "Initial RAG relevance:",
      ragRelevant,
      `threshold=${RAG_RELEVANCE_THRESHOLD}`
    );

    // ====================================
    // 3. RAG MISS → GENERAL LLM FALLBACK
    // ====================================
    //
    // This is the only normal route to general knowledge. It is
    // reached only when the knowledge base has no sufficiently
    // relevant result, or when retrieval itself is unavailable.

    if (!ragRelevant) {
      console.log(
        retrievalError
          ? "RAG unavailable → using general LLM fallback"
          : "RAG not relevant → using general LLM fallback"
      );

      const generalResult =
        await generateGeneralAnswer(
          cleanQuestion
        );

      return res.json({
        status: "ok",
        question: cleanQuestion,
        answer: generalResult.answer,
        provider: generalResult.provider,
        category: "general-fallback",
        retrieval: {
          provider: "voyage-ai",
          model: "voyage-4-lite",
          queryType: null,
          scope: "related",
          documents_retrieved: documents.length,
          relevant: false,
          relevance_threshold: RAG_RELEVANCE_THRESHOLD,
          retrieval_error: retrievalError
            ? retrievalError.message
            : null,
        },
        sources: documents.map((doc) => ({
          id: doc.id,
          page: doc.page,
          section: doc.section,
          similarity: doc.similarity,
          retrievalScore: doc.retrievalScore,
          retrieval: doc.retrieval,
        })),
        latency_ms:
          Date.now() - requestStarted,
      });
    }

    // ====================================
    // 4. OPTIONAL RAG REFINEMENT
    // ====================================
    //
    // The planner is now inside the RAG path. It is never used to
    // decide whether the question is general. It only improves
    // retrieval for structured/exhaustive Sundarbans data.

    let plan = initialPlan;

    try {
      const planned = await planRetrieval(
        cleanQuestion
      );

      // Re-run retrieval only when the planner found a structured
      // type or an exhaustive request. For ordinary RAG questions,
      // keep the documents from the FIRST retrieval so we do not
      // perform unnecessary duplicate embedding/search work.
      const needsRefinedRetrieval =
        Boolean(planned.queryType) ||
        planned.scope === "all";

      if (needsRefinedRetrieval) {
        const refinedDocuments =
          await searchDocumentsLocal(
            cleanQuestion,
            planned
          );

        // Never throw away a useful initial RAG hit just because a
        // planner-specific retrieval returned nothing.
        if (refinedDocuments.length > 0) {
          documents = refinedDocuments;
        }

        plan = planned;

        console.log(
          "Refined RAG retrieval:",
          plan,
          `documents=${documents.length}`
        );
      }
    } catch (plannerError) {
      console.warn(
        "RAG refinement failed; keeping initial RAG results:",
        plannerError.message
      );
    }

    // The initial RAG hit already passed the relevance gate. If a
    // refined structured query replaced the documents, validate the
    // refined result too. If it did not produce relevant results,
    // retain the original candidates and answer from those instead
    // of producing an empty response.
    if (!hasRelevantResults(documents)) {
      console.warn(
        "Refined RAG results were not relevant; falling back to initial RAG candidates"
      );

      try {
        const fallbackDocuments =
          await searchDocumentsLocal(
            cleanQuestion,
            initialPlan
          );

        if (hasRelevantResults(fallbackDocuments)) {
          documents = fallbackDocuments;
          plan = initialPlan;
          ragRelevant = true;
        }
      } catch (fallbackRetrievalError) {
        console.warn(
          "Unable to restore initial RAG candidates:",
          fallbackRetrievalError.message
        );
      }
    }

    // ====================================
    // 5. BUILD CONTEXT
    // ====================================

    let context;


    // ------------------------------------
    // Exhaustive exam-city query
    // ------------------------------------

    if (
      plan.scope === "all" &&
      plan.queryType === "exam-city"
    ) {
      context = `
IIT MADRAS BS EXAM CENTRES

The following is the complete exam-centre
dataset from the Sundarbans House knowledge base.

Use this dataset to answer the user's question.

${documents
  .map((doc) => {
    const metadata =
      doc.metadata || {};

    return `
State: ${
      metadata.state || "Unknown"
    }

Exam Region: ${
      metadata.region || "Unknown"
    }

Exam Cities: ${
      Array.isArray(metadata.cities)
        ? metadata.cities.join(", ")
        : "Unknown"
    }
`;
  })
  .join("\n")}
`;
    }

    // ------------------------------------
    // Normal retrieval
    // ------------------------------------

    else {
      context = documents
        .map((doc, index) => {
          return `
SOURCE ${index + 1}

Source: ${doc.source}
Page: ${doc.page}
Section: ${doc.section}

${doc.content}
`;
        })
        .join(
          "\n----------------\n"
        );
    }


    // ====================================
    // 6. GENERATE RAG ANSWER
    // ====================================

    // ====================================
// 5. Generate answer
// ====================================

let result;

if (
  plan.scope === "all" &&
  plan.queryType === "exam-city"
) {
  const answer = [
    "**IIT Madras BS exam centres**",
    "",
    ...documents.map((doc) => {
      const metadata = doc.metadata || {};

      const state =
        metadata.state || "Unknown";

      const cities = Array.isArray(metadata.cities)
        ? metadata.cities
            .map((city) => String(city).trim())
            .filter(Boolean)
            .join(", ")
        : "Unknown";

      return `- **${state}:** ${cities}`;
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };

} 
 else if (
  plan.scope === "all" &&
  plan.queryType === "academic-resource"
) {
  const answer = [
    "**Academic resources available**",
    "",
    ...documents.map((doc) => {
      const content = doc.content || "";

      const getField = (field) => {
        const match = content.match(
          new RegExp(`^${field}:\\s*(.*)$`, "mi")
        );

        return match ? match[1].trim() : null;
      };

      const subject = getField("Subject");
      const subjectCode = getField("Subject Code");
      const level = getField("Level");
      const resourceType = getField("Resource Type");
      const title = getField("Title");
      const author = getField("Author");
      const link = getField("Resource Link");

      return [
        `- **${title || "Untitled resource"}**`,
        subject ? `  - Subject: ${subject}` : null,
        subjectCode ? `  - Subject Code: ${subjectCode}` : null,
        level ? `  - Level: ${level}` : null,
        resourceType ? `  - Type: ${resourceType}` : null,
        author ? `  - Author: ${author}` : null,
        link ? `  - Link: ${link}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };

} 
else if (
  plan.scope === "all" &&
  plan.queryType === "academic-resource"
) {
  const answer = [
    "**Academic resources available**",
    "",
    ...documents.map((doc) => {
      const metadata = doc.metadata || {};

      const title =
        metadata.title || "Untitled resource";

      const subject =
        metadata.subject || "Unknown subject";

      const subjectCode =
        metadata.subjectCode ||
        metadata["subject code"] ||
        "";

      const resourceType =
        metadata.resourceType ||
        metadata["resource type"] ||
        "Resource";

      const author =
        metadata.author || "";

      const link =
        metadata.resourceLink ||
        metadata.link ||
        metadata.url ||
        "";

      return [
        `- **${title}**`,
        `  - Subject: ${subject}`,
        subjectCode
          ? `  - Subject Code: ${subjectCode}`
          : null,
        `  - Type: ${resourceType}`,
        author
          ? `  - Author: ${author}`
          : null,
        link
          ? `  - Link: ${link}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };

} 
else if (
  plan.scope === "all" &&
  plan.queryType === "academic-subject"
) {
  const answer = [
    "**IITM BS program subjects**",
    "",
    ...documents.map((doc) => {
      const metadata = doc.metadata || {};

      const subject =
        metadata.subject ||
        metadata.name ||
        "Unknown subject";

      const subjectCode =
        metadata.subjectCode ||
        metadata["subject code"] ||
        "";

      return [
        `- **${subject}**`,
        subjectCode
          ? `  - Subject Code: ${subjectCode}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };
}
else if (
  plan.scope === "all" &&
  plan.queryType === "community-event"
) {
  const answer = [
    "**Sundarbans House community events**",
    "",
    ...documents.map((doc) => {
      const content = doc.content || "";

      const getField = (field) => {
        const match = content.match(
          new RegExp(`^${field}:\\s*(.*)$`, "mi")
        );

        return match
          ? match[1].trim()
          : null;
      };

      const community =
        getField("Community");

      const title =
        getField("Event") ||
        getField("Event Title") ||
        getField("Competition") ||
        "Untitled event";

      const status =
        getField("Event Status");

      const type =
        getField("Type");

      return [
        `- **${title}**`,
        community
          ? `  - Community: ${community}`
          : null,
        type
          ? `  - Type: ${type}`
          : null,
        status
          ? `  - Status: ${status}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };
}
else if (
  plan.scope === "all" &&
  plan.queryType === "community-winners"
) {
  const answer = [
    "**Sundarbans House community winners**",
    "",
    ...documents.map((doc) => {
      const metadata = doc.metadata || {};

      const community =
        metadata.community || "Unknown";

      const event =
        metadata.competition ||
        "Unknown competition";

      const winners =
        Array.isArray(metadata.winners)
          ? metadata.winners
          : [];

      return [
        `- **${event}**`,
        `  - Community: ${community}`,
        winners.length
          ? `  - Winner: ${winners.join(", ")}`
          : "  - Winner: No winner information",
      ].join("\n");
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };
}
else if (
  plan.queryType === "leadership-member"
) {
  const communityLeads =
    documents.filter(
      (doc) =>
        doc.metadata?.leadership_section ===
        "Community Leads"
    );

  const answer = [
    "**Community Leads (Team Leads) of Sundarbans House**",
    "",
    "| Team Member | Role |",
    "|---|---|",
    ...communityLeads.map((doc) => {
      const metadata = doc.metadata || {};

      return `| ${metadata.name || "Unknown"} | ${
        metadata.role || "Unknown"
      } |`;
    }),
  ].join("\n");

  result = {
    provider: "structured",
    answer,
  };
}
else {
  result = await generateAnswer(
    cleanQuestion,
    context
  );
}

    // ====================================
    // 6A. ANSWER-LEVEL RAG VALIDATION
    // ====================================
    //
    // Retrieval returning documents is NOT enough to declare RAG
    // successful. A retriever can return weak nearest-neighbour
    // matches for a completely unrelated question.
    //
    // If the RAG answer generator itself says that the supplied
    // context is insufficient, treat that as a RAG MISS and use the
    // general LLM. This is the final safety net for cases such as:
    //
    //   "What is an operating system?"
    //
    // where vector search may still return a few weak candidates.

    const ragAnswerText =
      typeof result?.answer === "string"
        ? result.answer.trim()
        : "";

    const ragAnswerLooksUnavailable =
      /(?:i\s*(?:don['’]?t|do not)\s+have\s+(?:enough|sufficient)\s+(?:information|context)|\b(?:no|not enough|insufficient)\s+(?:relevant\s+)?(?:information|context)\b|(?:the|provided|given)\s+context\s+(?:does not|doesn['’]?t)\s+(?:contain|provide|include)\s+(?:enough|sufficient|relevant))/i.test(
        ragAnswerText
      );

    if (
      !ragAnswerText ||
      ragAnswerLooksUnavailable
    ) {
      console.warn(
        ragAnswerLooksUnavailable
          ? "RAG answer indicates insufficient context; using general LLM fallback"
          : "RAG answer was empty; using general LLM fallback"
      );

      result = await generateGeneralAnswer(
        cleanQuestion
      );
    }

    // ====================================
    // 7. RESPONSE
    // ====================================

    res.json({
      status: "ok",

      question: cleanQuestion,

      answer: result.answer,

      provider: result.provider,

      category: "rag",

      retrieval: {
        provider: "ollama",
        model: "nomic-embed-text",

        queryType:
          plan.queryType,

        scope:
          plan.scope,

        documents_retrieved:
          documents.length,

        relevant: result.provider !== "gemini" &&
          result.provider !== "groq"
          ? true
          : ragRelevant,

        relevance_threshold:
          RAG_RELEVANCE_THRESHOLD,

        answer_source:
          result.provider === "structured"
            ? "rag-structured"
            : (result.provider === "gemini" || result.provider === "groq")
              ? (ragAnswerLooksUnavailable ? "general-fallback" : "rag-llm")
              : "unknown",
      },

      sources: documents.map(
        (doc) => ({
          id: doc.id,

          page:
            doc.page,

          section:
            doc.section,

          similarity:
            doc.similarity,

          retrievalScore:
            doc.retrievalScore,

          retrieval:
            doc.retrieval,
        })
      ),

      latency_ms:
        Date.now() -
        requestStarted,
    });

  } catch (error) {
    console.error(
      "\n/chat error:"
    );

    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
      stack: error.stack,
    });
  }
});


// ========================================
// Server
// ========================================
app.get("/team-test", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, section, metadata, LEFT(content, 500) AS content
      FROM documents
      WHERE metadata->>'type' = 'leadership-member'
      ORDER BY id;
    `);

    res.json({
      status: "ok",
      count: result.rows.length,
      rows: result.rows,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
});
const PORT = 3000;

app.listen(PORT, () => {
  console.log(
    `Sundarbans Chatbot API running on http://localhost:${PORT}`
  );
});