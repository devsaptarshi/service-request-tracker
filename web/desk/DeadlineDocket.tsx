import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  Inbox,
  Laptop,
  Package,
  Search,
  Wrench,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DeskQueueProps, TicketSummary } from '../shared/types';
import { Options, pretty } from '../shared/Workspace';
import './docket.css';

const statuses = ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'];
const categoryIcons = {
  NETWORK: Wifi,
  HARDWARE: Laptop,
  SOFTWARE: Package,
  FACILITIES: Building2,
  OTHER: Wrench,
};
const deadlineFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function active(row: TicketSummary) {
  return row.status !== 'RESOLVED' && row.status !== 'CLOSED';
}

function timeRemaining(milliseconds: number) {
  const minutes = Math.ceil(Math.abs(milliseconds) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const remainder = minutes % 60;
  const duration = days
    ? `${days}d ${hours}h`
    : hours
      ? `${hours}h ${remainder}m`
      : `${remainder}m`;
  return milliseconds < 0 ? `${duration} overdue` : duration;
}

export function DeadlineDocket({
  user,
  branches,
  rows,
  filters,
  hasMore,
  busy,
  notice,
  details,
  onFilter,
  onOpen,
  onClose,
  onLoadMore,
  onSignOut,
}: DeskQueueProps) {
  const [now, setNow] = useState(Date.now);
  const [search, setSearch] = useState(filters.search);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const drawerOpen = Boolean(details);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const dialog = drawer.current;
    if (!drawerOpen || !dialog) return;
    dialog.showModal();
    return () => {
      dialog.close();
      const target = opener.current;
      if (target?.isConnected) target.focus();
      else heading.current?.focus();
    };
  }, [drawerOpen]);

  const attention: TicketSummary[] = [];
  const others: TicketSummary[] = [];
  for (const row of rows) {
    const remaining = Date.parse(row.dueAt) - now;
    const needsAttention =
      active(row) &&
      (row.status === 'ESCALATED' || remaining <= 8 * 60 * 60 * 1000);
    (needsAttention ? attention : others).push(row);
  }

  const noticeMessage = notice && (
    <p
      className={notice === 'Saved.' ? 'notice success' : 'notice'}
      role="status"
    >
      {notice}
    </p>
  );

  return (
    <div className="docket">
      <aside className="docket-rail">
        <a href="/" className="docket-mark" aria-label="Acme home">
          C
        </a>
        <nav aria-label="Workspaces">
          <a href="#request-queue" aria-current="page">
            <Inbox size={24} />
            Requests
          </a>
          <a href="/portal/">
            <Building2 size={23} />
            Portal
          </a>
        </nav>
      </aside>
      <header className="docket-header">
        <a href="/desk/" className="docket-brand">
          Acme Service Desk
        </a>
        <div className="docket-account">
          <span aria-hidden="true" className="docket-avatar">
            {user.fullName.slice(0, 1)}
          </span>
          <span className="docket-person">
            <strong>{user.fullName}</strong>
            <small>{pretty(user.role)}</small>
          </span>
          <button
            type="button"
            className="docket-secondary"
            disabled={busy}
            onClick={onSignOut}
          >
            Sign out
          </button>
        </div>
      </header>
      <main id="request-queue" className="docket-main" aria-busy={busy}>
        <h1 ref={heading} tabIndex={-1}>
          Request queue
        </h1>
        {!drawerOpen && noticeMessage}
        <fieldset disabled={busy} className="docket-filters">
          <div>
            <label htmlFor="docket-status">Status</label>
            <select
              id="docket-status"
              value={filters.status}
              onChange={(event) => onFilter({ status: event.target.value })}
            >
              <option value="active">Active requests</option>
              <option value="">All statuses</option>
              <Options values={statuses} />
            </select>
          </div>
          <div>
            <label htmlFor="docket-branch">Branch</label>
            <select
              id="docket-branch"
              value={filters.branch}
              onChange={(event) => onFilter({ branch: event.target.value })}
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
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              onFilter({ search: search.trim() });
            }}
          >
            <label htmlFor="docket-search">Search requests</label>
            <div className="docket-search">
              <Search size={19} aria-hidden="true" />
              <input
                id="docket-search"
                value={search}
                maxLength={200}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by title or request ID"
              />
              {filters.search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch('');
                    onFilter({ search: '' });
                  }}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
              <button type="submit">Search</button>
            </div>
          </form>
        </fieldset>
        <table className="docket-table" aria-label="Service requests">
          <colgroup>
            <col className="docket-deadline-col" />
            <col className="docket-request-col" />
            <col className="docket-branch-col" />
            <col className="docket-priority-col" />
            <col className="docket-status-col" />
          </colgroup>
          <thead>
            <tr>
              <th
                scope="col"
                aria-sort={filters.descending ? 'descending' : 'ascending'}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onFilter({ descending: !filters.descending })}
                >
                  Deadline{' '}
                  {filters.descending ? (
                    <ArrowDown size={15} />
                  ) : (
                    <ArrowUp size={15} />
                  )}
                </button>
              </th>
              <th scope="col">Request</th>
              <th scope="col" className="docket-branch-cell">
                Branch
              </th>
              <th scope="col" className="docket-priority-cell">
                Priority
              </th>
              <th scope="col" className="docket-status-cell">
                Status
              </th>
            </tr>
          </thead>
          {[
            { title: 'Needs attention', items: attention },
            { title: 'Other requests', items: others },
          ].map(
            ({ title, items }) =>
              items.length > 0 && (
                <tbody key={title}>
                  <tr
                    className="docket-group"
                    data-attention={items === attention}
                  >
                    <th colSpan={5} scope="rowgroup">
                      <span>
                        {title} ({items.length})
                      </span>
                    </th>
                  </tr>
                  {items.map((row) => {
                    const remaining = Date.parse(row.dueAt) - now;
                    const CategoryIcon = categoryIcons[row.category];
                    return (
                      <tr key={row.id} className="docket-row">
                        <td>
                          {active(row) ? (
                            <time
                              dateTime={row.dueAt}
                              title={deadlineFormat.format(new Date(row.dueAt))}
                              data-due={
                                remaining < 0
                                  ? 'overdue'
                                  : items === attention
                                    ? 'soon'
                                    : undefined
                              }
                            >
                              {timeRemaining(remaining)}
                            </time>
                          ) : (
                            <span aria-label="Deadline inactive">—</span>
                          )}
                        </td>
                        <td>
                          <div className="docket-request">
                            <CategoryIcon
                              size={22}
                              strokeWidth={1.65}
                              aria-hidden="true"
                            />
                            <div>
                              <button
                                type="button"
                                disabled={busy}
                                className="docket-open"
                                onClick={(event) => {
                                  opener.current = event.currentTarget;
                                  onOpen(row.id);
                                }}
                              >
                                {row.title}
                              </button>
                              <small>
                                SD-{row.id.slice(0, 8).toUpperCase()}
                              </small>
                              <small className="docket-mobile-branch">
                                {row.branch.name} · {pretty(row.priority)}
                              </small>
                              <span
                                className="badge docket-mobile-status"
                                data-state={row.status}
                              >
                                {pretty(row.status)}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="docket-branch-cell">
                          {row.branch.name}
                        </td>
                        <td className="docket-priority-cell">
                          <span
                            className="docket-priority"
                            data-priority={row.priority}
                          >
                            {pretty(row.priority)}
                          </span>
                        </td>
                        <td className="docket-status-cell">
                          <span className="badge" data-state={row.status}>
                            {pretty(row.status)}
                          </span>
                          <ArrowRight
                            className="docket-arrow"
                            size={20}
                            aria-hidden="true"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ),
          )}
        </table>
        {!rows.length && (
          <div className="docket-empty">
            <Inbox size={26} aria-hidden="true" />
            <h2>No matching requests</h2>
            <p>Try another search or change the status or branch filter.</p>
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            className="docket-secondary docket-more"
            disabled={busy}
            onClick={onLoadMore}
          >
            Load more requests
          </button>
        )}
      </main>
      {drawerOpen && (
        <dialog
          className="docket-drawer"
          ref={drawer}
          aria-label="Request details"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) onClose();
          }}
        >
          <div className="docket-drawer-bar">
            <strong>Request details</strong>
            <button
              type="button"
              className="docket-secondary"
              disabled={busy}
              onClick={onClose}
              aria-label="Close request details"
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>
          <fieldset disabled={busy} aria-busy={busy} className="surface detail">
            {noticeMessage}
            {details}
          </fieldset>
        </dialog>
      )}
    </div>
  );
}
