---
name: commit-review
version: 1.0.0
author: lgdy88
user-invocable: true
trigger: "commit审查|commit review|审查commit|commit message审查|提交审查|git commit审查|检查提交|提交质量"
description: |
  Meta-level commit review skill for Meta_Skye governance.

  Reviews commit history against the governance contract:
  - Commit message format (conventional commits)
  - taskClassification presence for complex work
  - Evolution writeback completeness
  - Finding ID references from reviewPacket
  - deliverableChain closure

  This is NOT a code diff review — it is a governance compliance review.
  Use meta-prism for code quality review instead.
tools:
  - shell
  - filesystem
lineage:
  origin: created
  generation: 0
---

# Commit Review Skill

## Overview

Reviews commits against Meta_Skye's governance contract. Ensures commit messages follow the evolution writeback protocol, taskClassification is referenced for complex work, and the deliverableChain remains closed.

## Usage

```
/commit-review [options]
```

### Options

| Option | Default | Description |
|--------|---------|-------------|
| `--since <date>` | 7 days ago | Review commits since date |
| `--limit <n>` | 20 | Maximum commits to review |
| `--author <name>` | all | Filter by author |
| `--check-chain` | off | Validate deliverable chain closure |
| `--json` | text | Output JSON format |

### Examples

```bash
# Review last 7 days
/commit-review

# Review last 30 days with chain check
/commit-review --since "30 days ago" --check-chain

# Review specific author
/commit-review --author meta-warden --limit 50

# JSON output for automation
/commit-review --json --limit 100
```

## Review Rules

### 1. Format Rules (LOW severity)

- **Subject line length** — must be ≤72 characters
- **Type prefix** — must start with `type:` (feat, fix, docs, refactor, etc.)
- **Body presence** — feat/fix/refactor/perf commits should have body details

### 2. Governance Rules (HIGH severity)

- **taskClassification** — commits about complex/multi-file/cross-module work must reference the taskClassification ID
- **Finding ID** — bug fixes must reference the reviewPacket finding ID (`fix #<id>`)

### 3. Evolution Rules (MEDIUM severity)

- **Evolution writeback** — meta-level changes (agent, skill, boundary) must document what was written back
- **Capability gaps** — must be noted when discovered

### 4. Chain Rules (HIGH severity, with `--check-chain`)

- **deliverableChain closure** — each deliverable must be explicitly closed before the next starts
- **Handoff markers** — merge/integration points must be documented

## Output Format

### Text (default)
```
🔍 Meta_Skye Commit Review
   Since: 7 days ago | Limit: 20 | Chain: off

📊 Commits reviewed: 20
   ✅ Compliant: 15
   ⚠️  Warnings: 3
   ❌ Violations: 2

❌ [HIGH] a1b2c3d — Complex work commit missing taskClassification reference
   💡 Reference the taskClassification: <id> in commit body

⚠️ [MEDIUM] e4f5g6h — Bug fix commit without finding ID reference
   💡 Reference the reviewPacket finding: fixes #<id>
```

### JSON
```json
{
  "reviewResult": {
    "totalCommits": 20,
    "compliant": 15,
    "warnings": 3,
    "violations": 2
  },
  "bySeverity": { "CRITICAL": 0, "HIGH": 1, "MEDIUM": 1, "LOW": 1 },
  "findings": [
    {
      "commit": "a1b2c3d...",
      "severity": "HIGH",
      "type": "governance",
      "field": "message",
      "message": "Complex work commit missing taskClassification reference",
      "suggestion": "Reference the taskClassification: <id> in commit body"
    }
  ],
  "chainStatus": { "deliverableChainClosed": true, "openDeliverables": [] }
}
```

## Integration

| Component | Integration |
|----------|-----------|
| `meta-prism` | For code quality review (separate from this) |
| `meta-librarian` | Writes back findings to memory/scars |
| `workflow-contract.json` | Governance protocol definitions |
| Evolution stage | Evolution stage calls this to verify commit compliance |

## Commit Message Template

For compliant commits:

```
<type>(<scope>)<!>: <subject>

<body explaining why, what, how>

taskClassification: <id>
finding: fix #<id> (if bug fix)
writeback: <what was persisted> (if meta-level change)
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `perf`, `ci`, `build`
