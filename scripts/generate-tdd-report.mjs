#!/usr/bin/env node

/**
 * generate-tdd-report.mjs
 * Generates a TDD markdown file from a structured findings JSON file.
 *
 * Usage:
 *   node scripts/generate-tdd-report.mjs --findings ./findings.json [--output ./tdd.md]
 *
 * If no --output is provided, the result is written to stdout.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { findings: null, output: null };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--findings' && args[i + 1]) opts.findings = resolve(args[++i]);
    if (args[i] === '--output' && args[i + 1]) opts.output = resolve(args[++i]);
  }

  return opts;
}

function renderMustache(template, getValue) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = getValue(key);
    return value !== undefined && value !== null ? String(value) : `{{${key}}}`;
  });
}

/**
 * Recursively render a template with data.
 * Supports:
 *   {{var}}          — simple variable substitution (top-level or scoped to item)
 *   {{#each arr}}...{{/each}} — iterate over array, render block per item
 *   {{this}}         — reference the current item in an array of strings
 *   {{#if cond}}...{{/if}}   — conditional rendering
 * Nested #each blocks are supported via recursion.
 */
function renderTemplate(template, data) {
  const eachRegex = /\{\{#each (\w+)\}\}([\s\S]*?)\{\{\/each\}\}/;
  const ifRegex = /\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/;

  function resolve(key, scope) {
    if (key === 'this') return scope;
    if (scope !== null && scope !== undefined && typeof scope === 'object' && key in scope) return scope[key];
    if (data !== null && data !== undefined && typeof data === 'object' && key in data) return data[key];
    return undefined;
  }

  function renderBlock(block, scope) {
    let result = block;

    // Process #if blocks first (they don't change scope)
    let ifMatch;
    while ((ifMatch = ifRegex.exec(result)) !== null) {
      const [full, key, inner] = ifMatch;
      const val = resolve(key, scope);
      if (val) {
        result = result.slice(0, ifMatch.index) + renderBlock(inner, scope) + result.slice(ifMatch.index + full.length);
      } else {
        result = result.slice(0, ifMatch.index) + result.slice(ifMatch.index + full.length);
      }
    }

    // Process #each blocks (recursive)
    let eachMatch;
    while ((eachMatch = eachRegex.exec(result)) !== null) {
      const [full, key, inner] = eachMatch;
      const items = resolve(key, scope);
      if (items && Array.isArray(items) && items.length > 0) {
        const rendered = items.map((item) => {
          const itemScope = (typeof item === 'object' && item !== null) ? { ...scope, ...item } : item;
          return renderBlock(inner, itemScope);
        }).filter(Boolean).join('\n');
        result = result.slice(0, eachMatch.index) + rendered + result.slice(eachMatch.index + full.length);
      } else {
        result = result.slice(0, eachMatch.index) + result.slice(eachMatch.index + full.length);
      }
    }

    // Process simple variable substitutions
    result = renderMustache(result, (key) => resolve(key, scope));

    return result;
  }

  return renderBlock(template, null);
}

function generateMermaidERD(models) {
  if (!models || models.length === 0) return '';

  const lines = [];

  for (const model of models) {
    lines.push(`  ${model.name} {`);
    for (const field of model.fields || []) {
      const type = field.type || 'string';
      lines.push(`    ${field.type.toLowerCase()} ${field.name} ${field.constraints || ''}`);
    }
    lines.push('  }');
    lines.push('');

    for (const rel of model.relationships || []) {
      const relSymbol = rel.type === 'one-to-many' ? '|o--o{' :
                        rel.type === 'many-to-one' ? '}o--||' :
                        rel.type === 'one-to-one'  ? '|o--||' :
                        rel.type === 'many-to-many' ? '}o--o{' : '--';
      lines.push(`  ${model.name} ${relSymbol} ${rel.target}: "${rel.field}"`);
    }
  }

  return lines.join('\n');
}

function generateMermaidSequence(useCases) {
  if (!useCases || useCases.length === 0) return '';

  const lines = [];

  for (const uc of useCases) {
    lines.push(`  actor User as "${uc.actor || 'User'}"`);
    lines.push(`  participant API as "API"`);
    lines.push(`  participant Service as "${uc.service || 'Service'}"`);

    if (uc.flow) {
      for (let i = 0; i < uc.flow.length; i++) {
        const step = uc.flow[i];
        if (typeof step === 'string') {
          lines.push(`  User->>API: ${step}`);
        }
      }
    }
  }

  return lines.join('\n');
}

function generateMermaidFlow(useCases) {
  if (!useCases || useCases.length === 0) return '';

  const lines = [];
  let nodeId = 0;

  for (const uc of useCases) {
    lines.push(`  Start${nodeId}["${uc.name || 'Start'}"] --> Step${++nodeId}`);
    if (uc.flow) {
      for (const step of uc.flow) {
        if (typeof step === 'string') {
          lines.push(`  Step${nodeId}["${step}"] --> Step${++nodeId}`);
        }
      }
    }
    lines.push(`  Step${nodeId}["End"]`);
  }

  return lines.join('\n');
}

function buildTDDData(findings) {
  const complexityLabel = findings.complexityRating === 'complex' ? 'Complex' :
                          findings.complexityRating === 'moderate' ? 'Moderate' : 'Simple';

  const erDiagram = generateMermaidERD([
    ...(findings.modelsToCreate || []),
    ...(findings.modelsToModify || []),
  ]);

  const sequenceDiagram = generateMermaidSequence(findings.useCases || []);
  const flowDiagram = generateMermaidFlow(findings.useCases || []);

  return {
    featureName: findings.featureName || 'Unnamed Feature',
    date: new Date().toISOString().split('T')[0],
    complexityRating: complexityLabel,
    executiveSummary: findings.executiveSummary || '',
    framework: findings.framework || 'unknown',
    orm: findings.orm || 'none',
    language: findings.language || 'ts',
    architecturalPattern: findings.architecturalPattern || 'unknown',
    stakeholders: findings.stakeholders || 'Not specified',
    affectedAreas: findings.affectedAreas || [],
    affectedFiles: findings.affectedFiles || [],
    modelsToCreate: findings.modelsToCreate || [],
    modelsToModify: findings.modelsToModify || [],
    migrationPlan: findings.migrationPlan || 'No migration plan specified',
    endpoints: findings.endpoints || [],
    useCases: findings.useCases || [],
    errorCodes: findings.errorCodes || [],
    securityItems: findings.securityItems || [],
    dataClassification: findings.dataClassification || 'Not classified',
    auditEvents: findings.auditEvents || [],
    unitTests: findings.unitTests || [],
    integrationTests: findings.integrationTests || [],
    e2eTests: findings.e2eTests || [],
    performanceItems: findings.performanceItems || [],
    queryOptimization: findings.queryOptimization || 'Not specified',
    cachingStrategy: findings.cachingStrategy || 'Not specified',
    deploymentSteps: findings.deploymentSteps || [],
    featureFlags: findings.featureFlags || [],
    rollbackPlan: findings.rollbackPlan || 'No rollback plan specified',
    sequenceDiagramName: findings.sequenceDiagramName || 'Main Flow',
    flowDiagramName: findings.flowDiagramName || 'Decision Flow',
    erDiagram,
    sequenceDiagram,
    flowDiagram,
  };
}

async function main() {
  const opts = parseArgs();

  if (!opts.findings) {
    console.error('Usage: node generate-tdd-report.mjs --findings ./findings.json [--output ./TDD-feature.md]');
    process.exit(1);
  }

  if (!existsSync(opts.findings)) {
    console.error(`Findings file not found: ${opts.findings}`);
    process.exit(1);
  }

  const findings = JSON.parse(readFileSync(opts.findings, 'utf-8'));
  const templatePath = new URL('../templates/tdd-report-template.md', import.meta.url);

  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    process.exit(1);
  }

  const template = readFileSync(templatePath, 'utf-8');
  const data = buildTDDData(findings);
  const report = renderTemplate(template, data);

  if (opts.output) {
    writeFileSync(opts.output, report, 'utf-8');
    console.log(`TDD report generated: ${opts.output}`);
  } else {
    console.log(report);
  }
}

main().catch((err) => {
  console.error('Error generating TDD report:', err);
  process.exit(1);
});
