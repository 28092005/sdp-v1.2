import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../apiFetch.ts';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  ExternalLink,
  MapPin,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  TicketCheck,
  Wrench,
  XCircle
} from 'lucide-react';

type Citation = {
  title: string;
  source_url: string;
  provenance: string;
  excerpt: string;
  chunk_index?: number;
  confidence?: number;
};

type DuplicateMatch = {
  ticketId: string;
  title: string;
  status: string;
  locationSnapshot: string;
  resolutionNotes?: string;
  similarity?: number;
};

type ComplaintDraft = {
  text: string;
  submissionId: string;
  locationId?: string;
  analysis?: any;
  duplicates: DuplicateMatch[];
  locationOptions: Array<{ locationId: string; displayName: string; floorId: string }>;
  ticketResult?: any;
  stage: 'review' | 'submitted' | 'followed' | 'cancelled' | 'superseded';
  followedTicketIds?: string[];
};

type Message = {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  sourceQuestion?: string;
  escalatedTicketId?: string;
  citations?: Citation[];
  grounded?: boolean;
  intent?: string;
  degraded?: boolean;
  timestamp: string;
  complaintDraft?: ComplaintDraft;
};

const timeNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const INSUFFICIENT = 'Not sufficient official information found in the campus knowledge base.';

const COMPLAINT_INTENTS = new Set([
  'COMPLAINT',
  'CLARIFICATION_REPLY',
  'CORRECTION',
  'MIXED_INTENT'
]);

export const CampusRAGChat: React.FC<{
  initialPrompt?: string;
  onEscalateToTicket?: () => void;
}> = ({ initialPrompt = '', onEscalateToTicket }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState(initialPrompt);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const inFlightRef = useRef(false);

  const suggestedQuestions = [
    'What are the library rules?',
    'Where can I find campus transport information?',
    'The projector in MB106 is not working.'
  ];

  const callAssistant = async (body: Record<string, unknown>, activeConversationId = conversationId) => {
    const response = await apiFetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provenance: 'ALL', conversationId: activeConversationId, ...body })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The campus assistant could not answer right now.');
    return data;
  };

  const retireActiveReviewDrafts = (targetStage: 'superseded' | 'cancelled') => {
    setMessages(previous => previous.map(msg =>
      msg.complaintDraft && msg.complaintDraft.stage === 'review'
        ? { ...msg, complaintDraft: { ...msg.complaintDraft, stage: targetStage } }
        : msg
    ));
  };

  const handleNewConversation = async () => {
    if (inFlightRef.current || isLoading) return;
    const oldConversationId = conversationId;
    const nextConversationId = crypto.randomUUID();
    setMessages([]);
    setInput('');
    setError('');
    setConversationId(nextConversationId);
    try {
      await callAssistant({ message: 'reset conversation', action: 'reset' }, oldConversationId);
    } catch {
      // Local reset still gives the user a fresh conversation ID immediately.
    }
  };

  const handleSend = async (question = input) => {
    const message = question.trim();
    if (!message || isLoading || inFlightRef.current) return;
    inFlightRef.current = true;
    setMessages(previous => [...previous, {
      id: crypto.randomUUID(), sender: 'user', text: message, timestamp: timeNow()
    }]);
    setInput('');
    setIsLoading(true);
    setError('');
    try {
      const data = await callAssistant({ message, action: 'prepare' });
      const id = data.requestId || crypto.randomUUID();

      if (data.contextCleared || data.intent === 'CANCEL_PENDING' || data.intent === 'NEW_CONVERSATION') {
        retireActiveReviewDrafts('cancelled');
      }

      const showComplaintCard = Boolean(
        data.requiresComplaintForm === true ||
        COMPLAINT_INTENTS.has(data.intent) ||
        (data.intent === 'AMBIGUOUS' && Boolean(data.analysis))
      );

      if (showComplaintCard) {
        retireActiveReviewDrafts('superseded');
        const effectiveText = data.activeDraft?.combinedText || message;
        const draft: ComplaintDraft = {
          text: effectiveText,
          submissionId: crypto.randomUUID(),
          locationId: data.analysis?.locationResolution?.matchedLocation?.locationId || data.activeDraft?.locationId,
          analysis: data.analysis,
          duplicates: data.duplicates || [],
          locationOptions: data.locationOptions || [],
          ticketResult: data.ticketResult,
          stage: data.ticketResult?.createdTicketId ? 'submitted' : 'review'
        };

        const complaintLead = data.ticketResult?.createdTicketId
          ? `Critical safety escalation logged (${data.ticketResult.createdTicketId}). Campus security and administrators have been notified for urgent review.`
          : data.error || 'Review the extracted complaint details below. No ticket is created until you click Confirm & Submit.';

        const combinedText = data.intent === 'MIXED_INTENT'
          ? `${data.answer || INSUFFICIENT}\n\n---\nComplaint Draft:\n${complaintLead}`
          : complaintLead;

        setMessages(previous => [...previous, {
          id,
          sender: 'assistant',
          text: combinedText,
          sourceQuestion: data.intent === 'MIXED_INTENT' ? message : undefined,
          citations: data.intent === 'MIXED_INTENT' ? (data.citations || []) : undefined,
          grounded: data.intent === 'MIXED_INTENT' ? data.grounded : undefined,
          intent: data.intent,
          degraded: Boolean(data.degraded),
          complaintDraft: draft,
          timestamp: timeNow()
        }]);
      } else {
        setMessages(previous => [...previous, {
          id,
          sender: 'assistant',
          text: data.answer || data.error || INSUFFICIENT,
          sourceQuestion: message,
          citations: data.citations || [],
          grounded: data.intent === 'KNOWLEDGE_QUERY' ? data.grounded : undefined,
          intent: data.intent,
          degraded: Boolean(data.degraded),
          timestamp: timeNow()
        }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The campus assistant could not answer right now.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const updateDraft = (id: string, draft: ComplaintDraft, text?: string) => {
    setMessages(previous => previous.map(message => message.id === id
      ? { ...message, complaintDraft: draft, text: text ?? message.text }
      : message));
  };

  const cancelDraft = async (message: Message) => {
    const draft = message.complaintDraft;
    if (!draft || draft.stage !== 'review' || isLoading || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError('');
    try {
      await callAssistant({ message: 'cancel', action: 'prepare' });
      updateDraft(
        message.id,
        { ...draft, stage: 'cancelled' },
        'Draft cancelled. No complaint ticket was created.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel the draft right now.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const chooseLocation = async (message: Message, locationId: string) => {
    const draft = message.complaintDraft;
    if (!draft || draft.stage !== 'review' || isLoading || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError('');
    try {
      const data = await callAssistant({ message: draft.text, action: 'prepare', locationId });
      updateDraft(message.id, {
        ...draft,
        text: data.activeDraft?.combinedText || draft.text,
        submissionId: crypto.randomUUID(),
        locationId,
        analysis: data.analysis,
        duplicates: data.duplicates || [],
        locationOptions: data.locationOptions || [],
        ticketResult: data.ticketResult,
        stage: data.ticketResult?.createdTicketId ? 'submitted' : 'review'
      }, data.error || 'Location selected. Review the extracted details before submitting.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check that location.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const confirmComplaint = async (message: Message, forceSeparate = false) => {
    const draft = message.complaintDraft;
    if (!draft || draft.stage !== 'review' || isLoading || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError('');
    try {
      const data = await callAssistant({
        message: draft.text,
        action: 'confirm',
        confirmed: true,
        locationId: draft.locationId,
        forceSeparate,
        submissionId: draft.submissionId
      });
      const result = data.ticketResult;
      if (result?.status === 'DUPLICATE_REVIEW') {
        const duplicates = (result.analysis?.potentialDuplicates || []).map((item: any) => ({
          ticketId: item.ticketId, title: item.title, status: item.status,
          locationSnapshot: item.locationSnapshot, resolutionNotes: item.previousResolution,
          similarity: item.similarityScore
        }));
        updateDraft(message.id, { ...draft, analysis: result.analysis, duplicates, stage: 'review' },
          'A possible matching active ticket was found. Follow the existing ticket or click Submit as Separate Issue.');
      } else if (result?.createdTicketId) {
        const prefix = result.status === 'EMERGENCY_ESCALATED'
          ? `Critical safety escalation logged (${result.createdTicketId}) and queued for urgent administrator & security dispatch`
          : `Ticket ${result.createdTicketId} was submitted and is awaiting administrator approval and technician assignment`;
        updateDraft(
          message.id,
          { ...draft, analysis: result.analysis || draft.analysis, ticketResult: result, stage: 'submitted' },
          `${prefix}.`
        );
      } else if (result?.status === 'DEVICE_NOT_FOUND' || result?.status === 'CLARIFICATION_REQUIRED') {
        updateDraft(message.id, { ...draft, analysis: result.analysis || draft.analysis, stage: 'review' },
          result.recommendation || 'Choose a valid campus location and try again.');
      } else {
        throw new Error(data.error || result?.recommendation || 'The complaint could not be submitted.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The complaint could not be submitted. Your draft was preserved.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const followTicket = async (message: Message, ticketId: string) => {
    const draft = message.complaintDraft;
    if (!draft || isLoading || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/tickets/' + encodeURIComponent(ticketId) + '/follow', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not follow that ticket.');
      const ids = Array.from(new Set([...(draft.followedTicketIds || []), ticketId]));
      updateDraft(message.id, { ...draft, followedTicketIds: ids, stage: 'followed' },
        `You are following ${ticketId}. It now appears in My Tickets and the affected count is ${data.ticket.affected_count}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not follow that ticket.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) setInput(initialPrompt);
  }, [initialPrompt]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400"><Bot className="w-6 h-6" /></div>
          <div>
            <h1 className="text-xl font-black text-white">Campus Assistant</h1>
            <p className="text-xs text-slate-400 mt-1">Searches official KLE documents, SOPs, Qdrant vectors, and MongoDB campus records, or guides maintenance issue reporting.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleNewConversation()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 self-start sm:self-center rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/50 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> New Conversation
        </button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-800 bg-rose-950 p-3 text-sm text-rose-200">{error}</div>}

      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl min-h-[430px] max-h-[680px] overflow-y-auto space-y-5">
        {messages.length === 0 && (
          <div className="py-14 text-center">
            <Sparkles className="w-7 h-7 text-amber-400 mx-auto mb-3" />
            <p className="text-white font-semibold">Ask about campus services or report a maintenance issue</p>
            <p className="text-sm text-slate-400 mt-2">Answers cite indexed documents. Reports stay in draft until you confirm ticket creation.</p>
            <div className="flex flex-wrap justify-center gap-2 mt-5">
              {suggestedQuestions.map(question => (
                <button key={question} onClick={() => void handleSend(question)} disabled={isLoading}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300 hover:border-amber-500/50 disabled:opacity-50">
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map(message => (
          <div key={message.id} className={'flex ' + (message.sender === 'user' ? 'justify-end' : 'justify-start')}>
            <article className={'max-w-[92%] rounded-2xl p-4 text-sm leading-relaxed ' +
              (message.sender === 'user'
                ? 'bg-amber-500 text-slate-950 rounded-tr-none'
                : 'bg-slate-950 text-slate-100 border border-slate-800 rounded-tl-none')}>
              <div className="whitespace-pre-wrap">{message.text}</div>
              {message.complaintDraft && (() => {
                const draft = message.complaintDraft!;
                const analysis = draft.analysis;
                const matched = analysis?.locationResolution?.matchedLocation;
                const blocked = analysis?.deviceVerification?.status === 'DEVICE_NOT_FOUND';
                const isInactive = draft.stage === 'cancelled' || draft.stage === 'superseded';
                const notifFailed = draft.ticketResult?.notificationStatus === 'FAILED';
                const statusBadge =
                  draft.stage === 'submitted'
                    ? (draft.ticketResult?.status === 'EMERGENCY_ESCALATED'
                        ? 'Emergency Escalation · Urgent Admin Review'
                        : 'Submitted · Pending Admin Approval')
                    : draft.stage === 'cancelled'
                      ? 'Draft Cancelled · Not Submitted'
                      : draft.stage === 'superseded'
                        ? 'Updated Below · Superseded'
                        : draft.stage === 'followed'
                          ? 'Following Existing Ticket'
                          : 'AI Draft · Not Yet Submitted';

                return (
                  <div className={`mt-4 rounded-xl border p-4 space-y-3 ${isInactive ? 'border-slate-700 bg-slate-900/60 opacity-75' : 'border-amber-500/40 bg-amber-950/30'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                        <Wrench className="h-4 w-4" /> {statusBadge}
                      </div>
                      {analysis?.classificationSource && (
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                          {analysis.classificationSource === 'semantic' ? 'Semantic AI' : 'Rule-Based Fallback'}
                        </span>
                      )}
                    </div>
                    {analysis && <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div><dt className="text-slate-400">Category</dt><dd className="font-bold text-white">{analysis.category}</dd></div>
                      <div><dt className="text-slate-400">Priority</dt><dd className="font-bold text-amber-300">{analysis.priority}</dd></div>
                      <div><dt className="text-slate-400">Canonical location</dt><dd className="font-bold text-white">{matched ? matched.displayName + ' · ' + matched.locationId : draft.locationId || 'Choose a location'}</dd></div>
                      <div><dt className="text-slate-400">Recommended specialist</dt><dd className="font-bold text-white">{analysis.recommendedAgent}</dd></div>
                    </dl>}
                    {draft.locationOptions.length > 0 && !matched && draft.stage === 'review' && (
                      <div className="space-y-2"><p className="text-xs text-slate-300">Select the canonical room:</p>
                        <div className="flex flex-wrap gap-2">{draft.locationOptions.map(location => (
                          <button key={location.locationId} type="button" disabled={isLoading} onClick={() => void chooseLocation(message, location.locationId)}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-200 hover:border-sky-400 disabled:opacity-50"><MapPin className="mr-1 inline h-3 w-3" />{location.displayName} · {location.floorId}</button>
                        ))}</div>
                      </div>
                    )}
                    {draft.duplicates.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-amber-200">Possible active matches</p>
                        {draft.duplicates.map(duplicate => (
                          <div key={duplicate.ticketId} className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs">
                            <div className="flex flex-wrap justify-between gap-2"><strong className="text-white">{duplicate.ticketId} · {duplicate.title}</strong><span className="text-amber-300">{duplicate.status}</span></div>
                            <p className="mt-1 text-slate-400">{duplicate.locationSnapshot}{duplicate.similarity !== undefined ? ' · ' + duplicate.similarity + '% match' : ''}</p>
                            {duplicate.resolutionNotes && <p className="mt-1 text-slate-300">Resolution: {duplicate.resolutionNotes}</p>}
                            <button type="button" disabled={isLoading || isInactive || draft.followedTicketIds?.includes(duplicate.ticketId)} onClick={() => void followTicket(message, duplicate.ticketId)}
                              className="mt-2 rounded-lg border border-sky-500/40 px-3 py-1.5 font-bold text-sky-300 disabled:opacity-50"><ThumbsUp className="mr-1 inline h-3 w-3" />{draft.followedTicketIds?.includes(duplicate.ticketId) ? 'Following' : 'Follow / Upvote Existing Ticket'}</button>
                          </div>
                        ))}
                      </div>
                    )}
                    {draft.stage === 'submitted' && draft.ticketResult?.createdTicketId && (
                      <div className="space-y-2">
                        <div className="rounded-lg border border-emerald-700 bg-emerald-950/50 p-3 text-xs text-emerald-200">
                          {draft.ticketResult.status === 'EMERGENCY_ESCALATED'
                            ? `Emergency ticket ${draft.ticketResult.createdTicketId} was created and escalated for urgent administrator review.`
                            : `Ticket ${draft.ticketResult.createdTicketId} was created and is awaiting administrator routing approval (not yet assigned to a technician).`}
                          <button type="button" onClick={onEscalateToTicket} className="ml-3 font-bold underline">Open My Tickets</button>
                        </div>
                        {notifFailed && (
                          <div className="rounded-lg border border-amber-700 bg-amber-950/60 p-3 text-xs text-amber-200 flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                            <span>Your ticket is saved in the queue, but instant notification delivery failed. An administrator will still see it in the approval dashboard.</span>
                          </div>
                        )}
                      </div>
                    )}
                    {draft.stage === 'review' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {!blocked && (
                          <button type="button" disabled={isLoading || (!draft.locationId && !matched)}
                            onClick={() => void confirmComplaint(message, false)}
                            className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 disabled:opacity-50">
                            <TicketCheck className="mr-1 inline h-3.5 w-3.5" />Confirm &amp; Submit
                          </button>
                        )}
                        {!blocked && draft.duplicates.length > 0 && (
                          <button type="button" disabled={isLoading || (!draft.locationId && !matched)}
                            onClick={() => void confirmComplaint(message, true)}
                            className="rounded-lg border border-amber-500/50 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50">
                            Submit as Separate Issue
                          </button>
                        )}
                        <button type="button" disabled={isLoading} onClick={() => void cancelDraft(message)}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-rose-500/50 disabled:opacity-50">
                          <XCircle className="mr-1 inline h-3.5 w-3.5" />Cancel Draft
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
              {message.citations && message.citations.length > 0 && (
                <div className="mt-4 border-t border-slate-800 pt-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400"><BookOpen className="w-4 h-4" /> Sources</div>
                  {message.citations.map((citation, index) => {
                    const isWebLink = /^https?:\/\//i.test(citation.source_url);
                    return (
                      <div key={index} className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs">
                        <div className="flex justify-between gap-3">
                          <strong className="text-slate-200">{citation.title}{citation.chunk_index !== undefined ? ' · chunk ' + citation.chunk_index : ''}</strong>
                          <span className="shrink-0 text-slate-400">{citation.confidence !== undefined ? Math.round(citation.confidence * 100) + '% confidence · ' : ''}{citation.provenance}</span>
                        </div>
                        <p className="mt-1 text-slate-400">{citation.excerpt}</p>
                        {isWebLink && <a href={citation.source_url} target="_blank" rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-sky-400 break-all">
                          {citation.source_url} <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>}
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500">
                <span>{message.timestamp}</span>
                {message.grounded !== undefined && <span>{message.grounded ? <><ShieldCheck className="inline h-3 w-3" /> Evidence cited</> : 'Insufficient evidence'}</span>}
                {message.degraded && <span className="text-amber-400">Fallback recovery active</span>}
              </div>
            </article>
          </div>
        ))}
        {isLoading && <div className="flex items-center gap-2 text-xs text-amber-400"><RefreshCw className="h-4 w-4 animate-spin" /> Routing request through the campus assistant...</div>}
      </section>

      <form onSubmit={event => { event.preventDefault(); void handleSend(); }} className="flex gap-2">
        <input value={input} onChange={event => setInput(event.target.value)} maxLength={4000}
          placeholder="Ask a campus question, reply to a prompt, or describe a repair issue..." disabled={isLoading}
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500" />
        <button type="submit" disabled={!input.trim() || isLoading}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
          Send <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
