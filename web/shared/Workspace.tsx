import type {
  Branch,
  Comment,
  Member,
  Method,
  Payload,
  QueueFilters,
  Ticket,
  TicketPage,
  TicketSummary,
  User,
  WorkspaceProps,
} from './types';
import { useEffect, useRef, useState } from 'react';
import { ApiError, createClient } from './client';
import { SignIn } from './SignIn';
import { downloadDeadline } from './calendar';
import './style.css';
import './workspace.css';

export const pretty = (s: string) => s.toLowerCase().replaceAll('_', ' ');
export function Options({ values }: { values: readonly string[] }) {
  return values.map((v) => (
    <option key={v} value={v}>
      {pretty(v)}
    </option>
  ));
}
export function fields(form: HTMLFormElement): Payload {
  const result: Payload = {};
  for (const [name, value] of new FormData(form))
    if (typeof value === 'string') result[name] = value;
  return result;
}
const statuses = ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'];

function Detail({
  ticket: r,
  comments,
  children,
  comment,
}: {
  ticket: Ticket;
  comments: Comment[];
  children: import('react').ReactNode;
  comment: (body: string, form: HTMLFormElement) => void;
}) {
  return (
    <>
      <div className="ticket-heading">
        <div className="ticket-kicker">
          <span className="ticket-ref">
            Request {r.id.slice(0, 8).toUpperCase()}
          </span>
          <span className="badge" data-state={r.status}>
            {pretty(r.status)}
          </span>
        </div>
        <h2>{r.title}</h2>
        <dl className="ticket-facts">
          <div>
            <dt>Branch</dt>
            <dd>{r.branch.name}</dd>
          </div>
          <div>
            <dt>Priority</dt>
            <dd className="priority" data-priority={r.priority}>
              {pretty(r.priority)}
            </dd>
          </div>
          <div>
            <dt>Assigned to</dt>
            <dd>{r.assignedTo?.fullName || 'Unassigned'}</dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>
              <time dateTime={r.dueAt}>
                {new Date(r.dueAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
            </dd>
          </div>
        </dl>
        <div className="ticket-description">
          <h3>Description</h3>
          <p>{r.description}</p>
        </div>
      </div>
      <div className="ticket-tools">
        <button className="secondary" onClick={() => downloadDeadline(r)}>
          Download calendar deadline
        </button>
      </div>
      {children}
      <section className="discussion">
        <h3>
          Discussion <span>{comments.length}</span>
        </h3>
        {comments.length ? (
          comments.map((c) => (
            <div key={c.id} className="comment">
              <span className="avatar comment-avatar" aria-hidden="true">
                {c.author.fullName.slice(0, 1)}
              </span>
              <div>
                <strong>{c.author.fullName}</strong>
                <p>{c.body}</p>
              </div>
            </div>
          ))
        ) : (
          <p>No comments yet.</p>
        )}
      </section>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          comment(fields(form).body.trim(), form);
        }}
      >
        <label>
          Add a comment
          <textarea name="body" maxLength={4000} required />
        </label>
        <button>Post comment</button>
      </form>
    </>
  );
}
const initialDeskFilters: QueueFilters = {
  status: 'active',
  branch: '',
  search: '',
  descending: false,
};

export function Workspace({ DeskQueue, Create, Actions }: WorkspaceProps) {
  const desk = Boolean(DeskQueue);
  const [deskFilters, setDeskFilters] = useState(initialDeskFilters);
  const [user, setUser] = useState<User | null>(null),
    [branches, setBranches] = useState<Branch[]>([]),
    [members, setMembers] = useState<Member[]>([]);
  const [rows, setRows] = useState<TicketSummary[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [filter, setFilter] = useState(''),
    [branchFilter, setBranchFilter] = useState('');
  const [ticket, setTicket] = useState<Ticket | null>(null),
    [creating, setCreating] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const activeTicketId = ticket?.id;
  const detailPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (
      (activeTicketId || creating) &&
      window.matchMedia('(max-width: 720px)').matches
    ) {
      detailPanel.current?.focus({ preventScroll: true });
      detailPanel.current?.scrollIntoView({ block: 'start' });
    }
  }, [activeTicketId, creating]);
  const lock = useRef(false),
    client = useRef<ReturnType<typeof createClient> | null>(null);
  function reset() {
    setUser(null);
    setRows([]);
    setCursor(null);
    setFilter('');
    setDeskFilters(initialDeskFilters);
    setBranchFilter('');
    setTicket(null);
    setComments([]);
    setCreating(false);
    setMembers([]);
    setBranches([]);
  }
  if (!client.current) client.current = createClient(reset);
  const session = client.current;
  const { api } = session;
  async function run(fn: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : 'The request could not be completed.',
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function list(
    status = filter,
    after: string | null = null,
    branch = branchFilter,
    queue = desk ? deskFilters : undefined,
  ) {
    const q = new URLSearchParams({ limit: '20' });
    if (queue) {
      q.set('sort', queue.descending ? 'deadline-desc' : 'deadline');
      if (queue.status === 'active') q.set('view', 'active');
      else if (queue.status) q.set('status', queue.status);
      if (queue.search) q.set('search', queue.search);
      if (queue.branch) q.set('branchId', queue.branch);
    } else {
      if (status) q.set('status', status);
      if (branch) q.set('branchId', branch);
    }
    if (after) q.set('cursor', after);
    let page: TicketPage;
    try {
      page = await api<TicketPage>('/requests?' + q);
    } catch (error) {
      if (!after || !(error instanceof ApiError) || error.status !== 400)
        throw error;
      q.delete('cursor');
      page = await api<TicketPage>('/requests?' + q);
      after = null;
      setNotice('The queue changed. Showing the latest results.');
    }
    setRows((prev) =>
      after
        ? [
            ...new Map(
              [...prev, ...page.data].map((row) => [row.id, row]),
            ).values(),
          ]
        : page.data,
    );
    setCursor(page.nextCursor);
    return page.data;
  }
  async function open(id: string) {
    const path = '/requests/' + encodeURIComponent(id);
    const [item, discussion] = await Promise.all([
      api<Ticket>(path),
      api<Comment[]>(path + '/comments'),
    ]);
    setTicket(item);
    setComments(discussion);
    setCreating(false);
  }
  async function selectDesktopRequest(items: TicketSummary[]) {
    if (!window.matchMedia('(min-width: 721px)').matches) return;
    const active = items.filter((r) =>
      ['OPEN', 'ESCALATED', 'IN_PROGRESS'].includes(r.status),
    );
    const selected =
      active.find((r) => r.priority === 'URGENT') ??
      active.find((r) => r.priority === 'HIGH') ??
      active[0] ??
      items[0];
    if (!selected) return;
    try {
      await open(selected.id);
    } catch {
      setNotice(
        'Choose a request in the queue to try loading its details again.',
      );
    }
  }
  async function login(data: Payload) {
    await session.login(data);
    try {
      const me = await api<User>('/auth/me');
      if (desk && !me.scopes.includes('request:assign'))
        throw Error(
          'A lead or admin account is required for the service desk.',
        );
      const [visibleBranches, colleagues, requests] = await Promise.all([
        api<Branch[]>('/branches'),
        desk ? api<Member[]>('/users') : Promise.resolve([]),
        list(''),
      ]);
      setBranches(visibleBranches);
      setMembers(colleagues);
      setUser(me);
      if (!desk) await selectDesktopRequest(requests);
    } catch (e) {
      await session.logout().catch(() => undefined);
      reset();
      throw e;
    }
  }
  async function refreshQueueAfterSave() {
    try {
      await list();
      setNotice('Saved.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      setNotice(
        'Saved. The queue could not refresh. Reload it from the filters.',
      );
    }
  }

  function saveTicket(
    path: string,
    method: Method,
    data?: Payload,
    refreshQueue = true,
    created = false,
  ) {
    run(async () => {
      const updated = await api<Ticket>(path, method, data);
      setTicket(updated);
      setCreating(false);
      if (created) setComments([]);
      setRows((current) =>
        current.map((row) => (row.id === updated.id ? updated : row)),
      );
      if (refreshQueue) await refreshQueueAfterSave();
      else setNotice('Saved.');
    });
  }

  function postComment(id: string, body: string, form: HTMLFormElement) {
    if (!body) {
      setNotice('Enter a comment.');
      return;
    }
    run(async () => {
      const posted = await api<Comment>(
        '/requests/' + id + '/comments',
        'POST',
        { body },
      );
      setComments((current) => [...current, posted]);
      form.reset();
      setNotice('Saved.');
    });
  }
  if (!user)
    return (
      <SignIn
        desk={desk}
        busy={busy}
        notice={notice}
        submit={(data) => run(() => login(data))}
      />
    );
  function signOut() {
    run(async () => {
      reset();
      try {
        await session.logout();
      } catch {
        setNotice(
          'Signed out on this page. The server could not confirm session revocation.',
        );
      }
    });
  }

  const details = ticket && (
    <Detail
      key={ticket.id}
      ticket={ticket}
      comments={comments}
      comment={(body, form) => postComment(ticket.id, body, form)}
    >
      {Actions && (
        <Actions
          key={ticket.id + ticket.updatedAt}
          ticket={ticket}
          user={user}
          members={members}
          save={(action, method, data) =>
            saveTicket(
              '/requests/' + ticket.id + '/' + action,
              method,
              data,
              action !== 'assignee',
            )
          }
        />
      )}
    </Detail>
  );

  if (DeskQueue)
    return (
      <DeskQueue
        user={user}
        branches={branches}
        rows={rows}
        filters={deskFilters}
        hasMore={Boolean(cursor)}
        busy={busy}
        notice={notice}
        details={details}
        onFilter={(changes) => {
          const next = { ...deskFilters, ...changes };
          run(async () => {
            await list('', null, '', next);
            setDeskFilters(next);
          });
        }}
        onOpen={(id) => run(() => open(id))}
        onClose={() => setTicket(null)}
        onLoadMore={() => run(() => list('', cursor))}
        onSignOut={signOut}
      />
    );

  return (
    <div className="operations">
      <header className="operations-header">
        <a className="operations-brand" href="/">
          <span className="operations-mark" aria-hidden="true">
            C
          </span>
          Acme Services
        </a>
        <nav aria-label="Workspaces">
          <a aria-current="page" href="/portal/">
            Requester portal
          </a>
          <a href="/desk/">Service desk</a>
        </nav>
        <div className="account">
          <span className="avatar" aria-hidden="true">
            {user.fullName.slice(0, 1)}
          </span>
          <div>
            <strong>{user.fullName}</strong>
            <small>{pretty(user.role)}</small>
          </div>
          <button disabled={busy} onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main aria-busy={busy}>
        <p
          className={notice === 'Saved.' ? 'notice success' : 'notice'}
          role="status"
        >
          {notice}
        </p>
        <fieldset
          className="surface"
          disabled={busy}
          aria-label="Requester portal"
        >
          <div className="bar workspace-title">
            <h1>Branch requests</h1>
            {Create && (
              <button
                className="primary-cta"
                onClick={() => {
                  setCreating(true);
                  setTicket(null);
                }}
              >
                <span aria-hidden="true">+</span> New request
              </button>
            )}
          </div>
          <div className={creating || ticket ? 'grid is-detail-open' : 'grid'}>
            <aside className="queue">
              <div className="queue-title">
                <h2>Recent requests</h2>
                <span>
                  {rows.length}
                  {cursor ? '+' : ''}{' '}
                  {rows.length === 1 && !cursor ? 'request' : 'requests'}
                </span>
              </div>
              <div className="queue-filters">
                <label>
                  Status
                  <select
                    value={filter}
                    onChange={(e) => {
                      const value = e.target.value;
                      run(async () => {
                        const page = await list(value);
                        setFilter(value);
                        setTicket(null);
                        setCreating(false);
                        await selectDesktopRequest(page);
                      });
                    }}
                  >
                    <option value="">All statuses</option>
                    <Options values={statuses} />
                  </select>
                </label>
                <label>
                  Branch
                  <select
                    value={branchFilter}
                    onChange={(event) => {
                      const value = event.target.value;
                      run(async () => {
                        const page = await list(filter, null, value);
                        setBranchFilter(value);
                        setTicket(null);
                        setCreating(false);
                        await selectDesktopRequest(page);
                      });
                    }}
                  >
                    <option value="">All branches</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="queue-items">
                {rows.map((r) => (
                  <button
                    key={r.id}
                    className="row"
                    aria-pressed={ticket?.id === r.id}
                    onClick={() => run(() => open(r.id))}
                  >
                    <strong>{r.title}</strong>
                    <div className="row-meta">
                      <span className="badge" data-state={r.status}>
                        {pretty(r.status)}
                      </span>
                      <small className="priority" data-priority={r.priority}>
                        {pretty(r.priority)}
                      </small>
                    </div>
                    <small className="row-branch">
                      {r.branch.name} · {r.id.slice(0, 8).toUpperCase()}
                    </small>
                  </button>
                ))}
                {!rows.length && <p>No requests match this view.</p>}
                {cursor && (
                  <button
                    className="secondary"
                    onClick={() => run(() => list(filter, cursor))}
                  >
                    Load more requests
                  </button>
                )}
              </div>
            </aside>
            <article
              className="detail"
              ref={detailPanel}
              tabIndex={-1}
              aria-label="Request details"
            >
              {(creating || ticket) && (
                <button
                  className="secondary mobile-back"
                  onClick={() => {
                    setTicket(null);
                    setCreating(false);
                  }}
                >
                  Back to requests
                </button>
              )}
              {creating && Create ? (
                <Create
                  branches={branches}
                  submit={(data) =>
                    saveTicket('/requests', 'POST', data, true, true)
                  }
                />
              ) : (
                details || (
                  <div className="empty-detail">
                    <h2>
                      {rows.length
                        ? 'Choose a request'
                        : 'No matching requests'}
                    </h2>
                    <p>
                      {rows.length
                        ? 'Select a ticket to review its details and discussion.'
                        : 'Clear a filter to see more requests.'}
                    </p>
                  </div>
                )
              )}
            </article>
          </div>
        </fieldset>
      </main>
    </div>
  );
}
