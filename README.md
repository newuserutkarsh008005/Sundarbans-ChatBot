# 🌿 Sundarbans House AI Chatbot

An AI-powered chatbot for Sundarbans House, built for the IIT Madras BS Degree Programme.

The chatbot combines Retrieval-Augmented Generation (RAG) with a general-purpose LLM fallback so that Sundarbans-specific questions are answered from the project's knowledge base while unrelated questions can fall back to a general model.

---

## ✨ Features

- **RAG-first architecture** — every question is searched against the Sundarbans knowledge base first.
- **General LLM fallback** — used when the knowledge base does not contain sufficiently relevant information.
- **Local embeddings** with Ollama using `nomic-embed-text`.
- **768-dimensional embeddings** compatible with the current pgvector data.
- **Neon PostgreSQL + pgvector** for vector retrieval.
- **Hybrid retrieval** combining semantic and lexical signals.
- **Structured retrieval** for data such as leadership and exam-centre information.
- **React + Vite frontend** with Markdown rendering.
- **Express.js backend** exposing the `/chat` API.
- Can be run **locally** or inside **GitHub Codespaces**.

---

## 🧠 Architecture

```
                    ┌─────────────────────┐
                    │      User            │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ React + Vite         │
                    │ Frontend :5173       │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Express.js Backend   │
                    │ /chat :3000          │
                    └──────────┬───────────┘
                               │
                         RAG FIRST
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Ollama                │
                    │ :11434                │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ nomic-embed-text     │
                    │ 768-dimensional      │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ Neon PostgreSQL      │
                    │ + pgvector           │
                    └──────────┬───────────┘
                               │
                               ▼
                       Relevant result?
                         ┌─────┴─────┐
                        YES         NO
                         │           │
                         ▼           ▼
                       RAG      General LLM
                      Answer     Fallback
```

### Design principle

There is intentionally **no initial "general vs Sundarbans" classifier**.

The flow is:

```
Question
   ↓
Search Sundarbans knowledge base
   ↓
Relevant information found?
   ├── YES → answer from RAG
   └── NO  → general LLM fallback
```

---

## 📁 Project Structure

```
Sundarbans-ChatBot/
│
├── src/
│   ├── server.js
│   ├── db.js
│   ├── embeddings.js
│   ├── embeddings-local.js
│   ├── retrieve.js
│   ├── retrieve-local.js
│   ├── llm.js
│   ├── ingest.js
│   ├── context.js
│   └── ingestion/
│       ├── chunk.js
│       ├── embed.js
│       ├── embed-local.js
│       ├── extract.js
│       └── output/
│           ├── chunks.json
│           └── knowledge.json
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── App.css
│   ├── package.json
│   └── ...
│
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

---

## ⚙️ Requirements

Install the following before running the application:

- Git
- Node.js
- npm
- Ollama
- `nomic-embed-text`
- Access to the project's Neon/PostgreSQL + pgvector database
- Gemini and/or Groq API credentials

> The repository does not contain the `.env` file or private credentials.

---

## 🚀 Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/newuserutkarsh008005/Sundarbans-ChatBot.git
cd Sundarbans-ChatBot
```

### 2. Install backend dependencies

From the repository root:

```bash
npm install
```

### 3. Install frontend dependencies

```bash
cd frontend
npm install
cd ..
```

### 4. Install Ollama

For macOS/Linux:

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

Verify:

```bash
ollama --version
```

### 5. Download the embedding model

```bash
ollama pull nomic-embed-text
```

Verify:

```bash
ollama list
```

You should see:

```
nomic-embed-text:latest
```

---

## 🔐 Environment Variables

Create a `.env` file in the root of the repository:

```
Sundarbans-ChatBot/
├── .env
├── src/
└── frontend/
```

Example:

```env
DATABASE_URL=YOUR_NEON_DATABASE_URL
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GROQ_API_KEY=YOUR_GROQ_API_KEY
VOYAGE_API_KEY=YOUR_VOYAGE_API_KEY
SUNDARBANS_FRONTEND_PATH=YOUR_LOCAL_SUNDARBANS_FRONTEND_PATH
```

Replace the placeholders with valid credentials.

### Security

- Never commit `.env` to GitHub.
- Never expose:
  - API keys
  - Database passwords
  - Private connection strings
  - Other secrets
- If a secret is accidentally committed, revoke or rotate it immediately.

---

## 🗄️ Database Requirements

The backend uses:

- PostgreSQL
- Neon
- pgvector

The database must contain the Sundarbans House knowledge-base data and the local embeddings required by the current retrieval implementation.

The current local retrieval path expects embeddings generated using:

- `nomic-embed-text`

with:

- 768 dimensions

### Important embedding compatibility rule

Two embedding models can both produce 768-dimensional vectors and still be incompatible.

For example:

```
Model A → 768D
Model B → 768D
```

does **not** mean their vectors can be mixed.

If the embedding model is changed, the stored knowledge-base documents normally need to be **re-embedded** using the new model.

---

## ▶️ Running the Application Locally

The easiest setup uses three terminals.

### Terminal 1 — Ollama

```bash
ollama serve
```

Verify from another terminal:

```bash
curl -s http://localhost:11434/api/tags
```

Make sure `nomic-embed-text:latest` appears.

### Terminal 2 — Backend

From the repository root:

```bash
node src/server.js
```

Expected output:

```
Sundarbans Chatbot API running on http://localhost:3000
```

Test the health endpoint:

```bash
curl http://localhost:3000/
```

Expected:

```json
{
  "message": "Sundarbans Chatbot API is running",
  "status": "ok"
}
```

Test chat:

```bash
curl "http://localhost:3000/chat?q=hello"
```

A JSON response containing an answer should be returned.

### Terminal 3 — Frontend

```bash
cd frontend
npm run dev
```

Vite normally starts on:

```
http://localhost:5173
```

Open the displayed URL in your browser.

---

## 🌐 Frontend → Backend Configuration

The frontend communicates with the backend through:

```
frontend/src/App.jsx
```

For local development:

```js
const API_URL = "http://localhost:3000";
```

### Important

`localhost` always refers to the computer where the browser is running.

Therefore, if you open the frontend from a different computer, the frontend cannot use `http://localhost:3000` unless the backend is also running on that same computer.

For remote access, use a reachable backend URL.

---

## ☁️ GitHub Codespaces

The project can also be run inside GitHub Codespaces.

After opening the repository in a Codespace:

```bash
npm install
```

Install frontend dependencies:

```bash
cd frontend
npm install
cd ..
```

Install Ollama:

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

Download the model:

```bash
ollama pull nomic-embed-text
```

Start Ollama:

```bash
nohup ollama serve > /tmp/ollama.log 2>&1 &
```

Configure the required environment variables/secrets.

Start the backend:

```bash
node src/server.js
```

In another terminal:

```bash
cd frontend
npm run dev
```

---

## 🔌 Codespaces Port Setup

Recommended demo configuration:

| Port  | Visibility |
|-------|------------|
| 5173  | Public     |
| 3000  | Public     |
| 11434 | Private    |

Share this (frontend URL):

```
https://<codespace-name>-5173.app.github.dev
```

Keep this **private**:

```
11434
```

Do not expose the Ollama server directly to the public internet.

> Codespaces public URLs are intended for development/demo use rather than permanent production hosting.

If the Codespace is stopped, the application will normally become unavailable until the Codespace and required processes are running again.

---

## 🧪 Testing

Use the following test questions after starting the application.

### Sundarbans / RAG tests

- What is Sundarbans House?
- Who are the community leads?
- Who is the Secretary of Sundarbans House?
- What is the mission of Sundarbans House?
- How many members are there?
- Which exam centres are available in West Bengal?
- Which exam centres are available in Maharashtra?
- Which cities in Tamil Nadu have exam centres?

### General-knowledge fallback tests

- What is an operating system?
- What is Einstein's theory of relativity?

---

## 🐛 Troubleshooting

**`vite: not found`**

```bash
cd frontend
npm install
npm run dev
```

**Ollama connection failed**

Start Ollama:

```bash
ollama serve
```

Then verify:

```bash
curl -s http://localhost:11434/api/tags
```

**Model missing**

```bash
ollama pull nomic-embed-text
```

**Backend unavailable**

Start:

```bash
node src/server.js
```

Then test:

```bash
curl -i http://localhost:3000/
```

**Frontend cannot contact backend**

Check `frontend/src/App.jsx` and verify:

```js
const API_URL = "...";
```

For local development:

```js
const API_URL = "http://localhost:3000";
```

For Codespaces/external access, use the currently valid forwarded backend URL.

**Codespaces public URL returns 404**

Open the Ports panel and copy the current forwarded address for port 3000. Do not rely on an old Codespaces URL.

**RAG gives no answer**

Check:

- Ollama is running.
- `nomic-embed-text` is installed.
- `DATABASE_URL` is correct.
- The database contains the expected knowledge-base vectors.
- Stored vectors were generated with a compatible embedding model.

---

## 🧩 Current Known Limitations

The chatbot is functional, but some retrieval cases still require improvement:

- Secretary/leadership role lookup
- Filtering exam centres by state
- Filtering exam-centre cities by state
- Multiple questions in a single message

These are retrieval/data-structuring improvements and are separate from the basic hosting setup.

---

## 🔎 Current RAG Behavior

The intended behavior is:

```
Question
   │
   ▼
RAG retrieval FIRST
   │
   ▼
Relevant knowledge found?
   ├───────────────┐
   │               │
  YES              NO
   │               │
   ▼               ▼
RAG answer     General LLM
                fallback
```

The general LLM is not supposed to receive a question that already has a sufficiently relevant RAG answer.

---

## 🛠️ Development Notes

### Embeddings

- Current model: `nomic-embed-text`
- Current dimension: `768`
- Ollama endpoint: `http://localhost:11434`

### Backend

- Framework: Express.js
- Port: `3000`
- Main chat endpoint: `GET /chat?q=<question>`

### Frontend

- Framework: React
- Build/dev tool: Vite
- Default development port: `5173`

### Database

- Neon PostgreSQL + pgvector

---

## 📋 Full Startup Checklist

Before running the chatbot:

- [ ] Repository cloned
- [ ] Root `npm install` completed
- [ ] Frontend `npm install` completed
- [ ] `.env` created
- [ ] `DATABASE_URL` configured
- [ ] Gemini/Groq credentials configured
- [ ] Ollama installed
- [ ] `nomic-embed-text` downloaded
- [ ] Database contains the required knowledge base

Then:

- [ ] Ollama running on `:11434`
- [ ] Node backend running on `:3000`
- [ ] React frontend running on `:5173`
- [ ] `/` health endpoint returns 200
- [ ] `/chat` returns an answer
- [ ] Browser can communicate with backend
- [ ] Ollama port 11434 remains private

---

## 👥 For a New Teammate

A teammate can use this quick setup:

```bash
git clone https://github.com/newuserutkarsh008005/Sundarbans-ChatBot.git
cd Sundarbans-ChatBot

npm install

cd frontend
npm install
cd ..

ollama pull nomic-embed-text
```

Create `.env` in the repository root with the required credentials.

Then open three terminals:

**Terminal 1**

```bash
ollama serve
```

**Terminal 2**

```bash
node src/server.js
```

**Terminal 3**

```bash
cd frontend
npm run dev
```

Open:

```
http://localhost:5173
```

---

## ⚠️ Repository vs Runtime

Cloning the repository alone does not reproduce the complete running chatbot.

A complete environment contains:

```
GitHub repository
      +
Node dependencies
      +
Ollama
      +
nomic-embed-text
      +
.env credentials
      +
Populated Neon/pgvector database
```

If a developer does not have access to the populated database, they must populate a compatible database using the project's ingestion/data pipeline before RAG can work correctly.

---

## 📄 License

No license has been specified in the current repository.

---

🌿 **Sundarbans House AI Chatbot**
Built as an AI assistant for the Sundarbans House community.
