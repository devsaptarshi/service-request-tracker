# Service Request Tracker capstone

## Demo

Start the local stack from the project root with `docker compose up --build --wait`. Both applications share the Week 1 API, so a ticket has the same ID, branch, due date and audit history in both places. Use separate browser tabs for the two roles. The requester and desk sign-ins are separate. Reloading either page restores that workspace while its session is valid. The demo accounts are in the README.

1. Open [Requester portal](http://localhost:3000/portal/) and sign in as the associate. Select **New request**, select Head Office and give the ticket a title and description. Pick a category without an active ticket for that requester and branch. If you see the duplicate warning, open the existing ticket or pick the category that fits another issue.
2. Post a comment describing what you checked. Download the calendar deadline and import the ICS file into your calendar. Its UTC time represents the same instant as the local due time on screen. The import is a snapshot.
3. Open [Service desk](http://localhost:3000/desk/) and sign in as the lead. Select the ticket, choose a colleague with membership in the branch, then save the assignment. Update its status to **in progress**.
4. Escalate the ticket. Open [Mailpit](http://localhost:8025) and match the subject, ticket reference and branch to the request. The API submits queue work and a separate worker sends SMTP mail.
5. Mark the ticket **resolved**, then **closed**. In the requester tab select the same ticket again to see the updated status and discussion. In Postman, sign in as the admin and inspect the audit log for that ticket ID.

## Code review

The Vite build has independent React and TypeScript entry points in `web/portal/app.tsx` and `web/desk/app.tsx`. The requester app owns the creation form. The desk owns the assignment and approval controls. The shared workspace manages the queue, filters, cursor pagination, comments and sign-in. React escapes text from users. The frontend uses the same origin for API requests. Guards and scoped Prisma queries enforce permissions on the server.

## Delivery and session handling

Both React apps run through strict TypeScript checks before Vite builds the production bundles. Each app has its own entry point and shares the React and workspace code. The gateway compresses responses. The server caches fingerprinted assets for a year, revalidates the HTML and sends API responses with `Cache-Control: no-store`.

The browser fetches the selected ticket and its comments in parallel. A single refresh operation serves concurrent API calls when an access token expires. Access tokens stay in memory. A scoped HttpOnly cookie holds the rotating refresh token, and same-origin requests use a browser lock to coordinate rotation between tabs. The API authenticates the caller before checking permissions and enforces organization and branch scope on reads and writes.

A deadline export runs in the browser from the authorized request detail. It includes the request title, branch and due time. It does not upload the request to a calendar provider. The separate SMTP integration supports credentials, implicit TLS on port 465 and required STARTTLS in the production configuration.

The Week 1 overview names two frontends, integrations and deployment. The audiences, integration choices and single-host deployment are assumptions for this capstone.

## Repeat the browser check

With the local seeded Compose stack running and Google Chrome installed, run `npm ci --prefix test/browser` and `npm test --prefix test/browser` from the project root. The check creates a temporary associate and a real ticket in the local training tenant, verifies role denial, comment persistence, deadline export, assignment, escalation delivery to Mailpit, approval, closure and sign-out. It archives the temporary account. The closed ticket and its audit history remain available for review.

## 30/60/90-day plan

| By     | Work                                                                                                                                                                                     | Evidence for mentor review                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Day 30 | Shadow one service desk shift, check status and SLA rules with a lead, and own one small request workflow change from issue through review.                                              | A signed-off workflow diagram, one reviewed change, and a passing demo with requester and lead accounts.         |
| Day 60 | Take ownership of escalation delivery. Measure time from queue insertion to email receipt, exercise SMTP failure in staging, and restore a database backup into an isolated environment. | Baseline delivery measurements, a retry trace, and a timed restore with a tenant-scoped read afterwards.         |
| Day 90 | Lead a release with the team. Review tenant isolation with two organizations, validate a rollback, and prioritize the next improvements using support feedback.                          | Release and rollback records, a tenant-isolation test report, and a backlog with owners and acceptance criteria. |
