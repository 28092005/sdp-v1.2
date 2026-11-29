# LANGSMITH_SETUP.md — LangSmith Tracing Setup

## What LangSmith does here

LangSmith traces every run of the LangGraph Campus Knowledge Assistant workflow. Each trace shows:
- Which node ran (classify / retrieve / generate / insufficient)
- Input and output at each node
- Latency per node
- Whether the answer was grounded
- Citation count and provenance

No passwords, session tokens, user IDs, or raw personal data are sent to LangSmith.

---

## Environment Variables

Add these to your `.env` file (never commit `.env` to git):

```
LANGCHAIN_TRACING_V2=true
LANGCHAIN_API_KEY=<your-langsmith-api-key>
LANGCHAIN_PROJECT=campus-agentic-rag
LANGCHAIN_ENDPOINT=https://api.smith.langchain.com
```

To **disable** tracing, set:
```
LANGCHAIN_TRACING_V2=false
```
or remove `LANGCHAIN_API_KEY`. The app runs normally either way.

---

## How to get a LangSmith API key

1. Go to https://smith.langchain.com and sign in.
2. Click your profile → **API Keys** → **Create API Key**.
3. Copy the key into `LANGCHAIN_API_KEY` in `.env`.

---

## How tracing works in this project

LangSmith tracing is activated by the LangChain/LangGraph environment variables. When `LANGCHAIN_TRACING_V2=true` and a valid `LANGCHAIN_API_KEY` are set, LangGraph automatically sends trace data to LangSmith for every `graph.invoke()` call in `agenticRag.ts`.

The server logs at startup:
```
[LangSmith] Tracing enabled. Project: campus-agentic-rag
```

If the key is missing it logs:
```
[LangSmith] LANGCHAIN_TRACING_V2 is true but LANGCHAIN_API_KEY is not set.
```

---

## Finding traces

1. Open https://smith.langchain.com
2. Select project **campus-agentic-rag**
3. Each `/api/chat` request appears as one trace
4. Click a trace to see: classify → retrieve → generate (or insufficient) nodes with timing

---

## What is NOT sent to LangSmith

- Passwords or password hashes
- Session tokens or cookies
- Raw user IDs (only `conversationId` and `requestId` UUIDs)
- MongoDB credentials or Gemini API keys

---

## Selecting a different project

Change `LANGCHAIN_PROJECT=my-other-project` in `.env` and restart the server.

---

## Disabling tracing for a demo without internet

Set `LANGCHAIN_TRACING_V2=false` in `.env`. The entire app — including the Knowledge Assistant — works without any LangSmith connection.
