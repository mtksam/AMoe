import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { auth } from '../lib/firebase';
import type { AiChatMessage, AiStructuredAction } from '../types/app';

interface AiMomAssistantProps {
  isOpen: boolean;
  initialPrompt: string | null;
  onClearInitialPrompt: () => void;
  onClose: () => void;
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
  onActionApplied: () => Promise<void>;
}

export const AiMomAssistant: React.FC<AiMomAssistantProps> = ({
  isOpen,
  initialPrompt,
  onClearInitialPrompt,
  onClose,
  onApiCall,
  onActionApplied,
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'meal' | 'chores' | 'parenting'>('meal');
  const [streamingText, setStreamingText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedActionIds, setAppliedActionIds] = useState<Record<number, string>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const voice = useVoiceInput((text) => {
    setInput((prev) => (prev ? `${prev} ${text}` : text));
  });

  const loadHistory = useCallback(async () => {
    try {
      const res = await onApiCall('/api/ai/history');
      const data = await res.json();
      if (Array.isArray(data.messages)) setMessages(data.messages);
    } catch (err) {
      console.error('Failed to load AI history:', err);
    }
  }, [onApiCall]);

  useEffect(() => {
    if (isOpen) {
      loadHistory();
    }
  }, [isOpen, loadHistory]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText]);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || sending) return;

      setErrorMsg(null);
      setSending(true);
      setStreamingText('');
      setInput('');

      const tempUserMsg: AiChatMessage = {
        id: Date.now(),
        role: 'user',
        content: trimmed,
        structuredActionJson: null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);

      try {
        await auth.authStateReady();
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error('Please sign in to chat with Eain Shin Ma AI.');

        const res = await fetch('/api/ai/mom-assistant', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ message: trimmed, mode }),
        });

        if (!res.ok || !res.body) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'AI Assistant could not respond.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const rawBlock of parts) {
            const lines = rawBlock.split('\n');
            let evType = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) evType = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            const payload = JSON.parse(dataStr);

            if (evType === 'delta' && payload.text) {
              setStreamingText((prev) => prev + payload.text);
            } else if (evType === 'done' && payload.message) {
              setStreamingText('');
              setMessages((prev) => [...prev, payload.message as AiChatMessage]);
            } else if (evType === 'error') {
              setErrorMsg(payload.error || 'AI stream interrupted.');
            }
          }
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
      } finally {
        setSending(false);
        setStreamingText('');
      }
    },
    [mode, sending],
  );

  useEffect(() => {
    if (isOpen && initialPrompt) {
      const prompt = initialPrompt;
      onClearInitialPrompt();
      sendMessage(prompt);
    }
  }, [isOpen, initialPrompt, onClearInitialPrompt, sendMessage]);

  const handleApplyAction = async (msgId: number, action: AiStructuredAction) => {
    const res = await onApiCall('/api/ai/apply-action', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok) {
      setAppliedActionIds((prev) => ({
        ...prev,
        [msgId]: data.summary || 'Applied to your home!',
      }));
      await onActionApplied();
    } else {
      setErrorMsg(data.error || 'Could not apply action.');
    }
  };

  const handleClearHistory = async () => {
    await onApiCall('/api/ai/history', { method: 'DELETE' });
    setMessages([]);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="w-full sm:max-w-lg h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                အိမ်ရှင်မ AI · Mom Assistant
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bilingual Myanmar & English · Household-aware
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                onClick={handleClearHistory}
                title="Clear chat history"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close AI Mom Assistant"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'meal', label: 'Meal & MMK Budget' },
            { id: 'chores', label: 'Fair Chore Coach' },
            { id: 'parenting', label: 'Parenting & Health Q&A' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setMode(item.id as 'meal' | 'chores' | 'parenting')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                mode === item.id
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Chat Stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 && !streamingText && (
            <div className="space-y-3 py-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Mingalaba! Ask me anything in Burmese or English—from cooking dinner on a 7,000 MMK
                budget to splitting chores gently or checking infant fever red flags.
              </p>
              <div className="space-y-2">
                {[
                  'What dinner can I cook with 7,000 MMK and potatoes?',
                  'ကလေး ကိုယ်ပူနေရင် ဘာတွေသတိထားရမလဲ (Fever safety check)',
                  'Suggest a fair chore swap from our open household tasks.',
                ].map((sample) => (
                  <button
                    key={sample}
                    onClick={() => sendMessage(sample)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                }`}
              >
                {msg.content}

                {msg.role === 'assistant' && msg.structuredActionJson && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700">
                    {appliedActionIds[msg.id] ? (
                      <p className="text-xs font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                        <Check className="w-4 h-4" />
                        {appliedActionIds[msg.id]}
                      </p>
                    ) : (
                      <button
                        onClick={() =>
                          handleApplyAction(msg.id, msg.structuredActionJson!)
                        }
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {msg.structuredActionJson.label}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {streamingText && (
            <div className="flex items-start">
              <div className="max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                {streamingText}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 pb-safe"
        >
          {voice.isSupported && (
            <button
              type="button"
              onClick={voice.toggleListening}
              title={`Voice (${voice.lang === 'my-MM' ? 'Burmese' : 'English'})`}
              className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
                voice.isListening
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask အိမ်ရှင်မ AI (Burmese or English)..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message to AI assistant"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
