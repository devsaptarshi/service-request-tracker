import type { ActionsProps, RequestStatus } from '../shared/types';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Workspace, Options, fields } from '../shared/Workspace';
const DeadlineDocket = lazy(async () => ({
  default: (await import('./DeadlineDocket')).DeadlineDocket,
}));
const next: Record<RequestStatus, RequestStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['RESOLVED'],
  ESCALATED: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
};
function Actions({ ticket: r, user, members, save }: ActionsProps) {
  if (r.status === 'CLOSED') return null;
  const canAssign =
    r.status !== 'RESOLVED' && user.scopes.includes('request:assign');
  const eligible = canAssign
    ? members.filter((u) =>
        u.branchMemberships.some((m) => m.branchId === r.branchId),
      )
    : [];
  const canUpdate =
    user.scopes.includes('request:update') &&
    (user.scopes.includes('request:manage') || r.assignedTo?.id === user.id);
  const canEscalate =
    ['OPEN', 'IN_PROGRESS'].includes(r.status) &&
    user.scopes.includes('request:escalate');
  const transitions = (canUpdate ? next[r.status] : []).filter(
    (s) =>
      (r.status !== 'RESOLVED' && !['RESOLVED', 'CLOSED'].includes(s)) ||
      user.scopes.includes('request:approve'),
  );
  if (!eligible.length && !transitions.length && !canEscalate) return null;
  return (
    <div className="desk-actions">
      <h3>Manage request</h3>
      <div className="action-grid">
        {eligible.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save('assignee', 'PATCH', fields(e.currentTarget));
            }}
          >
            <label>
              Assign to
              <select
                name="userId"
                defaultValue={r.assignedTo?.id || ''}
                required
              >
                <option value="">Choose a colleague</option>
                {eligible.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            </label>
            <button>Save assignment</button>
          </form>
        )}
        {transitions.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save('status', 'PATCH', fields(e.currentTarget));
            }}
          >
            <label>
              Next status
              <select name="status">
                <Options values={transitions} />
              </select>
            </label>
            <button>Update status</button>
          </form>
        )}
      </div>
      {canEscalate && (
        <section>
          <button onClick={() => save('escalate', 'POST')}>
            Escalate request
          </button>
        </section>
      )}
    </div>
  );
}
const root = document.getElementById('root');
if (!root) throw Error('Application root is missing.');
createRoot(root).render(
  <Suspense fallback={<main role="status">Loading service desk…</main>}>
    <Workspace DeskQueue={DeadlineDocket} Actions={Actions} />
  </Suspense>,
);
