# Project skills

Skills that every Claude Code session in this repo should use.

| Skill | Use it for | Source (commit) | License |
|---|---|---|---|
| `ui-ux-pro-max` | Any UI work: layout, colours, type, accessibility, responsive, design review | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (`8509e35`) | MIT |
| `vercel-react-best-practices` | Writing or reviewing React / Next.js code (data fetching, bundle size, re-renders) | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices) (`18e8440`) | MIT |
| `vercel-composition-patterns` | Structuring React components (compound components, no boolean-prop soup) | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/main/skills/composition-patterns) (`18e8440`) | MIT |

The `/demolab:gemini-frontend-design` skill is also available in Claude sessions for new page designs.

Copied as-is from upstream (the UI UX Pro Max test folder was left out). The search tool needs only Python 3:
`python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux`.
To update, copy the folder again from upstream and change the commit above.
