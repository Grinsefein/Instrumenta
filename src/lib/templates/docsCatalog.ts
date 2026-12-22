import type { TemplateItem } from '../types.ts';

const PB =
  '<div data-type="page-break" class="workdesk-page-break" contenteditable="false"><span class="workdesk-page-break-label">Page break</span></div>';

export const EXTRA_DOC_TEMPLATES: TemplateItem[] = [
  {
    id: 'doc-prd',
    kind: 'doc',
    name: 'Product Requirements (PRD)',
    subtitle: 'Problem, user stories & metrics',
    description: 'Define a new feature end-to-end with problem framing, target personas, prioritized user stories, functional requirements, edge cases, and launch success metrics.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: '2 pages · User stories & KPIs',
    highlights: ['P0/P1 requirement priority table', 'Personas & edge-case coverage', 'Launch criteria & rollout checklist'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-sop',
    kind: 'doc',
    name: 'Standard Operating Procedure',
    subtitle: 'Repeatable step-by-step SOP',
    description: 'Document operational processes with purpose, prerequisites, numbered execution steps, escalation matrix, quality checkpoints, and revision history.',
    category: 'planning',
    accent: '#0B57D0',
    metaSummary: '2 pages · Checklists & matrix',
    highlights: ['Numbered procedure with SLAs', 'Escalation & ownership table', 'Verification checklist & changelog'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-postmortem',
    kind: 'doc',
    name: 'Incident Postmortem',
    subtitle: 'Blameless RCA & action items',
    description: 'Capture incident timelines, customer impact, contributing factors, root cause analysis, what went well, and tracked preventative follow-ups.',
    category: 'planning',
    accent: '#D93025',
    metaSummary: 'Structured RCA · Timeline & actions',
    highlights: ['Minute-by-minute incident timeline', 'Impact & detection metrics table', 'Preventative action checklist'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-onboarding',
    kind: 'doc',
    name: 'New Hire Onboarding Guide',
    subtitle: '30-60-90 day ramp plan',
    description: 'Welcome new teammates with first-week setup steps, key contacts, essential reading, tooling access checklist, and clear 30/60/90-day milestones.',
    category: 'planning',
    accent: '#137333',
    metaSummary: '2 pages · Day-1 checklist & goals',
    highlights: ['Tooling & repo setup checklist', 'Team directory & buddy intro', '30-60-90 day milestone table'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-newsletter',
    kind: 'doc',
    name: 'Team Monthly Newsletter',
    subtitle: 'Highlights, launches & shoutouts',
    description: 'Keep the whole company aligned with a crisp monthly digest covering shipping highlights, customer stories, KPI snapshots, team wins, and upcoming dates.',
    category: 'planning',
    accent: '#7E57C2',
    metaSummary: '1 page · Digest & KPI table',
    highlights: ['Top shipping milestones recap', 'Customer quote & metric snapshot', 'Upcoming events & shoutouts'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-press-release',
    kind: 'doc',
    name: 'Press Release',
    subtitle: 'PR announcement & FAQ',
    description: 'Draft a polished media announcement featuring headline, dateline, executive quote, customer proof point, boilerplate, media contact, and internal FAQ.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: '1 page · Press-ready format',
    highlights: ['Standard AP-style dateline', 'Executive & customer quotes', 'Boilerplate & press contact block'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-case-study',
    kind: 'doc',
    name: 'Customer Case Study',
    subtitle: 'Challenge, solution & ROI',
    description: 'Tell a measurable customer story with executive snapshot metrics, prior friction, rollout approach, before/after table, and pull quotes ready for sales.',
    category: 'planning',
    accent: '#00796B',
    metaSummary: '2 pages · ROI table & quotes',
    highlights: ['Headline outcome strip table', 'Before vs after comparison', 'Implementation timeline & quotes'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-proposal-doc',
    kind: 'doc',
    name: 'Consulting Proposal',
    subtitle: 'SOW, deliverables & pricing',
    description: 'Formalize client engagements with executive summary, scope deliverables, phased schedule, fee breakdown, assumptions, terms, and signature block.',
    category: 'finance',
    accent: '#C2591A',
    metaSummary: '2 pages · SOW & fee schedule',
    highlights: ['Phased deliverable schedule', 'Fixed-fee pricing breakdown', 'Acceptance & signature section'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-retro',
    kind: 'doc',
    name: 'Sprint Retrospective',
    subtitle: 'Wins, friction & experiments',
    description: 'Facilitate focused engineering retrospectives with sprint metrics, Start/Stop/Continue table, top root causes, and owned process experiments.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: '1 page · Metrics & action items',
    highlights: ['Velocity & carry-over snapshot', 'Start / Stop / Continue matrix', 'Assigned next-sprint experiments'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-research',
    kind: 'doc',
    name: 'User Research Report',
    subtitle: 'Findings, themes & insights',
    description: 'Synthesize interviews and usability tests with study methodology, participant mix, prioritized findings table, verbatim quotes, and recommended next steps.',
    category: 'planning',
    accent: '#5E35B1',
    metaSummary: '2 pages · Themes & evidence',
    highlights: ['Study setup & cohort table', 'Severity-ranked UX findings', 'Actionable design recommendations'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-handbook',
    kind: 'doc',
    name: 'Remote Work Policy',
    subtitle: 'Hours, async & security norms',
    description: 'Clarify distributed-team expectations including core overlap hours, async writing norms, response SLAs, home-office stipend, and device security standards.',
    category: 'planning',
    accent: '#0B57D0',
    metaSummary: '2 pages · Guidelines & checklist',
    highlights: ['Async vs sync channel matrix', 'Equipment & security rules', 'Time-zone overlap expectations'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-quarterly-plan',
    kind: 'doc',
    name: 'Quarterly OKR Plan',
    subtitle: 'Objectives, KRs & bets',
    description: 'Align teams around 3–4 ambitious objectives with quantified key results, baselines, target owners, dependency risks, and biweekly scoring cadence.',
    category: 'planning',
    accent: '#137333',
    metaSummary: '2 pages · OKR table & scoring',
    highlights: ['Baseline-to-target KR tables', 'Explicit non-priorities list', 'Weekly confidence scoring rubric'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-release-notes',
    kind: 'doc',
    name: 'Product Release Notes',
    subtitle: 'Features, fixes & upgrades',
    description: 'Publish clear versioned release updates highlighting major capabilities, performance improvements, bug fixes, deprecations, and upgrade steps.',
    category: 'planning',
    accent: '#0288D1',
    metaSummary: '1 page · Changelog & highlights',
    highlights: ['Grouped New / Improved / Fixed', 'Breaking changes callout table', 'Upgrade & rollback checklist'],
    previewVariant: 'doc-rich',
  },
  {
    id: 'doc-rfp-response',
    kind: 'doc',
    name: 'Vendor RFP & Evaluation',
    subtitle: 'Requirements & scoring rubric',
    description: 'Compare prospective vendors objectively with business context, mandatory security requirements, weighted scoring criteria, timeline, and submission checklist.',
    category: 'finance',
    accent: '#37474F',
    metaSummary: '2 pages · Scoring & requirements',
    highlights: ['Weighted evaluation rubric table', 'Security & compliance checklist', 'Submission schedule & contacts'],
    previewVariant: 'doc-rich',
  },
];

export const EXTRA_DOC_TEMPLATE_HTML: Record<string, string> = {
  'doc-prd': `<h1>PRD: Live Collaborative Comments &amp; Relative Anchors</h1>
<table><thead><tr><th>Owner</th><th>Status</th><th>Target Release</th><th>Design Lead</th></tr></thead>
<tbody><tr><td>Paul Rheinert</td><td>In Review</td><td>Q1 2027</td><td>Maya Chen</td></tr></tbody></table>
<h2>1. Problem Statement</h2>
<p>Comment highlights anchored to plain character offsets drift whenever teammates insert or delete paragraphs above them. Users lose review context and abandon inline threads on long specification documents.</p>
<h2>2. Target Personas</h2>
<ul>
  <li><strong>Product Managers &amp; Editors:</strong> Leave threaded feedback and assign follow-ups with <code>@mentions</code>.</li>
  <li><strong>Engineering Reviewers:</strong> Resolve architectural questions while concurrently editing sections.</li>
  <li><strong>External Commenters:</strong> Review shared drafts without mutating body prose.</li>
</ul>
<h2>3. Functional Requirements</h2>
<table><thead><tr><th>ID</th><th>Requirement</th><th>Priority</th><th>Acceptance Criteria</th></tr></thead>
<tbody>
  <tr><td>REQ-1</td><td>CRDT relative-position comment anchors</td><td>P0</td><td>Anchor survives edits above/below across 3 concurrent clients</td></tr>
  <tr><td>REQ-2</td><td>Threaded replies &amp; resolve/reopen actions</td><td>P0</td><td>State updates broadcast live over WebSockets</td></tr>
  <tr><td>REQ-3</td><td>Orphaned comment recovery drawer</td><td>P1</td><td>Deleted target text moves thread to Archived list</td></tr>
  <tr><td>REQ-4</td><td>Keyboard shortcut to open comment popover</td><td>P2</td><td><code>Ctrl+Alt+M</code> opens inline thread composer</td></tr>
</tbody></table>
${PB}
<h2>4. Edge Cases &amp; Non-Goals</h2>
<ul>
  <li><strong>Edge Case:</strong> Splitting a commented paragraph should keep the highlight attached to the opening range.</li>
  <li><strong>Non-Goal:</strong> Rich media attachments inside comment replies are deferred to Q2.</li>
</ul>
<h2>5. Success Metrics</h2>
<table><thead><tr><th>Metric</th><th>Baseline</th><th>90-Day Target</th></tr></thead>
<tbody>
  <tr><td>Anchor drift bug reports / month</td><td>19</td><td>0</td></tr>
  <tr><td>Resolved comment completion rate</td><td>61%</td><td>&ge; 82%</td></tr>
</tbody></table>
<h2>6. Launch Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Complete RFC sign-off with Sync &amp; Security leads</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Run migration backfill for existing comment offsets</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Ship behind feature flag to 10% dogfood cohort</div></li>
</ul>`,

  'doc-sop': `<h1>SOP-014: Monthly Production Backup &amp; Restore Verification</h1>
<table><thead><tr><th>Document ID</th><th>Owner</th><th>Cadence</th><th>Last Reviewed</th></tr></thead>
<tbody><tr><td>SOP-014</td><td>Platform Operations</td><td>Monthly (1st Tuesday)</td><td>December 2026</td></tr></tbody></table>
<h2>1. Purpose &amp; Scope</h2>
<p>Ensure encrypted database snapshots and workspace document stores can be restored cleanly inside a fresh isolated environment within the 30-minute Recovery Time Objective (RTO).</p>
<h2>2. Prerequisites</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Confirm read access to the production backup bucket</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Provision ephemeral staging container with matching Node version</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Notify <code>#ops-releases</code> channel before starting drill</div></li>
</ul>
<h2>3. Procedure Steps</h2>
<ol>
  <li>Download the most recent SQLite auth backup and <code>workspace-store.json</code> archive.</li>
  <li>Verify SHA-256 checksums against the manifest published at 02:00 UTC.</li>
  <li>Boot the staging instance against the restored copy with outbound webhooks disabled.</li>
  <li>Execute smoke tests verifying health endpoint, auth login, and opening one Doc, Sheet, Slide, and Form.</li>
  <li>Record elapsed restore duration and wipe the temporary staging disk after sign-off.</li>
</ol>
${PB}
<h2>4. Escalation Matrix</h2>
<table><thead><tr><th>Condition</th><th>Severity</th><th>Primary Contact</th><th>Target Response</th></tr></thead>
<tbody>
  <tr><td>Checksum mismatch</td><td>Sev-1</td><td>On-Call SRE</td><td>15 min</td></tr>
  <tr><td>Restore exceeds 30 min RTO</td><td>Sev-2</td><td>Platform Lead</td><td>1 hour</td></tr>
  <tr><td>Missing smoke test document</td><td>Sev-2</td><td>Data Engineering</td><td>2 hours</td></tr>
</tbody></table>
<h2>5. Revision History</h2>
<table><thead><tr><th>Version</th><th>Date</th><th>Author</th><th>Summary</th></tr></thead>
<tbody>
  <tr><td>1.2</td><td>2026-12-01</td><td>Samira Patel</td><td>Added Forms response validation to smoke test</td></tr>
  <tr><td>1.1</td><td>2026-09-14</td><td>Paul Rheinert</td><td>Tightened RTO target from 60 min to 30 min</td></tr>
</tbody></table>`,

  'doc-postmortem': `<h1>Incident Postmortem: INC-2026-118 — Elevated WebSocket Reconnects</h1>
<table><thead><tr><th>Severity</th><th>Duration</th><th>Customer Impact</th><th>Incident Commander</th></tr></thead>
<tbody><tr><td>Sev-2</td><td>26 minutes</td><td>~12% active rooms briefly read-only</td><td>Samira Patel</td></tr></tbody></table>
<h2>1. Executive Summary</h2>
<p>Between 14:12 and 14:38 UTC on December 14, 2026, an unindexed compaction query blocked the event loop during peak afternoon traffic, causing WebSocket heartbeats to time out. Local IndexedDB edits remained safe and merged automatically once clients reconnected.</p>
<h2>2. Incident Timeline (UTC)</h2>
<table><thead><tr><th>Time</th><th>Event</th></tr></thead>
<tbody>
  <tr><td>14:12</td><td>P95 sync latency crossed 800 ms; automated alert fired.</td></tr>
  <tr><td>14:16</td><td>On-call acknowledged alert and identified snapshot compaction spike.</td></tr>
  <tr><td>14:24</td><td>Disabled concurrent auto-compaction worker via runtime flag.</td></tr>
  <tr><td>14:32</td><td>Event loop latency returned below 40 ms; clients flushed offline queues.</td></tr>
  <tr><td>14:38</td><td>All rooms healthy with zero lost updates verified; incident closed.</td></tr>
</tbody></table>
<h2>3. Root Cause &amp; Contributing Factors</h2>
<ul>
  <li>Compaction serialized three large spreadsheets synchronously on the main Node.js thread.</li>
  <li>No concurrency cap limited simultaneous compaction runs after a scheduled restart.</li>
</ul>
<h2>4. Action Items</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Add global semaphore limiting compaction to 1 room at a time (Paul)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Move snapshot serialization to background worker thread (Elena)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Add jittered backoff to client WebSocket reconnect loop (Devon)</div></li>
</ul>`,

  'doc-onboarding': `<h1>Welcome to the Team — 30-60-90 Day Onboarding Guide</h1>
<p><strong>Role:</strong> Software Engineer / Product Teammate &nbsp;·&nbsp; <strong>Buddy:</strong> Maya Chen &nbsp;·&nbsp; <strong>Manager:</strong> Paul Rheinert</p>
<h2>1. Day-1 Setup Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Configure SSO, email, calendar, and team chat channels</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Clone repository, run <code>npm install --legacy-peer-deps</code>, and verify tests pass</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Create one sample Doc, Sheet, Slide deck, and Form to explore the suite</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Book 20-minute coffee chats with 3 cross-functional peers</div></li>
</ul>
<h2>2. Key People &amp; Contacts</h2>
<table><thead><tr><th>Area</th><th>Contact</th><th>Ask Them About</th></tr></thead>
<tbody>
  <tr><td>Sync &amp; Architecture</td><td>Paul Rheinert</td><td>Yjs CRDTs, snapshots, server gateways</td></tr>
  <tr><td>Design &amp; Accessibility</td><td>Maya Chen</td><td>Design tokens, usability tests, Figma</td></tr>
  <tr><td>Operations &amp; Releases</td><td>Samira Patel</td><td>CI/CD, security reviews, incident drills</td></tr>
</tbody></table>
${PB}
<h2>3. 30-60-90 Day Milestone Plan</h2>
<table><thead><tr><th>Horizon</th><th>Focus</th><th>Concrete Outcomes</th></tr></thead>
<tbody>
  <tr><td>Days 1–30</td><td>Learn &amp; Ship Small</td><td>Close 3 starter tickets, shadow 1 release, write 1 doc improvement</td></tr>
  <tr><td>Days 31–60</td><td>Own a Feature</td><td>Lead end-to-end delivery of a scoped milestone with tests and telemetry</td></tr>
  <tr><td>Days 61–90</td><td>Shape Direction</td><td>Author an RFC, run a design critique, and mentor the next new hire</td></tr>
</tbody></table>
<h2>4. Essential Reading</h2>
<ul>
  <li>Architecture Overview Deck (Slides)</li>
  <li>Remote Work &amp; Async Communication Policy (Docs)</li>
  <li>Security &amp; Export Safety Guidelines (Docs)</li>
</ul>`,

  'doc-newsletter': `<h1>Workdesk Monthly Digest — December 2026</h1>
<p><strong>Edition #18</strong> &nbsp;·&nbsp; Compiled by Product Marketing &amp; Engineering &nbsp;·&nbsp; Read time: 3 min</p>
<hr/>
<h2>Top Headline: 20 Enriched Templates per App</h2>
<p>This month we expanded Docs, Sheets, Slides, and Forms to 20 ready-to-use templates each—complete with multi-page layouts, live cross-sheet formulas, executive slide decks, and multi-section branching quizzes.</p>
<h2>Monthly Snapshot</h2>
<table><thead><tr><th>Metric</th><th>This Month</th><th>vs. Last Month</th></tr></thead>
<tbody>
  <tr><td>Weekly Active Editors</td><td>182,400</td><td>+11%</td></tr>
  <tr><td>Sync Reliability SLA</td><td>99.98%</td><td>+0.02 pts</td></tr>
  <tr><td>Templates Created</td><td>48,900</td><td>+34%</td></tr>
</tbody></table>
<h2>Team Shoutouts</h2>
<ul>
  <li><strong>Maya Chen</strong> for completing the WCAG AA keyboard contrast pass across all four editors.</li>
  <li><strong>Devon Brooks</strong> for shipping formula autocomplete hints and live range highlights.</li>
  <li><strong>Elena Ruiz</strong> for delivering AND/OR branching rules and partial-credit quiz grading.</li>
</ul>
<h2>Upcoming Dates</h2>
<ul>
  <li><strong>Jan 6:</strong> Q1 Kickoff All-Hands (10:00 AM PT)</li>
  <li><strong>Jan 18:</strong> Closed Beta for Enterprise SAML SSO</li>
  <li><strong>Feb 2:</strong> Community Template Showcase Webinar</li>
</ul>`,

  'doc-press-release': `<h1>FOR IMMEDIATE RELEASE</h1>
<p><strong>Media Contact:</strong> press@workdesk.app &nbsp;·&nbsp; +1 (415) 555-0142</p>
<hr/>
<h2>Workdesk Launches Unified Local-First Suite with Docs, Sheets, Slides, and Forms</h2>
<p><em>SAN FRANCISCO, December 22, 2026</em> — Workdesk today announced the general availability of its unified collaborative office suite, bringing rich-text Docs, formula Sheets, 16:9 Slides, and branching Forms together on one offline-first real-time engine.</p>
<p>Modern teams waste hours moving data between disconnected apps, fighting broken offline states, and manually formatting exports. Workdesk eliminates those silos with deterministic Yjs synchronization, instant browser persistence, and one-click export to <code>.docx</code>, <code>.xlsx</code>, <code>.pptx</code>, CSV, and PDF.</p>
<blockquote>“Teams shouldn’t have to choose between snappy local speed and live collaboration. Workdesk delivers both in one self-hostable workspace.” — <strong>Paul Rheinert, CEO &amp; Co-Founder</strong></blockquote>
<blockquote>“Linking our customer survey Forms directly into financial Sheets cut our weekly operations prep from four hours to ten minutes.” — <strong>Jordan Ellis, VP of Operations at Northwind Architecture</strong></blockquote>
<h2>Availability</h2>
<p>Workdesk is available immediately for web and Android teams worldwide, with 80 built-in templates across all four applications.</p>
<h2>About Workdesk</h2>
<p>Founded in 2023, Workdesk builds calm, reliable, open-standard productivity software designed for engineering, finance, education, and operations teams.</p>`,

  'doc-case-study': `<h1>Customer Case Study: Northwind Architecture</h1>
<p><strong>Industry:</strong> Architecture &amp; Engineering &nbsp;·&nbsp; <strong>Team Size:</strong> 240 seats &nbsp;·&nbsp; <strong>Suite:</strong> Docs, Sheets, Slides &amp; Forms</p>
<table><thead><tr><th>Weekly Reporting Saved</th><th>Offline Edit Incidents</th><th>Template Adoption</th><th>Rollout Time</th></tr></thead>
<tbody><tr><td><strong>14 hrs / week</strong></td><td><strong>−95%</strong></td><td><strong>84%</strong> of teams</td><td><strong>6 weeks</strong></td></tr></tbody></table>
<h2>The Challenge</h2>
<p>Northwind’s project architects split field updates, budgets, client decks, and site checklists across four incompatible tools. Poor job-site connectivity caused lost edits, and exporting weekly status packages required manual cleanup every Friday.</p>
<h2>The Solution</h2>
<ul>
  <li>Standardized site reports and specs on paginated <strong>Docs</strong> templates with offline caching.</li>
  <li>Moved project budgets and schedules into formula-driven <strong>Sheets</strong> workbooks.</li>
  <li>Replaced ad-hoc emails with branching <strong>Forms</strong> linked live to workspace Sheets.</li>
  <li>Built branded <strong>Slides</strong> proposal decks with presenter notes for client pitches.</li>
</ul>
${PB}
<h2>Before vs. After Impact</h2>
<table><thead><tr><th>Workflow</th><th>Before Workdesk</th><th>After Workdesk</th></tr></thead>
<tbody>
  <tr><td>Weekly Status Package</td><td>4.5 hrs manual assembly</td><td>35 min automated export</td></tr>
  <tr><td>Job-Site Checklist Sync</td><td>Re-entered back at office</td><td>Auto-merged on reconnect</td></tr>
  <tr><td>Executive QBR Decks</td><td>3 conflicting file versions</td><td>1 live deck with snapshots</td></tr>
</tbody></table>
<blockquote>“Our architects finally trust their documents on the train, on the job site, and in the boardroom.” — <strong>Hannah Lind, Director of Delivery</strong></blockquote>`,

  'doc-proposal-doc': `<h1>Consulting Proposal &amp; Statement of Work</h1>
<p><strong>Prepared For:</strong> Harbor Logistics &nbsp;·&nbsp; <strong>Prepared By:</strong> Meridian Advisory &nbsp;·&nbsp; <strong>Valid Until:</strong> January 31, 2027</p>
<h2>1. Executive Summary</h2>
<p>This proposal outlines an 8-week engagement to consolidate Harbor Logistics’ operational reporting, quarterly budgeting, and client onboarding forms into a unified collaborative workspace with training and governance documentation.</p>
<h2>2. Scope &amp; Deliverables</h2>
<table><thead><tr><th>Phase</th><th>Timeline</th><th>Key Deliverables</th></tr></thead>
<tbody>
  <tr><td>Discovery &amp; Audit</td><td>Weeks 1–2</td><td>File inventory, permissions matrix &amp; migration blueprint</td></tr>
  <tr><td>Workspace Build</td><td>Weeks 3–6</td><td>Custom templates, linked financial models &amp; intake Forms</td></tr>
  <tr><td>Enablement &amp; Handover</td><td>Weeks 7–8</td><td>Live workshops, admin runbook &amp; 30-day hypercare</td></tr>
</tbody></table>
${PB}
<h2>3. Investment Schedule</h2>
<table><thead><tr><th>Line Item</th><th>Billing Milestone</th><th>Amount</th></tr></thead>
<tbody>
  <tr><td>Discovery &amp; Blueprint</td><td>Signature (50%)</td><td>$12,000</td></tr>
  <tr><td>Migration &amp; Template Library</td><td>Week 4 acceptance</td><td>$22,000</td></tr>
  <tr><td>Training &amp; Hypercare Support</td><td>Final handover</td><td>$10,000</td></tr>
  <tr><td><strong>Total Fixed Fee</strong></td><td></td><td><strong>$44,000</strong></td></tr>
</tbody></table>
<h2>4. Assumptions &amp; Approval</h2>
<ul>
  <li>Client provides named IT sponsor and read-only source exports within 5 business days of kickoff.</li>
  <li>Out-of-scope custom ERP integrations are quoted separately via change request.</li>
</ul>
<p><strong>Accepted by (Client):</strong> ______________________ &nbsp;&nbsp; <strong>Date:</strong> ______________</p>`,

  'doc-retro': `<h1>Sprint 24 Retrospective</h1>
<p><strong>Sprint Window:</strong> Dec 8 – Dec 22, 2026 &nbsp;·&nbsp; <strong>Facilitator:</strong> Maya Chen &nbsp;·&nbsp; <strong>Team:</strong> Core Workspace</p>
<table><thead><tr><th>Planned Points</th><th>Completed Points</th><th>Bugs Fixed</th><th>Deployments</th></tr></thead>
<tbody><tr><td>42</td><td>39 (93%)</td><td>11</td><td>14</td></tr></tbody></table>
<h2>Start / Stop / Continue</h2>
<table><thead><tr><th>Start Doing</th><th>Stop Doing</th><th>Continue Doing</th></tr></thead>
<tbody>
  <tr><td>Writing test payloads alongside template PRs</td><td>Merging large UI refactors on Friday afternoons</td><td>Pairing on cross-sheet formula edge cases</td></tr>
  <tr><td>Pre-checking mobile viewports before review</td><td>Skipping 10-min scope triage for urgent requests</td><td>Keeping daily standups async and focused</td></tr>
</tbody></table>
<h2>Top Themes Discussed</h2>
<ul>
  <li>Template enrichment unlocked immediate onboarding value for new evaluators.</li>
  <li>Automated contract tests caught a subtle formula-injection regression early.</li>
</ul>
<h2>Committed Experiments (Sprint 25)</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Run visual screenshot diff check before releasing toolbar tweaks (Maya)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Split backend seed files into modular domain files for easier reviews (Paul)</div></li>
</ul>`,

  'doc-research': `<h1>User Research Report: Template Discovery &amp; Onboarding</h1>
<p><strong>Researcher:</strong> Maya Chen &nbsp;·&nbsp; <strong>Method:</strong> 14 moderated interviews &nbsp;·&nbsp; <strong>Date:</strong> December 2026</p>
<h2>1. Study Goals</h2>
<p>Understand how first-time workspace visitors choose between blank files and templates, and identify friction points when adapting starter Docs, Sheets, Slides, and Forms to real team workflows.</p>
<h2>2. Participant Breakdown</h2>
<table><thead><tr><th>Segment</th><th>Participants</th><th>Primary Tool Used</th></tr></thead>
<tbody>
  <tr><td>Engineering Leads</td><td>5</td><td>Docs &amp; Slides</td></tr>
  <tr><td>Finance &amp; Ops</td><td>5</td><td>Sheets &amp; Forms</td></tr>
  <tr><td>Educators &amp; Students</td><td>4</td><td>Docs &amp; Quiz Forms</td></tr>
</tbody></table>
${PB}
<h2>3. Key Findings</h2>
<table><thead><tr><th>Finding</th><th>Severity</th><th>Evidence</th></tr></thead>
<tbody>
  <tr><td>Users expect realistic multi-section examples instead of blank outlines</td><td>High</td><td>11 of 14 skipped sparse templates</td></tr>
  <tr><td>Formula templates must include working cross-sheet summaries</td><td>High</td><td>4 of 5 ops leads tested SUMIF first</td></tr>
  <tr><td>Quiz creators want instant point totals visible on preview cards</td><td>Medium</td><td>3 of 4 educators looked for pts badge</td></tr>
</tbody></table>
<h2>4. Recommendations</h2>
<ol>
  <li>Expand starter catalogs to 20 templates per app across clear domain categories.</li>
  <li>Display accurate page, sheet, slide, and point-value metadata on every card.</li>
</ol>`,

  'doc-handbook': `<h1>Remote Work &amp; Async Collaboration Policy</h1>
<p><strong>Applies To:</strong> All Full-Time &amp; Contract Staff &nbsp;·&nbsp; <strong>Effective:</strong> January 1, 2027</p>
<h2>1. Core Principles</h2>
<p>We optimize for written clarity, deep uninterrupted focus, and equitable participation across time zones. Meetings are reserved for decisions, brainstorming, and relationship building—not status broadcasts.</p>
<h2>2. Communication Channel Norms</h2>
<table><thead><tr><th>Channel</th><th>Best Used For</th><th>Expected Response SLA</th></tr></thead>
<tbody>
  <tr><td>Workspace Docs / Comments</td><td>Specs, briefs, RFCs, async decisions</td><td>Within 1 business day</td></tr>
  <tr><td>Team Chat</td><td>Quick questions, coordination</td><td>4 working hours</td></tr>
  <tr><td>Video Call</td><td>Live pairing, kickoff, urgent incidents</td><td>Scheduled or Sev-1</td></tr>
</tbody></table>
<h2>3. Core Overlap Hours</h2>
<p>All regions maintain a shared 3-hour collaboration window (<strong>14:00 – 17:00 UTC</strong>) Tuesday through Thursday for live critiques and cross-functional syncs.</p>
${PB}
<h2>4. Home Office &amp; Security Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Full-disk encryption and screen auto-lock (5 min) enabled</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Password manager and MFA configured on all work accounts</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Annual ergonomic stipend ($1,000) logged in Expense Sheet</div></li>
</ul>`,

  'doc-quarterly-plan': `<h1>Q1 2027 Departmental OKR Plan</h1>
<p><strong>Team:</strong> Product &amp; Engineering &nbsp;·&nbsp; <strong>Scoring Cadence:</strong> Biweekly Friday Check-In</p>
<h2>Objective 1: Deliver Instant, Bulletproof Reliability</h2>
<table><thead><tr><th>Key Result</th><th>Baseline</th><th>Target</th><th>Owner</th></tr></thead>
<tbody>
  <tr><td>Cold document open latency (p50)</td><td>348 ms</td><td>&lt; 250 ms</td><td>Paul</td></tr>
  <tr><td>WebSocket sync uptime</td><td>99.96%</td><td>99.99%</td><td>Samira</td></tr>
  <tr><td>Zero critical findings in export security audit</td><td>2 minor</td><td>0 open</td><td>Elena</td></tr>
</tbody></table>
<h2>Objective 2: Accelerate Adoption Through Rich Workflows</h2>
<table><thead><tr><th>Key Result</th><th>Baseline</th><th>Target</th><th>Owner</th></tr></thead>
<tbody>
  <tr><td>Projects started from curated templates</td><td>38%</td><td>60%</td><td>Maya</td></tr>
  <tr><td>Forms linked live to workspace Sheets</td><td>24%</td><td>48%</td><td>Elena</td></tr>
  <tr><td>Mobile web editing completion rate</td><td>64%</td><td>80%</td><td>Maya</td></tr>
</tbody></table>
${PB}
<h2>Explicit Non-Priorities (Q1)</h2>
<ul>
  <li>Custom third-party plugin marketplace</li>
  <li>Built-in audio/video conferencing inside editors</li>
</ul>
<h2>Confidence Scoring Rubric</h2>
<p><strong>0.0 – 0.3</strong> At risk · <strong>0.4 – 0.6</strong> Progressing with blockers · <strong>0.7 – 1.0</strong> On track or achieved.</p>`,

  'doc-release-notes': `<h1>Release Notes — Workdesk v2.8.0</h1>
<p><strong>Release Date:</strong> December 22, 2026 &nbsp;·&nbsp; <strong>Compatibility:</strong> Web &amp; Android Companion 2.8+</p>
<h2>Highlights</h2>
<ul>
  <li><strong>80 Curated Templates:</strong> Expanded Docs, Sheets, Slides, and Forms to 20 complete starter templates each.</li>
  <li><strong>Fixed-Size Docs Pagination:</strong> Choose US Letter (816×1056 px) or A4 (794×1123 px) with manual page breaks (<code>Ctrl+Enter</code>).</li>
  <li><strong>Advanced Forms Logic:</strong> Multi-condition AND/OR section branching and partial-credit quiz grading.</li>
</ul>
<h2>Improvements &amp; Bug Fixes</h2>
<table><thead><tr><th>Area</th><th>Update</th></tr></thead>
<tbody>
  <tr><td>Sheets</td><td>Added <code>react-is</code> peer dependency fix and enriched cross-sheet formula templates</td></tr>
  <tr><td>Slides</td><td>Updated Overview and Series A decks to showcase all four editors including Forms</td></tr>
  <tr><td>Forms</td><td>Fixed CSV acronym prompt typo and verified server strips private quiz answer keys</td></tr>
</tbody></table>
<h2>Upgrade Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>No breaking database schema migrations required</div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Run <code>npm run build</code> and smoke checks after pulling release tag</div></li>
</ul>`,

  'doc-rfp-response': `<h1>Vendor RFP &amp; Evaluation Matrix</h1>
<p><strong>Project:</strong> Enterprise Collaborative Suite Consolidation &nbsp;·&nbsp; <strong>Submission Deadline:</strong> February 12, 2027</p>
<h2>1. Business Context</h2>
<p>We are evaluating vendors to replace fragmented document, spreadsheet, presentation, and survey tools across 850 employees with strict data-residency, offline resilience, and open export requirements.</p>
<h2>2. Weighted Evaluation Rubric</h2>
<table><thead><tr><th>Criterion</th><th>Weight</th><th>Must-Have Capability</th></tr></thead>
<tbody>
  <tr><td>Security &amp; Compliance</td><td>30%</td><td>RBAC enforcement, SSO/SAML, encrypted backups, audit log</td></tr>
  <tr><td>Offline &amp; Real-Time Sync</td><td>25%</td><td>Conflict-free offline edits and live multi-cursor editing</td></tr>
  <tr><td>Suite Completeness</td><td>20%</td><td>Docs, Sheets formulas, Slides decks, and Forms surveys</td></tr>
  <tr><td>Export &amp; Portability</td><td>15%</td><td>Clean .docx, .xlsx, .pptx, CSV, and PDF exports</td></tr>
  <tr><td>Total Cost of Ownership</td><td>10%</td><td>Transparent licensing and self-hosted deploy option</td></tr>
</tbody></table>
${PB}
<h2>3. Mandatory Submission Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Completed Security Questionnaire &amp; SOC 2 Type II summary</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>3-year pricing breakdown including migration and training</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Two enterprise customer references with &gt; 250 seats</div></li>
</ul>
<h2>4. Selection Timeline</h2>
<p>Q&amp;A Closes: Jan 22 · Proposals Due: Feb 12 · Live Demos: Feb 22–26 · Final Award: Mar 12.</p>`,
};
