---
description: "Drive one GitHub issue to a PR with the factory-core autopilot. Usage: /start-issue 162"
argument-hint: <github-issue-number>
---

Plugin root: `.factory/vendor/skills/plugins/factory-core` (cloned by the cloud environment's setup
script). If that folder is missing, stop and say so: run
`git clone --depth 1 https://github.com/stonelasley/skills .factory/vendor/skills`, or use
`/factory-core:start-issue` where the plugin is installed.

Read `<plugin root>/commands/start-issue.md` and follow it exactly with arguments `$ARGUMENTS`,
using the plugin root wherever it says `${CLAUDE_PLUGIN_ROOT}`. Launch the engine with the absolute
path of `<plugin root>/workflows/issue-autopilot.js` as `scriptPath`.
