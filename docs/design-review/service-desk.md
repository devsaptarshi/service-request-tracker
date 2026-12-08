# Service desk design review

This review documents the current layout with demo data.

| Step                 | What the capture shows                                                                                                                            | Design change to explore                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Filter the queue  | Status and branch sit above the queue. Long test titles push identifiers, status and priority onto additional lines.                              | Put the short request ID in a dedicated line or column, keep the full subject readable in detail, and give the current filters an obvious position. |
| 2. Open a request    | An active row has a visible outline. The right column starts with the reference, description and metadata.                                        | Keep the selected row obvious and bring assignee, status and deadline into the first scan of the detail.                                            |
| 3. Assign or update  | Save assignment and Update status sit together below the description and calendar control. A full-width Saved notice sits above the page heading. | Move calendar export to a secondary position and place save feedback near the action. Keep assignment and status changes separately labeled.        |
| 4. Review discussion | Comments follow the action area and the compose field anchors the bottom of the visible detail.                                                   | Keep the thread attached to the selected ticket and make the route back to the queue explicit on mobile.                                            |

Screen captures show visual hierarchy and control placement. They do not establish keyboard order, screen-reader announcements, focus return, color contrast measurements, or behavior during failed saves. The interactive prototype should cover these along with loading, empty and error states.
