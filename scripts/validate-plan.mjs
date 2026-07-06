#!/usr/bin/env node

/**
 * validate-plan.mjs
 * Validates a TDD markdown file for completeness against the required sections.
 *
 * Usage:
 *   node scripts/validate-plan.mjs --tdd ./TDD-feature.md
 */

import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const REQUIRED_SECTIONS = [
  'User Stories',
  'Executive Summary',
  'Affected Areas',
  'Schema Changes',
  'API Contract',
  'Business Logic',
  'Error Handling',
  'Security Considerations',
  'Test Cases',
  'Performance Considerations',
  'Migration Plan',
];

// Diagrams are conditionally required — only for Moderate/Complex features,
// per SKILL.md Phase 5 (diagrams are not manufactured for Simple features).
const CONDITIONAL_SECTIONS = ['Diagrams'];

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { tdd: null };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--tdd' && args[i + 1]) opts.tdd = resolve(args[++i]);
  }

  return opts;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractComplexityRating(content) {
  const match = content.match(/\*\*Complexity Rating:\*\*\s*(\w+)/i);
  return match ? match[1].toLowerCase() : null;
}

function validateTDD(content) {
  const issues = [];
  const warnings = [];
  const found = new Set();
  const missing = [];

  const complexityRating = extractComplexityRating(content);
  const diagramsExpected = complexityRating === 'moderate' || complexityRating === 'complex';

  const sectionsToCheck = [
    ...REQUIRED_SECTIONS,
    ...(diagramsExpected ? CONDITIONAL_SECTIONS : []),
  ];

  // Check required sections (supports numbered headers like "## 1. Executive Summary")
  for (const section of sectionsToCheck) {
    const regex = new RegExp(`^##\\s+(\\d+\\.\\s*)?${escapeRegex(section)}\\s*[:—]?\\s*$`, 'm');

    if (regex.test(content)) {
      found.add(section);
    } else {
      missing.push(section);
    }
  }

  // If diagrams are NOT expected (Simple feature), a present Diagrams section
  // is not an issue, but flag it if it's manufactured without cause.
  if (!diagramsExpected) {
    const diagramsRegex = new RegExp(`^##\\s+(\\d+\\.\\s*)?Diagrams\\s*[:—]?\\s*$`, 'm');
    if (diagramsRegex.test(content)) {
      warnings.push('Diagrams section present on a Simple-rated feature — confirm this was not manufactured unnecessarily');
    }
  }

  if (missing.length > 0) {
    issues.push(`Missing required sections: ${missing.join(', ')}`);
  }

  // Check for placeholder content
  const placeholders = [
    { pattern: /\{\{[\w]+\}\}/g, label: 'unrendered template variables' },
    { pattern: /TODO/i, label: 'TODO markers' },
    { pattern: /FIXME/i, label: 'FIXME markers' },
    { pattern: /\[insert/i, label: 'insert placeholders' },
    { pattern: /lorem ipsum/i, label: 'Lorem Ipsum text' },
  ];

  for (const { pattern, label } of placeholders) {
    const matches = content.match(pattern);
    if (matches) {
      warnings.push(`Found ${matches.length} ${label}`);
    }
  }

  // Check for mermaid diagrams — only expected for Moderate/Complex features
  const diagramCount = (content.match(/```mermaid/g) || []).length;
  if (diagramsExpected && diagramCount === 0) {
    warnings.push('No mermaid diagrams found (expected for Moderate/Complex features)');
  }

  // Check for code blocks
  const codeBlockCount = (content.match(/```/g) || []).length / 2;
  if (codeBlockCount < 3) {
    warnings.push('Few code blocks found (expected API contracts, error handling, service code)');
  }

  return {
    issues,
    warnings,
    foundSections: Array.from(found),
    missingSections: missing,
    totalExpected: sectionsToCheck.length,
    complexityRating,
    diagramsExpected,
  };
}

function main() {
  const opts = parseArgs();

  if (!opts.tdd) {
    console.error('Usage: node validate-plan.mjs --tdd ./TDD-feature.md');
    process.exit(1);
  }

  if (!existsSync(opts.tdd)) {
    console.error(`TDD file not found: ${opts.tdd}`);
    process.exit(1);
  }

  const content = readFileSync(opts.tdd, 'utf-8');
  const { issues, warnings, foundSections, missingSections, totalExpected, complexityRating } = validateTDD(content);

  const status = issues.length === 0 ? 'PASS' : 'FAIL';

  console.log(`TDD Validation: ${status}`);
  console.log(`File: ${opts.tdd}`);
  if (complexityRating) {
    console.log(`Complexity Rating: ${complexityRating}`);
  }
  console.log(`Found ${foundSections.length}/${totalExpected} required sections`);

  if (foundSections.length > 0) {
    console.log('\nPresent sections:');
    for (const section of foundSections) {
      console.log(`  [+] ${section}`);
    }
  }

  if (missingSections.length > 0) {
    console.log('\nMissing sections:');
    for (const section of missingSections) {
      console.log(`  [-] ${section}`);
    }
  }

  if (issues.length > 0) {
    console.log('\nIssues:');
    for (const issue of issues) {
      console.log(`  [ERROR] ${issue}`);
    }
  }

  if (warnings.length > 0) {
    console.log('\nWarnings:');
    for (const warning of warnings) {
      console.log(`  [WARN] ${warning}`);
    }
  }

  if (issues.length > 0) {
    process.exit(1);
  }
}

main();
