---
name: commit-review
version: 1.0.0
author: lgdy88
user-invocable: true
trigger: "commit审查|commit审查|审查commit|commit message审查|提交审查|git commit审查"
description: |
  Meta-level commit review skill for Meta_Skye governance.

  Reviews commit history and individual commits against the governance contract:
  - Does the commit message follow the evolution writeback protocol?
  - Is taskClassification present for complex commits?
  - Does the commit chain maintain deliverableChain closure?
  - Are findings from previous reviews properly addressed?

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

## Purpose

Review commits against Meta_Skye's governance contract. Focus on:
- Commit message quality and protocol compliance
- Evolution writeback completeness
- taskClassification presence for complex work
- deliverableChain closure across commits

## Usage

```
/commit-review [options]
```

### Options

- `--since <date>` — Review commits since date (default: 7 days ago)
- `--limit <n>` — Maximum number of commits to review (default: 20)
- `--author <name>` — Filter by author
- `--check-chain` — Validate the commit chain for deliverable closure

## Review Criteria

### 1. Message Format
- Does it follow conventional commits?
- Is the type prefix present (feat/fix/docs/style/refactor/test/chore)?
- Is the scope included when relevant?
- Is the subject line under 72 characters?

### 2. Governance Compliance
- For complex_dev commits: is taskClassification referenced?
- For bug fixes: is the finding ID from a reviewPacket referenced?
- For agent updates: is the evolution writeback documented?

### 3. Evolution Writeback
- Does the commit message indicate what was written back?
- Are capability gaps properly documented?
- Are scars recorded when applicable?

### 4. Chain Integrity
- Does the commit chain maintain single deliverable discipline?
- Are parallel work branches properly merged?
- Is the deliverableChain closed at feature boundaries?

## Output Format

```json
{
  "reviewResult": {
    "totalCommits": <number>,
    "compliant": <number>,
    "warnings": <number>,
    "violations": <number>
  },
  "findings": [
    {
      "commit": "<sha>",
      "severity": "CRITICAL|HIGH|MEDIUM|LOW",
      "type": "format|governance|chain|evolution",
      "message": "<description>",
      "suggestion": "<fix recommendation>"
    }
  ],
  "chainStatus": {
    "deliverableChainClosed": true|false,
    "openDeliverables": ["<list>"]
  }
}
```

## Examples

### Review last 7 days of commits
```
/commit-review
```

### Review specific author's commits
```
/commit-review --author meta-warden --limit 50
```

### Validate chain closure
```
/commit-review --check-chain --since 2026-04-01
```

## Integration

This skill integrates with:
- `meta-prism` — for code quality review (separate from this)
- `meta-librarian` — for writing back findings to memory
- `workflow-contract.json` — for governance protocol definitions
