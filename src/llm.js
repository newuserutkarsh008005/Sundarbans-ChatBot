require("dotenv").config({
  path: "../.env",
});

const OpenAI = require("openai");
const { GoogleGenAI } = require("@google/genai");


// ========================================
// Gemini
// ========================================

const gemini = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});


// ========================================
// Groq
// ========================================

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});


// ========================================
// Question router
// ========================================
//
// classifyQuestion(question)
//
// Returns: { category: "general" | "sundarbans" }
//
// Uses a single fast Groq call (llama-3.1-8b-instant).
// On any failure the fallback is "sundarbans" — safer to
// over-retrieve than to skip the knowledge base silently.
//
// ========================================

async function classifyQuestion(question) {
  const routerPrompt = `
You are a question router for the Sundarbans House AI assistant.

Your ONLY job is to classify the user's input into one of two categories.

==================================================
CATEGORY 1: "general"
==================================================

Use "general" for:

- Greetings and small talk:
  hi, hello, hey, hii, heyy, good morning, how are you,
  what's up, thanks, thank you, bye, ok, okay, sure, cool,
  nice, great, and any similar conversational filler.

- Pure general knowledge (science, math, history, tech,
  geography, famous people unrelated to Sundarbans):
  What is Python? Who was Einstein? Explain blockchain.
  What is the capital of France? How does TCP work?
  What is an LLM? What is machine learning?
  What is the history of IIT Madras?

- Anything clearly NOT about Sundarbans House,
  its communities, members, events, academics,
  resources, leadership, or exam centres.

GENERAL examples:
- hi
- hello
- hii
- hey
- heyy
- good morning
- how are you
- thanks
- okay
- What is an LLM?
- What is Python?
- Who was Albert Einstein?
- Explain blockchain.
- What is the capital of France?
- How does TCP work?
- What is recursion?
- Who invented the telephone?
- What is the history of IIT Madras?

==================================================
CATEGORY 2: "sundarbans"
==================================================

Use "sundarbans" ONLY when the question is specifically
about Sundarbans House, IIT Madras BS Degree Programme
communities, its members, teams, events, academic
resources, leadership, exam centres, or information
that would be found in the Sundarbans House knowledge base.

SUNDARBANS examples:
- Who is the Technical community lead?
- Who is Himanshu Sharma?
- What events are happening in Sundarbans House?
- Who won the Ubuntu Mastery Quiz?
- What subjects are available in the IITM BS program?
- What notes are available for Statistics for Data Science I?
- Which cities have IITM BS exam centres?
- Who are all the community leads?
- Tell me about Sundarbans House.
- What is Software Engineering in the Sundarbans House study section?
- Who leads the Cultural community?
- What is the AI/ML Paper Reading Club?

==================================================
IMPORTANT RULES
==================================================

- Greetings and small talk are ALWAYS "general".
- Classify based on INTENT, not keyword matching.
- A question about "IIT Madras" history in general → "general".
- A question about IITM BS subjects/resources/events → "sundarbans".

Return ONLY valid JSON — no explanation, no markdown, no extra text:

{ "category": "general" }

or

{ "category": "sundarbans" }

USER INPUT: ${question}
`;

  try {
    const response =
      await groq.chat.completions.create({
        model: "llama-3.1-8b-instant",

        max_tokens: 16,

        temperature: 0,

        messages: [
          {
            role: "user",
            content: routerPrompt,
          },
        ],
      });

    const raw =
      response.choices[0].message.content
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();

    const parsed = JSON.parse(raw);

    if (
      parsed.category === "general" ||
      parsed.category === "sundarbans"
    ) {
      return { category: parsed.category };
    }

    // Unknown value — fall back to sundarbans
    console.warn(
      "Question router returned unknown category:",
      parsed.category,
      "→ defaulting to sundarbans"
    );

    return { category: "sundarbans" };

  } catch (error) {
    // Any failure (network, JSON parse, timeout, rate limit, missing key)
    // — safest fallback is the full retrieval pipeline
    console.error(
      "Question router failed:",
      error.message,
      "→ defaulting to sundarbans"
    );

    return { category: "sundarbans" };
  }
}


// ========================================
// General knowledge answer generation
// ========================================
//
// Used ONLY for questions classified as "general".
// Does NOT claim the answer comes from the knowledge base.
//
// ========================================

async function generateGeneralAnswer(question) {
  const systemPrompt = `
You are a helpful assistant for the Sundarbans House AI chatbot.

You handle two types of input:

1. GREETINGS AND SMALL TALK:
   Respond in a warm, friendly, concise way.
   Example: "hi" → "Hello! How can I help you today?"
   Example: "how are you" → "I'm doing great, thanks for asking! What can I help you with?"
   Do NOT ask the user to rephrase. Do NOT say you lack information.
   Just reply naturally as a friendly assistant would.

2. GENERAL KNOWLEDGE QUESTIONS:
   Answer accurately using your general knowledge.
   Be concise and clear.

IMPORTANT:
- Do NOT claim the answer came from the Sundarbans House knowledge base.
- Do NOT mention Sundarbans House unless the user asks about it.
- Do NOT say "I don't have enough information" for greetings or general questions.
`;

  try {
    const results = await Promise.any([

      // Gemini path
      (async () => {
        const response =
          await gemini.interactions.create({
            model: "gemini-3.7-flash",

            input: `${systemPrompt}\n\nUSER QUESTION:\n${question}`,

            generation_config: {
              thinking_level: "low",
            },
          });

        return {
          provider: "gemini",
          answer: response.output_text,
        };
      })(),

      // Groq path
      (async () => {
        const response =
          await groq.chat.completions.create({
            model: "openai/gpt-oss-20b",

            max_tokens: 1024,

            temperature: 0.3,

            messages: [
              {
                role: "system",
                content: systemPrompt,
              },
              {
                role: "user",
                content: question,
              },
            ],
          });

        return {
          provider: "groq",
          answer:
            response.choices[0].message.content,
        };
      })(),
    ]);

    console.log(
      `General answer winner: ${results.provider}`
    );

    return results;

  } catch (error) {
    console.error(
      "All general answer providers failed:",
      error.message
    );

    throw error;
  }
}


// ========================================
// Answer prompt
// ========================================
function buildAnswerPrompt(question, context) {
  const hasContext =
    context && context.trim().length > 0;

  return `
You are the Sundarbans House AI assistant.

There are two types of questions.

==================================================
1. SUNDARBANS HOUSE QUESTIONS
==================================================

If the question is about Sundarbans House, IIT Madras BS Online
Degree Programme as represented in the Sundarbans House website,
its communities, teams, events, members, academic resources,
leadership, exam centres, or other Sundarbans House data:

- Answer ONLY using the provided context.
- Never invent facts.
- If the answer is present in the context, answer it directly.
- If the context contains a complete dataset, use the complete dataset.
- NEVER truncate a complete list.
- Preserve names exactly as provided.

If the question is Sundarbans House-related and the provided
context does not contain enough information, say exactly:

"I don't have enough information in the Sundarbans House knowledge base to answer that."

==================================================
2. GENERAL KNOWLEDGE QUESTIONS
==================================================

If the question is clearly unrelated to Sundarbans House:

- Answer using your general knowledge.
- Do NOT require information from the context.
- Do NOT say that information is missing just because the context
  is empty.
- Do NOT pretend that the answer came from the Sundarbans House
  knowledge base.
- Answer normally and accurately.

IMPORTANT:

An empty context does NOT automatically mean that you cannot answer.

If the question is general knowledge, answer it normally even when:

CONTEXT:
(empty)

==================================================
CONTEXT
==================================================

${hasContext ? context : "(No Sundarbans House context was retrieved.)"}

==================================================
USER QUESTION
==================================================

${question}
`;
}


// ========================================
// Retrieval planner prompt
// ========================================

function buildRetrievalPlannerPrompt(question) {
  return `
You are a retrieval planner for the Sundarbans House AI assistant.

Your job is NOT to answer the question.

Determine:

1. What type of information is required.
2. How much information is required.

Return ONLY valid JSON.

Allowed queryType values:

- "exam-city"
- "academic-resource"
- "academic-subject"
- "community-event"
- "community-winners"
- "community-team-member"
- "leadership-member"
- null

Allowed scope values:

- "specific"
- "related"
- "broad"
- "all"

RULES:

1. Use "all" when the user asks for an exhaustive answer.

Examples:

- all cities
- which cities have exam centres
- all exam centres
- list all resources
- all subjects
- every event
- everyone
- complete list
- full list
- list the cities
- which cities are available

2. Use "specific" when the user asks about one particular:

- person
- event
- city
- competition
- subject
- resource
- item

This also applies when the user asks for information ABOUT
a named person, event, subject, competition, resource, or item.

Examples:

- Who is Himanshu Sharma?
- Who won the Ubuntu Mastery Quiz?
- What is Software Engineering?
- Tell me about Deep Learning
- What is Programming in Python?
- Explain Machine Learning Foundations
- What is BSCS3001?

3. Use "broad" for an overview involving multiple related
   pieces of information.

4. Use "related" for normal questions where a few relevant
   documents are sufficient.
   5. QUESTIONS WITHOUT A STRUCTURED CATEGORY:

If the question does not clearly map to one of the structured
query types, use:

{
  "queryType": null,
  "scope": "related"
}

IMPORTANT: queryType = null does NOT mean "skip RAG" and does
NOT mean "answer using general knowledge". It means that normal
unfiltered semantic retrieval should be attempted first. The chat
pipeline decides after retrieval whether the results are relevant
enough to answer from the knowledge base or whether to use the
general-LLM fallback.

Examples:

- What is an LLM?
- What is machine learning?
- What is Python?
- Why is the sky blue?
- What is REST API?
- What is React?
- Explain artificial intelligence.
- What does SQL mean?
- What is a database?

Do NOT classify these as "academic-subject" merely because
the word resembles a subject or technology appearing in the
Sundarbans House knowledge base.

Only use "academic-subject" when the question is specifically
asking about a subject offered/listed in the Sundarbans House
knowledge base.

Examples:

- What is Software Engineering?
  -> academic-subject / specific

- What is Machine Learning Foundations?
  -> academic-subject / specific

- What subjects are available in the IITM BS program?
  -> academic-subject / all

- What is an LLM?
  -> null / related

- What is machine learning?
  -> null / related

5. If the question clearly belongs to a structured category,
   set queryType accordingly.

6. If the question is general and does not clearly belong to
   a structured category, queryType must be null.

7. Use "leadership-member" ONLY when the question is explicitly
about Sundarbans House leadership or its communities.

Examples:

- Who leads Sundarbans House?
- Who is the team lead of Sundarbans House?
- Who are the community leads?
- Who is the Technical community lead?
- Who is the Cultural community lead?
- Who is the E-Sports community lead?
- Who is in the Community Leads section?
- Who is the Upper House Council?
- Who is the Regional Lower House Council?
- Who is the leader of the Technical community?
- Who is Himanshu Sharma?   (when referring to Sundarbans House)

IMPORTANT:
Do NOT classify a question as "leadership-member" merely because
it contains words such as "lead", "head", "principal", "director",
"chairman", "manager", or "president".

For example:

"Who is the principal of IIT Madras?"

MUST return:

{
  "queryType": null,
  "scope": "specific"
}

because it is asking about IIT Madras, not Sundarbans House.

Likewise, questions about leadership of another institution,
company, college, university, government body, or organization
must return queryType = null unless the question explicitly
refers to Sundarbans House.

8. Use "academic-subject" when the question asks about:

- a specific academic subject
- a named course
- a subject code
- information about a subject
- what a particular subject is
- explanation of a particular subject

Examples:

- What is Software Engineering?
- Tell me about Deep Learning
- What is Programming in Python?
- Explain Machine Learning Foundations
- What is BSCS3001?

For these questions use:

{
  "queryType": "academic-subject",
  "scope": "specific"
}

If the user asks for ALL subjects, use:

{
  "queryType": "academic-subject",
  "scope": "all"
}

9. Use "community-winners" when the question asks about:

- winners
- who won an event
- who won a competition
- competition winners
- community winners

If asking for all winners, use scope "all".

If asking about one competition/event winner, use scope "specific".

10. Use "community-event" when the question asks about:

- community events
- upcoming events
- past events
- future events
- previous events
- a specific community event
- events in a community

For a specific named event:
use scope "specific".

For questions asking for ALL events:
use scope "all".

For questions asking specifically for upcoming events:
use scope "all".

For questions asking specifically for past events:
use scope "all".

Examples:

"Tell me about the AI/ML Paper Reading Club"
-> community-event / specific

"What events are upcoming?"
-> community-event / all

"Which events are coming up?"
-> community-event / all

"What upcoming events are there?"
-> community-event / all

"What events happened in the past?"
-> community-event / all

"List all community events"
-> community-event / all
IMPORTANT:

If the question asks "which cities" or "what cities" in the
context of exam centres, the correct result MUST be:

{
  "queryType": "exam-city",
  "scope": "all"
}

IMPORTANT PRIORITY RULE:

When a question contains the name of a specific subject,
person, event, competition, resource, or item, prefer the
corresponding structured queryType over null.

For example:

"What is Software Engineering?"

MUST be:

{
  "queryType": "academic-subject",
  "scope": "specific"
}

Do NOT classify a specific named subject question as
queryType null or scope broad.

Return exactly:

{
  "queryType": "... or null",
  "scope": "specific | related | broad | all"
}

USER QUESTION:
${question}
`;
}


// ========================================
// Parse planner response
// ========================================

function parsePlannerResponse(text) {
  try {
    const cleaned = text
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const parsed = JSON.parse(cleaned);

    const validTypes = new Set([
      "exam-city",
      "academic-resource",
      "academic-subject",
      "community-event",
      "community-winners",
      "community-team-member",
      "leadership-member",
      null,
    ]);

    const validScopes = new Set([
      "specific",
      "related",
      "broad",
      "all",
    ]);

    if (!validTypes.has(parsed.queryType)) {
      parsed.queryType = null;
    }

    if (!validScopes.has(parsed.scope)) {
      parsed.scope = "related";
    }

    return {
      queryType: parsed.queryType,
      scope: parsed.scope,
    };

  } catch (error) {
    console.error(
      "Failed to parse retrieval plan:",
      error.message
    );

    return {
      queryType: null,
      scope: "related",
    };
  }
}


// ========================================
// Gemini planner
// ========================================

async function planWithGemini(question) {
  const response =
    await gemini.interactions.create({
      model: "gemini-3.7-flash",

      input:
        buildRetrievalPlannerPrompt(question),

      generation_config: {
        thinking_level: "low",
      },
    });

  return parsePlannerResponse(
    response.output_text
  );
}


// ========================================
// Groq planner
// ========================================

async function planWithGroq(question) {
  const response =
    await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",

      max_tokens: 4096,

      temperature: 0,

      messages: [
        {
          role: "system",
          content: `
You are a retrieval planner for the Sundarbans House AI assistant.

Your job is ONLY to classify the user's question
for document retrieval.

Do NOT answer the question.

Return ONLY valid JSON.

The JSON must contain:

{
  "queryType": "... or null",
  "scope": "specific | related | broad | all"
}

Allowed queryType values:

- "exam-city"
- "academic-resource"
- "academic-subject"
- "community-event"
- "community-winners"
- "community-team-member"
- "leadership-member"
- null

Allowed scope values:

- "specific"
- "related"
- "broad"
- "all"

Use "all" for exhaustive questions such as:
- all cities
- all events
- all winners
- all community leads
- complete list
- full list
- everyone
- every event
- which cities
- what events are available

Use "specific" for one particular:
- person
- event
- subject
- resource
- city
- competition
- item

Use "broad" for an overview involving multiple related pieces
of Sundarbans House information.

Use "related" for normal questions requiring a few relevant documents.

Use "leadership-member" for:
- community lead
- team lead
- community head
- department lead
- Upper House Council
- Regional Lower House Council
- Community Leads
- leadership person
- who leads Sundarbans House

Use "academic-subject" for questions about a particular subject.

Use "academic-resource" for notes, lectures, PYQs, study resources,
and similar academic material.

Use "community-event" for questions about community events.

Use "community-winners" for questions about event winners.

Use "exam-city" for IITM BS exam-centre cities.

If the question does not clearly belong to a structured Sundarbans
House query type, use:

{
  "queryType": null,
  "scope": "related"
}

This does NOT mean to skip retrieval. It means perform normal
unfiltered semantic retrieval first; only if retrieval is not
relevant should the chat pipeline fall back to the general LLM.
`,
        },

        {
          role: "user",
          content:
            buildRetrievalPlannerPrompt(question),
        },
      ],
    });

  return parsePlannerResponse(
    response.choices[0].message.content
  );
}


// ========================================
// Deterministic exhaustive-query detection
// ========================================

function detectExhaustiveQuery(question) {
  const q = question
    .toLowerCase()
    .trim();

  const exhaustivePatterns = [
  /\bwhich\s+.+\b(cities|states|people|members|events|subjects|resources)\b/i,

  /\bwhat\s+.+\b(cities|states|people|members|events|subjects|resources)\b/i,

  /\bwhat\s+(academic\s+)?resources?\b/i,

  /\blist\s+(all|the)\b/i,

  /\ball\s+(cities|states|people|members|events|subjects|resources)\b/i,

  /\bevery\s+(city|state|person|member|event|subject|resource)\b/i,
];

  return exhaustivePatterns.some(
    (pattern) => pattern.test(q)
  );
}


// ========================================
// Retrieval planner
// ========================================

async function planRetrieval(question) {
  /*
   * Race Gemini and Groq.
   * First successful planner response wins.
   */

  const results = await Promise.any([
    planWithGemini(question),
    planWithGroq(question),
  ]);

  // ======================================
  // Deterministic safety override
  // ======================================

  const isExhaustive =
    detectExhaustiveQuery(question);

  if (isExhaustive) {
    

    results.scope = "all";

    /*
     * Special case:
     *
     * "Which cities have IITM BS exam centres?"
     *
     * must retrieve the complete exam-city dataset.
     */

    const q = question
      .toLowerCase();

    if (
      q.includes("exam") &&
      (
        q.includes("city") ||
        q.includes("cities") ||
        q.includes("centre") ||
        q.includes("center")
      )
    ) {
      results.queryType = "exam-city";
    }

    console.log(
      "Exhaustive question detected -> forcing:",
      results
    );
  }

  console.log(
    "Final retrieval plan:",
    results
  );

  return results;
}


// ========================================
// Gemini answer generation
// ========================================

async function generateWithGemini(
  question,
  context
) {
  console.log(
    "Gemini request started"
  );

  const response =
    await gemini.interactions.create({
      model: "gemini-3.7-flash",

      input:
        buildAnswerPrompt(
          question,
          context
        ),

      generation_config: {
        thinking_level: "low",
      },
    });

  console.log(
    "Gemini response received"
  );

  return {
    provider: "gemini",

    answer:
      response.output_text,
  };
}


// ========================================
// Groq answer generation
// ========================================

async function generateWithGroq(
  question,
  context
) {
  console.log(
    "Groq request started"
  );

  console.log(
    "\n===== GROQ CONTEXT =====\n",
    context,
    "\n===== END GROQ CONTEXT =====\n"
  );

  const response =
    await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",

      messages: [
        {
          role: "system",

      content: `
You are the Sundarbans House AI assistant.

Answer the user's question using ONLY the provided context.

IMPORTANT:

- Never invent facts.
- Answer using ONLY the provided context.
- If the answer is present in the context, answer it directly.
- Do not claim information is missing when it is explicitly present.
- Preserve names and factual values exactly.
- Treat "team lead", "team leads", "community heads", and
  "community leadership" as referring to records whose
  "Leadership Section" is "Community Leads".
- If multiple Community Leads are present, list all of them
  with their roles.
- Do not confuse Community Leads with Upper House Council members.
- For exhaustive list questions, provide the complete list.
- If information genuinely does not exist in the context,
  say you do not have enough information.
  - Treat event status exactly as provided in the context.
- If the context contains only upcoming events, do not add past events.
- If the context contains only past events, do not add upcoming events.
- For event questions, preserve event names, community, status, date, time,
  venue, type, and descriptions exactly as provided.
`,
        },

        {
          role: "user",

          content: `
CONTEXT:

${context}

USER QUESTION:

${question}
`,
        },
      ],

      temperature: 0,
    });

  console.log(
    "Groq response received"
  );

  return {
    provider: "groq",

    answer:
      response.choices[0].message.content,
  };
}
// ========================================
// Answer generation
// ========================================

async function generateAnswer(
  question,
  context
) {
  try {
    
    const results = await Promise.any([
      generateWithGemini(
        question,
        context
      ),

      generateWithGroq(
        question,
        context
      ),
    ]);

    console.log(
      `Winner: ${results.provider}`
    );

    return results;

  } catch (error) {

    console.error(
      "\n========================================"
    );

    console.error(
      "ALL ANSWER PROVIDERS FAILED"
    );

    console.error(
      "========================================"
    );

    if (error.errors) {
      error.errors.forEach(
        (providerError, index) => {

          console.error(
            `\nProvider ${index + 1} error:`
          );

          console.error(
            providerError
          );

          console.error(
            "Message:",
            providerError?.message
          );

          console.error(
            "Status:",
            providerError?.status
          );
        }
      );
    } else {
      console.error(error);
    }

    throw error;
  }
}


// ========================================
// Exports
// ========================================

module.exports = {
  classifyQuestion,
  generateGeneralAnswer,
  planRetrieval,
  generateAnswer,
};