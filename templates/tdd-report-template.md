# TDD: {{featureName}}

**Version:** 1.0.0
**Date:** {{date}}
**Author:** new-feature-kit
**Complexity Rating:** {{complexityRating}}

---

## 1. User Stories

{{#if userStories}}
### Story Overview

| ID | Title | Description |
|----|-------|-------------|
{{#each userStories}}
| {{id}} | {{title}} | {{description}} |
{{/each}}

{{#each userStories}}
### {{id}}: {{title}}

**Summary:** {{summary}}

**Acceptance Criteria:**
{{#each acceptanceCriteria}}
- {{this}}
{{/each}}

---

{{/each}}

{{else}}
No user stories provided for this feature.

{{/if}}

## 2. Executive Summary

{{executiveSummary}}

**Scope:**
- Framework: {{framework}}
- ORM: {{orm}}
- Language: {{language}}
- Architecture: {{architecturalPattern}}

**Stakeholders:** {{stakeholders}}

{{#if technicalVision}}
**Technical Vision:** {{technicalVision}}
{{/if}}

{{#if technicalValidationOutcome}}
**Technical Validation Outcome:** {{technicalValidationOutcome}}
{{/if}}

{{#if dependentServices}}
**Dependent Services:**
{{#each dependentServices}}
- **{{name}}** — {{communicationType}} — {{path}}
{{/each}}
{{/if}}

---

## 3. Affected Areas

### Modules
| Module | Change Type | Description |
|--------|------------|-------------|
{{#each affectedAreas}}
| {{module}} | {{changeType}} | {{description}} |
{{/each}}

### Files
| File | Action | Reason |
|------|--------|--------|
{{#each affectedFiles}}
| {{path}} | {{action}} | {{reason}} |
{{/each}}

---

## 4. Schema Changes

### New Models
{{#each modelsToCreate}}

#### {{name}}

| Field | Type | Constraints | Default | Description |
|-------|------|-------------|---------|-------------|
{{#each fields}}
| {{name}} | {{type}} | {{constraints}} | {{default}} | {{description}} |
{{/each}}

**Indexes:**
{{#each indexes}}
- {{#if unique}}UNIQUE {{/if}}INDEX on {{fields}} {{#if name}}(name: {{name}}){{/if}}
{{/each}}

**Relationships:**
{{#each relationships}}
- {{type}} to `{{target}}` via `{{field}}`

{{/each}}

---

{{/each}}

### Modified Models
{{#each modelsToModify}}

#### {{name}}

**New Fields:**
| Field | Type | Constraints | Default | Description |
|-------|------|-------------|---------|-------------|
{{#each newFields}}
| {{name}} | {{type}} | {{constraints}} | {{default}} | {{description}} |
{{/each}}

**Modified Fields:**
| Field | Change | Old Value | New Value |
|-------|--------|-----------|-----------|
{{#each modifiedFields}}
| {{name}} | {{change}} | {{oldValue}} | {{newValue}} |
{{/each}}

**New Indexes:**
{{#each newIndexes}}
- INDEX on {{fields}}
{{/each}}

---

{{/each}}

### Migration Plan
```
{{migrationPlan}}
```

---

## 5. API Contract

### Endpoints
{{#each endpoints}}

#### {{method}} /api/v1/{{path}}

**Description:** {{description}}

**Authentication:** {{auth}}
**Authorization:** {{authorization}}

**Request Headers:**
| Header | Required | Description |
|--------|----------|-------------|
{{#each requestHeaders}}
| {{name}} | {{required}} | {{description}} |
{{/each}}

**Request Body ({{method}} / {{path}}):**
```json
{{requestBodyExample}}
```

**Validation Rules:**
| Field | Rule | Error Code |
|-------|------|------------|
{{#each validationRules}}
| {{field}} | {{rule}} | {{errorCode}} |
{{/each}}

**Query Parameters (for list endpoints):**
| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
{{#each queryParams}}
| {{name}} | {{type}} | {{required}} | {{default}} | {{description}} |
{{/each}}

**Success Response ({{successStatus}}):**
```json
{{successResponseExample}}
```

**Error Responses:**
| Status | Code | Condition |
|--------|------|-----------|
{{#each errorResponses}}
| {{status}} | {{code}} | {{condition}} |
{{/each}}

```json
{{errorResponseExample}}
```

---

{{/each}}

---

## 6. Business Logic

### Use Cases
{{#each useCases}}

#### {{name}}

**Trigger:** {{trigger}}

**Preconditions:** {{preconditions}}

**Flow:**
{{#each flow}}
{{#if condition}}
1. IF {{condition}}:
   {{#each steps}}
   - {{this}}
   {{/each}}
{{else}}
1. {{this}}
{{/if}}
{{/each}}

**Postconditions:** {{postconditions}}

**Alternate Flows:**
{{#each alternateFlows}}
- {{this}}
{{/each}}

---

{{/each}}

### Service Layer Design
```typescript
// {{serviceName}}
{{serviceCode}}
```

### Transaction Boundaries
{{transactionBoundaries}}

---

## 7. Error Handling

### New Error Codes
| Code | HTTP Status | Message | Source |
|------|-------------|---------|--------|
{{#each errorCodes}}
| {{code}} | {{status}} | {{message}} | {{source}} |
{{/each}}

### Error Handling Pattern
```typescript
{{errorHandlingCode}}
```

---

## 8. Security Considerations

| Concern | Implementation | Status |
|---------|---------------|--------|
{{#each securityItems}}
| {{concern}} | {{implementation}} | {{status}} |
{{/each}}

**Data Classification:** {{dataClassification}}

**Audit Events:**
{{#each auditEvents}}
- **{{event}}** — triggered by {{trigger}}, logs: {{fields}}
{{/each}}

---

## 9. Test Cases

{{#if userStories}}
{{#each userStories}}
### {{id}}: {{title}}

{{#if hasUnitTests}}
#### Unit Tests
{{#each unitTests}}

**{{name}}**
- **File:** `{{file}}`
- **Scenario:** {{scenario}}
- **Input:** {{input}}
- **Expected:** {{expected}}
- **Mocked:** {{mocks}}

{{/each}}
{{/if}}

#### Integration Tests
{{#each integrationTests}}

**{{name}}**
- **File:** `{{file}}`
- **Scenario:** {{scenario}}
- **Setup:** {{setup}}
- **Steps:**
{{#each steps}}
  1. {{this}}
{{/each}}
- **Expected:** {{expected}}

{{/each}}

#### E2E Tests
{{#each e2eTests}}

**{{name}}**
- **File:** `{{file}}`
- **Scenario:** {{scenario}}
- **Flow:**
{{#each flow}}
  1. {{this}}
{{/each}}

{{/each}}

---
{{/each}}

{{else}}
{{#if hasUnitTests}}
### Unit Tests
{{#each unitTests}}

**{{name}}**
- **File:** `{{file}}`
- **Scenario:** {{scenario}}
- **Input:** {{input}}
- **Expected:** {{expected}}
- **Mocked:** {{mocks}}

---

{{/each}}
{{/if}}

### Integration Tests
{{#each integrationTests}}

**{{name}}**
- **File:** `{{file}}`
- **Scenario:** {{scenario}}
- **Setup:** {{setup}}
- **Steps:**
{{#each steps}}
  1. {{this}}
{{/each}}
- **Expected:** {{expected}}

---

{{/each}}

### E2E Tests
{{#each e2eTests}}

**{{name}}**
- **File:** `{{file}}**
- **Scenario:** {{scenario}}
- **Flow:**
{{#each flow}}
  1. {{this}}
{{/each}}

---

{{/each}}
{{/if}}

---

## 10. Performance Considerations

| Concern | Impact | Mitigation |
|---------|--------|------------|
{{#each performanceItems}}
| {{concern}} | {{impact}} | {{mitigation}} |
{{/each}}

**Query Optimization:**
```typescript
{{queryOptimization}}
```

**Caching Strategy:**
{{cachingStrategy}}

---

## 11. Migration Plan

### Deployment Order
{{#each deploymentSteps}}
{{stepNumber}}. {{description}}
{{/each}}

### Feature Flags
| Flag | Purpose | Default |
|------|---------|---------|
{{#each featureFlags}}
| {{name}} | {{purpose}} | {{default}} |
{{/each}}

### Rollback Plan
```
{{rollbackPlan}}
```

---

{{#if showDiagrams}}
## 12. Diagrams

Diagrams are also saved as standalone files in `diagrams/` alongside this document.

### Entity-Relationship Diagram

`diagrams/{{featureSlug}}-erd.mmd`

```mermaid
erDiagram
{{erDiagram}}
```

### Sequence Diagram — {{sequenceDiagramName}}

`diagrams/{{featureSlug}}-sequence.mmd`

```mermaid
sequenceDiagram
{{sequenceDiagram}}
```

### Journey Diagram (Use Case Equivalent) — {{journeyDiagramName}}

`diagrams/{{featureSlug}}-journey.mmd`

Mermaid has no native UML use-case diagram; the journey diagram is used as the closest equivalent to represent user-centric flows across the system.

```mermaid
journey
{{journeyDiagram}}
```

### Flow Diagram — {{flowDiagramName}}

`diagrams/{{featureSlug}}-flowchart.mmd`

```mermaid
flowchart TD
{{flowDiagram}}
```

---
{{/if}}

*Generated by new-feature-kit — Technical Design Document*
