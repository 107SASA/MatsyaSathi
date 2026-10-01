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
import ListControls from '../components/ListControls.jsx';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { SelectField, TextAreaField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

const POLL_MS = 30_000;
const PAGE_SIZE = 30;

const CONVERSATION_STATUS = {
  BOT: { label: 'Bot', variant: 'info' },
  HANDOFF_REQUESTED: { label: 'Needs agent', variant: 'error' },
  HUMAN: { label: 'Agent', variant: 'success' },
  RESOLVED: { label: 'Resolved', variant: 'neutral' },
};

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
  return `${prefix}${message.body}`;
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
    <div className="flex h-full">
      <aside className="flex w-[380px] shrink-0 flex-col border-r border-outline-variant bg-surface-container-lowest">
        <div className="border-b border-outline-variant px-md pt-md">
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
            filterCount={(status ? 1 : 0) + (assignee ? 1 : 0)}
            onReset={() => {
              setStatus('');
              setAssignee('');
            }}
          >
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(CONVERSATION_STATUS).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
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

        <div className="min-h-0 flex-1 overflow-y-auto">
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
                const meta = CONVERSATION_STATUS[c.status] ?? CONVERSATION_STATUS.BOT;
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

      <section className="flex min-w-0 flex-1 flex-col">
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

  const submitReply = async (e) => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || send.busy) return;
    try {
      const message = await send.mutate(body);
      pendingScroll.current = 'bottom';
      setMessages((prev) => mergeMessages(prev, [message]));
      setDraft('');
      await refresh();
      onChangedRef.current();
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

  const meta = CONVERSATION_STATUS[conversation.status] ?? CONVERSATION_STATUS.BOT;
  const resolved = conversation.status === 'RESOLVED';
  // The AI answers BOT threads; a handoff is waiting for someone to take it.
  const botActive = conversation.status === 'BOT' || conversation.status === 'HANDOFF_REQUESTED';
  const place = [conversation.farmer?.district, conversation.farmer?.state].filter(Boolean).join(', ');

  return (
    <>
      <header className="flex items-center gap-3 border-b border-outline-variant bg-surface px-lg py-3">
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

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-surface-container-low px-lg py-md">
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
          <ol className="space-y-3">
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} conversation={conversation} />
            ))}
          </ol>
        )}
      </div>

      <form onSubmit={submitReply} className="border-t border-outline-variant bg-surface px-lg py-3">
        {!conversation.inServiceWindow && (
          <p className="mb-2 flex items-center gap-1.5 text-label-md text-on-surface-variant">
            <Icon name="schedule" size={16} />
            The farmer last wrote over 24 hours ago, so this reply goes out as the approved
            WhatsApp template.
          </p>
        )}
        {send.error && <p className="mb-2 text-label-md text-error">{send.error}</p>}
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <TextAreaField
              rows={2}
              maxLength={4096}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitReply(e);
              }}
              placeholder="Type a reply… (Ctrl+Enter to send)"
              aria-label="Reply"
            />
          </div>
          <Button type="submit" icon="send" busy={send.busy} disabled={!draft.trim() || send.busy}>
            Send
          </Button>
        </div>
      </form>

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

function MessageBubble({ message, conversation }) {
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
        <p className="whitespace-pre-wrap break-words text-body-md">{message.body}</p>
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
