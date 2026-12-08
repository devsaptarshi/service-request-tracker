# Team workflow

Use the training branch flow:

1. Create a short-lived feature branch from `develop`, for example `feature/request-comments`.
2. Keep commits focused and run the pre-commit checks (`pnpm lint` and `pnpm test`).
3. Open a pull request from the feature branch into `develop`. Fill in `.github/pull_request_template.md` and review `.github/CODE_REVIEW_CHECKLIST.md`.
4. After review and verification, merge to `develop`. Promote the reviewed release from `develop` to `main` through a separate pull request.

The repository contains the template and review checklist. Pushes and pull requests need the trainee's Git hosting account and repository remote, so those are configured by the trainee or mentor when this project is placed in the team repository.
