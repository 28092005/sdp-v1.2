import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { db, type TicketRecord } from './db.js';
import { runCampusGraph, type CampusGraphRuntimeOptions } from './campusGraph.js';
import { runComplaintGraph } from './complaintGraph.js';
import { analyzeComplaintNLP, resolveLocationFromText } from './nlp.js';
import { clearAllConversationStatesForTest, getConversationState } from './conversationState.js';

function baseComplaintOpts(): CampusGraphRuntimeOptions {
  return {
    complaintRuntimeOptions: {
      findVectorDuplicates: async () => [],
      indexTicketVector: async () => undefined
    },
    findVectorDuplicates: async () => []
  };
}

// 1. Greetings, acknowledgements, thanks, goodbyes
test('1. Greetings, acknowledgements, thanks, and goodbyes route conversationally without triggering complaint forms or tickets', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;
  const approvalsBefore = db.getCollection<any>('approval_requests').length;
  const convId = randomUUID();

  const cases = [
    { message: 'hi', expectedIntent: 'GREETING' },
    { message: 'Hello!', expectedIntent: 'GREETING' },
    { message: 'ok', expectedIntent: 'ACKNOWLEDGEMENT' },
    { message: 'thanks a lot', expectedIntent: 'THANKS' },
    { message: 'bye', expectedIntent: 'GOODBYE' }
  ] as const;

  for (const c of cases) {
    const res = await runCampusGraph({
      message: c.message,
      userId: 'USR_001',
      userRole: 'student',
      conversationId: convId
    });
    assert.equal(res.intent, c.expectedIntent, `Expected intent ${c.expectedIntent} for "${c.message}"`);
    assert.equal(res.route, 'conversational_node');
    assert.equal(res.requiresComplaintForm, false);
    assert.equal(res.requiresClarification, false);
    assert.equal(res.needsHumanApproval, false);
    assert.equal(res.ticketResult, null);
    assert.ok(res.answer.length > 5);
  }

  // Acknowledgement "ok" during an active READY_TO_CONFIRM draft preserves draft and does NOT auto-submit
  const draftConvId = randomUUID();
  const prep = await runCampusGraph({
    message: 'The projector in MB106 is not working',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: draftConvId
  }, baseComplaintOpts());
  assert.equal(prep.intent, 'COMPLAINT');
  assert.equal(prep.requiresComplaintForm, true);

  const ackDuringDraft = await runCampusGraph({
    message: 'ok',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: draftConvId
  }, baseComplaintOpts());
  assert.equal(ackDuringDraft.intent, 'ACKNOWLEDGEMENT');
  assert.equal(ackDuringDraft.route, 'conversational_node');
  assert.equal(ackDuringDraft.requiresComplaintForm, false);
  assert.equal(ackDuringDraft.ticketResult, null);
  assert.match(ackDuringDraft.answer, /Confirm & Submit/i);
  assert.ok(getConversationState('USR_001', draftConvId)?.pendingComplaint, 'Pending draft must be preserved');

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
  assert.equal(db.getCollection<any>('approval_requests').length, approvalsBefore);
});

// 2. Campus knowledge questions and insufficient evidence
test('2. Campus knowledge questions cite evidence and insufficient-evidence queries fail closed without creating tickets', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  const groundedRes = await runCampusGraph({
    message: 'What are the library rules?',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    knowledgeAnswerer: async () => ({
      answer: 'Students must carry their KLE ID card inside the library [S1].',
      citations: [{
        title: 'Library Rules',
        source_url: 'https://www.kletech.ac.in/belagavi/library/',
        provenance: 'OFFICIAL_KLE',
        excerpt: 'Students must carry ID card.',
        confidence: 0.91
      }],
      grounded: true
    })
  });
  assert.equal(groundedRes.intent, 'KNOWLEDGE_QUERY');
  assert.equal(groundedRes.route, 'knowledge_agent_node');
  assert.equal(groundedRes.grounded, true);
  assert.equal(groundedRes.citations.length, 1);
  assert.equal(groundedRes.requiresComplaintForm, false);
  assert.equal(groundedRes.ticketResult, null);

  const insufficientRes = await runCampusGraph({
    message: 'What is the cafeteria discount for alumni on Sundays?',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    knowledgeAnswerer: async () => ({
      answer: 'Not sufficient official information found in the campus knowledge base.',
      citations: [],
      grounded: false
    })
  });
  assert.equal(insufficientRes.intent, 'OUT_OF_SCOPE');
  assert.equal(insufficientRes.route, 'knowledge_agent_node');
  assert.equal(insufficientRes.grounded, false);
  assert.equal(insufficientRes.citations.length, 0);
  assert.equal(insufficientRes.requiresComplaintForm, false);
  assert.equal(insufficientRes.ticketResult, null);
  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 3. Clear complaints, incomplete complaints, and conflicting details
test('3. Clear, incomplete, and conflicting-location complaints handle validation cleanly before confirmation', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  const clear = await runCampusGraph({
    message: 'The projector in MB106 is flickering',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, baseComplaintOpts());
  assert.equal(clear.intent, 'COMPLAINT');
  assert.equal(clear.route, 'complaint_agent_node');
  assert.equal(clear.requiresComplaintForm, true);
  assert.equal(clear.requiresClarification, false);
  assert.equal(clear.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB106');
  assert.equal(clear.ticketResult, null);

  const incomplete = await runCampusGraph({
    message: 'The ceiling fan is making a rattling noise',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, baseComplaintOpts());
  assert.equal(incomplete.intent, 'AMBIGUOUS');
  assert.equal(incomplete.route, 'complaint_agent_node');
  assert.equal(incomplete.requiresComplaintForm, true);
  assert.equal(incomplete.requiresClarification, true);
  assert.match(incomplete.error, /Which campus room or area/i);

  const conflicting = await runCampusGraph({
    message: 'The projector is not working in MB106 or MB105',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, baseComplaintOpts());
  assert.equal(conflicting.intent, 'AMBIGUOUS');
  assert.equal(conflicting.route, 'complaint_agent_node');
  assert.equal(conflicting.requiresClarification, true);
  assert.equal(conflicting.locationOptions.length, 2);
  assert.match(conflicting.error, /multiple rooms/i);

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 4. Follow-up answers to clarification questions + topic switch preservation
test('4. Follow-up replies merge into pending complaint draft and complete clarification cleanly', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;
  const convId = randomUUID();

  // Turn 1: Incomplete complaint (missing location)
  const turn1 = await runCampusGraph({
    message: 'The ceiling fan is rattling loudly',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(turn1.requiresClarification, true);
  assert.ok(getConversationState('USR_001', convId)?.pendingComplaint);

  // Turn 2: Short room reply "MB106" merges instead of failing as a knowledge query
  const turn2 = await runCampusGraph({
    message: 'MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(turn2.intent, 'CLARIFICATION_REPLY');
  assert.equal(turn2.route, 'complaint_agent_node');
  assert.equal(turn2.contextUpdated, true);
  assert.equal(turn2.requiresClarification, false);
  assert.equal(turn2.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB106');
  assert.equal(turn2.analysis?.category, 'Electrical');
  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);

  // Turn 3: Confirm creates ticket with merged text and canonical location
  const turn3 = await runCampusGraph({
    message: 'MB106',
    action: 'confirm',
    confirmed: true,
    locationId: 'FF_MB106',
    submissionId: 'sub-followup-1',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(turn3.route, 'persist_and_notify_node');
  assert.ok(turn3.ticketResult?.createdTicketId);
  assert.equal(turn3.needsHumanApproval, true);
  assert.equal(getConversationState('USR_001', convId)?.pendingComplaint, null);

  // Ambiguous Lab 2 disambiguation follow-up ("first floor")
  const labConvId = randomUUID();
  const lab1 = await runCampusGraph({
    message: 'Wi-Fi is disconnected in Lab 2',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: labConvId
  }, baseComplaintOpts());
  assert.equal(lab1.requiresClarification, true);
  assert.ok(lab1.locationOptions.some(l => l.locationId === 'FF_LAB_2'));

  const lab2 = await runCampusGraph({
    message: 'first floor',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: labConvId
  }, baseComplaintOpts());
  assert.equal(lab2.intent, 'CLARIFICATION_REPLY');
  assert.equal(lab2.analysis?.locationResolution.matchedLocation?.locationId, 'FF_LAB_2');
  assert.equal(lab2.requiresClarification, false);
});

// 5. User corrections to location, device, category, or complaint details
test('5. User corrections update location and device cleanly without tripping DEVICE_NOT_FOUND on negated items', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  // Single-turn self-correction of negated device ("not the AC, the fan")
  const singleTurnDeviceCorrection = analyzeComplaintNLP('Not the AC, the fan is not working in MB106');
  assert.equal(singleTurnDeviceCorrection.deviceVerification.status, 'VERIFIED');
  assert.equal(singleTurnDeviceCorrection.category, 'Electrical');
  assert.equal(singleTurnDeviceCorrection.locationResolution.matchedLocation?.locationId, 'FF_MB106');

  // Single-turn self-correction of room ("MB106, wait no MB105")
  const singleTurnLocCorrection = resolveLocationFromText('Projector not working in MB106, wait no MB105');
  assert.equal(singleTurnLocCorrection.isAmbiguous, false);
  assert.equal(singleTurnLocCorrection.matchedLocation?.locationId, 'FF_MB105');

  // Multi-turn correction: initially wrong room/device -> corrected in follow-up
  const convId = randomUUID();
  const t1 = await runCampusGraph({
    message: 'AC not working in MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(t1.analysis?.deviceVerification.status, 'DEVICE_NOT_FOUND');

  const t2 = await runCampusGraph({
    message: 'Sorry, I meant the fan in MB105',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(t2.intent, 'CORRECTION');
  assert.equal(t2.route, 'complaint_agent_node');
  assert.equal(t2.contextUpdated, true);
  assert.equal(t2.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB105');
  assert.equal(t2.analysis?.deviceVerification.status, 'VERIFIED');
  assert.equal(t2.requiresClarification, false);
  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 6. Multiple requests in one message (MIXED_INTENT)
test('6. Mixed-intent message handles both campus question and complaint without silently dropping either', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;
  let capturedQuestion = '';

  const res = await runCampusGraph({
    message: 'What are the library rules? Also the projector in MB106 is not working.',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    ...baseComplaintOpts(),
    knowledgeAnswerer: async input => {
      capturedQuestion = input.message;
      return {
        answer: 'Library entry requires a valid student ID [S1].',
        citations: [{
          title: 'Library Policy',
          source_url: 'https://www.kletech.ac.in/belagavi/library/',
          provenance: 'OFFICIAL_KLE',
          excerpt: 'Valid ID required.',
          confidence: 0.92
        }],
        grounded: true
      };
    }
  });

  assert.equal(res.intent, 'MIXED_INTENT');
  assert.equal(res.route, 'mixed_intent_node');
  assert.match(capturedQuestion, /library rules/i);
  assert.equal(res.grounded, true);
  assert.equal(res.citations.length, 1);
  assert.equal(res.requiresComplaintForm, true);
  assert.equal(res.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB106');
  assert.equal(res.analysis?.category, 'Classroom Equipment');
  assert.equal(res.ticketResult, null);
  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 7. Emergency and safety-related messages + safety-rule overrides
test('7. Emergency hazard overrides pending clarification context and escalates immediately while SOP questions stay knowledge queries', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const convId = randomUUID();

  // First start an unrelated non-emergency pending clarification
  await runCampusGraph({
    message: 'The fan is rattling',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());

  // Safety hazard suddenly reported in same conversation overrides pending fan clarification!
  const emergency = await runCampusGraph({
    message: 'Wait there is heavy electrical sparking and burning smoke from MB106 switchboard',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());

  assert.equal(emergency.intent, 'COMPLAINT');
  assert.equal(emergency.route, 'complaint_agent_node');
  assert.equal(emergency.analysis?.isEmergency, true);
  assert.equal(emergency.analysis?.priority, 'CRITICAL');
  assert.equal(emergency.ticketResult?.status, 'EMERGENCY_ESCALATED');
  assert.ok(emergency.ticketResult?.createdTicketId);
  assert.equal(emergency.needsHumanApproval, true);
  assert.equal(getConversationState('USR_001', convId)?.pendingComplaint, null);

  // Fire SOP policy question must NOT trigger emergency ticket creation
  const ticketsAfterEmergency = db.getCollection<TicketRecord>('tickets').length;
  const sopQuestion = await runCampusGraph({
    message: 'What is the emergency fire evacuation procedure SOP?',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    knowledgeAnswerer: async () => ({
      answer: 'Follow building exit signs to the assembly point [S1].',
      citations: [{
        title: 'Emergency SOP',
        source_url: 'synthetic://emergency',
        provenance: 'SYNTHETIC_DEMO',
        excerpt: 'Follow exit signs.',
        confidence: 0.9
      }],
      grounded: true
    })
  });
  assert.equal(sopQuestion.intent, 'KNOWLEDGE_QUERY');
  assert.equal(sopQuestion.ticketResult, null);
  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsAfterEmergency);
});

// 8. Duplicate submissions, retries (idempotency), and genuinely separate issues at same location
test('8. Retries with same submissionId are idempotent and different-category issues at same room are not blocked as duplicates', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const convId = randomUUID();
  const submissionId = `sub-${randomUUID()}`;
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  const first = await runCampusGraph({
    message: 'Projector lamp dead in MB104',
    action: 'confirm',
    confirmed: true,
    locationId: 'FF_MB104',
    forceSeparate: true,
    submissionId,
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.ok(first.ticketResult?.createdTicketId);
  const countAfterFirst = db.getCollection<TicketRecord>('tickets').length;
  assert.equal(countAfterFirst, ticketsBefore + 1);

  // Rapid retry with identical submissionId returns same ticket and creates NO duplicate
  const retry = await runCampusGraph({
    message: 'Projector lamp dead in MB104',
    action: 'confirm',
    confirmed: true,
    locationId: 'FF_MB104',
    forceSeparate: true,
    submissionId,
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(retry.ticketResult?.createdTicketId, first.ticketResult?.createdTicketId);
  assert.equal(db.getCollection<TicketRecord>('tickets').length, countAfterFirst);

  // Genuinely separate issue (Cleaning & Housekeeping) in the same room FF_MB104
  const separateCategory = await runComplaintGraph({
    text: 'Overflowing dustbin and dirty floor needs mopping in MB104',
    userId: 'USR_001',
    userRole: 'student',
    locationId: 'FF_MB104'
  }, {
    findVectorDuplicates: async () => [],
    indexTicketVector: async () => undefined
  });
  assert.equal(separateCategory.status, 'READY_FOR_APPROVAL');
  assert.ok(separateCategory.createdTicketId);
  assert.notEqual(separateCategory.createdTicketId, first.ticketResult?.createdTicketId);
});

// 9. Typos, informal wording, abbreviations, long messages, empty/punctuation input, unsupported languages
test('9. Typos, long messages, punctuation-only input, and unsupported languages are handled safely', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  // Typos & informal abbreviations
  const typo = await runCampusGraph({
    message: 'projctr nt wrkng in mb106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, baseComplaintOpts());
  assert.equal(typo.intent, 'COMPLAINT');
  assert.equal(typo.analysis?.category, 'Classroom Equipment');
  assert.equal(typo.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB106');
  assert.equal(typo.analysis?.deviceVerification.status, 'VERIFIED');

  // Long valid complaint (1800 chars)
  const longPadding = 'Please look into this soon. '.repeat(60);
  const longComplaint = await runCampusGraph({
    message: `The ceiling fan in MB105 is wobbling severely. ${longPadding}`,
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, baseComplaintOpts());
  assert.equal(longComplaint.intent, 'COMPLAINT');
  assert.equal(longComplaint.analysis?.locationResolution.matchedLocation?.locationId, 'FF_MB105');
  assert.ok((longComplaint.analysis?.summary || '').length <= 140);

  // Punctuation-only / empty
  const punct = await runCampusGraph({
    message: '???...',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  });
  assert.equal(punct.intent, 'UNCLEAR');
  assert.equal(punct.route, 'conversational_node');
  assert.equal(punct.requiresComplaintForm, false);

  // Unsupported languages (Kannada & Hindi)
  for (const foreign of ['ನಮಸ್ಕಾರ, ಗ್ರಂಥಾಲಯದ ಸಮಯ ಏನು?', 'नमस्ते, मुझे लाइब्रेरी का समय बताइए']) {
    const langRes = await runCampusGraph({
      message: foreign,
      userId: 'USR_001',
      userRole: 'student',
      conversationId: randomUUID()
    });
    assert.equal(langRes.intent, 'UNSUPPORTED_LANGUAGE');
    assert.equal(langRes.route, 'conversational_node');
    assert.equal(langRes.requiresComplaintForm, false);
    assert.match(langRes.answer, /English/i);
  }

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 10. Out-of-scope requests and unclear gibberish
test('10. Out-of-scope trivia and gibberish never trigger complaint forms or ticket creation', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  for (const oos of ['Tell me a joke', 'What is the weather in Tokyo?', 'Write me a poem about rain']) {
    const res = await runCampusGraph({
      message: oos,
      userId: 'USR_001',
      userRole: 'student',
      conversationId: randomUUID()
    });
    assert.equal(res.intent, 'OUT_OF_SCOPE');
    assert.equal(res.route, 'conversational_node');
    assert.equal(res.requiresComplaintForm, false);
    assert.equal(res.ticketResult, null);
  }

  for (const unclear of ['asdfghjkl', 'hmm', 'help']) {
    const res = await runCampusGraph({
      message: unclear,
      userId: 'USR_001',
      userRole: 'student',
      conversationId: randomUUID()
    });
    assert.equal(res.intent, 'UNCLEAR');
    assert.equal(res.route, 'conversational_node');
    assert.equal(res.requiresComplaintForm, false);
    assert.equal(res.requiresClarification, true);
    assert.equal(res.ticketResult, null);
  }

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 11. Model timeout, provider error, invalid output, DB failure, notification failure
test('11. Failures in intent model, knowledge service, DB persistence, and notification recover truthfully without crashing or phantom records', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();

  // Intent classifier timeout & invalid output recover gracefully
  const timeoutIntent = await runCampusGraph({
    message: 'maybe something around campus idk',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    intentTimeoutMs: 10,
    intentClassifier: async () => new Promise(resolve => setTimeout(() => resolve({ intent: 'COMPLAINT', confidence: 0.9 }), 60))
  });
  assert.equal(timeoutIntent.intent, 'UNCLEAR');
  assert.equal(timeoutIntent.requiresComplaintForm, false);

  const invalidIntent = await runCampusGraph({
    message: 'maybe something around campus idk',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    intentClassifier: async () => ({ intent: 'HACKED_INTENT', confidence: 99 })
  });
  assert.equal(invalidIntent.intent, 'UNCLEAR');

  // Knowledge provider outage falls back safely (local directory match succeeds, unknown query returns degraded notice)
  const localDirFallback = await runCampusGraph({
    message: 'Where is Boys Toilet Ground Floor (GF_BOYS_TOILET)?',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    knowledgeAnswerer: async () => { throw new Error('Gemini 503 outage'); }
  });
  assert.equal(localDirFallback.intent, 'KNOWLEDGE_QUERY');
  assert.equal(localDirFallback.grounded, true);
  assert.equal(localDirFallback.degraded, true);
  assert.match(localDirFallback.answer, /GF_BOYS_TOILET/);

  const ungroundedFallback = await runCampusGraph({
    message: 'What is the library late fine policy for PhD scholars?',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    knowledgeAnswerer: async () => { throw new Error('MongoDB connection timed out'); }
  });
  assert.equal(ungroundedFallback.intent, 'KNOWLEDGE_QUERY');
  assert.equal(ungroundedFallback.grounded, false);
  assert.equal(ungroundedFallback.degraded, true);
  assert.equal(ungroundedFallback.ticketResult, null);

  // DB persistence failure during confirm preserves draft and reports failure truthfully
  const dbFailConv = randomUUID();
  await runCampusGraph({
    message: 'Projector broken in MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: dbFailConv
  }, baseComplaintOpts());

  const failedConfirm = await runCampusGraph({
    message: 'Projector broken in MB106',
    action: 'confirm',
    confirmed: true,
    locationId: 'FF_MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: dbFailConv
  }, {
    complaintRunner: async () => { throw new Error('Mongo write failed'); }
  });
  assert.equal(failedConfirm.ticketResult, null);
  assert.equal(failedConfirm.degraded, true);
  assert.match(failedConfirm.error, /Could not save the complaint/i);
  assert.ok(getConversationState('USR_001', dbFailConv)?.pendingComplaint, 'Draft preserved on DB failure');

  // Notification failure preserves ticket and exposes notificationStatus FAILED
  const notifFail = await runCampusGraph({
    message: 'Fan switch damaged in MB107',
    action: 'confirm',
    confirmed: true,
    locationId: 'FF_MB107',
    forceSeparate: true,
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  }, {
    complaintRuntimeOptions: {
      findVectorDuplicates: async () => [],
      indexTicketVector: async () => undefined,
      notificationDispatcher: async () => { throw new Error('Notification transport down'); }
    }
  });
  assert.ok(notifFail.ticketResult?.createdTicketId);
  assert.equal(notifFail.ticketResult?.notificationStatus, 'FAILED');
});

// 12. Cancellation, starting a new issue, and per-user context isolation
test('12. Users can cancel pending drafts or reset context, and conversation state is isolated per user', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;
  const convId = randomUUID();

  await runCampusGraph({
    message: 'Ceiling fan making noise',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.ok(getConversationState('USR_001', convId)?.pendingComplaint);

  // Another user with the same conversationId cannot see USR_001's pending complaint
  const otherUserTurn = await runCampusGraph({
    message: 'MB106',
    userId: 'USR_002',
    userRole: 'faculty',
    conversationId: convId
  }, baseComplaintOpts());
  assert.notEqual(otherUserTurn.intent, 'CLARIFICATION_REPLY');

  // Original user cancels
  const cancelled = await runCampusGraph({
    message: 'never mind, cancel this',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(cancelled.intent, 'CANCEL_PENDING');
  assert.equal(cancelled.contextCleared, true);
  assert.equal(cancelled.requiresComplaintForm, false);
  assert.equal(getConversationState('USR_001', convId)?.pendingComplaint, null);

  // After cancel, saying "MB106" does not resurrect cancelled draft
  const afterCancel = await runCampusGraph({
    message: 'MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.notEqual(afterCancel.intent, 'CLARIFICATION_REPLY');

  // Explicit reset action
  await runCampusGraph({
    message: 'Projector not working in MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  const reset = await runCampusGraph({
    message: 'reset conversation',
    action: 'reset',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: convId
  }, baseComplaintOpts());
  assert.equal(reset.intent, 'NEW_CONVERSATION');
  assert.equal(reset.contextCleared, true);
  assert.equal(getConversationState('USR_001', convId), null);

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});

// 13 & 14. Role boundaries, approval semantics, and frontend UI contract flags
test('13 & 14. pending_staff and unconfirmed submits are blocked, and frontend form flags match real state', async () => {
  await db.waitForReady();
  clearAllConversationStatesForTest();
  const ticketsBefore = db.getCollection<TicketRecord>('tickets').length;

  const pendingBlocked = await runCampusGraph({
    message: 'The projector in MB106 is broken',
    userId: 'USR_PENDING',
    userRole: 'pending_staff',
    conversationId: randomUUID()
  });
  assert.equal(pendingBlocked.intent, 'OUT_OF_SCOPE');
  assert.equal(pendingBlocked.route, 'fallback_node');
  assert.equal(pendingBlocked.requiresComplaintForm, false);
  assert.match(pendingBlocked.answer, /pending administrator verification/i);

  // Confirm without confirmed: true must not create a ticket
  const unconfirmed = await runCampusGraph({
    message: 'The projector in MB106 is broken',
    action: 'confirm',
    confirmed: false,
    locationId: 'FF_MB106',
    userId: 'USR_001',
    userRole: 'student',
    conversationId: randomUUID()
  });
  assert.equal(unconfirmed.ticketResult, null);
  assert.match(unconfirmed.error, /Confirm the complaint review card/i);

  assert.equal(db.getCollection<TicketRecord>('tickets').length, ticketsBefore);
});
