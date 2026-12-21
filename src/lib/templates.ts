import type { TemplateItem } from './types.ts';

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
    subtitle: 'Classic structured CV',
    description: 'A recruiter-ready single-column resume structured for leadership, engineering, and product roles with measurable impact lines and clean hierarchy.',
    category: 'resume',
    accent: '#1A73E8',
    metaSummary: '1–2 pages · Export PDF, .docx',
    highlights: ['Header contact bar & executive summary', 'Quantified experience bullets table', 'Skills matrix & education section'],
    previewVariant: 'resume',
    featured: true,
  },
  {
    id: 'doc-resume-modern',
    kind: 'doc',
    name: 'Product Designer Resume',
    subtitle: 'Editorial creative CV',
    description: 'A crisp modern resume template designed for designers, researchers, and creative leads highlighting selected case studies and tool fluency.',
    category: 'resume',
    accent: '#1A73E8',
    metaSummary: '1 page · Export PDF, .docx',
    highlights: ['Clean summary & portfolio links', 'Selected project impact highlights', 'Tools, methods & speaking ledger'],
    previewVariant: 'resume-modern',
  },
  {
    id: 'doc-cover-letter',
    kind: 'doc',
    name: 'Executive Cover Letter',
    subtitle: 'Matched application letter',
    description: 'A crisp one-page cover letter paired visually with the Executive Resume, structured around a clear hook, measurable wins, and confident closing call to action.',
    category: 'resume',
    accent: '#0B57D0',
    metaSummary: '1 page · Export PDF, .docx',
    highlights: ['Clean recipient & date header', 'Role-fit narrative with quantified proof', 'Editable signature block'],
    previewVariant: 'cover-letter',
  },

  // Financial Budgets (Sheets)
  {
    id: 'sheet-budget',
    kind: 'sheet',
    name: 'Quarterly Financial Budget',
    subtitle: 'Formulas & variance chart',
    description: 'Track planned versus actual department spend across quarters with automatic variance formulas, conditional over-budget alerts, and cross-sheet executive rollups.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '2 sheets · 2 charts · Live formulas',
    highlights: ['SUM, AVERAGE, IFERROR & COUNTIF formulas', 'Conditional highlight for negative variance', 'Cross-sheet Executive Summary tab'],
    previewVariant: 'budget',
    featured: true,
  },
  {
    id: 'sheet-pnl',
    kind: 'sheet',
    name: 'Annual P&L & Cash Flow',
    subtitle: 'Gross margin & EBITDA',
    description: 'A 4-quarter income statement starter built for startups and operators with automated revenue totals, gross margin percentages, operating expenses, and net income charts.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '1 statement sheet · Bar & line charts',
    highlights: ['Quarterly revenue, COGS & OpEx rollup', 'Automatic gross & operating margin %', 'Net cash flow trend visualization'],
    previewVariant: 'pnl',
  },
  {
    id: 'sheet-personal-budget',
    kind: 'sheet',
    name: 'Personal Monthly Budget',
    subtitle: 'Income, spend & savings',
    description: 'Organize monthly income, fixed housing bills, discretionary spending, and savings targets with instant savings-rate calculations and a category breakdown chart.',
    category: 'finance',
    accent: '#0F9D58',
    metaSummary: '1 sheet · Pie chart · Auto totals',
    highlights: ['Fixed vs variable expense tracking', 'Automatic monthly surplus & savings %', 'Interactive expense share pie chart'],
    previewVariant: 'personal',
  },

  // Pitch Decks (Slides)
  {
    id: 'slide-series-a',
    kind: 'slide',
    name: 'Series A Pitch Deck',
    subtitle: '6-slide investor story',
    description: 'A polished investor presentation following a proven narrative arc: vision cover, market problem, product solution, traction KPIs, business model, and funding roadmap.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '6 slides · Dark editorial cover · Notes',
    highlights: ['Built-in speaker notes for every slide', 'Problem, Solution & Traction layouts', 'Ready for fullscreen presenter view'],
    previewVariant: 'series-a',
    featured: true,
  },
  {
    id: 'slide-pitch',
    kind: 'slide',
    name: 'Product Overview Deck',
    subtitle: '5-slide editorial deck',
    description: 'Present product architecture, core differentiators, and rollout strategy cleanly with photography-backed covers and balanced card layouts.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '5 slides · Editorial imagery · Notes',
    highlights: ['Full-bleed architectural cover slide', 'Three-pillar comparison layout', 'Offline-first roadmap closing'],
    previewVariant: 'overview',
  },
  {
    id: 'slide-proposal',
    kind: 'slide',
    name: 'Client Proposal Deck',
    subtitle: '4-slide sales pitch',
    description: 'Win stakeholder alignment with a structured client proposal covering executive goals, project scope, delivery milestones, and transparent investment tiers.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '4 slides · Warm theme · Export .pptx',
    highlights: ['Executive summary & objectives', 'Deliverable scope & milestone split', 'Clear investment & next steps slide'],
    previewVariant: 'proposal',
  },
  {
    id: 'slide-review',
    kind: 'slide',
    name: 'Quarterly Business Review',
    subtitle: 'KPI highlights & roadmap',
    description: 'A dark-studio leadership review deck crafted to walk through quarterly wins, key metrics, lessons learned, and upcoming team priorities.',
    category: 'deck',
    accent: '#E37400',
    metaSummary: '2+ slides · Slate Studio theme',
    highlights: ['High-contrast executive title cover', 'Two-column comparison breakdown', 'Easy to duplicate and expand'],
    previewVariant: 'review',
  },
  {
    id: 'slide-roadmap',
    kind: 'slide',
    name: 'Product Launch Roadmap',
    subtitle: '4-slide release timeline',
    description: 'Share quarterly launch phases, engineering milestones, go-to-market ownership, and launch readiness metrics in one clean visual narrative.',
    category: 'planning',
    accent: '#C2591A',
    metaSummary: '4 slides · Product imagery · Notes',
    highlights: ['Visual Q1–Q4 timeline slide', 'Cross-functional launch owners grid', 'Ready-to-present launch criteria'],
    previewVariant: 'roadmap',
  },

  // Planning & Ops
  {
    id: 'doc-brief',
    kind: 'doc',
    name: 'Project Brief',
    subtitle: 'Goals, milestones & risks',
    description: 'Align cross-functional teams before kickoff with objective framing, milestone tables, an interactive launch checklist, and embedded imagery.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: 'Structured doc · Table & checklist',
    highlights: ['Editorial cover banner image', 'Milestone owner table', 'Interactive pre-launch task list'],
    previewVariant: 'brief',
  },
  {
    id: 'doc-notes',
    kind: 'doc',
    name: 'Meeting Notes',
    subtitle: 'Agenda & action checklist',
    description: 'Capture recurring sync discussions, key decisions, and assigned follow-up checkboxes with live multi-user editing.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: 'Structured doc · Task checkboxes',
    highlights: ['Numbered agenda section', 'Interactive action item checklist', 'Ready for @mentions & comments'],
    previewVariant: 'notes',
  },
  {
    id: 'doc-spec',
    kind: 'doc',
    name: 'Technical Spec',
    subtitle: 'Architecture & scope',
    description: 'Document system boundaries, database schemas, security constraints, and measurable acceptance criteria before writing code.',
    category: 'planning',
    accent: '#1A73E8',
    metaSummary: 'Structured doc · Code block ready',
    highlights: ['Monospace schema block', 'Security requirements checklist', 'Outline-friendly heading hierarchy'],
    previewVariant: 'spec',
  },
  {
    id: 'sheet-sales',
    kind: 'sheet',
    name: 'Pipeline Tracker',
    subtitle: 'Stages, totals & SUMIF',
    description: 'Forecast revenue accurately with probability-weighted ARR formulas, segment rollups via SUMIF, and commit deal counters.',
    category: 'planning',
    accent: '#0F9D58',
    metaSummary: '1 sheet · Bar chart · SUMIF formulas',
    highlights: ['Probability-weighted ARR math', 'SUMIF by segment & COUNTIF stage', 'Live weighted ARR bar chart'],
    previewVariant: 'pipeline',
  },
  {
    id: 'sheet-schedule',
    kind: 'sheet',
    name: 'Project Schedule',
    subtitle: 'Tasks, owners & progress',
    description: 'Coordinate sprint tasks, owners, estimated hours, and completion percentages with automated totals and average progress.',
    category: 'planning',
    accent: '#0F9D58',
    metaSummary: '1 sheet · Auto progress rollup',
    highlights: ['Task owner & status columns', 'Automatic SUM hours & AVG progress', 'Frozen header row for scrolling'],
    previewVariant: 'schedule',
  },

  // Forms
  {
    id: 'form-contact',
    kind: 'form',
    name: 'Contact Information',
    subtitle: 'Email validation & routing',
    description: 'Collect names, verified email addresses, inquiry topics, preferred contact methods, and open comments in one clean form.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: '5 questions · Email & length validation',
    highlights: ['Built-in email format check', 'Dropdown inquiry routing', 'Ready to link live to Sheets'],
    previewVariant: 'form-contact',
    featured: true,
  },
  {
    id: 'form-rsvp',
    kind: 'form',
    name: 'Event RSVP',
    subtitle: 'Conditional section branching',
    description: 'Ask guests if they can attend and automatically branch into guest count, arrival time, and dietary choices—or skip directly to a recap note.',
    category: 'form',
    accent: '#009688',
    metaSummary: '3 sections · Branching · Integer check',
    highlights: ['Go to section based on answer', 'Guest count validation (1–5)', 'Time & dietary checkbox options'],
    previewVariant: 'form-rsvp',
    featured: true,
  },
  {
    id: 'form-feedback',
    kind: 'form',
    name: 'Customer Feedback',
    subtitle: 'Scale & matrix grid survey',
    description: 'Measure satisfaction with a linear scale, rate multiple product areas in a grid, track weekly feature use, and gather open improvement ideas.',
    category: 'form',
    accent: '#3F51B5',
    metaSummary: 'Linear scale · MC & checkbox grids',
    highlights: ['1–5 satisfaction distribution chart', 'Multiple-choice & checkbox grids', 'Instant Recharts summary view'],
    previewVariant: 'form-feedback',
  },
  {
    id: 'form-quiz',
    kind: 'form',
    name: 'Pop Quiz',
    subtitle: 'Auto-graded with answer key',
    description: 'A ready-to-run quiz with point values, answer keys, instant feedback, shuffled options, and a manually graded long-answer question.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: 'Quiz mode · 30 points · Auto-grading',
    highlights: ['Instant or manual score release', 'Correct & incorrect feedback text', 'Score distribution analytics'],
    previewVariant: 'form-quiz',
    featured: true,
  },
];

export const DOC_TEMPLATE_HTML: Record<string, string> = {
  'doc-blank': '<p></p>',
  'doc-resume': `<h1>Paul Rheinert</h1>
<p><strong>Staff Software Engineer &amp; Technical Lead</strong><br/>San Francisco, CA &nbsp;·&nbsp; paul@workdesk.app &nbsp;·&nbsp; github.com/prheinert &nbsp;·&nbsp; linkedin.com/in/prheinert</p>
<hr/>
<h2>Summary</h2>
<p>Systems-focused engineering leader with 10+ years designing collaborative web platforms, real-time sync engines, and cross-platform developer tools. Proven track record shipping reliable, low-latency products adopted by hundreds of thousands of teams.</p>
<h2>Experience</h2>
<h3>Staff Software Engineer — Meridian Workspace (2023 – Present)</h3>
<ul>
  <li>Architected a unified CRDT document, spreadsheet, and presentation core serving 180k daily active collaborators with 99.98% sync reliability.</li>
  <li>Reduced median document open latency by 62% through incremental snapshot compaction and local IndexedDB pre-warming.</li>
  <li>Mentored a 9-person platform team across web, hybrid Android WebView, and export security sandboxing.</li>
</ul>
<h3>Senior Software Engineer — Northwind Systems (2020 – 2023)</h3>
<ul>
  <li>Designed and delivered a virtualized spreadsheet calculation engine processing 100k+ dependent formulas in under 180 ms.</li>
  <li>Led role-based access control hardening for WebSocket collaboration channels, eliminating unauthorized state mutations.</li>
  <li>Built automated <code>.docx</code>, <code>.xlsx</code>, and <code>.pptx</code> export pipelines reducing customer reporting workflows from hours to seconds.</li>
</ul>
<h3>Software Engineer — Kestrel Labs (2017 – 2020)</h3>
<ul>
  <li>Shipped collaborative editing tools, inline anchored comments, and structured revision history across desktop and mobile web.</li>
</ul>
<h2>Core Skills</h2>
<table>
  <thead>
    <tr><th>Area</th><th>Technologies &amp; Expertise</th></tr>
  </thead>
  <tbody>
    <tr><td>Languages</td><td>TypeScript, Rust, Go, SQL, HTML/CSS</td></tr>
    <tr><td>Real-Time &amp; Storage</td><td>Yjs / CRDTs, WebSockets, PostgreSQL, IndexedDB, Snapshot Compaction</td></tr>
    <tr><td>Frontend</td><td>React, ProseMirror / TipTap, Virtualized Grids, SVG Canvas, Accessibility</td></tr>
  </tbody>
</table>
<h2>Education</h2>
<p><strong>B.S. Computer Science</strong> — University of California, Berkeley &nbsp;·&nbsp; 2013 – 2017</p>`,
  'doc-resume-modern': `<h1>Maya Chen</h1>
<p><strong>Senior Product Designer</strong> &nbsp;·&nbsp; New York, NY &nbsp;·&nbsp; maya@workdesk.app &nbsp;·&nbsp; mayachen.design</p>
<hr/>
<h2>About</h2>
<p>Product designer crafting calm, high-density productivity software and scalable design systems. Focused on clarity, typographic rigor, and accessible cross-device workflows.</p>
<h2>Selected Impact</h2>
<table>
  <thead>
    <tr><th>Project</th><th>Role</th><th>Outcome</th></tr>
  </thead>
  <tbody>
    <tr><td>Workdesk Suite Redesign</td><td>Lead Designer</td><td>+34% weekly active editors; cut toolbar clutter by 40%</td></tr>
    <tr><td>Mobile Formatting Bar</td><td>Systems Designer</td><td>Raised mobile edit completion rate from 48% to 79%</td></tr>
    <tr><td>Editorial Slide Themes</td><td>Visual Designer</td><td>Adopted in 68% of newly created customer pitch decks</td></tr>
  </tbody>
</table>
<h2>Experience</h2>
<h3>Senior Product Designer — Workdesk (2022 – Present)</h3>
<ul>
  <li>Defined the visual language and interaction grammar across Docs, Sheets, and Slides editors.</li>
  <li>Partnered with engineering to deliver keyboard-first navigation and WCAG AA contrast compliance across 120+ components.</li>
</ul>
<h3>Product Designer — Solstice Studio (2019 – 2022)</h3>
<ul>
  <li>Led end-to-end research, prototyping, and launch for collaborative reporting dashboards serving enterprise finance teams.</li>
</ul>
<h2>Capabilities &amp; Education</h2>
<p><strong>Tools:</strong> Figma, Prototyping, HTML/CSS, Design Tokens, User Research<br/><strong>Education:</strong> B.F.A. Interaction Design — Rhode Island School of Design</p>`,
  'doc-cover-letter': `<h1>Paul Rheinert</h1>
<p>San Francisco, CA &nbsp;·&nbsp; paul@workdesk.app &nbsp;·&nbsp; December 21, 2026</p>
<hr/>
<p><strong>Hiring Committee</strong><br/>Meridian Workspace<br/>San Francisco, CA</p>
<p>Dear Hiring Committee,</p>
<p>I am excited to apply for the Principal Platform Engineer role at Meridian Workspace. Over the past ten years, I have built real-time collaborative editors, offline-first sync protocols, and high-trust enterprise storage systems used by hundreds of thousands of daily collaborators.</p>
<p>At my previous organization, I led the migration of our document, spreadsheet, and presentation tools onto a shared CRDT core—cutting median open latency by 62% and lifting offline edit reliability to 99.98%. Just as importantly, I partnered closely with product design and security engineering to ship accessible, keyboard-first workflows with end-to-end export safety.</p>
<p>I admire Meridian’s focus on local-first craft and would welcome the chance to discuss how my background can accelerate your 2027 platform roadmap.</p>
<p>Warm regards,<br/><strong>Paul Rheinert</strong></p>`,
  'doc-brief': `<img src="/src/assets/images/doc_banner_workspace_1797803909500.jpg" alt="Minimalist desk notebook" />
<h1>Q4 Platform Architecture Brief</h1>
<p><strong>Owner:</strong> Paul Rheinert &nbsp;·&nbsp; <strong>Status:</strong> In review &nbsp;·&nbsp; <strong>Target:</strong> December 2026</p>
<h2>1. Objective</h2>
<p>Unify document editing, formula spreadsheets, and presentation canvases on a single conflict-free collaborative core. Every document syncs incrementally over WebSockets while maintaining full offline resilience inside the browser and hybrid mobile shell.</p>
<h2>2. Key Milestones</h2>
<table>
  <thead>
    <tr><th>Phase</th><th>Deliverable</th><th>Target</th><th>Owner</th></tr>
  </thead>
  <tbody>
    <tr><td>M1</td><td>Yjs sync server, snapshots &amp; Docs MVP</td><td>Week 3</td><td>Core Sync</td></tr>
    <tr><td>M2</td><td>Live cursors, anchored comments &amp; version history</td><td>Week 5</td><td>Docs Team</td></tr>
    <tr><td>M3</td><td>Virtualized formula grid &amp; core functions</td><td>Week 8</td><td>Sheets Team</td></tr>
    <tr><td>M4</td><td>16:9 slide canvas, themes &amp; presenter view</td><td>Week 11</td><td>Slides Team</td></tr>
  </tbody>
</table>
<h2>3. Pre-Launch Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Verify CRDT byte-identical convergence across three offline clients</div></li>
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div>Enforce role-based permissions on every WebSocket sync message</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Run multi-format export round-trip checks (.docx, .xlsx, .pptx, PDF)</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Complete mobile viewport formatting bar review</div></li>
</ul>
<blockquote>“Every editor is a thin domain model over one shared, conflict-free document engine.”</blockquote>
<h2>4. Export &amp; Offline Strategy</h2>
<p>Local edits write immediately to IndexedDB so teams can continue working on flights or intermittent connections. Reconnecting exchanges compact state vectors and merges updates cleanly with zero manual conflict resolution.</p>`,
  'doc-notes': `<h1>Weekly Product Sync</h1>
<p><strong>Date:</strong> December 20, 2026 &nbsp;·&nbsp; <strong>Attendees:</strong> Paul, Maya, Devon</p>
<h2>Agenda</h2>
<ol>
  <li>Review spreadsheet formula engine performance on 50k virtual rows</li>
  <li>Walk through slide presenter view synchronization</li>
  <li>Confirm multi-format export checklist</li>
</ol>
<h2>Action Items</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Share updated Q4 budget sheet with finance reviewers</div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div>Finalize deck themes and speaker notes before Friday review</div></li>
</ul>`,
  'doc-spec': `<h1>Technical Specification</h1>
<h2>Overview</h2>
<p>Describe the user problem, core architectural boundaries, and measurable acceptance criteria.</p>
<h2>Data Model</h2>
<pre><code>doc_meta(node_id, kind, schema_version, title, latest_snapshot_id)
doc_update(id, node_id, update_bin, actor, ts)
doc_snapshot(id, node_id, state_bin, up_to_update_id, ts, name)</code></pre>
<h2>Security Requirements</h2>
<ul>
  <li>Sanitize imported HTML against a strict tag and URL allowlist.</li>
  <li>Prefix CSV formula-injection characters before file download.</li>
  <li>Verify document role on every WebSocket message and API mutation.</li>
</ul>`,
};
