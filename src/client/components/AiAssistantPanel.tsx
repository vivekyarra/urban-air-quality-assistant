import { type FormEvent, useState } from 'react';
import { Bot, Send, Sparkles } from 'lucide-react';
import type { AiBriefingResponse, AiChatMessage } from '@shared/types';

interface AiAssistantPanelProps {
  briefing: AiBriefingResponse | null;
  isBriefingLoading: boolean;
  briefingError: string | null;
  onGenerateBriefing: () => void;
  messages: AiChatMessage[];
  isChatLoading: boolean;
  chatError: string | null;
  onSendMessage: (message: string) => void;
}

const QUICK_PROMPTS = [
  'Is it safe to jog right now?',
  'Why is PM2.5 elevated?',
  'Best commute tips today?',
];

/**
 * Gen AI Urban Air Quality Assistant featuring a one-click AI Health Briefing card
 * and an accessible conversational Q&A panel with quick-prompt chips.
 */
export function AiAssistantPanel({
  briefing,
  isBriefingLoading,
  briefingError,
  onGenerateBriefing,
  messages,
  isChatLoading,
  chatError,
  onSendMessage,
}: AiAssistantPanelProps) {
  const [draft, setDraft] = useState('');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isChatLoading) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  return (
    <section className="card span-full" aria-labelledby="ai-assistant-heading">
      <div className="card-header">
        <div>
          <h2 id="ai-assistant-heading" className="card-title">
            <Sparkles size={18} aria-hidden="true" />
            AeroPulse Gen AI Assistant
          </h2>
          <p className="card-subtitle">
            Context-aware air quality briefings and interactive Q&amp;A grounded in live pollutant telemetry.
          </p>
        </div>
      </div>

      <div className="ai-grid">
        {/* AI Health Briefing Card */}
        <div className="ai-briefing-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>AI Health Briefing</h3>
            {briefing && (
              <span className={`badge ${briefing.provider === 'gemini' ? 'badge-good' : 'badge-neutral'}`}>
                <Bot size={13} aria-hidden="true" />
                {briefing.provider === 'gemini' ? 'Gemini AI' : 'Expert Engine'}
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={isBriefingLoading}
            onClick={onGenerateBriefing}
          >
            <Sparkles size={15} aria-hidden="true" />
            {isBriefingLoading ? 'Generating Briefing...' : 'Generate AI Health Briefing'}
          </button>

          {briefingError && (
            <div role="alert" className="alert-banner" style={{ marginBottom: 0 }}>
              <span>{briefingError}</span>
            </div>
          )}

          {briefing && !isBriefingLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <h4 style={{ margin: 0, fontSize: '0.98rem', color: 'var(--accent-primary)' }}>
                {briefing.headline}
              </h4>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                {briefing.summary}
              </p>

              {briefing.keyDrivers.length > 0 && (
                <div>
                  <strong style={{ fontSize: '0.84rem' }}>Key Drivers:</strong>
                  <ul className="action-list" style={{ marginTop: '0.25rem' }}>
                    {briefing.keyDrivers.map((driver) => (
                      <li key={driver} style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                        {driver}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {briefing.actionPlan.length > 0 && (
                <div>
                  <strong style={{ fontSize: '0.84rem' }}>Action Plan:</strong>
                  <ul className="action-list" style={{ marginTop: '0.25rem' }}>
                    {briefing.actionPlan.map((step) => (
                      <li key={step} style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                        {step}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Interactive Ask AeroPulse AI Chat */}
        <div className="ai-chat-box">
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Ask AeroPulse AI</h3>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="btn btn-chip"
                disabled={isChatLoading}
                onClick={() => onSendMessage(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div
            className="chat-messages"
            role="log"
            aria-live="polite"
            aria-label="AeroPulse AI conversation"
          >
            {messages.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Ask any question about today&apos;s air quality, safe outdoor exercise windows, or pollutant impacts.
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`chat-bubble ${
                    msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'
                  }`}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.2rem', opacity: 0.85 }}>
                    {msg.role === 'user'
                      ? 'You'
                      : msg.provider === 'gemini'
                        ? 'AeroPulse AI (Gemini AI)'
                        : 'AeroPulse AI (Expert Engine)'}
                  </div>
                  <div>{msg.content}</div>
                </div>
              ))
            )}
            {isChatLoading && (
              <div className="chat-bubble chat-bubble-assistant" aria-label="Assistant is typing">
                Analyzing live air quality telemetry...
              </div>
            )}
          </div>

          {chatError && (
            <div role="alert" className="alert-banner" style={{ marginBottom: 0 }}>
              <span>{chatError}</span>
            </div>
          )}

          <form className="chat-form" onSubmit={handleSubmit}>
            <label htmlFor="ai-chat-input" className="sr-only">
              Ask AeroPulse AI a question
            </label>
            <input
              id="ai-chat-input"
              type="text"
              className="chat-input"
              placeholder="Ask about jogging, masks, commuting..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={isChatLoading}
            />
            <button type="submit" className="btn btn-primary" disabled={isChatLoading || !draft.trim()}>
              <Send size={15} aria-hidden="true" />
              Send
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
