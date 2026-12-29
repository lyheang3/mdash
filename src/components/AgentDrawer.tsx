import { Segments } from './AppShell';
import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { Mic, Send, Volume2, VolumeX, X } from 'lucide-react';
import { useWorkspace } from '../lib/workspace';
import { Presence, StreamingText, ThinkingStatus } from './MotionPrimitives';
import type { AgentMode } from '../types/domain';
import { api } from '../lib/api';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startDictation,
  stopSpeaking,
} from '../lib/voice';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode: AgentMode;
  provider?: string;
}

const modes = ['action', 'socratic', 'bug-triage'] as const;

export function AgentDrawer({ open, onCloseAgent }: { open: boolean; onCloseAgent: () => void }) {
  const { data: dashboard, refresh } = useWorkspace();
  const [newReply, setNewReply] = useState('');
  const [mode, setMode] = useState<AgentMode>('action');
  const [input, setInput] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [readAloud, setReadAloud] = useState<boolean>(false);
  const [listening, setListening] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [agentError, setAgentError] = useState('');
  const messageId = useRef(0);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const canSpeak = useRef(false);
  const stopMicRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (open) prompt.current?.focus();
    else { setListening(false); setNewReply(''); }
    return () => {
      stopMicRef.current?.();
      stopMicRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !readAloud) return;
    canSpeak.current = true;
    return () => {
      canSpeak.current = false;
      stopSpeaking();
    };
  }, [open, readAloud]);

  useEffect(() => {
    const log = conversation.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, open, busy]);

  const cost = dashboard.cost;

  const micAvailable = isSpeechRecognitionSupported();
  const ttsAvailable = isSpeechSynthesisSupported();

  async function runTurn(selectedMode: AgentMode) {
    const trimmed = input.trim();
    if (!trimmed || busy) return;

    setAgentError('');
    const id = String(++messageId.current);
    setMessages((prev) => [...prev, { id, role: 'user', text: trimmed, mode: selectedMode }]);
    setInput('');
    setBusy(true);

    try {
      const res = await api.agentTurn({
        mode: selectedMode,
        message: trimmed,
        history: messages
          .filter((m) => m.mode === selectedMode)
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.text })),
      });

      const replyId = String(++messageId.current);
      if (prompt.current) setNewReply(replyId);
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          text: res.reply,
          mode: res.mode,
          provider: res.provider,
        },
      ]);
      if (canSpeak.current) speakText(res.reply);
      await refresh();
    } catch (err) {
      setMessages((current) => current.filter((message) => message.id !== id));
      setInput((current) => current || input);
      setAgentError(err instanceof Error ? err.message : 'Unable to send this message');
    } finally {
      setBusy(false);
    }
  }

  function toggleVoice() {
    if (listening) {
      stopMicRef.current?.();
      setListening(false);
      return;
    }
    setListening(true);
    const session = startDictation({
      onFinal: (txt) => setInput((prev) => (prev ? `${prev} ${txt}` : txt)),
      onError: setAgentError,
      onEnd: () => setListening(false),
    });
    stopMicRef.current = session.stop;
  }

  return <Presence>{open && (
    <Modal id="nx-drawer" aria-label="Ask LifeOS" onClose={onCloseAgent}>
      <div className="drawer-content">
        <header className="nx-head">
          <h2>Ask LifeOS</h2>
          <button className="icon-btn" onClick={onCloseAgent} aria-label="Close Ask LifeOS">
            <X />
          </button>
        </header>
        <Segments
          label="Agent mode"
          index={modes.indexOf(mode)}
          items={['Action', 'Socratic', 'Debug']}
          onSelect={(i) => setMode(modes[i])}
        />
        <div className="tools">
          <small className="grow">
            {cost.activeProvider} · ${cost.totalCostUsd.toFixed(4)} of ${cost.budgetLimitUsd.toFixed(2)}
          </small>
          {ttsAvailable && (
            <button
              className="icon-btn"
              aria-pressed={readAloud}
              aria-label="Read replies aloud"
              onClick={() => setReadAloud(!readAloud)}
            >
              <span className="t-icon-swap" data-state={readAloud ? 'b' : 'a'}>
                <VolumeX className="t-icon" data-icon="a" />
                <Volume2 className="t-icon" data-icon="b" />
              </span>
            </button>
          )}
        </div>
        <div className="conversation" ref={conversation} role="log">
          {!messages.length && (
            <p className="empty">
              {mode === 'action'
                ? 'Ask about your day or describe a task to add.'
                : mode === 'socratic'
                  ? 'Choose a topic for a guided question.'
                  : 'Describe the problem and what you tried.'}
            </p>
          )}
          {messages.map((m) => (
            <article key={m.id}>
              <small>
                {m.role === 'user' ? 'You' : m.provider} · {m.mode}
              </small>
              <p>{m.id === newReply ? <StreamingText text={m.text} /> : m.text}</p>
            </article>
          ))}
          {busy && <ThinkingStatus />}
        </div>
        {agentError && <p role="alert">{agentError}</p>}
        <form
          className="tools"
          onSubmit={(e) => {
            e.preventDefault();
            void runTurn(mode);
          }}
        >
          <textarea
            ref={prompt}
            aria-label="Message"
            placeholder="Ask LifeOS"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void runTurn(mode);
              }
            }}
          />
          {micAvailable && (
            <button
              type="button"
              className="icon-btn"
              onClick={toggleVoice}
              aria-pressed={listening}
              aria-label={listening ? 'Stop dictation' : 'Dictate message'}
            >
              <Mic />
            </button>
          )}
          <button className="nx-action nx-primary" aria-label="Send" disabled={busy || !input.trim()}>
            <Send />
          </button>
        </form>
      </div>
    </Modal>
  )}</Presence>;
}
