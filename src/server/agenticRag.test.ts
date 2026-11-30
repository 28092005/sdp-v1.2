import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@langchain/core/documents';
import { answerQuestion, createQuestionWorkflow, findVerifiedAdminQaMatch, MIN_RELEVANCE, normalizeQuestionText, QdrantKnowledgeRetriever, splitKnowledgeText } from './agenticRag.js';
import { runCampusGraph } from './campusGraph.js';
import { db } from './db.js';

const sampleText = [
  '# Library access',
  '',
  'Students can use the Jnana Chetana Library during the hours displayed by the library office.',
  'For a current schedule or overdue charge, consult the library office because this document does not specify a time or fee.'
].join('\n');

function adapters(options: {
  score?: number;
  inScope?: boolean;
  generated?: string;
  retrieveError?: Error;
  persistError?: Error;
} = {}) {
  return {
    classify: async () => options.inScope ?? true,
    retrieve: async () => {
      if (options.retrieveError) throw options.retrieveError;
      const chunks = await splitKnowledgeText(sampleText);
      return chunks.map(chunk => new Document({
        pageContent: chunk.pageContent,
        metadata: {
          score: options.score ?? 0.8,
          title: 'Library access',
          sourceUrl: 'https://www.kletech.ac.in/belagavi/library/',
          provenance: 'OFFICIAL_KLE'
        }
      }));
    },
    generate: async (_question: string, documents: Document[]) =>
      options.generated ?? 'The document says to check with the library office for current details [S1].',
    persist: async () => {
      if (options.persistError) throw options.persistError;
    }
  };
}

test('sample document chunks flow through the graph and return a known citation', async () => {
  const workflow = createQuestionWorkflow(adapters());
  const result = await workflow({ message: 'How do I confirm current library details?', provenance: 'OFFICIAL_KLE' });
  assert.equal(result.grounded, true);
  assert.match(result.answer, /\[S1\]/);
  assert.equal(result.citations[0]?.title, 'Library access');
  assert.equal(result.citations[0]?.source_url, 'https://www.kletech.ac.in/belagavi/library/');
});

test('out of scope questions return a clear insufficient answer without citations', async () => {
  const workflow = createQuestionWorkflow(adapters({ inScope: false }));
  const result = await workflow({ message: 'Explain a movie plot', provenance: 'OFFICIAL_KLE' });
  assert.equal(result.grounded, false);
  assert.equal(result.citations.length, 0);
  assert.match(result.answer, /not sufficient official information/i);
});

test('empty retrieval returns insufficient evidence', async () => {
  const workflow = createQuestionWorkflow({
    ...adapters(),
    retrieve: async () => []
  });
  const result = await workflow({ message: 'What does the campus library say?', provenance: 'OFFICIAL_KLE' });
  assert.equal(result.grounded, false);
  assert.equal(result.citations.length, 0);
});

test('weak retrieval below MIN_RELEVANCE (0.78) is rejected before answer generation', async () => {
  assert.equal(MIN_RELEVANCE, 0.78);
  let generated = false;
  const workflow = createQuestionWorkflow({
    ...adapters({ score: 0.75 }),
    generate: async () => { generated = true; return 'Unsupported answer [S1].'; }
  });
  const result = await workflow({ message: 'What does the source say?', provenance: 'OFFICIAL_KLE' });
  assert.equal(generated, false);
  assert.equal(result.grounded, false);
});

test('unknown citation markers fail closed', async () => {
  const workflow = createQuestionWorkflow(adapters({ generated: 'The campus charges a fee [S9].' }));
  const result = await workflow({ message: 'What is the fee?', provenance: 'OFFICIAL_KLE' });
  assert.equal(result.grounded, false);
  assert.equal(result.citations.length, 0);
});

test('retrieval and persistence failures propagate instead of being swallowed', async () => {
  const retrievalWorkflow = createQuestionWorkflow(adapters({ retrieveError: new Error('vector unavailable') }));
  await assert.rejects(
    retrievalWorkflow({ message: 'Ask about campus', provenance: 'OFFICIAL_KLE' }),
    /vector unavailable/
  );
  const persistenceWorkflow = createQuestionWorkflow(adapters({ persistError: new Error('mongo unavailable') }));
  await assert.rejects(
    persistenceWorkflow({ message: 'Ask about campus', provenance: 'OFFICIAL_KLE' }),
    /mongo unavailable/
  );
});
test('missing Gemini credentials produce an explicit configuration error', async () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    await assert.rejects(
      answerQuestion({ message: 'Where is the campus library?', provenance: 'OFFICIAL_KLE' }),
      /Gemini is not configured/
    );
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test('admin-verified knowledge_qa answers exact and rephrased questions directly without false positives', async () => {
  await db.waitForReady();
  const qaId = `QA-TEST-${Date.now()}`;
  const question = 'What are the Saturday timings for the Central Library?';
  const answer = 'The Central Library is open from 9:00 AM to 5:00 PM on Saturdays.';
  db.insertOne('knowledge_qa', {
    qaId,
    ticketId: 'TCK-QA-2026-TEST01',
    question,
    normalizedQuestion: normalizeQuestionText(question),
    answer,
    answeredBy: 'USR_004',
    answeredByName: 'Campus Admin',
    provenance: 'OFFICIAL_KLE',
    sourceTitle: 'Admin Verified Answer (TCK-QA-2026-TEST01)',
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  try {
    const exactMatch = await findVerifiedAdminQaMatch(question, 'OFFICIAL_KLE');
    assert.ok(exactMatch);
    assert.equal(exactMatch.score, 1);

    const rephrasedMatch = await findVerifiedAdminQaMatch('Saturday timing of central library?', 'OFFICIAL_KLE');
    assert.ok(rephrasedMatch);
    assert.equal(rephrasedMatch.qa.qaId, qaId);

    const unrelatedMatch = await findVerifiedAdminQaMatch('What are the library rules?', 'OFFICIAL_KLE');
    assert.equal(unrelatedMatch, null);

    const workflow = createQuestionWorkflow({
      ...adapters({ inScope: false }),
      persist: async () => undefined
    });
    const directResult = await workflow({
      message: 'Saturday timings for central library',
      provenance: 'OFFICIAL_KLE',
      userRole: 'student'
    });
    assert.equal(directResult.grounded, true);
    assert.match(directResult.answer, /9:00 AM to 5:00 PM/);
    assert.equal(directResult.citations[0]?.title, 'Admin Verified Answer (TCK-QA-2026-TEST01)');

    const graphResult = await runCampusGraph({
      message: 'What are the Saturday timings for the Central Library?',
      userId: 'USR_001',
      userRole: 'student',
      provenance: 'OFFICIAL_KLE'
    });
    assert.equal(graphResult.intent, 'KNOWLEDGE_QUERY');
    assert.equal(graphResult.grounded, true);
    assert.match(graphResult.answer, /9:00 AM to 5:00 PM/);

    const pendingStaffResult = await workflow({
      message: question,
      provenance: 'OFFICIAL_KLE',
      userRole: 'pending_staff'
    });
    assert.equal(pendingStaffResult.grounded, false);
  } finally {
    db.deleteOne('knowledge_qa', 'qaId', qaId);
  }
});

test('workflow defaults to ALL provenance and retrieves across all knowledge sources', async () => {
  let seenProvenance: string | undefined;
  const workflow = createQuestionWorkflow({
    ...adapters(),
    retrieve: async (_q, provenance) => {
      seenProvenance = provenance;
      return [new Document({
        pageContent: '7th sem time table: Dec 5 CIPE EXAM, Dec 7 BDA EXAM, Dec 11 CNS EXAM, 2 to 5 PM.',
        metadata: { score: 0.9, title: '7th sem time table', provenance: 'UPLOADED', sourceUrl: 'uploaded://campus/7th_sem.txt' }
      })];
    },
    generate: async () => 'Exams are Dec 5 CIPE, Dec 7 BDA, Dec 11 CNS from 2 to 5 PM [S1].',
    persist: async () => undefined
  });
  const res = await workflow({ message: '7th sem time table', provenance: 'ALL', userRole: 'student' });
  assert.equal(seenProvenance, 'ALL');
  assert.equal(res.grounded, true);
  assert.equal(res.citations[0]?.provenance, 'UPLOADED');
});

test('retriever directly resolves campus spatial locations and installed equipment by locationId', async () => {
  await db.waitForReady();
  const retriever = new QdrantKnowledgeRetriever('ALL');
  const docs = await retriever._getRelevantDocuments(
    "Explain the facilities, equipment, operating information, and related campus guidance for Boys' Toilet (Ground Floor) (GF_BOYS_TOILET)."
  );
  assert.ok(docs.length > 0);
  const top = docs[0];
  assert.ok(Number(top.metadata.score) >= MIN_RELEVANCE);
  assert.match(top.pageContent, /GF_BOYS_TOILET/);
  assert.match(top.pageContent, /Washbasin Taps, Flush Valves/);
});