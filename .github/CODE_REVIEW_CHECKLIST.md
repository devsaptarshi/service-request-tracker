# Code review checklist

- Do controller handlers stay thin and delegate rules to services?
- Does every database query include the current organization and branch scope?
- Are inputs validated and unexpected errors safe for clients?
- Are authorization decisions checked in the service as well as represented by route scopes where appropriate?
- Does the migration preserve data and enforce important rules in PostgreSQL?
- Are writes that belong together wrapped in a transaction?
- Are asynchronous jobs retry-safe and observable?
- Do tests cover allowed behavior, denied behavior, and edge cases?
- Does the README or API collection need an update?
