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
import { useEffect, useEffectEvent, useRef, useState } from 'react';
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
  const [restoring, setRestoring] = useState(true);
  const [portalSearch, setPortalSearch] = useState('');
  const [portalSearchText, setPortalSearchText] = useState('');
  const portalOpener = useRef<HTMLButtonElement>(null);
  const portalTitle = useRef<HTMLHeadingElement>(null);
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
    setPortalSearch('');
    setPortalSearchText('');
    setTicket(null);
    setComments([]);
    setCreating(false);
    setMembers([]);
    setBranches([]);
  }
  if (!client.current)
    client.current = createClient(desk ? 'desk' : 'portal', reset);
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
    search = portalSearch,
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
      if (search) q.set('search', search);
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
  function rememberSelection(id?: string) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('request', id);
    else url.searchParams.delete('request');
    window.history.replaceState(null, '', url);
  }
  function closeDetails() {
    setTicket(null);
    setCreating(false);
    rememberSelection();
    if (!desk) {
      requestAnimationFrame(() => {
        if (portalOpener.current?.isConnected) portalOpener.current.focus();
        else portalTitle.current?.focus();
      });
    }
  }
  async function open(id: string, remember = false) {
    const path = '/requests/' + encodeURIComponent(id);
    const [item, discussion] = await Promise.all([
      api<Ticket>(path),
      api<Comment[]>(path + '/comments'),
    ]);
    setTicket(item);
    setComments(discussion);
    setCreating(false);
    if (remember) rememberSelection(item.id);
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
  async function loadWorkspace() {
    const me = await api<User>('/auth/me');
    if (desk && !me.scopes.includes('request:assign')) {
      await session.logout();
      throw new ApiError(
        403,
        'A lead or admin account is required for the service desk.',
      );
    }
    const [visibleBranches, colleagues, requests] = await Promise.all([
      api<Branch[]>('/branches'),
      desk ? api<Member[]>('/users') : Promise.resolve([]),
      list(''),
    ]);
    setBranches(visibleBranches);
    setMembers(colleagues);
    setUser(me);

    const selected = new URLSearchParams(window.location.search).get('request');
    if (selected && /^[a-f0-9-]{36}$/i.test(selected)) {
      try {
        await open(selected);
        return;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) throw error;
        rememberSelection();
        setNotice(
          'This request could not be opened. Choose another one from the queue.',
        );
      }
    } else if (!desk) {
      await selectDesktopRequest(requests);
    }
  }

  async function login(data: Payload) {
    await session.login(data);
    await loadWorkspace();
  }

  const restoreWorkspace = useEffectEvent(async () => {
    try {
      if (await session.restore()) await loadWorkspace();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        setNotice(
          error instanceof Error
            ? error.message
            : 'Could not restore your session.',
        );
      }
    } finally {
      setRestoring(false);
    }
  });
  useEffect(() => {
    const unsubscribe = session.subscribe();
    void restoreWorkspace();
    return unsubscribe;
  }, [session]);

  function filterPortal(
    status = filter,
    branch = branchFilter,
    search = portalSearch,
  ) {
    run(async () => {
      await list(status, null, branch, undefined, search);
      setFilter(status);
      setBranchFilter(branch);
      setPortalSearch(search);
      setTicket(null);
      setCreating(false);
      rememberSelection();
    });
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
      if (created) {
        setComments([]);
        rememberSelection(updated.id);
      }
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
  if (restoring) {
    return (
      <main className="session-loading" role="status">
        Opening your workspace…
      </main>
    );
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
      rememberSelection();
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
        onOpen={(id) => run(() => open(id, true))}
        onClose={closeDetails}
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
            <h1 ref={portalTitle} tabIndex={-1}>
              Branch requests
            </h1>
            {Create && branches.length > 0 && (
              <button
                className="primary-cta"
                onClick={(event) => {
                  portalOpener.current = event.currentTarget;
                  rememberSelection();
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
                <div>
                  <label htmlFor="portal-status">Status</label>
                  <select
                    id="portal-status"
                    value={filter}
                    onChange={(event) => filterPortal(event.target.value)}
                  >
                    <option value="">All statuses</option>
                    <Options values={statuses} />
                  </select>
                </div>
                <div>
                  <label htmlFor="portal-branch">Branch</label>
                  <select
                    id="portal-branch"
                    value={branchFilter}
                    onChange={(event) =>
                      filterPortal(filter, event.target.value)
                    }
                  >
                    <option value="">All branches</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>
                <form
                  className="portal-search"
                  role="search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    filterPortal(filter, branchFilter, portalSearchText.trim());
                  }}
                >
                  <label htmlFor="portal-search">Search requests</label>
                  <div>
                    <input
                      id="portal-search"
                      type="search"
                      value={portalSearchText}
                      onChange={(event) =>
                        setPortalSearchText(event.target.value)
                      }
                      maxLength={200}
                      placeholder="Title or request ID"
                    />
                    <button type="submit">Search</button>
                  </div>
                </form>
              </div>
              <div className="queue-items">
                {rows.map((r) => (
                  <button
                    key={r.id}
                    className="row"
                    aria-pressed={ticket?.id === r.id}
                    onClick={(event) => {
                      portalOpener.current = event.currentTarget;
                      run(() => open(r.id, true));
                    }}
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
                      {r.branch.name} · SD-{r.id.slice(0, 8).toUpperCase()}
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
                  className={
                    creating ? 'secondary form-back' : 'secondary mobile-back'
                  }
                  onClick={closeDetails}
                >
                  Back to requests
                </button>
              )}
              {ticket && (
                <button
                  type="button"
                  className="secondary portal-refresh"
                  onClick={() => run(() => open(ticket.id))}
                >
                  Refresh details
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
