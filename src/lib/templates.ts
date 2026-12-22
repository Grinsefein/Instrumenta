import type { TemplateItem } from './types.ts';
import { EXTRA_DOC_TEMPLATE_HTML, EXTRA_DOC_TEMPLATES } from './templates/docsCatalog.ts';
import { EXTRA_SHEET_TEMPLATES, EXTRA_SLIDE_TEMPLATES } from './templates/sheetSlideCatalog.ts';
import { EXTRA_FORM_TEMPLATES } from './forms/extraTemplates.ts';

export const WORKSPACE_TEMPLATES: TemplateItem[] = [
  // Blank starters
  {
    id: 'doc-blank',
    kind: 'doc',
    name: 'Blank document',
    subtitle: 'Start fresh',
    description: 'An empty collaborative document ready for notes, specs, reports, or drafts with full offline support.',
    category: 'blank',
    accent: '#1A73E8',
    metaSummary: 'Pageless or paged · Export .docx, .md, PDF',
    highlights: ['Clean rich-text canvas', 'Real-time cursors & comments', 'Version history snapshots'],
    previewVariant: 'blank',
  },
  {
    id: 'sheet-blank',
    kind: 'sheet',
    name: 'Blank spreadsheet',
    subtitle: 'Empty formula grid',
    description: 'A virtualized formula spreadsheet supporting 50+ functions, charts, sorting, and safe CSV or Excel export.',
    category: 'blank',
    accent: '#0F9D58',
    metaSummary: '1,000+ rows · Export .xlsx, .csv, PDF',
    highlights: ['Live formula dependency graph', 'Multi-sheet tabs & formatting', 'Embedded SVG charts'],
    previewVariant: 'blank',
  },
  {
    id: 'slide-blank',
    kind: 'slide',
    name: 'Blank presentation',
    subtitle: 'Clean 16:9 canvas',
    description: 'A fresh widescreen presentation canvas with snapping guides, curated themes, speaker notes, and presenter view.',
    category: 'blank',
    accent: '#E37400',
    metaSummary: '16:9 deck · Export .pptx, .svg, PDF',
    highlights: ['Drag, resize & rotate handles', '5 built-in editorial themes', 'Synced presenter view'],
    previewVariant: 'blank',
  },
  {
    id: 'form-blank',
    kind: 'form',
    name: 'Blank form',
    subtitle: 'Start fresh',
    description: 'Create a custom survey, registration form, or graded quiz with branching logic, validation, and live Sheets syncing.',
    category: 'blank',
    accent: '#673AB7',
    metaSummary: '10 question types · Live charts & Sheets sync',
    highlights: ['Conditional section branching', 'Real-time & server validation', 'Quiz mode & instant summaries'],
    previewVariant: 'blank',
  },

  // Resumes (Docs)
  {
    id: 'doc-resume',
    kind: 'doc',
    name: 'Executive Resume',
    subtitle: '2-page leadership CV',
    description: 'A recruiter-ready resume structured for staff engineers, product leaders, and executives with quantified impact highlights, three detailed roles, categorized skills, speaking, and education.',
    category: 'resume',
    accent: '#1A73E8',
    metaSummary: '2 pages · Impact matrix · Page break',
    highlights: ['Executive summary & KPI strip table', 'Three quantified roles with outcomes', 'Skills matrix, talks & certifications'],
    previewVariant: 'resume',
    featured: true,
  },
  {
    id: 'doc-resume-modern',
    kind: 'doc',
    name: 'Product Designer Resume',
    subtitle: 'Case studies & creative CV',
    description: 'A crisp modern resume crafted for designers, researchers, and creative leads showcasing portfolio links, measurable case studies, three roles, tooling fluency, and community work.',
    category: 'resume',
    accent: '#1A73E8',
    metaSummary: '2 pages · Case studies · Page break',
    highlights: ['Selected case study outcomes table', 'Design systems & research track record', 'Tooling matrix, speaking & education'],
    previewVariant: 'resume-modern',
  },
  {
    id: 'doc-cover-letter',
    kind: 'doc',
    name: 'Executive Cover Letter',
    subtitle: 'Matched application letter',
    description: 'A structured one-page cover letter paired visually with the Executive Resume, featuring a clean letterhead, quantified proof points table, tailored alignment narrative, and signature block.',
    category: 'resume',
    accent: '#0B57D0',
    metaSummary: '1 page · Proof points · Export PDF, .docx',
    highlights: ['Modern contact & recipient letterhead', 'Bulleted measurable achievement highlights', 'Role-fit narrative & editable sign-off'],
    previewVariant: 'cover-letter',
  },

  // Financial Budgets (Sheets)
  {
    id: 'sheet-budget',
    kind: 'sheet',
    name: 'Quarterly Financial Budget',
    subtitle: '3 tabs, variance & forecast',
    description: 'Track planned versus actual department spend across quarters with automatic variance formulas, conditional over-budget alerts, cross-sheet executive rollups, and a quarterly forecast.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '3 sheets · 3 charts · Live formulas',
    highlights: ['SUM, AVERAGE, MAX, MIN, IFERROR & COUNTIF', 'Cross-sheet Executive Summary & Q1–Q4 Forecast', 'Conditional red alerts on over-budget lines'],
    previewVariant: 'budget',
    featured: true,
  },
  {
    id: 'sheet-pnl',
    kind: 'sheet',
    name: 'Annual P&L & Cash Flow',
    subtitle: '2 tabs, margins & runway',
    description: 'A 4-quarter income statement and cash-flow model with automated revenue totals, gross margin %, EBITDA, operating expenses, burn rate, and ending runway linked across tabs.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '2 sheets · 3 charts · Cross-sheet links',
    highlights: ['Quarterly revenue, COGS, OpEx & EBITDA', 'Linked Cash Flow & Runway projection tab', 'Gross margin & net income charts'],
    previewVariant: 'pnl',
  },
  {
    id: 'sheet-personal-budget',
    kind: 'sheet',
    name: 'Personal Monthly Budget',
    subtitle: '2 tabs, spend & goals',
    description: 'Organize monthly income, fixed bills, variable spending, debt payoff, and savings goals with automatic surplus, savings-rate calculations, overspend alerts, and runway-to-goal math.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '2 sheets · 2 charts · Savings goals',
    highlights: ['12 expense categories with status IF checks', 'Dedicated Savings Goals payoff tracker tab', 'Expense share pie & budget vs actual bar'],
    previewVariant: 'personal',
  },

  // Pitch Decks (Slides)
  {
    id: 'slide-series-a',
    kind: 'slide',
    name: 'Series A Pitch Deck',
    subtitle: '7-slide investor story',
    description: 'A complete investor deck covering vision, market problem, product solution, traction KPIs, business model, competitive moat, and funding roadmap with speaker notes on every slide.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '7 slides · Dark editorial · Speaker notes',
    highlights: ['Problem, Solution, Traction & Moat arc', 'Structured pricing table & KPI cards', 'Funding allocation & team roadmap'],
    previewVariant: 'series-a',
    featured: true,
  },
  {
    id: 'slide-pitch',
    kind: 'slide',
    name: 'Product Overview Deck',
    subtitle: '6-slide unified suite deck',
    description: 'Present the complete Docs, Sheets, Slides, and Forms suite with architectural photography, feature pillar cards, offline sync workflow, security matrix, and live demo closing.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '6 slides · Full suite · Speaker notes',
    highlights: ['Covers Docs, Sheets, Slides & Forms', 'Security & export comparison table', 'Offline-first CRDT sync walkthrough'],
    previewVariant: 'overview',
  },
  {
    id: 'slide-proposal',
    kind: 'slide',
    name: 'Client Proposal Deck',
    subtitle: '6-slide sales pitch',
    description: 'Win stakeholder sign-off with a warm editorial proposal spanning executive goals, current challenges, 2-phase timeline, team governance table, transparent pricing, and kickoff checklist.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '6 slides · Warm Paper · Export .pptx',
    highlights: ['Challenge vs proposed outcome framing', 'Governance roster & RACI table', 'Investment schedule & next steps'],
    previewVariant: 'proposal',
  },
  {
    id: 'slide-review',
    kind: 'slide',
    name: 'Quarterly Business Review',
    subtitle: '6-slide executive QBR',
    description: 'A high-contrast Slate Studio leadership review covering KPI scorecards, key wins vs challenges, quarterly metrics table, department highlights, and Q1 priorities.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '6 slides · Slate Studio · Speaker notes',
    highlights: ['4-card executive KPI scorecard', 'Q3 vs Q4 metrics comparison table', 'Department highlights & Q1 plan'],
    previewVariant: 'review',
  },
  {
    id: 'slide-roadmap',
    kind: 'slide',
    name: 'Product Launch Roadmap',
    subtitle: '6-slide release plan',
    description: 'Align product, engineering, and go-to-market around strategic themes, a Q1–Q4 timeline, owner matrix, risk mitigation log, and launch readiness criteria.',
    category: 'planning',
    accent: '#C2591A',
    metaSummary: '6 slides · Product imagery · Notes',
    highlights: ['Strategic themes & Q1–Q4 timeline', 'Cross-functional owner & risk tables', 'Go/no-go launch readiness criteria'],
    previewVariant: 'roadmap',
  },

  // Planning & Ops (Docs & Sheets)
  {
    id: 'doc-brief',
    kind: 'doc',
    name: 'Project Brief',
    subtitle: 'Scope, risks & launch plan',
    description: 'Align cross-functional teams before kickoff with executive summary, in/out-of-scope boundaries, milestone status table, risk register, launch checklist, and measurable KPI targets.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: '2 pages · Tables, risks & checklist',
    highlights: ['In-scope vs out-of-scope clarity', 'Milestone owners & risk mitigation log', 'KPI targets & interactive checklist'],
    previewVariant: 'brief',
  },
  {
    id: 'doc-notes',
    kind: 'doc',
    name: 'Meeting Notes',
    subtitle: 'Agenda, decisions & actions',
    description: 'Run structured recurring syncs with a metadata header table, prior action follow-ups, timed agenda topics, formal decisions log, owner checklist, and next-meeting parking lot.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: 'Structured doc · Decisions & tasks',
    highlights: ['Facilitator & attendance ledger', 'Formal decisions log table', 'Interactive action item checklist'],
    previewVariant: 'notes',
  },
  {
    id: 'doc-spec',
    kind: 'doc',
    name: 'Technical Spec',
    subtitle: 'RFC, API & threat model',
    description: 'An engineering-ready RFC template with reviewers table, goals/non-goals, architecture overview, SQL/schema code blocks, API contract table, security checklist, rollout phases, and testing plan.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: '2 pages · Schema, API & rollout RFC',
    highlights: ['Data model & API contract tables', 'Threat model & security checklist', 'Phased rollout, rollback & test plan'],
    previewVariant: 'spec',
  },
  {
    id: 'sheet-sales',
    kind: 'sheet',
    name: 'Pipeline Tracker',
    subtitle: '2 tabs, 10 deals & forecast',
    description: 'Forecast revenue accurately with 10 deals across regions, probability-weighted ARR formulas, stage rollups via SUMIF/COUNTIF, conditional status highlights, and a cross-sheet forecast tab.',
    category: 'planning',
    accent: '#0F9D58',
    metaSummary: '2 sheets · 2 charts · SUMIF rollups',
    highlights: ['10 accounts with owners & close dates', 'Weighted ARR & Forecast Summary tab', 'Account bar & stage distribution charts'],
    previewVariant: 'pipeline',
  },
  {
    id: 'sheet-schedule',
    kind: 'sheet',
    name: 'Project Schedule',
    subtitle: '2 tabs, 12 tasks & capacity',
    description: 'Coordinate multi-phase delivery across 12 tasks with dates, owners, status dropdowns, estimated vs actual hours, variance formulas, conditional risk highlights, and a Team Capacity tab.',
    category: 'planning',
    accent: '#0F9D58',
    metaSummary: '2 sheets · 2 charts · Capacity rollup',
    highlights: ['12 phased tasks with status dropdowns', 'Est. vs actual hours & variance math', 'Cross-sheet Team Capacity workload tab'],
    previewVariant: 'schedule',
  },

  // Forms
  {
    id: 'form-contact',
    kind: 'form',
    name: 'Contact Information',
    subtitle: 'Smart 4-section routing',
    description: 'Collect verified contact details and automatically branch respondents into Technical Support, Sales & Partnerships, or General Message sections based on their inquiry type.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: '4 sections · Branching · URL & email checks',
    highlights: ['Routes Support, Sales & General paths', 'Email, URL & length validation', 'Live sync to workspace Sheets'],
    previewVariant: 'form-contact',
    featured: true,
  },
  {
    id: 'form-rsvp',
    kind: 'form',
    name: 'Event RSVP',
    subtitle: '4 sections & AND/OR rules',
    description: 'Route guests cleanly into in-person preferences, virtual livestream signup, group-seating details (for 3+ guests), or a friendly decline note using multi-condition branching rules.',
    category: 'form',
    accent: '#009688',
    metaSummary: '4 sections · AND/OR branching · Track picker',
    highlights: ['In-person, virtual & decline paths', 'Multi-condition group seating trigger', 'Dietary, arrival & workshop selection'],
    previewVariant: 'form-rsvp',
    featured: true,
  },
  {
    id: 'form-feedback',
    kind: 'form',
    name: 'Customer Feedback',
    subtitle: 'Branching survey & matrices',
    description: 'Measure overall satisfaction, rate Docs/Sheets/Slides/Forms in a matrix grid, track weekly habits, and automatically open a tailored follow-up section for low scores.',
    category: 'form',
    accent: '#3F51B5',
    metaSummary: '3 sections · Branching · Grid analytics',
    highlights: ['Routes scores ≤ 2 to follow-up section', 'MC & checkbox matrix grids + NPS 0–10', 'Instant Recharts summary dashboard'],
    previewVariant: 'form-feedback',
  },
  {
    id: 'form-quiz',
    kind: 'form',
    name: 'Pop Quiz',
    subtitle: '2 sections · 50 pts graded',
    description: 'A comprehensive auto-graded quiz spanning spreadsheet functions, web protocols, CRDT sync, and keyboard shortcuts—with partial credit, answer keys, instant feedback, and manual review.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: '2 sections · 7 questions · 50 points',
    highlights: ['Partial credit & case-insensitive keys', 'Correct/incorrect feedback & URLs', 'Score distribution & manual grading'],
    previewVariant: 'form-quiz',
    featured: true,
  },
  ...EXTRA_DOC_TEMPLATES,
  ...EXTRA_SHEET_TEMPLATES,
  ...EXTRA_SLIDE_TEMPLATES,
  ...EXTRA_FORM_TEMPLATES,
];

const PAGE_BREAK_HTML =
  '<div data-type="page-break" class="workdesk-page-break" contenteditable="false"><span class="workdesk-page-break-label">Page break</span></div>';

export const DOC_TEMPLATE_HTML: Record<string, string> = {
  ...EXTRA_DOC_TEMPLATE_HTML,
  'doc-blank': '<p></p>',

  'doc-resume': `<h1>Paul Rheinert</h1>
<p><strong>Staff Software Engineer &amp; Technical Lead</strong><br/>San Francisco, CA &nbsp;·&nbsp; paul@workdesk.app &nbsp;·&nbsp; github.com/prheinert &nbsp;·&nbsp; linkedin.com/in/prheinert</p>
<hr/>
<h2>Executive Summary</h2>
<p>Systems-focused engineering leader with 10+ years designing collaborative web platforms, real-time CRDT sync engines, and cross-platform developer tools. Proven track record shipping reliable, low-latency products adopted by hundreds of thousands of daily active collaborators while mentoring high-trust platform teams.</p>
<table>
  <thead>
    <tr><th>Scale</th><th>Reliability</th><th>Latency Gain</th><th>Team Leadership</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>180k+</strong> daily collaborators</td><td><strong>99.98%</strong> WebSocket sync</td><td><strong>−62%</strong> median open time</td><td><strong>9 engineers</strong> mentored</td></tr>
  </tbody>
</table>
<h2>Experience</h2>
<h3>Staff Software Engineer — Meridian Workspace (2023 – Present)</h3>
<ul>
  <li>Architected a unified Yjs CRDT core powering Docs, Sheets, Slides, and Forms on one deterministic persistence and permissions layer.</li>
  <li>Reduced median document open latency by 62% (from 920 ms to 348 ms) via periodic binary snapshot compaction and IndexedDB pre-warming.</li>
  <li>Mentored a 9-person platform team across React editors, hybrid Android WebView clients, and export security sandboxing.</li>
  <li>Drove WCAG AA accessibility compliance and keyboard-first workflows across 120+ interactive editor components.</li>
</ul>
<h3>Senior Software Engineer — Northwind Systems (2020 – 2023)</h3>
<ul>
  <li>Designed and delivered a virtualized spreadsheet calculation engine processing 100k+ dependent formulas in under 180 ms with circular-reference detection.</li>
  <li>Led role-based access control hardening for WebSocket collaboration channels, eliminating unauthorized state mutations across multi-tenant rooms.</li>
  <li>Built automated <code>.docx</code>, <code>.xlsx</code>, and <code>.pptx</code> export pipelines with CSV formula-injection protection, cutting customer reporting time by 85%.</li>
</ul>
${PAGE_BREAK_HTML}
<h3>Software Engineer — Kestrel Labs (2017 – 2020)</h3>
<ul>
  <li>Shipped collaborative rich-text editing tools, inline comment threads, and named version history across desktop and mobile web.</li>
  <li>Migrated legacy REST polling to binary WebSocket sync, lowering server bandwidth usage by 54% while enabling offline edit recovery.</li>
  <li>Partnered with Customer Engineering to onboard 40+ enterprise accounts with custom SSO and audit-log requirements.</li>
</ul>
<h2>Core Technical Skills</h2>
<table>
  <thead>
    <tr><th>Domain</th><th>Technologies &amp; Expertise</th></tr>
  </thead>
  <tbody>
    <tr><td>Languages</td><td>TypeScript, Rust, Go, SQL, Kotlin, HTML/CSS</td></tr>
    <tr><td>Real-Time &amp; Storage</td><td>Yjs / YATA CRDTs, WebSockets, SQLite / PostgreSQL, IndexedDB, Snapshot Compaction</td></tr>
    <tr><td>Frontend &amp; Editors</td><td>React 19, ProseMirror / TipTap, Virtualized Grids, SVG Canvas, Tailwind CSS, Accessibility</td></tr>
    <tr><td>Security &amp; Ops</td><td>JWT / OAuth 2.0, RBAC, HTML/CSV Sanitization, Docker, CI/CD, Performance Profiling</td></tr>
  </tbody>
</table>
<h2>Selected Publications &amp; Talks</h2>
<ul>
  <li><strong>“Offline-First Office Suites Without Operational Transformation”</strong> — Systems at Scale Conference, 2026.</li>
  <li><strong>“Defending Document Export Pipelines Against Formula Injection”</strong> — Web Security Workshop, 2024.</li>
</ul>
<h2>Education &amp; Languages</h2>
<p><strong>B.S. in Computer Science</strong> — University of California, Berkeley &nbsp;·&nbsp; 2013 – 2017 (Cum Laude)<br/><strong>Languages:</strong> English (Native), German (Fluent)</p>`,

  'doc-resume-modern': `<h1>Maya Chen</h1>
<p><strong>Senior Product Designer · Design Systems &amp; Productivity</strong><br/>New York, NY &nbsp;·&nbsp; maya@workdesk.app &nbsp;·&nbsp; mayachen.design &nbsp;·&nbsp; linkedin.com/in/mayachen</p>
<hr/>
<h2>Design Philosophy</h2>
<p>Product designer with 8+ years crafting calm, high-density productivity tools and scalable cross-platform design systems. I pair qualitative user research with typographic rigor and hands-on prototyping to make complex collaborative workflows feel effortless on both desktop and mobile.</p>
<h2>Selected Case Studies &amp; Impact</h2>
<table>
  <thead>
    <tr><th>Project</th><th>Role</th><th>Scope</th><th>Measurable Outcome</th></tr>
  </thead>
  <tbody>
    <tr><td>Workdesk Suite Redesign</td><td>Lead Designer</td><td>Docs, Sheets, Slides, Forms</td><td>+34% weekly active editors; −40% toolbar clutter</td></tr>
    <tr><td>Mobile Formatting Bar</td><td>Systems Designer</td><td>iOS / Android / WebView</td><td>Raised mobile edit completion from 48% to 79%</td></tr>
    <tr><td>Editorial Slide Themes</td><td>Visual Designer</td><td>5 curated 16:9 palettes</td><td>Adopted in 68% of newly created customer decks</td></tr>
    <tr><td>Forms Branching Map</td><td>Interaction Designer</td><td>Logic &amp; quiz grading UX</td><td>Cut branching setup errors by 52% in usability tests</td></tr>
  </tbody>
</table>
<h2>Experience</h2>
<h3>Senior Product Designer — Workdesk (2022 – Present)</h3>
<ul>
  <li>Defined the unified visual grammar, color tokens, and typography hierarchy across four collaborative editors.</li>
  <li>Established a 120-component accessible design system with engineering, achieving WCAG AA contrast across every surface.</li>
  <li>Facilitated quarterly usability testing sessions with 60+ enterprise operators to prioritize keyboard navigation and template discovery.</li>
</ul>
${PAGE_BREAK_HTML}
<h3>Product Designer — Solstice Studio (2019 – 2022)</h3>
<ul>
  <li>Led end-to-end research, wireframing, prototyping, and launch for collaborative financial reporting dashboards serving 12,000+ analysts.</li>
  <li>Redesigned the onboarding funnel and starter gallery, improving day-7 workspace activation by 27%.</li>
  <li>Mentored two junior designers through weekly critique rituals and interactive component handoffs.</li>
</ul>
<h3>UI/UX Designer — Harbor Digital (2017 – 2019)</h3>
<ul>
  <li>Delivered responsive web applications, interactive brand guidelines, and editorial marketing sites for B2B software clients.</li>
</ul>
<h2>Capabilities &amp; Tooling</h2>
<table>
  <thead>
    <tr><th>Area</th><th>Tools &amp; Methods</th></tr>
  </thead>
  <tbody>
    <tr><td>Design &amp; Motion</td><td>Figma, Variables &amp; Design Tokens, Framer, Interactive Prototyping, Typography</td></tr>
    <tr><td>Research &amp; Strategy</td><td>Moderated Interviews, Card Sorting, Journey Mapping, Usability Benchmarking</td></tr>
    <tr><td>Frontend Fluency</td><td>HTML/CSS, Tailwind CSS, React Basics, Accessibility Audits (ARIA / Keyboard)</td></tr>
  </tbody>
</table>
<h2>Speaking, Mentoring &amp; Education</h2>
<ul>
  <li><strong>Guest Speaker:</strong> “Calm Interfaces for High-Frequency Editors” — Design Systems Week, 2025.</li>
  <li><strong>Mentor:</strong> ADPList (40+ portfolio reviews for early-career product designers).</li>
</ul>
<p><strong>B.F.A. in Interaction Design</strong> — Rhode Island School of Design &nbsp;·&nbsp; 2013 – 2017</p>`,

  'doc-cover-letter': `<h1>Paul Rheinert</h1>
<p>San Francisco, CA &nbsp;·&nbsp; paul@workdesk.app &nbsp;·&nbsp; +1 (415) 555-0194 &nbsp;·&nbsp; github.com/prheinert</p>
<hr/>
<p>December 22, 2026</p>
<p><strong>Hiring Committee · Platform Engineering</strong><br/>Meridian Workspace<br/>548 Market Street, Suite 400<br/>San Francisco, CA 94104</p>
<p><strong>Subject: Application for Principal Platform Engineer</strong></p>
<p>Dear Hiring Committee,</p>
<p>I am excited to apply for the Principal Platform Engineer role at Meridian Workspace. Over the past ten years, I have focused on building fast, resilient collaborative software—combining client-side document models, conflict-free CRDT synchronization, and high-trust storage systems relied upon by hundreds of thousands of daily collaborators.</p>
<p>A few outcomes from my recent leadership work that align directly with Meridian’s roadmap include:</p>
<ul>
  <li><strong>Unified Real-Time Architecture:</strong> Designed a shared Yjs sync layer supporting rich-text Docs, formula Sheets, 16:9 Slides, and Forms on one deterministic persistence and role-enforcement model.</li>
  <li><strong>Dramatic Performance Gains:</strong> Reduced median cold document open latency by <strong>62%</strong> through incremental binary snapshot compaction and IndexedDB local caching.</li>
  <li><strong>Enterprise Security &amp; Trust:</strong> Hardened WebSocket collaboration gateways, eliminated unauthorized edits via server-side RBAC, and introduced sanitized <code>.docx</code>, <code>.xlsx</code>, <code>.pptx</code>, and CSV export pipelines.</li>
</ul>
<table>
  <thead>
    <tr><th>Meridian Priority</th><th>Relevant Experience</th></tr>
  </thead>
  <tbody>
    <tr><td>Offline-First Reliability</td><td>Shipped 99.98% WebSocket sync success with seamless reconnect merges</td></tr>
    <tr><td>Cross-Platform Parity</td><td>Mentored engineers spanning React web, Node.js gateways, and Android WebViews</td></tr>
    <tr><td>Developer Craft &amp; Mentorship</td><td>Established RFC review practices, automated contract tests, and clear design docs</td></tr>
  </tbody>
</table>
<p>I deeply admire Meridian’s commitment to local-first craft and open standards. I would welcome the opportunity to discuss how my background in sync architecture, performance engineering, and technical leadership can help accelerate your 2027 platform milestones.</p>
<p>Thank you for your time and consideration.</p>
<p>Warm regards,<br/><strong>Paul Rheinert</strong><br/>Staff Software Engineer &amp; Technical Lead</p>`,

  'doc-brief': `<img src="/src/assets/images/doc_banner_workspace_1797803909500.jpg" alt="Minimalist desk notebook" />
<h1>Q4 Platform Architecture Brief</h1>
<p><strong>Owner:</strong> Paul Rheinert &nbsp;·&nbsp; <strong>Stakeholders:</strong> Maya Chen, Devon Brooks, Samira Patel &nbsp;·&nbsp; <strong>Status:</strong> In Review &nbsp;·&nbsp; <strong>Target:</strong> December 2026</p>
<h2>1. Executive Summary</h2>
<p>Unify document editing, formula spreadsheets, presentation canvases, and structured forms on a single conflict-free collaborative core. Every file syncs incrementally over WebSockets while maintaining full offline resilience inside the browser and companion Android apps—eliminating duplicated sync infrastructure and reducing long-term maintenance costs.</p>
<h2>2. Scope Boundaries</h2>
<table>
  <thead>
    <tr><th>In Scope (Q4 Release)</th><th>Out of Scope (Deferred to Q1+)</th></tr>
  </thead>
  <tbody>
    <tr><td>Shared Yjs CRDT sync, IndexedDB offline cache, and snapshot compaction</td><td>Real-time video or audio calling inside documents</td></tr>
    <tr><td>Role-based access checks on every REST mutation and WebSocket write frame</td><td>External enterprise SCIM directory provisioning</td></tr>
    <tr><td>Multi-format export/import (.docx, .xlsx, .pptx, .csv, .md, PDF)</td><td>Third-party plugin marketplace &amp; custom macros</td></tr>
    <tr><td>Live Forms response sync directly into workspace Sheets</td><td>Server-side headless LibreOffice PDF rendering</td></tr>
  </tbody>
</table>
<h2>3. Key Milestones &amp; Ownership</h2>
<table>
  <thead>
    <tr><th>Phase</th><th>Deliverable</th><th>Target</th><th>Owner</th><th>Status</th></tr>
  </thead>
  <tbody>
    <tr><td>M1</td><td>Yjs sync gateway, snapshots &amp; Docs pagination</td><td>Week 3</td><td>Core Sync</td><td>Complete</td></tr>
    <tr><td>M2</td><td>Live cursors, outline sidebar &amp; version history</td><td>Week 5</td><td>Docs Team</td><td>Complete</td></tr>
    <tr><td>M3</td><td>Virtualized formula grid, autocomplete &amp; charts</td><td>Week 8</td><td>Sheets Team</td><td>In Progress</td></tr>
    <tr><td>M4</td><td>16:9 slide canvas, themes &amp; presenter view</td><td>Week 11</td><td>Slides Team</td><td>Planned</td></tr>
    <tr><td>M5</td><td>Forms branching rules, quiz grading &amp; Sheets sync</td><td>Week 12</td><td>Forms Team</td><td>In Progress</td></tr>
  </tbody>
</table>
${PAGE_BREAK_HTML}
<h2>4. Risk Register &amp; Mitigations</h2>
<table>
  <thead>
    <tr><th>Risk</th><th>Severity</th><th>Mitigation Strategy</th></tr>
  </thead>
  <tbody>
    <tr><td>Large Y.Doc histories inflating memory on cold open</td><td>High</td><td>Auto-compact every 200 updates or 5 idle minutes into binary snapshots</td></tr>
    <tr><td>Formula injection in exported CSV / Excel files</td><td>High</td><td>Prefix dangerous leading characters (<code>=</code>, <code>+</code>, <code>-</code>, <code>@</code>) before download</td></tr>
    <tr><td>Offline edits diverging after extended airplane mode</td><td>Medium</td><td>Run automated 3-client CRDT convergence fuzz tests in CI before launch</td></tr>
  </tbody>
</table>
<h2>5. Success Metrics (KPIs)</h2>
<table>
  <thead>
    <tr><th>Metric</th><th>Current Baseline</th><th>Q4 Target</th></tr>
  </thead>
  <tbody>
    <tr><td>Cold document open latency (p50)</td><td>920 ms</td><td>&lt; 350 ms</td></tr>
    <tr><td>WebSocket sync success rate</td><td>99.2%</td><td>&ge; 99.98%</td></tr>
    <tr><td>Template-driven file creation share</td><td>31%</td><td>&ge; 55%</td></tr>
  </tbody>
</table>
<h2>6. Pre-Launch Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Verify CRDT byte-identical convergence across three offline clients</div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Enforce role-based permissions on every WebSocket sync message</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Run multi-format export round-trip checks (.docx, .xlsx, .pptx, PDF)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Complete mobile viewport formatting bar &amp; accessibility review</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Publish operator runbook and backup/restore verification guide</div></li>
</ul>
<blockquote>“Every editor is a thin, domain-specific view over one shared, conflict-free document engine.”</blockquote>
<h2>7. Open Questions</h2>
<ul>
  <li>Should private documents enforce viewer-only gates on comment and version-history read endpoints when SSO is active?</li>
  <li>What retention window should apply to unnamed auto-compacted snapshots beyond the 40-snapshot cap?</li>
</ul>`,

  'doc-notes': `<h1>Weekly Product &amp; Engineering Sync</h1>
<table>
  <thead>
    <tr><th>Date</th><th>Facilitator</th><th>Note Taker</th><th>Next Sync</th></tr>
  </thead>
  <tbody>
    <tr><td>December 22, 2026</td><td>Paul Rheinert</td><td>Maya Chen</td><td>December 29, 2026 · 10:00 AM</td></tr>
  </tbody>
</table>
<p><strong>Attendees:</strong> Paul Rheinert, Maya Chen, Devon Brooks, Samira Patel &nbsp;·&nbsp; <strong>Absent:</strong> None</p>
<h2>1. Check-In &amp; Previous Action Review</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Ship formula autocomplete tooltip for SUM, AVERAGE, COUNT, and IF (Devon)</div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Add fixed US Letter / A4 pagination &amp; manual page breaks to Docs (Paul)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Finalize accessibility contrast tokens for Forms purple theme (Maya)</div></li>
</ul>
<h2>2. Timed Agenda &amp; Discussion Notes</h2>
<ol>
  <li><strong>Spreadsheet Performance (10 min):</strong> Reviewed formula engine benchmarks on 50k virtual rows. Recalculation stayed under 180 ms; agreed to prioritize cross-sheet dependency caching next sprint.</li>
  <li><strong>Template Enrichment Rollout (15 min):</strong> Audited every starter in Docs, Sheets, Slides, and Forms. Confirmed multi-tab Sheets workbooks, 6–7 slide decks, and branching quiz templates provide complete working examples out of the box.</li>
  <li><strong>Presenter View &amp; Export QA (10 min):</strong> Walked through speaker notes sync and <code>.pptx</code> / <code>.docx</code> export tests. No regressions found on tables or chart images.</li>
  <li><strong>Forms Quiz Feedback (10 min):</strong> Fixed partial-credit rounding edge case and verified respondent links strip private answer keys cleanly.</li>
</ol>
<h2>3. Decisions Log</h2>
<table>
  <thead>
    <tr><th>Decision</th><th>Owner</th><th>Rationale</th></tr>
  </thead>
  <tbody>
    <tr><td>Adopt US Letter as default paged size with A4 toggle in View menu</td><td>Paul</td><td>Matches majority of starter resumes while keeping EU A4 one click away</td></tr>
    <tr><td>Link Forms live into workspace Sheets on demand</td><td>Samira</td><td>Keeps summary analytics fast without forcing extra files for simple polls</td></tr>
    <tr><td>Defer external Drive integration into separate repo phase</td><td>Maya</td><td>Keeps Workdesk core stable while API contract matures</td></tr>
  </tbody>
</table>
<h2>4. New Action Items</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><strong>Maya:</strong> Review enriched template thumbnails in light and mobile views (Due: Dec 24)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><strong>Devon:</strong> Share updated Q4 pipeline forecast sheet with leadership (Due: Dec 26)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><strong>Paul:</strong> Prototype Yjs relative-position comment anchors for Docs (Due: Jan 5)</div></li>
</ul>
<h2>5. Parking Lot / Next Meeting</h2>
<ul>
  <li>Confirm snapshot retention policy for high-churn shared spreadsheets.</li>
  <li>Evaluate read-permission enforcement on version-history endpoints for private docs.</li>
</ul>`,

  'doc-spec': `<h1>RFC-042: Collaborative Document Sync &amp; Snapshot Architecture</h1>
<table>
  <thead>
    <tr><th>Author</th><th>Status</th><th>Reviewers</th><th>Target Release</th></tr>
  </thead>
  <tbody>
    <tr><td>Paul Rheinert</td><td>Draft · Open for Comments</td><td>Core Sync, Security, Mobile</td><td>Q1 2027</td></tr>
  </tbody>
</table>
<h2>1. Overview &amp; Problem Statement</h2>
<p>Collaborative documents must support instant typing, deterministic offline merging, granular role enforcement, and reliable historical recovery without relying on server-rendered tiles or fragile operational transformation transforms.</p>
<h3>Goals</h3>
<ul>
  <li>Sub-50 ms local typing latency with immediate persistence to browser IndexedDB.</li>
  <li>Conflict-free multi-client convergence over WebSockets using binary Yjs state vectors.</li>
  <li>Bounded cold-open times via automatic compaction of incremental update logs into snapshots.</li>
</ul>
<h3>Non-Goals</h3>
<ul>
  <li>Server-side collaborative editing through headless LibreOffice workers.</li>
  <li>Replacing structured ProseMirror schemas with an unconstrained canvas model.</li>
</ul>
<h2>2. System Architecture &amp; Data Model</h2>
<p>Clients maintain a local <code>Y.Doc</code> synchronized through <code>/ws/docs/:id</code>. Ephemeral presence (cursors, selections, active user badges) travels over the Yjs Awareness protocol without polluting persistent history.</p>
<pre><code>doc_meta(id, kind, schema_version, title, owner_email, latest_snapshot_id, update_count)
doc_update(id, doc_id, update_bin, actor, ts)
doc_snapshot(id, doc_id, state_bin, up_to_update_id, name, created_by, ts, size_bytes)
comment_thread(id, doc_id, anchor_text, anchor_ref, status, created_by, ts)</code></pre>
<h2>3. Gateway API Contract</h2>
<table>
  <thead>
    <tr><th>Method</th><th>Endpoint</th><th>Min Role</th><th>Description</th></tr>
  </thead>
  <tbody>
    <tr><td><code>GET</code></td><td><code>/api/docs/:id</code></td><td>viewer</td><td>Fetch document metadata and caller’s effective role</td></tr>
    <tr><td><code>PATCH</code></td><td><code>/api/docs/:id</code></td><td>editor</td><td>Update title, starred state, or trash status</td></tr>
    <tr><td><code>PUT</code></td><td><code>/api/docs/:id/permissions</code></td><td>editor</td><td>Replace collaborator sharing list and roles</td></tr>
    <tr><td><code>POST</code></td><td><code>/api/docs/:id/versions</code></td><td>editor</td><td>Persist a named binary Y.Doc snapshot</td></tr>
    <tr><td><code>POST</code></td><td><code>/api/docs/:id/versions/:sid/restore</code></td><td>editor</td><td>Restore historical snapshot as a new version</td></tr>
    <tr><td><code>WS</code></td><td><code>/ws/docs/:id?token=...</code></td><td>viewer / editor</td><td>Binary sync steps 1–2, incremental updates &amp; awareness</td></tr>
  </tbody>
</table>
${PAGE_BREAK_HTML}
<h2>4. Security &amp; Threat Model</h2>
<ul>
  <li><strong>Room Authorization:</strong> Validate JWT bearer tokens on upgrade (reject invalid tokens with <code>401</code>) and block <code>messageYjsUpdate</code> / <code>messageYjsSyncStep2</code> frames from <code>viewer</code> or <code>commenter</code> sessions.</li>
  <li><strong>Payload Bounds:</strong> Enforce a 2 MB maximum binary update size, 16 KB awareness payload cap, and 60 messages/second sliding-window rate limit per socket.</li>
  <li><strong>Input &amp; Export Safety:</strong> Sanitize imported HTML via strict DOMPurify allowlists, restrict external URLs to <code>http/https</code>, and prefix spreadsheet formula characters (<code>=</code>, <code>+</code>, <code>-</code>, <code>@</code>) in CSV exports.</li>
</ul>
<h2>5. Rollout Plan &amp; Rollback Criteria</h2>
<table>
  <thead>
    <tr><th>Phase</th><th>Audience</th><th>Duration</th><th>Exit Criteria</th></tr>
  </thead>
  <tbody>
    <tr><td>Alpha</td><td>Internal engineering</td><td>1 week</td><td>Zero divergence across offline reconnect harness</td></tr>
    <tr><td>Beta</td><td>20% of active workspaces</td><td>2 weeks</td><td>p95 cold open &lt; 600 ms; error rate &lt; 0.05%</td></tr>
    <tr><td>GA</td><td>100% of workspaces</td><td>Ongoing</td><td>Sustained 99.98% sync uptime over 14 days</td></tr>
  </tbody>
</table>
<p><strong>Rollback Trigger:</strong> Revert gateway image and restore latest snapshot compaction checkpoint if snapshot restore failures exceed 0.5% or malformed frame drops spike above baseline.</p>
<h2>6. Testing Strategy</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Unit tests covering document validation, sanitization, and pagination math</div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Integration tests verifying WebSocket 401 rejection and viewer write-blocking</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Load test 50 concurrent editors typing rapidly into a single room</div></li>
</ul>
<h2>7. Open Decisions</h2>
<ul>
  <li>Migrate base64 snapshots from JSON store into SQLite BLOBs or S3-compatible object storage for multi-instance deployments.</li>
  <li>Adopt Yjs <code>RelativePosition</code> encodings for comment threads so anchors survive edits above them.</li>
</ul>`,
};
