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

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname, join } from 'path';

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

  function resolve(key, scope) {
    if (key === 'this') return scope;
    if (scope !== null && scope !== undefined && typeof scope === 'object' && key in scope) return scope[key];
    if (data !== null && data !== undefined && typeof data === 'object' && key in data) return data[key];
    return undefined;
  }

  function renderBlock(block, scope) {
    let result = block;

    // Process #if blocks first — depth-counting parser handles nesting correctly.
    const ifStartRegex = /\{\{#if (\w+)\}\}/;
    let ifMatch;
    while ((ifMatch = ifStartRegex.exec(result)) !== null) {
      const key = ifMatch[1];
      const innerStart = ifMatch.index + ifMatch[0].length;

      // Walk forward counting depth to find the matching {{/if}},
      // also tracking {{else}} boundaries.
      let depth = 1;
      let searchPos = innerStart;
      let ifEnd = -1;
      let elsePos = -1;

      while (depth > 0 && searchPos < result.length) {
        const nextOpen = result.indexOf('{{#if ', searchPos);
        const nextClose = result.indexOf('{{/if}}', searchPos);
        const nextElse = result.indexOf('{{else}}', searchPos);

        if (nextClose === -1) break; // unbalanced — stop

        if (nextOpen !== -1 && nextOpen < nextClose && nextOpen < (nextElse === -1 ? Infinity : nextElse)) {
          depth++;
          searchPos = nextOpen + 6; // skip past '{{#if '
        } else if (nextElse !== -1 && nextElse < nextClose && depth === 1) {
          // {{else}} is only meaningful at depth 1 (the outermost #if level)
          elsePos = nextElse;
          searchPos = nextElse + 8; // skip past '{{else}}'
        } else {
          depth--;
          searchPos = nextClose + 7; // skip past '{{/if}}'
          if (depth === 0) ifEnd = nextClose;
        }
      }

      if (ifEnd === -1) break; // no matching close tag

      const closeTagLen = 7; // '{{/if}}'.length
      const fullContent = result.slice(innerStart, ifEnd);
      const trueContent = elsePos === -1 ? fullContent : fullContent.slice(0, elsePos - innerStart);
      const falseContent = elsePos === -1 ? '' : fullContent.slice(elsePos - innerStart + '{{else}}'.length);

      const val = resolve(key, scope);
      const isTruthy = val && (!Array.isArray(val) || val.length > 0);
      if (isTruthy) {
        // Strip the #if/#else/#endif tags only — leave inner tags (#each, nested #if)
        // for processing at the correct scope level in this same renderBlock call.
        result = result.slice(0, ifMatch.index) + trueContent + result.slice(ifEnd + closeTagLen);
      } else {
        result = result.slice(0, ifMatch.index) + falseContent + result.slice(ifEnd + closeTagLen);
      }
    }

    // Process #each blocks — manual depth-counting parser handles nesting correctly.
    // First, find the next {{#each ...}} using regex, then match its {{/each}} by
    // scanning forward and counting nested {{#each}}/{{/each}} pairs.
    const eachStartRegex = /\{\{#each (\w+)\}\}/;
    let eachMatch;
    while ((eachMatch = eachStartRegex.exec(result)) !== null) {
      const key = eachMatch[1];
      const innerStart = eachMatch.index + eachMatch[0].length;

      // Walk forward counting depth to find the matching {{/each}}
      let depth = 1;
      let searchPos = innerStart;
      let innerEnd = -1;

      while (depth > 0 && searchPos < result.length) {
        const nextOpen = result.indexOf('{{#each', searchPos);
        const nextClose = result.indexOf('{{/each}}', searchPos);

        if (nextClose === -1) break; // unbalanced — stop

        if (nextOpen !== -1 && nextOpen < nextClose) {
          depth++;
          searchPos = nextOpen + 7; // skip past '{{'
        } else {
          depth--;
          searchPos = nextClose + 9; // skip past '}}'
          if (depth === 0) innerEnd = nextClose;
        }
      }

      if (innerEnd === -1) break; // no matching close tag

      const innerContent = result.slice(innerStart, innerEnd);
      const closeTagLen = 9; // '{{/each}}'.length
      const items = resolve(key, scope);

      if (items && Array.isArray(items) && items.length > 0) {
        const rendered = items.map((item) => {
          const itemScope = (typeof item === 'object' && item !== null)
            ? { ...scope, ...item }
            : item;
          return renderBlock(innerContent, itemScope);
        }).filter(Boolean).join('\n');
        result = result.slice(0, eachMatch.index) + rendered + result.slice(innerEnd + closeTagLen);
      } else {
        result = result.slice(0, eachMatch.index) + result.slice(innerEnd + closeTagLen);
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

/**
 * Generates a Mermaid journey diagram — used as the closest equivalent to a
 * UML use-case diagram, since Mermaid has no native use-case diagram type.
 * Groups use case flow steps into sections with a satisfaction score (1-5)
 * and the actor(s) involved in each step.
 */
function generateMermaidJourney(useCases, featureName) {
  if (!useCases || useCases.length === 0) return '';

  const lines = [];
  lines.push(`  title ${featureName || 'Feature'} Use Cases`);

  for (const uc of useCases) {
    const sectionName = uc.name || 'Flow';
    lines.push(`  section ${sectionName}`);

    if (uc.flow) {
      for (const step of uc.flow) {
        if (typeof step === 'string') {
          const actors = uc.actor ? `${uc.actor}${uc.service ? `, ${uc.service}` : ''}` : (uc.service || 'System');
          lines.push(`    ${step}: 4: ${actors}`);
        }
      }
    }
  }

  return lines.join('\n');
}

function slugify(name) {
  return String(name || 'feature')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'feature';
}

function buildTDDData(findings) {
  const complexityLabel = findings.complexityRating === 'complex' ? 'Complex' :
                          findings.complexityRating === 'moderate' ? 'Moderate' : 'Simple';

  // Diagrams are only generated for Moderate/Complex features, per SKILL.md Phase 5.
  const showDiagrams = complexityLabel === 'Moderate' || complexityLabel === 'Complex';

  const erDiagram = showDiagrams ? generateMermaidERD([
    ...(findings.modelsToCreate || []),
    ...(findings.modelsToModify || []),
  ]) : '';

  const sequenceDiagram = showDiagrams ? generateMermaidSequence(findings.useCases || []) : '';
  const journeyDiagram = showDiagrams ? generateMermaidJourney(findings.useCases || [], findings.featureName) : '';
  const flowDiagram = showDiagrams ? generateMermaidFlow(findings.useCases || []) : '';

  // If user explicitly said no unit tests, clear all unit test data
  const hasUnitTests = findings.hasUnitTests !== false;

  function clearUnitTests(stories) {
    if (!hasUnitTests) {
      return (stories || []).map(s => ({ ...s, unitTests: [] }));
    }
    return stories || [];
  }

  return {
    featureName: findings.featureName || 'Unnamed Feature',
    featureSlug: slugify(findings.featureName),
    date: new Date().toISOString().split('T')[0],
    complexityRating: complexityLabel,
    userStories: clearUnitTests(findings.userStories),
    hasUnitTests,
    executiveSummary: findings.executiveSummary || '',
    framework: findings.framework || 'unknown',
    orm: findings.orm || 'none',
    language: findings.language || 'ts',
    architecturalPattern: findings.architecturalPattern || 'unknown',
    stakeholders: findings.stakeholders || 'Not specified',
    technicalVision: findings.technicalVision || '',
    technicalValidationOutcome: findings.technicalValidationOutcome || '',
    dependentServices: findings.dependentServices || [],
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
    journeyDiagramName: findings.journeyDiagramName || 'Primary Use Cases',
    flowDiagramName: findings.flowDiagramName || 'Decision Flow',
    showDiagrams,
    erDiagram,
    sequenceDiagram,
    journeyDiagram,
    flowDiagram,
  };
}

/**
 * Writes each generated diagram to its own standalone .mmd file under
 * <outputDir>/diagrams/, in addition to the embedded blocks in the TDD.md.
 * Returns the list of files written.
 */
function writeStandaloneDiagrams(data, outputPath) {
  if (!data.showDiagrams || !outputPath) return [];

  const diagramsDir = join(dirname(outputPath), 'diagrams');
  mkdirSync(diagramsDir, { recursive: true });

  const written = [];
  const diagrams = [
    { name: `${data.featureSlug}-erd.mmd`, header: 'erDiagram', body: data.erDiagram },
    { name: `${data.featureSlug}-sequence.mmd`, header: 'sequenceDiagram', body: data.sequenceDiagram },
    { name: `${data.featureSlug}-journey.mmd`, header: 'journey', body: data.journeyDiagram },
    { name: `${data.featureSlug}-flowchart.mmd`, header: 'flowchart TD', body: data.flowDiagram },
  ];

  for (const diagram of diagrams) {
    if (!diagram.body) continue;
    const filePath = join(diagramsDir, diagram.name);
    writeFileSync(filePath, `${diagram.header}\n${diagram.body}\n`, 'utf-8');
    written.push(filePath);
  }

  return written;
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

  const requiredFields = ['featureName', 'executiveSummary', 'framework', 'complexityRating'];
  const missing = requiredFields.filter(f => !findings[f]);
  if (missing.length > 0) {
    console.error(`Missing required fields in findings: ${missing.join(', ')}`);
    process.exit(1);
  }

  const validComplexity = ['simple', 'moderate', 'complex'];
  if (!validComplexity.includes(findings.complexityRating)) {
    console.error(`Invalid complexityRating: '${findings.complexityRating}'. Must be one of: ${validComplexity.join(', ')}`);
    process.exit(1);
  }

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

    const diagramFiles = writeStandaloneDiagrams(data, opts.output);
    if (diagramFiles.length > 0) {
      console.log(`Standalone diagrams written to: ${dirname(diagramFiles[0])}`);
      for (const file of diagramFiles) {
        console.log(`  - ${file}`);
      }
    } else if (data.showDiagrams) {
      console.log('No diagram data provided in findings — skipped standalone .mmd files.');
    } else {
      console.log(`Complexity rating is '${data.complexityRating}' — diagrams skipped (only generated for Moderate/Complex features).`);
    }
  } else {
    console.log(report);
  }
}

main().catch((err) => {
  console.error('Error generating TDD report:', err);
  process.exit(1);
});
