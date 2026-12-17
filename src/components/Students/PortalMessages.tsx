import { useState } from 'react';
import { Mail, Send } from 'lucide-react';
import type { TFunction } from 'i18next';
import { EmptyState } from '../ui/EmptyState';
import type { MessageThread } from '../../utils/messageThreads';
import type { MessageContextType } from '../../types';
import { formatDateTime } from '../../utils/dateFormat';

type TFunc = TFunction<'translation', undefined>;

export default function PortalMessages({
    threads,
    contextOptions,
    onSend,
    t,
}: {
    studentId: string;
    threads: MessageThread[];
    contextOptions: { contextType: MessageContextType; contextId: string | null; label: string }[];
    onSend: (
        contextType: MessageContextType,
        contextId: string | null,
        contextLabel: string | null,
        body: string
    ) => void;
    t: TFunc;
}) {
    const [contextIndex, setContextIndex] = useState(0);
    const [composeText, setComposeText] = useState('');
    const [expandedKey, setExpandedKey] = useState<string | null>(null);
    const [replyText, setReplyText] = useState('');

    function threadKey(thread: Pick<MessageThread, 'studentId' | 'contextType' | 'contextId'>): string {
        return `${thread.studentId}__${thread.contextType}__${thread.contextId ?? ''}`;
    }

    function handleAsk() {
        const body = composeText.trim();
        /* v8 ignore next -- the send button is disabled while composeText is empty */
        if (!body) return;
        const choice = contextOptions[contextIndex];
        onSend(choice.contextType, choice.contextId, choice.contextType === 'general' ? null : choice.label, body);
        setComposeText('');
    }

    function handleReply(thread: MessageThread) {
        const body = replyText.trim();
        /* v8 ignore next -- the reply button is disabled while replyText is empty */
        if (!body) return;
        onSend(thread.contextType, thread.contextId, thread.contextLabel, body);
        setReplyText('');
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <select
                        value={contextIndex}
                        onChange={(e) => setContextIndex(Number(e.target.value))}
                        style={{ maxWidth: 220 }}
                        aria-label={t('studentPortal.messages_context_label')}
                    >
                        {contextOptions.map((opt, i) => (
                            <option key={`${opt.contextType}-${opt.contextId ?? 'general'}`} value={i}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <textarea
                        rows={2}
                        style={{ flex: 1 }}
                        value={composeText}
                        placeholder={t('studentPortal.ask_question_placeholder')}
                        onChange={(e) => setComposeText(e.target.value)}
                    />
                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!composeText.trim()}
                        onClick={handleAsk}
                    >
                        <Send size={14} /> {t('messages.send_button')}
                    </button>
                </div>
            </div>

            {threads.length === 0 ? (
                <EmptyState icon={Mail} description={t('studentPortal.no_messages_yet')} />
            ) : (
                threads.map((thread) => {
                    const key = threadKey(thread);
                    const expanded = expandedKey === key;
                    return (
                        <div key={key} className="card">
                            <button
                                type="button"
                                onClick={() => {
                                    setExpandedKey(expanded ? null : key);
                                    setReplyText('');
                                }}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 10,
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    padding: 0,
                                }}
                            >
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        {thread.unreadByStudent > 0 && (
                                            <span
                                                style={{
                                                    width: 8,
                                                    height: 8,
                                                    borderRadius: '50%',
                                                    background: 'var(--danger, #ef4444)',
                                                    flexShrink: 0,
                                                }}
                                            />
                                        )}
                                        <span style={{ fontWeight: 600 }}>
                                            {thread.contextLabel ?? t(`messages.context_${thread.contextType}`)}
                                        </span>
                                    </div>
                                    <div
                                        className="text-muted text-xs"
                                        style={{
                                            marginTop: 4,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {thread.lastMessage.body}
                                    </div>
                                </div>
                                <span className="text-muted text-xs" style={{ flexShrink: 0 }}>
                                    {formatDateTime(thread.lastMessage.createdAt)}
                                </span>
                            </button>

                            {expanded && (
                                <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 8,
                                            marginBottom: 12,
                                            maxHeight: 260,
                                            overflowY: 'auto',
                                        }}
                                    >
                                        {thread.messages.map((m) => (
                                            <div
                                                key={m.id}
                                                style={{
                                                    alignSelf: m.sender === 'student' ? 'flex-end' : 'flex-start',
                                                    maxWidth: '80%',
                                                    background:
                                                        m.sender === 'student' ? 'var(--accent)' : 'var(--bg-elevated)',
                                                    color: m.sender === 'student' ? '#fff' : 'var(--text)',
                                                    borderRadius: 10,
                                                    padding: '8px 12px',
                                                    fontSize: '0.85rem',
                                                }}
                                            >
                                                {m.body}
                                                <div style={{ fontSize: '0.7rem', opacity: 0.7, marginTop: 4 }}>
                                                    {formatDateTime(m.createdAt)}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <textarea
                                            rows={2}
                                            style={{ flex: 1 }}
                                            value={replyText}
                                            placeholder={t('studentPortal.ask_question_placeholder')}
                                            onChange={(e) => setReplyText(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            disabled={!replyText.trim()}
                                            onClick={() => handleReply(thread)}
                                        >
                                            <Send size={14} /> {t('messages.send_button')}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })
            )}
        </div>
    );
}
