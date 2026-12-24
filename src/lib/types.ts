export type DocKind = 'doc' | 'sheet' | 'slide' | 'form';

export type DocRole = 'owner' | 'editor' | 'commenter' | 'viewer';

export type EffectiveDocRole = 'none' | DocRole;

export interface DocSecurityRestrictions {
  disableViewerDownloadPrintCopy: boolean;
}

export type LinkAccessKind = 'restricted' | 'anyone';

export interface LinkAccessConfig {
  scope: 'restricted' | 'anyone_with_link';
  role: Exclude<DocRole, 'owner'>;
  expiresAt?: number | null;
}

export interface PendingInvite {
  id: string;
  docId: string;
  email: string;
  role: Exclude<DocRole, 'owner'>;
  invitedBy: string;
  invitedByName?: string;
  createdAt: number;
}

export interface PermissionEntry {
  email: string;
  name: string;
  role: DocRole;
  addedAt: number;
}

export interface FolderMeta {
  id: string;
  name: string;
  parentId: string | null;
  ownerEmail: string;
  ownerName: string;
  color?: string;
  trashedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface DocActivityEntry {
  id: string;
  docId: string;
  action:
    | 'created'
    | 'renamed'
    | 'moved'
    | 'shared'
    | 'link_updated'
    | 'security_updated'
    | 'starred'
    | 'trashed'
    | 'restored'
    | 'version_saved'
    | 'version_restored'
    | 'commented'
    | 'duplicated'
    | 'invited'
    | 'invite_revoked'
    | 'invite_claimed'
    | 'ownership_transferred';
  actorId?: string;
  actorName: string;
  actorEmail: string;
  detail: string;
  details?: Record<string, unknown>;
  ts: number;
}

export interface DocMeta {
  id: string;
  kind: DocKind;
  title: string;
  ownerEmail: string;
  ownerName: string;
  folderId?: string | null;
  starred: boolean;
  starredBy?: string[];
  trashed: boolean;
  trashedAt?: number | null;
  plainTextPreview?: string;
  sharedWith: PermissionEntry[];
  linkAccess?: LinkAccessKind;
  linkAccessConfig?: LinkAccessConfig;
  linkRole?: Exclude<DocRole, 'owner'>;
  linkExpiresAt?: number | null;
  disableDownloadCopyPrint?: boolean;
  securityRestrictions?: DocSecurityRestrictions;
  createdAt: number;
  updatedAt: number;
  latestSnapshotId: number | null;
  updateCount: number;
  schemaVersion: number;
  templateId?: string;
  isPublicDemo?: boolean;
  responseCount?: number;
  linkedSheetId?: string | null;
}

export interface DocSnapshot {
  id: number;
  docId: string;
  upToUpdateId: number;
  ts: number;
  name: string | null;
  createdBy: string;
  sizeBytes: number;
  summary?: string;
}

export type CommentAnchor =
  | {
      kind: 'doc';
      startRelPos: string; // base64 Yjs RelativePosition
      endRelPos: string; // base64 Yjs RelativePosition
      fallbackFrom?: number;
      fallbackTo?: number;
    }
  | {
      kind: 'sheet';
      sheetId: string;
      rowId: string; // stable row identifier (e.g. r_<id> or row:<idx>)
      colId: string; // stable col identifier (e.g. c_<id> or col:<idx>)
      fallbackCell?: string; // e.g. "B4"
    }
  | {
      kind: 'slide';
      slideId: string;
      elementId?: string;
    };

export interface CommentReply {
  id: string;
  threadId: string;
  authorName: string;
  authorEmail: string;
  authorColor: string;
  body: string;
  mentions?: string[];
  ts: number;
}

export interface CommentThread {
  id: string;
  docId: string;
  anchorText: string;
  anchorRef?: string; // human label e.g. cell "B4", slide #2, or doc quote
  anchor?: CommentAnchor;
  status: 'open' | 'resolved';
  createdBy: string;
  createdByEmail: string;
  createdByColor: string;
  ts: number;
  comments: CommentReply[];
}

export interface MentionCandidate {
  id: string;
  name: string;
  email: string;
  color: string;
}

export interface NotificationItem {
  id: string;
  userEmail: string;
  type: 'mention' | 'reply' | 'share' | 'grade_released';
  docId: string;
  docTitle: string;
  docKind: DocKind;
  threadId?: string;
  actorName: string;
  actorEmail: string;
  actorColor: string;
  message: string;
  read: boolean;
  createdAt: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  color: string;
}

export interface AwarenessUser {
  clientId: number;
  user: UserProfile;
  cursor?: unknown;
  selection?: {
    cell?: string;
    sheetId?: string;
    sheetName?: string;
    slideId?: string;
    slideIndex?: number;
    docPos?: number;
    docRelPos?: string;
    docLabel?: string;
  };
  tabCount?: number;
  isSelf?: boolean;
  updatedAt?: number;
}

// --- Sheets Model ---
export type CellAlign = 'left' | 'center' | 'right';
export type CellWrapMode = 'overflow' | 'wrap' | 'clip';
export type CellRotation = 0 | 45 | -45 | 90 | -90 | 'vertical';
export type NumberFormatKind = 'general' | 'number' | 'currency' | 'percent' | 'integer' | 'date';

export interface CellBorderSpec {
  color?: string;
  width?: number;
  style?: 'solid' | 'dashed' | 'dotted';
}

export type CellBorderSide = boolean | CellBorderSpec;

export interface CellBorders {
  top?: CellBorderSide;
  right?: CellBorderSide;
  bottom?: CellBorderSide;
  left?: CellBorderSide;
}

export interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  bg?: string;
  align?: CellAlign;
  format?: NumberFormatKind;
  numberFormatPattern?: string; // e.g. "#,##0.00 €;[Red]-#,##0.00 €"
  fontSize?: number;
  border?: boolean;
  borders?: CellBorders;
  wrap?: boolean;
  wrapMode?: CellWrapMode;
  rotation?: CellRotation;
  checkbox?: boolean;
  validation?: string[]; // dropdown options
  chipColors?: Record<string, { bg: string; fg: string }>;
}

export interface CellData {
  value: string; // raw literal or formula string starting with "="
  style?: CellStyle;
  note?: string;
}

export interface SheetMergeRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface SheetMergeIdRange {
  r1Id: string;
  c1Id: string;
  r2Id: string;
  c2Id: string;
}

export interface ProtectedRange {
  id: string;
  range: string; // e.g. "A1:C5"
  description?: string;
  allowedEmails?: string[];
  r1Id?: string;
  c1Id?: string;
  r2Id?: string;
  c2Id?: string;
}

export interface ConditionalRule {
  id: string;
  range: string;
  type?: 'single' | 'colorScale';
  operator: 'gt' | 'lt' | 'eq' | 'contains';
  value: string;
  bg: string;
  color: string;
  minColor?: string;
  midColor?: string;
  maxColor?: string;
  r1Id?: string;
  c1Id?: string;
  r2Id?: string;
  c2Id?: string;
}

export interface NamedFunction {
  id: string;
  name: string;
  params: string[]; // e.g. ['x', 'y']
  body: string; // e.g. 'x * y + 10'
  description?: string;
}

export interface FilterViewCriterion {
  col: number;
  operator: 'contains' | 'eq' | 'gt' | 'lt' | 'nonEmpty';
  value: string;
}

export interface FilterView {
  id: string;
  name: string;
  sheetId: string;
  criteria: FilterViewCriterion[];
  hiddenValues?: Record<number, string[]>;
}

export interface SheetSlicer {
  id: string;
  sheetId: string;
  title: string;
  col: number;
  selectedValues: string[]; // empty array = show all
  sourceRange?: string;
}

export type PivotAggKind = 'sum' | 'count' | 'average' | 'min' | 'max';

export interface PivotTableConfig {
  id: string;
  name: string;
  sourceSheetId: string;
  sourceRange: string;
  rowCol: number;
  colCol?: number; // optional secondary pivot column field
  valueCol: number;
  agg: PivotAggKind;
  targetSheetId?: string;
}

export interface SpreadsheetSettings {
  locale: string;
  timezone: string;
  recalcMode: 'change' | 'minute' | 'hour';
  iterativeCalc: boolean;
  maxIterations: number;
  convergenceThreshold: number;
}

export interface AlternatingColorBand {
  id: string;
  r1Id?: string;
  c1Id?: string;
  r2Id?: string;
  c2Id?: string;
  range?: string; // fallback A1 range e.g. "A1:F10"
  headerBg?: string;
  headerColor?: string;
  headerBold?: boolean;
  oddBg?: string;
  evenBg?: string;
  footerBg?: string;
  footerBold?: boolean;
}

export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter';

export interface SheetChart {
  id: string;
  title: string;
  type: ChartType;
  sheetId: string;
  labelRange: string; // e.g. A2:A7
  valueRange: string; // e.g. B2:B7
  color: string;
}

export interface SheetMeta {
  id: string;
  name: string;
  color?: string;
  rowCount: number;
  colCount: number;
  frozenRows: number;
  frozenCols: number;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
  mergedCells?: SheetMergeRange[];
  mergedCellsById?: SheetMergeIdRange[];
  protectedRanges?: ProtectedRange[];
  filterEnabled?: boolean;
  slicers?: SheetSlicer[];
  pivotTables?: PivotTableConfig[];
  conditionalRules?: ConditionalRule[];
  hidden?: boolean;
  schemaVersion?: number;
  defaultStyle?: CellStyle;
  alternatingBands?: AlternatingColorBand[];
}

// --- Slides Model ---
export type ThemeColorToken =
  | 'dark1'
  | 'light1'
  | 'dark2'
  | 'light2'
  | 'accent1'
  | 'accent2'
  | 'accent3'
  | 'accent4'
  | 'accent5'
  | 'accent6';

export type ThemeColorPalette = Record<ThemeColorToken, string>;

export interface ThemeFontPair {
  major: string;
  minor: string;
}

export type SlideElementType = 'text' | 'shape' | 'image' | 'line' | 'table' | 'connector' | 'chart' | 'wordart';
export type ShapeVariant = 'rect' | 'rounded' | 'ellipse' | 'triangle' | 'arrow' | 'diamond' | 'callout';
export type CropMaskShape = 'none' | 'rect' | 'rounded' | 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'star' | 'arrow' | 'callout';
export type SlideLayoutKind = 'title' | 'title-body' | 'two-col' | 'section' | 'title-only' | 'blank';
export type LayoutPlaceholderKind = 'title' | 'subtitle' | 'body' | 'body-left' | 'body-right' | 'section-title' | 'media' | 'caption';
export type SlideTransitionKind =
  | 'none'
  | 'dissolve'
  | 'fade'
  | 'slide'
  | 'slide-right'
  | 'slide-left'
  | 'flip'
  | 'cube'
  | 'gallery'
  | 'zoom';

export type SlideAnimationEffect =
  | 'appear'
  | 'disappear'
  | 'fade-in'
  | 'fade-out'
  | 'fly-in'
  | 'fly-out'
  | 'zoom-in'
  | 'zoom-out'
  | 'spin';

export type SlideAnimationTrigger = 'on-click' | 'with-previous' | 'after-previous';

export interface SlideObjectAnimation {
  id: string;
  elementId: string;
  effect: SlideAnimationEffect;
  trigger: SlideAnimationTrigger;
  durationMs: number;
  byParagraph?: boolean;
}

export interface PresentQaQuestion {
  id: string;
  docId: string;
  sessionId?: string;
  author: string;
  text: string;
  votes: number;
  voterIds?: string[];
  answered: boolean;
  pinned: boolean;
  createdAt: number;
}

export type ConnectorRoute = 'straight' | 'elbow' | 'curved';
export type ConnectorArrow = 'none' | 'arrow' | 'dot';
export type PortSide = 'n' | 'e' | 's' | 'w';
export type TextAutofitMode = 'none' | 'shrink' | 'resize';

export interface SlideTransition {
  kind: SlideTransitionKind;
  durationMs: number;
}

export interface SlideGuides {
  x: number[];
  y: number[];
}

export interface DropShadowEffect {
  enabled: boolean;
  color: string;
  opacity: number; // 0..1
  angle: number; // degrees 0..360
  distance: number; // px 0..40
  blur: number; // px 0..40
}

export interface ReflectionEffect {
  enabled: boolean;
  opacity: number; // 0..1
  distance: number; // px 0..30
  size: number; // 0..1 fraction of height
}

export interface ImageCropConfig {
  top: number; // 0..0.45 fraction cropped from top
  right: number;
  bottom: number;
  left: number;
  shape?: CropMaskShape;
}

export interface ConnectorEndpoint {
  elementId?: string;
  port?: PortSide;
  x?: number;
  y?: number;
}

export interface ConnectorConfig {
  route: ConnectorRoute;
  start: ConnectorEndpoint;
  end: ConnectorEndpoint;
  startArrow?: ConnectorArrow;
  endArrow?: ConnectorArrow;
}

export interface LinkedSheetSource {
  docId: string;
  docTitle: string;
  sheetId: string;
  sheetName: string;
  kind: 'chart' | 'table';
  chartId?: string;
  range?: string;
  lastSyncedAt: number;
  sourceUpdatedAt?: number;
  status?: 'synced' | 'outdated' | 'denied' | 'missing';
}

export interface SlideChartData {
  title: string;
  type: ChartType;
  series: { label: string; value: number }[];
  color?: string;
}

export interface SlideElementStyle {
  fill?: string;
  fillToken?: ThemeColorToken;
  stroke?: string;
  strokeToken?: ThemeColorToken;
  strokeWidth?: number;
  opacity?: number;
  radius?: number;
  arrowHeadRatio?: number; // 0.15..0.85, fraction of width used by arrowhead
  calloutTailX?: number; // 0..1 normalized X of tail tip
  calloutTailY?: number; // 0.8..1.8 normalized Y of tail tip relative to height
  shadow?: boolean;
  dropShadow?: DropShadowEffect;
  reflection?: ReflectionEffect;
  color?: string;
  colorToken?: ThemeColorToken;
  fontFamily?: string;
  fontSlot?: 'major' | 'minor';
  fontSize?: number;
  fontWeight?: 'normal' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  padding?: number;
  autofit?: TextAutofitMode;
  flipH?: boolean;
  flipV?: boolean;
  lockAspect?: boolean;
  textStroke?: string;
  textStrokeWidth?: number;
  gradientFrom?: string;
  gradientTo?: string;
  gradientAngle?: number;
}

export interface SlideElement {
  id: string;
  type: SlideElementType;
  x: number; // 0..960
  y: number; // 0..540
  w: number;
  h: number;
  rotation: number;
  z: number;
  text?: string;
  shape?: ShapeVariant;
  src?: string;
  tableData?: string[][];
  style: SlideElementStyle;
  placeholderId?: string;
  overriddenFields?: string[];
  groupId?: string;
  crop?: ImageCropConfig;
  connector?: ConnectorConfig;
  linkedSource?: LinkedSheetSource;
  chartData?: SlideChartData;
  isMasterLogo?: boolean;
}

export interface SlideLayoutPlaceholder {
  id: string;
  kind: LayoutPlaceholderKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  z: number;
  style: SlideElementStyle;
  defaultText?: string;
}

export interface SlideLayoutDef {
  id: string;
  kind: SlideLayoutKind | string;
  name: string;
  background?: string;
  backgroundToken?: ThemeColorToken;
  placeholders: SlideLayoutPlaceholder[];
  elements?: SlideElement[];
}

export interface SlideMasterLogo {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity?: number;
}

export interface SlideMaster {
  id: string;
  name: string;
  background?: string;
  backgroundToken?: ThemeColorToken;
  fontMajor?: string;
  fontMinor?: string;
  logo?: SlideMasterLogo | null;
  footerText?: string;
  showSlideNumber?: boolean;
  elements?: SlideElement[];
}

export interface SlidePage {
  id: string;
  layoutId?: string;
  background?: string;
  backgroundToken?: ThemeColorToken;
  notes: string;
  elements: SlideElement[];
  skipped?: boolean;
  transition?: SlideTransition;
  animations?: SlideObjectAnimation[];
}

export interface SlideTheme {
  id: string;
  name: string;
  background: string;
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  muted: string;
  headingFont: string;
  bodyFont: string;
  colors?: ThemeColorPalette;
  fonts?: ThemeFontPair;
}

export interface SlideThemeBundle {
  themeId: string;
  theme: SlideTheme;
  master: SlideMaster;
  layouts: SlideLayoutDef[];
}

export type SyncBadgeState = 'saving' | 'saved' | 'offline' | 'reconnecting';

export interface SyncStatus {
  connected: boolean;
  synced: boolean;
  offlineMode: boolean;
  reconnecting: boolean;
  saving: boolean;
  pendingUpdates: number;
  syncState: SyncBadgeState;
  lastSavedAt: number | null;
  error: string | null;
}

export type TemplateCategory = 'all' | 'resume' | 'finance' | 'deck' | 'planning' | 'form' | 'blank';

export interface TemplateItem {
  id: string;
  kind: DocKind;
  name: string;
  subtitle: string;
  description: string;
  category: Exclude<TemplateCategory, 'all'>;
  accent: string;
  metaSummary: string;
  highlights: string[];
  previewVariant:
    | 'blank'
    | 'resume'
    | 'resume-modern'
    | 'cover-letter'
    | 'brief'
    | 'notes'
    | 'spec'
    | 'budget'
    | 'pnl'
    | 'personal'
    | 'pipeline'
    | 'schedule'
    | 'series-a'
    | 'overview'
    | 'review'
    | 'proposal'
    | 'roadmap'
    | 'form-contact'
    | 'form-rsvp'
    | 'form-feedback'
    | 'form-quiz'
    | 'doc-rich'
    | 'sheet-rich'
    | 'slide-rich'
    | 'slide-dark'
    | 'slide-warm'
    | 'form-rich'
    | 'form-quiz-rich';
  featured?: boolean;
}
