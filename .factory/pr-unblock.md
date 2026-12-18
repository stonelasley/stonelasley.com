# stonelasley.com addendum: /pr-unblock (append to every fixer brief)

- Run `npm ci` in a fresh worktree before anything else.
- Build check is `npm run type-check` (`npm run build` needs a live API). Also run `npm run lint`
  and `npm run format:check`; CI gates all three.
- A diff touching `api/` also needs `dotnet build api/StoneLasley.slnx` and
  `dotnet test api/tests/Domain.UnitTests`.
