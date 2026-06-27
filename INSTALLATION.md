# Installation

## For opencode

### Via npm (recommended)
```bash
npm install -g new-feature-kit
opencode install new-feature-kit
```

### Manual
```bash
git clone https://github.com/mohamed-mamdouh41199/new-feature-kit.git ~/.agents/skills/new-feature-kit
```

Then invoke with `/new-feature` in any project.

## For Claude Code

1. Copy the contents of `SKILL.md` into your project's `CLAUDE.md` file (or create one)
2. Reference the skill by describing the workflow in your instructions

Example `CLAUDE.md` entry:
```markdown
## new-feature-kit Workflow

When I ask you to plan a new feature, follow the new-feature-kit methodology:
1. Investigate the codebase (structure, models, routes, services, error handling)
2. Ask me structured questions about the feature
3. Act as Senior QA to identify edge cases
4. Act as Dev Team to assess technical feasibility
5. Generate a TDD document with API contracts, schema changes, test cases, and diagrams
```

## For GitHub Copilot

Add the following to `.github/copilot-instructions.md`:

```markdown
## Feature Planning Instructions

When asked to plan a new feature:
- Read the entire codebase first (models, routes, services, error handling, tests)
- Ask clarifying questions about the feature scope and requirements
- Identify edge cases and security concerns
- Generate a markdown TDD document with API contracts, schema changes, and test cases
- Use Mermaid for diagrams
```

## Verify Installation

```bash
# Check the skill is available
ls ~/.agents/skills/new-feature-kit/

# Run the TDD validator
node scripts/validate-plan.mjs --help
```
