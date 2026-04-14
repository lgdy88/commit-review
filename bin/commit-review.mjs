#!/usr/bin/env node
/**
 * commit-review - Meta-level commit governance compliance reviewer
 *
 * Reviews commit history against Meta_Skye's governance contract:
 * - Commit message format (conventional commits)
 * - taskClassification presence for complex work
 * - Evolution writeback completeness
 * - Finding ID references from reviewPacket
 * - deliverableChain closure
 *
 * Usage:
 *   node bin/commit-review.mjs [options]
 *   node bin/commit-review.mjs --since "7 days ago" --limit 20
 *   node bin/commit-review.mjs --check-chain
 */

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

// ── CLI Arguments ──────────────────────────────────────────

const args = process.argv.slice(2);
const opts = {
  since: "7 days ago",
  limit: 20,
  author: null,
  checkChain: false,
  json: false,
};

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--since" && args[i + 1]) opts.since = args[++i];
  else if (a === "--limit" && args[i + 1]) opts.limit = parseInt(args[++i], 10);
  else if (a === "--author" && args[i + 1]) opts.author = args[++i];
  else if (a === "--check-chain") opts.checkChain = true;
  else if (a === "--json") opts.json = true;
  else if (a === "--help" || a === "-h") {
    console.log(`Usage: node bin/commit-review.mjs [options]
Options:
  --since <date>   Review since date (default: 7 days ago)
  --limit <n>       Max commits to review (default: 20)
  --author <name>   Filter by author
  --check-chain     Validate deliverable chain closure
  --json            Output JSON format
  --help, -h        Show this help`);
    process.exit(0);
  }
}

// ── Git Log Parser ─────────────────────────────────────────

function getCommits() {
  let since;
  if (opts.since) {
    const m = opts.since.match(
      /^(\d+)\s+(days?|weeks?|months?|years?)\s+ago$/i,
    );
    if (m) {
      const val = parseInt(m[1], 10);
      const now = new Date();
      switch (m[2][0]) {
        case "d":
          now.setDate(now.getDate() - val);
          break;
        case "w":
          now.setDate(now.getDate() - val * 7);
          break;
        case "m":
          now.setMonth(now.getMonth() - val);
          break;
        case "y":
          now.setFullYear(now.getFullYear() - val);
          break;
      }
      since = now.toISOString().split("T")[0];
    } else {
      since = new Date(opts.since).toISOString().split("T")[0];
    }
  } else {
    since = null;
  }

  // Use record separator: "COMMIT\nhash\ndate\nauthor\nemail\nsubject\nBODY\n<multiline body>\n---"
  // This avoids body newlines from breaking field parsing
  let cmd = `git log --since="${since || "1970-01-01"}" --format="COMMIT%n%H%n%ai%n%an%n%ae%n%s%nBODY%n%b%n---" --no-merges`;
  if (opts.author) cmd += ` --author="${opts.author}"`;
  cmd += ` -n ${opts.limit}`;

  try {
    const out = execSync(cmd, {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
    if (!out.trim()) return [];
    // Each commit record spans from "COMMIT\n" to "\n---\n"
    const sep = "\n---\n";
    const records = out.trim().split(sep).filter(Boolean);
    return records.map((block) => {
      const lines = block.split("\n");
      // lines[0]="COMMIT", lines[1]=hash, lines[2]=date, lines[3]=author
      // lines[4]=email, lines[5]=subject, lines[6]="BODY", lines[7..]=body
      const hash = lines[1]?.trim() || "";
      const date = lines[2]?.trim() || "";
      const author = lines[3]?.trim() || "";
      const email = lines[4]?.trim() || "";
      const subject = lines[5]?.trim() || "";
      const body = lines.slice(7).join("\n").trim();
      return {
        hash,
        date,
        author,
        email,
        subject,
        body,
        fullMessage: `${subject}\n${body}`.trim(),
      };
    });
  } catch {
    return [];
  }
}

// ── Pattern Definitions ─────────────────────────────────────

const CONVENTIONAL_TYPES = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "test",
  "chore",
  "perf",
  "ci",
  "build",
];
const TYPE_SCOPE_RE = /^(\w+)(?:\(([^)]+)\))?!?:\s+/;

const PATTERNS = {
  // Finding ID references: fixes #123, close #456, resolves #789
  findingId: /(?:fix(?:es)?|close[sd]?|resolve[sd]?)\s+#(\d+)/gi,
  // taskClassification: references to governance classification
  taskClassification: /taskClassification|taskClass|governanceFlow/gi,
  // Evolution writeback: writeback, evolve, capability gap, scar
  evolutionWriteback:
    /writeback|evolution|scar|capability.?gap|agent.?upgrade/gi,
  // Commit chain markers
  deliverableChain: /deliverable|primaryDeliverable|handoff|closeFindings/gi,
  // Conventional commit prefix
  conventionalPrefix: TYPE_SCOPE_RE,
};

// ── Review Rules ───────────────────────────────────────────

function reviewMessage(commit) {
  const findings = [];
  const { hash, subject, fullMessage } = commit;

  // Rule 1: Subject line length
  if (subject.length > 72) {
    findings.push({
      commit: hash,
      severity: "MEDIUM",
      type: "format",
      field: "subject",
      message: `Subject line exceeds 72 characters (${subject.length})`,
      suggestion: "Keep subject under 72 characters. Move details to body.",
    });
  }

  // Rule 2: Type prefix (conventional commits)
  const typeMatch = subject.match(TYPE_SCOPE_RE);
  if (!typeMatch) {
    findings.push({
      commit: hash,
      severity: "LOW",
      type: "format",
      field: "subject",
      message:
        "Missing conventional commit type prefix (e.g., feat:, fix:, docs:)",
      suggestion: "Start subject with type: prefix, e.g., 'feat: add login'",
    });
  } else {
    const [, type] = typeMatch;
    if (!CONVENTIONAL_TYPES.includes(type.toLowerCase())) {
      findings.push({
        commit: hash,
        severity: "LOW",
        type: "format",
        field: "subject",
        message: `Unusual commit type '${type}' — not in standard list`,
        suggestion: `Use one of: ${CONVENTIONAL_TYPES.join(", ")}`,
      });
    }
  }

  // Rule 3: taskClassification for complex work
  const hasComplexMarkers =
    /complex|multi[-\s]file|cross[-\s]module|refactor|architecture/gi.test(
      fullMessage,
    );
  if (hasComplexMarkers && !PATTERNS.taskClassification.test(fullMessage)) {
    findings.push({
      commit: hash,
      severity: "HIGH",
      type: "governance",
      field: "message",
      message: "Complex work commit missing taskClassification reference",
      suggestion: "Reference the taskClassification: <id> in commit body",
    });
  }

  // Rule 4: Evolution writeback
  const hasEvolutionMarkers = PATTERNS.evolutionWriteback.test(fullMessage);
  const hasEvolutionContext = /agent|skill|boundary|meta|governance/gi.test(
    fullMessage,
  );
  if (hasEvolutionContext && !hasEvolutionMarkers) {
    findings.push({
      commit: hash,
      severity: "MEDIUM",
      type: "evolution",
      field: "message",
      message: "Meta-level change without evolution writeback documentation",
      suggestion:
        "Document what was written back: skill update, boundary change, scar, etc.",
    });
  }

  // Rule 5: Finding ID references
  const findingIds = [...fullMessage.matchAll(PATTERNS.findingId)].map(
    (m) => m[1],
  );
  const hasBugFixContext = /fix|bug|issue|error|problem/gi.test(fullMessage);
  if (hasBugFixContext && findingIds.length === 0) {
    findings.push({
      commit: hash,
      severity: "MEDIUM",
      type: "governance",
      field: "message",
      message: "Bug fix commit without finding ID reference",
      suggestion: "Reference the reviewPacket finding: fixes #<id>",
    });
  }

  // Rule 6: Body presence for non-trivial commits
  const isNonTrivial =
    typeMatch &&
    ["feat", "fix", "refactor", "perf"].includes(typeMatch[1].toLowerCase());
  if (isNonTrivial && subject === fullMessage.trim()) {
    findings.push({
      commit: hash,
      severity: "LOW",
      type: "format",
      field: "body",
      message: "Significant commit type with no body/details",
      suggestion: "Add a body explaining why, what, and how in 1-3 lines",
    });
  }

  return findings;
}

// ── Chain Analysis ──────────────────────────────────────────

function analyzeChain(commits) {
  const chainFindings = [];
  let lastDeliverableCommit = null;
  const openDeliverables = [];

  for (let i = 0; i < commits.length; i++) {
    const c = commits[i];
    const msg = c.fullMessage;

    // Detect deliverable boundaries
    if (
      /feat:|feat\(|feature/gi.test(msg) &&
      /deliverable|primaryDeliverable/gi.test(msg)
    ) {
      if (lastDeliverableCommit) {
        chainFindings.push({
          commit: lastDeliverableCommit.hash,
          severity: "HIGH",
          type: "chain",
          message:
            "Previous deliverable not explicitly closed before new one started",
          suggestion:
            "Ensure previous feature deliverable chain has explicit closure",
        });
      }
      lastDeliverableCommit = c;
    }

    // Detect handoff markers
    if (
      /handoff|merge|integrate|complete/gi.test(msg) &&
      /to:|->/gi.test(msg)
    ) {
      // Potential merge point
    }
  }

  return {
    totalCommits: commits.length,
    deliverableChainClosed: chainFindings.length === 0,
    findings: chainFindings,
    openDeliverables: openDeliverables.filter(Boolean),
  };
}

// ── Main Review ────────────────────────────────────────────

function run() {
  console.error("🔍 Meta_Skye Commit Review");
  console.error(
    `   Since: ${opts.since} | Limit: ${opts.limit} | Chain: ${opts.checkChain ? "ON" : "off"}`,
  );
  console.error("");

  const commits = getCommits();

  if (commits.length === 0) {
    const result = {
      reviewResult: {
        totalCommits: 0,
        compliant: 0,
        warnings: 0,
        violations: 0,
      },
      findings: [],
      chainStatus: { deliverableChainClosed: true, openDeliverables: [] },
    };
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log("No commits found in the specified range.");
    }
    return;
  }

  const allFindings = [];
  let compliant = 0;

  for (const commit of commits) {
    const findings = reviewMessage(commit);
    if (findings.length === 0) {
      compliant++;
    }
    allFindings.push(...findings);
  }

  const bySeverity = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const f of allFindings) {
    bySeverity[f.severity]++;
  }

  const chainStatus = opts.checkChain
    ? analyzeChain(commits)
    : { deliverableChainClosed: true, openDeliverables: [] };

  const result = {
    reviewResult: {
      totalCommits: commits.length,
      compliant,
      warnings: bySeverity.MEDIUM + bySeverity.LOW,
      violations: bySeverity.CRITICAL + bySeverity.HIGH,
    },
    bySeverity,
    findings: allFindings,
    chainStatus,
  };

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  // Human-readable output
  console.log(`\n📊 Commits reviewed: ${commits.length}`);
  console.log(`   ✅ Compliant: ${compliant}`);
  console.log(`   ⚠️  Warnings: ${bySeverity.MEDIUM + bySeverity.LOW}`);
  console.log(`   ❌ Violations: ${bySeverity.CRITICAL + bySeverity.HIGH}`);
  console.log("");

  if (allFindings.length === 0) {
    console.log("✅ All commits pass governance review.");
    return;
  }

  // Show critical/high first
  const sorted = [...allFindings].sort((a, b) => {
    const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    return order[a.severity] - order[b.severity];
  });

  for (const f of sorted) {
    const icon =
      f.severity === "CRITICAL" || f.severity === "HIGH" ? "❌" : "⚠️";
    console.log(
      `${icon} [${f.severity}] ${f.commit.slice(0, 7)} — ${f.message}`,
    );
    console.log(`   💡 ${f.suggestion}\n`);
  }

  if (opts.checkChain && !chainStatus.deliverableChainClosed) {
    console.log("🔗 Chain analysis: ⚠️  deliverableChain has open items");
  }
}

run();
