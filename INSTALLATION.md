# Installation

## Prerequisites

- [Node.js](https://nodejs.org/) >= 16.0.0
- npm (ships with Node.js)
- (Optional) [opencode](https://opencode.ai) for native skill integration

---

## For opencode

### Step 1: Install the npm package

```bash
npm install -g new-feature-kit
```

This installs the skill to your global node_modules:
- **macOS / Linux**: `/usr/local/lib/node_modules/new-feature-kit/` or `/opt/homebrew/lib/node_modules/new-feature-kit/`
- **Windows**: `%APPDATA%\npm\node_modules\new-feature-kit\`

### Step 2: Link the skill to opencode

opencode loads skills from `~/.agents/skills/`. You need to create a symlink (or copy) the skill there.

#### Option A: Symlink (recommended)

**macOS / Linux:**
```bash
ln -sf $(npm root -g)/new-feature-kit ~/.agents/skills/new-feature-kit
```

**Windows (PowerShell as Administrator):**
```powershell
New-Item -ItemType SymbolicLink -Path "$env:USERPROFILE\.agents\skills\new-feature-kit" -Target "$(npm root -g)\new-feature-kit"
```

#### Option B: If you get Permission Denied

If `~/.agents/skills/` is owned by `root` (common on macOS), you'll see:
```
ln: /Users/you/.agents/skills/new-feature-kit: Permission denied
```

Fix for **macOS / Linux** — change ownership of the skills directory (one-time fix):
```bash
sudo chown -R $(whoami):staff ~/.agents/skills
```

Then retry the symlink:
```bash
ln -sf $(npm root -g)/new-feature-kit ~/.agents/skills/new-feature-kit
```

Alternatively, you can create the symlink with admin privileges:
```bash
# macOS
osascript -e 'do shell script "ln -sf $(npm root -g)/new-feature-kit ~/.agents/skills/new-feature-kit" with administrator privileges'

# Linux
sudo ln -sf $(npm root -g)/new-feature-kit ~/.agents/skills/new-feature-kit
```

**Windows** — run PowerShell as Administrator:
```powershell
New-Item -ItemType SymbolicLink -Path "$env:USERPROFILE\.agents\skills\new-feature-kit" -Target "$(npm root -g)\new-feature-kit" -Force
```

#### Option C: Copy (works everywhere)

If symlinks don't work on your system, copy instead:
```bash
cp -r $(npm root -g)/new-feature-kit ~/.agents/skills/new-feature-kit
```

### Step 3: Verify

```bash
ls ~/.agents/skills/new-feature-kit/
# Should see: SKILL.md  README.md  INSTALLATION.md  package.json  references/  scripts/  templates/
```

Then invoke with `/new-feature` in any opencode project.

---

## For Claude Code

### Option A: Reference via CLAUDE.md

1. Locate the SKILL.md file:
   ```bash
   npm root -g  # shows global node_modules path
   # SKILL.md is at: $(npm root -g)/new-feature-kit/SKILL.md
   ```

2. Add this to your project's `CLAUDE.md`:
   ```markdown
   ## new-feature-kit Workflow

   When I ask you to plan a new feature, follow the new-feature-kit methodology:
   1. Investigate the codebase (structure, models, routes, services, error handling)
   2. Ask me structured questions about the feature
   3. Act as Senior QA to identify edge cases
   4. Act as Dev Team to assess technical feasibility
   5. Generate a TDD document with API contracts, schema changes, test cases, and diagrams
   ```

### Option B: Direct reference

Include the full SKILL.md in your Claude Code project instructions, or symlink it:
```bash
ln -sf $(npm root -g)/new-feature-kit/SKILL.md ./CLAUDE.md
```

---

## For GitHub Copilot

Add the following to `.github/copilot-instructions.md` in your repository:

```markdown
## Feature Planning Instructions

When asked to plan a new feature:
- Read the entire codebase first (models, routes, services, error handling, tests)
- Ask clarifying questions about the feature scope and requirements
- Identify edge cases and security concerns
- Generate a markdown TDD document with API contracts, schema changes, and test cases
- Use Mermaid for diagrams
```

---

## Verify Installation

```bash
# Check the skill is available
ls ~/.agents/skills/new-feature-kit/
# Expected: SKILL.md  references/  scripts/  templates/  ...

# Run the TDD validator
node scripts/validate-plan.mjs --help
```

---

## Troubleshooting

| Problem | Cause | Solution |
|---------|-------|----------|
| `Permission denied` when linking | `~/.agents/skills/` is root-owned | `sudo chown -R $(whoami) ~/.agents/skills` or `osascript` admin prompt |
| `command not found: opencode` | opencode not installed | Install opencode first from https://opencode.ai |
| `SKILL.md not found` | npm global path not in PATH | Run `npm root -g` to find the path |
| Windows symlink requires admin | Standard Windows behavior | Run PowerShell as Administrator |
