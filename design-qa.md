# Service Desk design QA

Reference: selected Deadline Docket mockup. The desktop before-and-after comparison uses an unframed 1487 × 1058 CSS-pixel viewport at device scale 1. Mobile was captured at 390 × 844.

- **Typography:** Barlow Condensed anchors the brand, heading, and group labels. Source Sans 3 renders the controls and rows. The actual request title can wrap on narrower screens.
- **Layout:** Compared the full screen and a crop of the filters, column headings, and first rows. The implementation follows the mockup’s navy rail, full-width queue, compact filters, narrow deadline column, and grouped rows. The first mobile capture showed an overly narrow title column. The revised layout explicitly assigns the request column the rest of the table width on mobile.
- **Color:** Off-white canvas, navy navigation, amber for approaching deadlines, and red tones for overdue deadlines. Statuses also have visible text labels. The amber row highlight follows pointer or keyboard focus.
- **Assets:** Line icons stay sharp at both sizes. The rail uses Acme’s existing lettermark treatment. The account initials come from the signed-in user.
- **Content:** The default queue shows active requests with backend deadlines, branch, priority, status, and a searchable short reference. The mockup’s extra navigation labels are omitted because the app has no destinations for them. The side panel preserves the existing authenticated request actions.
- **Verification:** The production build and 83 unit tests passed. The browser workflow covered search, deadline ordering, status filters, Escape and focus restoration, assignment, escalation email, resolution, and closure.

The final 390 px capture shows readable titles, deadline labels, and statuses without horizontal scrolling. The rerun also confirmed branch filtering and recorded zero browser runtime errors.

final result: passed
