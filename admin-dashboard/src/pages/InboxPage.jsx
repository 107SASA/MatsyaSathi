import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { formatDateTime, formatPhone, formatRelativeTime } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import {
  ATTACHMENT_ACCEPT,
  AttachmentDraft,
  ImageLightbox,
  MessageAttachment,
  checkAttachment,
  mediaPreviewLabel,
} from '../components/InboxAttachment.jsx';
import ListControls from '../components/ListControls.jsx';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { SelectField, TextAreaField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

const POLL_MS = 30_000;
const PAGE_SIZE = 30;

// Admins work with two states. BOT / HANDOFF_REQUESTED / HUMAN still exist on
// the server, but only to decide whether the AI may reply.
const STATUS_FILTERS = [
  { value: 'UNRESOLVED', label: 'Unresolved' },
  { value: 'RESOLVED', label: 'Resolved' },
];
const statusMeta = (status) =>
  status === 'RESOLVED'
    ? { label: 'Resolved', variant: 'success' }
    : { label: 'Unresolved', variant: 'info' };

const MESSAGE_STATUS = {
  QUEUED: { label: 'Queued', variant: 'neutral' },
  SENT: { label: 'Sent', variant: 'info' },
  DELIVERED: { label: 'Delivered', variant: 'info' },
  READ: { label: 'Read', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'error' },
};

// Who wrote an outbound message: the bot or a person.
const SENDER_BADGE = {
  AI: { label: 'AI', icon: 'smart_toy', variant: 'info' },
  AGENT: { label: 'Human', icon: 'support_agent', variant: 'success' },
  SYSTEM: { label: 'Auto', icon: 'settings', variant: 'neutral' },
};

const contactName = (c) => c.farmer?.name || formatPhone(c.waContactId);
const adminName = (a) => a?.name?.trim() || a?.userId || 'Agent';

function authorLabel(message, conversation) {
  switch (message.author) {
    case 'FARMER':
      return conversation.farmer?.name || 'Farmer';
    case 'AI':
      return 'AI assistant';
    case 'AGENT':
      return adminName(message.authorAdmin);
    default:
      return 'System';
  }
}

function previewOf(message) {
  if (!message) return 'No messages yet';
  const prefix = message.author === 'AI' ? 'AI: ' : message.author === 'AGENT' ? 'Agent: ' : '';
  const media = mediaPreviewLabel(message);
  return `${prefix}${media ? `📎 ${media}` : message.body}`;
}

/** Oldest-first, de-duplicated by id; later copies win (status updates). */
function mergeMessages(...lists) {
  const byId = new Map();
  for (const list of lists) for (const m of list) byId.set(m.id, m);
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || (a.id < b.id ? -1 : 1),
  );
}

/** Re-run `fn` every 30s unless the admin turned auto-refresh off (same rule as TopBar). */
function usePoll(fn, enabled) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    const t = setInterval(() => fnRef.current(), POLL_MS);
    return () => clearInterval(t);
  }, [enabled]);
}

export default function InboxPage() {
  const { user } = useAuth();
  const autoRefresh = user?.autoRefresh !== false;
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('c');

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [assignee, setAssignee] = useState('');

  const params = useMemo(() => {
    const p = { pageSize: 50 };
    if (q) p.q = q;
    if (status) p.status = status;
    if (assignee) p.assignee = assignee;
    return p;
  }, [q, status, assignee]);

  const list = useList('/inbox/conversations', params);
  const agents = useList('/inbox/agents');
  usePoll(list.refetch, autoRefresh);

  const select = (id) => setSearchParams({ c: id }, { replace: true });

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <aside className="flex h-full min-h-0 w-[380px] shrink-0 flex-col border-r border-outline-variant bg-surface-container-lowest">
        <div className="shrink-0 border-b border-outline-variant px-md pt-md">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h1 className="text-title-lg text-on-surface">WhatsApp Inbox</h1>
            {list.data?.unreadTotal > 0 && (
              <span className="text-label-md text-on-surface-variant">
                {list.data.unreadTotal} unread
              </span>
            )}
          </div>
          <ListControls
            search={q}
            onSearch={setQ}
            searchPlaceholder="Search name or number…"
            inline
            filterCount={(status ? 1 : 0) + (assignee ? 1 : 0)}
            onReset={() => {
              setStatus('');
              setAssignee('');
            }}
          >
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Assigned to"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Anyone</option>
              <option value="me">Me</option>
              <option value="unassigned">Unassigned</option>
              {agents.items
                .filter((a) => a.id !== user?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {adminName(a)}
                  </option>
                ))}
            </SelectField>
          </ListControls>
        </div>

        {/* Scroll area 1: the conversation list. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {list.error ? (
            <ErrorState className="m-md" message={list.error} onRetry={list.refetch} />
          ) : list.loading && list.items.length === 0 ? (
            <LoadingState className="m-md" label="Loading conversations…" />
          ) : list.items.length === 0 ? (
            <EmptyState
              className="m-md"
              icon="forum"
              title="No conversations"
              description="Farmer WhatsApp messages will show up here."
            />
          ) : (
            <ul className="divide-y divide-outline-variant">
              {list.items.map((c) => {
                const active = c.id === selectedId;
                const meta = statusMeta(c.status);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => select(c.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-start gap-3 px-md py-3 text-left transition-colors hover:bg-surface-container-low ${
                        active ? 'bg-surface-container-high' : c.unread ? 'bg-primary-fixed/30' : ''
                      }`}
                    >
                      <Avatar name={contactName(c)} src={c.farmer?.photoUrl} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="truncate text-title-md text-on-surface">
                            {contactName(c)}
                          </span>
                          <span className="shrink-0 text-label-md text-on-surface-variant">
                            {formatRelativeTime(c.lastMessageAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-body-md text-on-surface-variant">
                          {previewOf(c.lastMessage)}
                        </span>
                        <span className="mt-1.5 flex items-center gap-2">
                          <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
                          {c.assignedTo && (
                            <span className="truncate text-label-md text-on-surface-variant">
                              {adminName(c.assignedTo)}
                            </span>
                          )}
                        </span>
                      </span>
                      {c.unread && (
                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        {selectedId ? (
          <ThreadPane
            key={selectedId}
            conversationId={selectedId}
            agents={agents.items}
            currentUserId={user?.id}
            autoRefresh={autoRefresh}
            onChanged={list.refetch}
          />
        ) : (
          <div className="grid h-full place-items-center p-xl">
            <EmptyState
              icon="chat"
              title="Select a conversation"
              description="Pick a thread on the left to read it and reply."
            />
          </div>
        )}
      </section>
    </div>
  );
}

function ThreadPane({ conversationId, agents, currentUserId, autoRefresh, onChanged }) {
  const base = `/inbox/conversations/${conversationId}`;
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState(null);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState(null);
  const [draft, setDraft] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTo, setAssignTo] = useState('');
  const [attachment, setAttachment] = useState(null); // File chosen in the composer
  const [attachError, setAttachError] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(null); // 0-100 while uploading
  const [dragOver, setDragOver] = useState(false);
  const [lightbox, setLightbox] = useState(null); // { url, fileName, messageId }
  const fileInputRef = useRef(null);

  const scrollRef = useRef(null);
  // 'bottom' | { height, top } — applied after the next messages render.
  const pendingScroll = useRef(null);
  const onChangedRef = useRef(onChanged);
  const messagesRef = useRef(messages);
  useEffect(() => {
    onChangedRef.current = onChanged;
    messagesRef.current = messages;
  });

  const nearBottom = () => {
    const el = scrollRef.current;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  // Scroll area 2: the thread. While the admin is at the bottom, keep it there
  // when content grows later (photos, videos and documents load after render).
  const listRef = useRef(null);
  const stickToBottom = useRef(true);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      const el = scrollRef.current;
      if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [conversation != null, messages.length > 0]);

  const refresh = useCallback(
    async ({ initial = false } = {}) => {
      try {
        const [{ data: convo }, { data: page }] = await Promise.all([
          api.get(base),
          api.get(`${base}/messages`, { params: { limit: PAGE_SIZE } }),
        ]);
        if (initial || nearBottom()) pendingScroll.current = 'bottom';
        setConversation(convo);
        // No overlap with what we hold means we missed a gap: start over.
        const held = new Set(messagesRef.current.map((m) => m.id));
        if (initial || !page.items.some((m) => held.has(m.id))) {
          setMessages(page.items);
          setCursor(page.nextCursor);
        } else {
          setMessages((prev) => mergeMessages(prev, page.items));
        }
        setError(null);
        if (convo.unread) {
          await api.post(`${base}/read`).catch(() => {});
          onChangedRef.current();
        }
      } catch (err) {
        if (initial) setError(getApiErrorMessage(err));
      }
    },
    [base],
  );

  useEffect(() => {
    refresh({ initial: true });
  }, [refresh]);
  usePoll(refresh, autoRefresh);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const pending = pendingScroll.current;
    if (!el || !pending) return;
    el.scrollTop = pending === 'bottom' ? el.scrollHeight : el.scrollHeight - pending.height + pending.top;
    stickToBottom.current = pending === 'bottom';
    pendingScroll.current = null;
  }, [messages]);

  const loadOlder = async () => {
    if (!cursor) return;
    setOlderBusy(true);
    setOlderError(null);
    try {
      const { data } = await api.get(`${base}/messages`, {
        params: { limit: PAGE_SIZE, before: cursor },
      });
      const el = scrollRef.current;
      pendingScroll.current = { height: el.scrollHeight, top: el.scrollTop };
      setMessages((prev) => mergeMessages(data.items, prev));
      setCursor(data.nextCursor);
    } catch (err) {
      setOlderError(getApiErrorMessage(err));
    } finally {
      setOlderBusy(false);
    }
  };

  const send = useMutation((body) => api.post(`${base}/messages`, { body }));
  const resolve = useMutation(() => api.post(`${base}/resolve`));
  const assign = useMutation((adminId) => api.post(`${base}/assign`, { adminId }));
  const takeOver = useMutation(() => api.post(`${base}/take-over`));

  const doTakeOver = async () => {
    try {
      setConversation(await takeOver.mutate());
      onChangedRef.current();
    } catch {
      /* takeOver.error shown in header */
    }
  };

  // WhatsApp only accepts attachments inside the 24h customer-service window.
  const canAttach = Boolean(conversation?.inServiceWindow);
  const busy = send.busy || uploadProgress != null;

  const chooseAttachment = (file) => {
    if (!file) return;
    setAttachError(checkAttachment(file));
    setAttachment(file);
  };
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const afterSent = async (message) => {
    pendingScroll.current = 'bottom';
    setMessages((prev) => mergeMessages(prev, [message]));
    setDraft('');
    await refresh();
    onChangedRef.current();
  };

  const sendAttachment = async () => {
    if (attachError) return;
    const form = new FormData();
    form.append('file', attachment);
    const caption = draft.trim();
    if (caption) form.append('caption', caption);
    setUploadProgress(0);
    setAttachError(null);
    try {
      const { data } = await api.post(`${base}/attachments`, form, {
        timeout: 120000,
        onUploadProgress: (e) => e.total && setUploadProgress(Math.round((e.loaded / e.total) * 100)),
      });
      setAttachment(null);
      await afterSent(data);
    } catch (err) {
      setAttachError(getApiErrorMessage(err));
    } finally {
      setUploadProgress(null);
    }
  };

  const submitReply = async (e) => {
    e?.preventDefault();
    if (busy) return;
    if (attachment) {
      await sendAttachment();
      return;
    }
    const body = draft.trim();
    if (!body) return;
    try {
      await afterSent(await send.mutate(body));
    } catch {
      /* send.error is shown above the box */
    }
  };

  const doResolve = async () => {
    try {
      setConversation(await resolve.mutate());
      onChangedRef.current();
    } catch {
      /* resolve.error shown in header */
    }
  };

  const openAssign = () => {
    assign.reset();
    setAssignTo(conversation?.assignedTo?.id ?? '');
    setAssignOpen(true);
  };
  const closeAssign = useCallback(() => setAssignOpen(false), []);
  const submitAssign = async () => {
    try {
      setConversation(await assign.mutate(assignTo || null));
      setAssignOpen(false);
      onChangedRef.current();
    } catch {
      /* assign.error shown in the modal */
    }
  };

  if (error) {
    return (
      <div className="p-xl">
        <ErrorState message={error} onRetry={() => refresh({ initial: true })} />
      </div>
    );
  }
  if (!conversation) {
    return (
      <div className="p-xl">
        <LoadingState label="Loading conversation…" />
      </div>
    );
  }

  const meta = statusMeta(conversation.status);
  const resolved = conversation.status === 'RESOLVED';
  // The AI answers BOT threads; a handoff is waiting for someone to take it.
  const botActive = conversation.status === 'BOT' || conversation.status === 'HANDOFF_REQUESTED';
  const place = [conversation.farmer?.district, conversation.farmer?.state].filter(Boolean).join(', ');

  return (
    <>
      <header className="flex shrink-0 items-center gap-3 border-b border-outline-variant bg-surface px-lg py-3">
        <Avatar name={contactName(conversation)} src={conversation.farmer?.photoUrl} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-title-md text-on-surface">{contactName(conversation)}</h2>
            <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
          </div>
          <p className="truncate text-label-md text-on-surface-variant">
            {formatPhone(conversation.waContactId)}
            {place ? ` · ${place}` : ''}
            {' · '}
            {conversation.assignedTo
              ? `Assigned to ${adminName(conversation.assignedTo)}`
              : 'Unassigned'}
          </p>
          {(resolve.error || takeOver.error) && (
            <p className="text-label-md text-error">{resolve.error || takeOver.error}</p>
          )}
        </div>
        {botActive && (
          <Button icon="front_hand" busy={takeOver.busy} disabled={takeOver.busy} onClick={doTakeOver}>
            Take over
          </Button>
        )}
        <Button variant="secondary" icon="person_add" onClick={openAssign}>
          Assign
        </Button>
        <Button
          variant="secondary"
          icon="task_alt"
          busy={resolve.busy}
          disabled={resolved || resolve.busy}
          onClick={doResolve}
        >
          {resolved ? 'Resolved' : 'Resolve'}
        </Button>
      </header>

      {conversation.enquiries?.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-outline-variant bg-surface px-lg py-2">
          <Icon name="assignment" size={16} className="text-on-surface-variant" />
          <span className="text-label-md text-on-surface-variant">App enquiries:</span>
          {conversation.enquiries.map((e) => (
            <StatusBadge key={e.id} variant={e.status === 'RESOLVED' ? 'success' : 'error'}>
              {[e.doctor?.name, e.category?.name].filter(Boolean).join(' · ') || 'Consultation'}
              {` · ${formatDateTime(e.createdAt)}`}
            </StatusBadge>
          ))}
        </div>
      )}

      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-container-low px-lg py-md"
        onScroll={() => {
          stickToBottom.current = nearBottom();
        }}
        onDragOver={(e) => {
          if (!canAttach || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
        }}
        onDrop={(e) => {
          if (!canAttach) return;
          e.preventDefault();
          setDragOver(false);
          chooseAttachment(e.dataTransfer.files?.[0]);
        }}
      >
        {dragOver && (
          <div className="pointer-events-none sticky top-0 z-10 -mx-lg -mt-md mb-md flex h-full min-h-40 items-center justify-center border-2 border-dashed border-primary bg-primary-fixed/80 text-title-md text-on-primary-fixed-variant">
            <Icon name="upload_file" className="mr-2" /> Drop to attach
          </div>
        )}
        <div className="mb-md flex flex-col items-center gap-1">
          {cursor ? (
            <Button variant="ghost" icon="history" busy={olderBusy} onClick={loadOlder}>
              Load older messages
            </Button>
          ) : messages.length > 0 ? (
            <p className="text-label-md text-on-surface-variant">Start of conversation</p>
          ) : null}
          {olderError && <p className="text-label-md text-error">{olderError}</p>}
        </div>

        {messages.length === 0 ? (
          <EmptyState icon="chat" title="No messages yet" />
        ) : (
          <ol ref={listRef} className="space-y-3">
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} conversation={conversation} onOpenImage={setLightbox} />
            ))}
          </ol>
        )}
      </div>

      <form onSubmit={submitReply} className="shrink-0 border-t border-outline-variant bg-surface px-lg py-3">
        {!conversation.inServiceWindow && (
          <p className="mb-2 flex items-center gap-1.5 text-label-md text-on-surface-variant">
            <Icon name="schedule" size={16} />
            The farmer last wrote over 24 hours ago, so this reply goes out as the approved
            WhatsApp template. Attachments can be sent again after the farmer messages you.
          </p>
        )}
        {(send.error || attachError) && (
          <p className="mb-2 text-label-md text-error">{attachError || send.error}</p>
        )}
        {attachment && (
          <AttachmentDraft
            file={attachment}
            progress={uploadProgress}
            onRemove={() => {
              setAttachment(null);
              setAttachError(null);
            }}
          />
        )}
        <div className="flex items-end gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            className="hidden"
            onChange={(e) => {
              chooseAttachment(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!canAttach || busy}
            className="mb-1 rounded-full p-2.5 text-on-surface-variant hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-40"
            title={
              canAttach
                ? 'Attach photo, video, audio or document'
                : 'Attachments are only allowed within 24 hours of the farmer’s last message'
            }
            aria-label="Attach file"
          >
            <Icon name="attach_file" />
          </button>
          <div className="flex-1">
            <TextAreaField
              rows={2}
              maxLength={attachment ? 1024 : 4096}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitReply(e);
              }}
              onPaste={(e) => {
                const file = [...(e.clipboardData?.files ?? [])][0];
                if (file && canAttach) {
                  e.preventDefault();
                  chooseAttachment(file);
                }
              }}
              placeholder={
                attachment
                  ? 'Add a caption… (Ctrl+Enter to send)'
                  : 'Type a reply… (Ctrl+Enter to send, paste or drop files to attach)'
              }
              aria-label={attachment ? 'Caption' : 'Reply'}
            />
          </div>
          <Button type="submit" icon="send" busy={busy} disabled={(!draft.trim() && !attachment) || busy}>
            Send
          </Button>
        </div>
      </form>

      <ImageLightbox image={lightbox} onClose={closeLightbox} />

      <Modal
        open={assignOpen}
        onClose={closeAssign}
        title="Assign conversation"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={closeAssign}>
              Cancel
            </Button>
            <Button busy={assign.busy} onClick={submitAssign}>
              Save
            </Button>
          </>
        }
      >
        <SelectField label="Agent" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
          <option value="">Unassigned</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {adminName(a)}
              {a.id === currentUserId ? ' (you)' : ''}
            </option>
          ))}
        </SelectField>
        {assign.error && <p className="mt-2 text-label-md text-error">{assign.error}</p>}
      </Modal>
    </>
  );
}

function MessageBubble({ message, conversation, onOpenImage }) {
  const outbound = message.direction === 'OUTBOUND';
  const status = MESSAGE_STATUS[message.status];
  const sender = outbound ? SENDER_BADGE[message.author] : null;
  const tone = !outbound
    ? 'border border-outline-variant bg-surface-container-lowest text-on-surface'
    : message.author === 'AI'
      ? 'bg-secondary-container text-on-secondary-container'
      : 'bg-primary-fixed text-on-primary-fixed-variant';

  return (
    <li className={`flex ${outbound ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[70%] rounded-xl px-4 py-2.5 shadow-sm ${tone}`}>
        <div className="mb-1 flex items-center gap-2">
          <p className="text-label-md font-medium opacity-80">{authorLabel(message, conversation)}</p>
          {sender && (
            <StatusBadge variant={sender.variant} icon={sender.icon}>
              {sender.label}
            </StatusBadge>
          )}
        </div>
        {message.media && (
          <div className={message.body ? 'mb-1.5' : ''}>
            <MessageAttachment message={message} onOpenImage={onOpenImage} />
          </div>
        )}
        {message.body && <p className="whitespace-pre-wrap break-words text-body-md">{message.body}</p>}
        <div className="mt-1.5 flex items-center justify-end gap-2">
          {outbound && status && <StatusBadge variant={status.variant}>{status.label}</StatusBadge>}
          <time className="text-label-md opacity-70" dateTime={message.createdAt}>
            {formatDateTime(message.createdAt)}
          </time>
        </div>
      </div>
    </li>
  );
}
