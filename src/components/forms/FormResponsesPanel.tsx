import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Printer,
  Send,
  Trash2,
} from 'lucide-react';
import type { FormDefinition, FormResponse, FormSummary } from '../../lib/forms/types';
import { formatAnswerValue, rankFrequentlyMissedQuestions } from '../../lib/forms/engine';
import { FormSwitch } from './FormBanner';

export interface FormUploadMetaItem {
  id: string;
  name: string;
  size: number;
  mime: string;
}

interface FormResponsesPanelProps {
  form: FormDefinition;
  summary: FormSummary | null;
  responses: FormResponse[];
  uploadMeta?: Record<string, FormUploadMetaItem>;
  loading: boolean;
  primaryColor: string;
  onToggleAccepting: (next: boolean) => void;
  onLinkSheet: () => void;
  onOpenSheet: (sheetId: string) => void;
  onExportCsv: () => void;
  onDownloadFile?: (fileId: string, filename: string) => void;
  onDeleteResponse: (responseId: string) => void;
  onUpdateGrade: (responseId: string, questionId: string, earnedPoints: number, feedback?: string) => void;
  onReleaseGrades: () => void;
  onReleaseResponse: (responseId: string) => void;
}

const CHART_COLORS = [
  '#673AB7',
  '#1A73E8',
  '#0F9D58',
  '#E37400',
  '#D93025',
  '#009688',
  '#3F51B5',
  '#F4B400',
];

type SubTab = 'summary' | 'question' | 'individual';

export function FormResponsesPanel({
  form,
  summary,
  responses,
  uploadMeta,
  loading,
  primaryColor,
  onToggleAccepting,
  onLinkSheet,
  onOpenSheet,
  onExportCsv,
  onDownloadFile,
  onDeleteResponse,
  onUpdateGrade,
  onReleaseGrades,
  onReleaseResponse,
}: FormResponsesPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('summary');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [individualIdx, setIndividualIdx] = useState(0);
  // Local grade drafts (points + feedback) keyed by `${responseId}:${questionId}`;
  // nothing is sent to the server until the row's Save button is clicked.
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { points: string; feedback: string }>>({});
  const frequentlyMissed = summary ? rankFrequentlyMissedQuestions(summary) : [];

  const count = summary?.responseCount ?? responses.length;
  const hasUnreleased = responses.some((r) => r.grading && !r.grading.released);
  const linkedSheetId = summary?.linkedSheetId ?? form.linkedSheetId ?? null;

  const safeQIdx = Math.min(questionIdx, Math.max(0, form.questions.length - 1));
  const safeRIdx = Math.min(individualIdx, Math.max(0, responses.length - 1));
  const activeQuestion = form.questions[safeQIdx];
  const activeResponse = responses[safeRIdx];

  const gradeDraftKey = (responseId: string, questionId: string) => `${responseId}:${questionId}`;

  const saveGradeDraft = (responseId: string, questionId: string) => {
    const draft = gradeDrafts[gradeDraftKey(responseId, questionId)];
    if (!draft) return;
    onUpdateGrade(responseId, questionId, Number(draft.points) || 0, draft.feedback);
    setGradeDrafts((prev) => {
      const next = { ...prev };
      delete next[gradeDraftKey(responseId, questionId)];
      return next;
    });
  };

  const renderUploadedFiles = (resp: FormResponse, qId: string) => {
    const fileIds = resp.uploads?.[qId];
    if (!fileIds || fileIds.length === 0 || !onDownloadFile) return null;
    return (
      <div className="flex flex-wrap gap-1.5 pt-1">
        {fileIds.map((fid) => {
          const meta = uploadMeta?.[fid];
          const label = meta ? `${meta.name} (${Math.max(1, Math.round(meta.size / 1024))} KB)` : fid;
          return (
            <button
              key={fid}
              type="button"
              onClick={() => onDownloadFile(fid, meta?.name ?? 'download')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#DADCE0] bg-white hover:bg-[#F1F3F4] text-[12px] font-medium cursor-pointer"
              style={{ color: primaryColor }}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[220px]">{label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderGradeEditor = (responseId: string, questionId: string, earnedPoints: number, maxPoints: number, feedback?: string) => {
    const key = gradeDraftKey(responseId, questionId);
    const draft = gradeDrafts[key];
    return (
      <div className="flex flex-wrap items-center gap-2 shrink-0" data-testid={`grade-editor-${questionId}`}>
        <input
          type="number"
          min={0}
          max={maxPoints}
          value={draft ? draft.points : earnedPoints}
          onChange={(e) =>
            setGradeDrafts((prev) => ({
              ...prev,
              [key]: { points: e.target.value, feedback: draft?.feedback ?? feedback ?? '' },
            }))
          }
          aria-label={`Score for ${questionId}`}
          className="w-16 h-8 px-2 rounded-md border border-[#DADCE0] text-right text-[13px] tabular-nums outline-none"
        />
        <span className="text-[12.5px] text-[#5F6368] tabular-nums">/ {maxPoints}</span>
        <input
          type="text"
          value={draft ? draft.feedback : feedback ?? ''}
          onChange={(e) =>
            setGradeDrafts((prev) => ({
              ...prev,
              [key]: { points: draft?.points ?? String(earnedPoints), feedback: e.target.value },
            }))
          }
          placeholder="Feedback (optional)"
          aria-label={`Feedback for ${questionId}`}
          className="w-44 h-8 px-2 rounded-md border border-[#DADCE0] text-[12.5px] outline-none"
        />
        <button
          type="button"
          disabled={!draft}
          onClick={() => saveGradeDraft(responseId, questionId)}
          data-testid={`grade-save-${questionId}`}
          className="h-8 px-3 rounded-full text-white text-[12px] font-medium disabled:opacity-40 cursor-pointer"
          style={{ backgroundColor: primaryColor }}
        >
          Save
        </button>
      </div>
    );
  };

  return (
    <div className="max-w-[780px] mx-auto px-3 sm:px-4 py-6 space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
        <div className="px-5 sm:px-6 pt-5 pb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-display font-normal text-[#202124] tabular-nums">
              {count} {count === 1 ? 'response' : 'responses'}
            </h2>
            {form.settings.isQuiz && summary?.quizStats && (
              <p className="text-[12.5px] text-[#5F6368] mt-0.5 tabular-nums">
                Average {summary.quizStats.averageScore} / {summary.quizStats.totalPossible} pts · Median {summary.quizStats.medianScore}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {linkedSheetId ? (
              <button
                type="button"
                data-testid="open-linked-sheet-btn"
                onClick={() => onOpenSheet(linkedSheetId)}
                className="h-9 px-3.5 rounded-full border border-[#CEEAD6] bg-[#E6F4EA] text-[#137333] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-[#D5EEDA] cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>View in Sheets</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="link-to-sheets-btn"
                onClick={onLinkSheet}
                className="h-9 px-3.5 rounded-full border border-[#DADCE0] text-[#137333] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-[#E6F4EA] cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Link to Sheets</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExportCsv}
              className="h-9 px-3.5 rounded-full border border-[#DADCE0] text-[#3C4043] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-[#F1F3F4] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>

            {form.settings.isQuiz && hasUnreleased && (
              <button
                type="button"
                onClick={onReleaseGrades}
                className="h-9 px-3.5 rounded-full text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: primaryColor }}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Release scores</span>
              </button>
            )}
          </div>
        </div>

        {/* Accepting responses toggle bar */}
        <div className="px-5 sm:px-6 py-3 bg-[#F8F9FA] border-t border-[#E8EAED] flex items-center justify-between gap-4">
          <span className="text-[13.5px] font-medium text-[#202124]">
            {form.settings.acceptingResponses ? 'Accepting responses' : 'Not accepting responses'}
          </span>
          <FormSwitch
            testId="toggle-accepting-responses"
            checked={form.settings.acceptingResponses}
            onChange={onToggleAccepting}
            label="Accepting responses"
            accent={primaryColor}
          />
        </div>

        {/* Sub-tabs */}
        <div className="flex border-t border-[#E8EAED]">
          {(['summary', 'question', 'individual'] as const).map((tab) => {
            const active = subTab === tab;
            const label = tab === 'summary' ? 'Summary' : tab === 'question' ? 'Question' : 'Individual';
            return (
              <button
                key={tab}
                type="button"
                data-testid={`responses-tab-${tab}`}
                onClick={() => setSubTab(tab)}
                className={`flex-1 py-3 text-[13.5px] font-medium border-b-[3px] transition-colors cursor-pointer ${
                  active ? 'text-[#202124]' : 'text-[#5F6368] border-transparent hover:bg-[#F8F9FA]'
                }`}
                style={active ? { borderBottomColor: primaryColor, color: primaryColor } : undefined}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-[8px] border border-[#DADCE0] p-8 text-center text-[14px] text-[#5F6368]">
          Loading responses…
        </div>
      ) : count === 0 ? (
        <div className="bg-white rounded-[8px] border border-[#DADCE0] p-10 text-center space-y-1.5">
          <p className="text-[15px] text-[#202124]">Waiting for responses</p>
          <p className="text-[13.5px] text-[#5F6368]">
            Share the form link using the Send button to start collecting submissions.
          </p>
        </div>
      ) : subTab === 'summary' ? (
        <div className="space-y-4">
          {/* Quiz Score Distribution */}
          {form.settings.isQuiz && summary?.quizStats && summary.quizStats.distribution.length > 0 && (
            <div className="bg-white rounded-[8px] border border-[#DADCE0] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-medium text-[#202124]">Total points distribution</h3>
                <span className="text-[12.5px] text-[#5F6368] tabular-nums">
                  Out of {summary.quizStats.totalPossible} pts
                </span>
              </div>
              <div className="w-full h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.quizStats.distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EAED" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#5F6368' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5F6368' }} />
                    <Tooltip />
                    <Bar dataKey="count" fill={primaryColor} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Frequently missed quiz questions */}
          {form.settings.isQuiz && frequentlyMissed.length > 0 && (
            <div className="bg-white rounded-[8px] border border-[#DADCE0] p-5 sm:p-6 space-y-3" data-testid="frequently-missed-card">
              <h3 className="text-[16px] font-medium text-[#202124]">Frequently missed questions</h3>
              <div className="space-y-2.5">
                {frequentlyMissed.slice(0, 5).map((q) => (
                  <div key={q.questionId} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[#202124] truncate">{q.title}</span>
                      <span className="text-[#5F6368] tabular-nums shrink-0">
                        {q.percentCorrect}% correct · avg {q.averageEarned} / {q.maxPoints} pts
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8EAED] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(2, q.missRate)}%`, backgroundColor: '#D93025' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Question Summaries */}
          {(summary?.questions ?? []).map((qSum) => (
            <div key={qSum.questionId} className="bg-white rounded-[8px] border border-[#DADCE0] p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-[15px] font-medium text-[#202124]">{qSum.title}</h3>
                <p className="text-[12px] text-[#5F6368] tabular-nums">
                  {qSum.answeredCount} {qSum.answeredCount === 1 ? 'response' : 'responses'}
                </p>
              </div>

              {(qSum.type === 'multiple_choice' || qSum.type === 'dropdown') && qSum.optionCounts && (
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4 items-center">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={qSum.optionCounts.filter((o) => o.count > 0)}
                          dataKey="count"
                          nameKey="label"
                          innerRadius={38}
                          outerRadius={68}
                          paddingAngle={2}
                        >
                          {qSum.optionCounts
                            .filter((o) => o.count > 0)
                            .map((o, idx) => (
                              <Cell key={o.label} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2">
                    {qSum.optionCounts.map((o, idx) => (
                      <div key={o.label} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <span className="truncate text-[#202124]">{o.label}</span>
                        </span>
                        <span className="text-[#5F6368] tabular-nums shrink-0">
                          {o.count} ({o.percent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {qSum.type === 'checkboxes' && qSum.optionCounts && (
                <div className="w-full h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={qSum.optionCounts} layout="vertical" margin={{ left: 12, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8EAED" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#5F6368' }} />
                      <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 12, fill: '#3C4043' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill={primaryColor} radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {qSum.type === 'linear_scale' && qSum.scaleCounts && (
                <div className="w-full h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={qSum.scaleCounts}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8EAED" />
                      <XAxis dataKey="value" tick={{ fontSize: 12, fill: '#5F6368' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5F6368' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill={primaryColor} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {(qSum.type === 'mc_grid' || qSum.type === 'checkbox_grid') && qSum.gridCounts && (
                <div className="space-y-3 overflow-x-auto thin-scrollbar">
                  <table className="w-full text-[13px] border-collapse">
                    <thead>
                      <tr className="border-b border-[#E0E0E0]">
                        <th className="py-2 pr-3 text-left font-medium text-[#5F6368]">Row</th>
                        {(qSum.gridCounts[0]?.columns ?? []).map((c) => (
                          <th key={c.label} className="py-2 px-2 text-center font-medium text-[#5F6368]">
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F3F4]">
                      {qSum.gridCounts.map((row) => (
                        <tr key={row.row}>
                          <td className="py-2 pr-3 text-[#202124]">{row.row}</td>
                          {row.columns.map((c) => (
                            <td key={c.label} className="py-2 px-2 text-center tabular-nums text-[#3C4043]">
                              {c.count}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {qSum.textAnswers && (
                <div className="space-y-2 max-h-60 overflow-y-auto thin-scrollbar">
                  {qSum.textAnswers.map((ans) => (
                    <div key={ans.responseId} className="px-3.5 py-2.5 rounded-lg bg-[#F8F9FA] text-[13.5px] text-[#202124]">
                      {ans.value}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : subTab === 'question' ? (
        activeQuestion && (
          <div className="space-y-4">
            <div className="bg-white rounded-[8px] border border-[#DADCE0] px-5 py-3.5 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={safeQIdx === 0}
                onClick={() => setQuestionIdx((i) => Math.max(0, i - 1))}
                aria-label="Previous question"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="text-center min-w-0">
                <div className="text-[14px] font-medium text-[#202124] truncate">
                  {activeQuestion.title || 'Untitled question'}
                </div>
                <div className="text-[12px] text-[#5F6368] tabular-nums">
                  Question {safeQIdx + 1} of {form.questions.length}
                </div>
              </div>
              <button
                type="button"
                disabled={safeQIdx >= form.questions.length - 1}
                onClick={() => setQuestionIdx((i) => Math.min(form.questions.length - 1, i + 1))}
                aria-label="Next question"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {responses.map((resp) => {
                const formatted = formatAnswerValue(resp.answers[activeQuestion.id]) || '—';
                const grade = resp.grading?.items[activeQuestion.id];
                return (
                  <div
                    key={resp.id}
                    className="bg-white rounded-[8px] border border-[#DADCE0] p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="text-[14px] text-[#202124] break-words">{formatted}</div>
                      {renderUploadedFiles(resp, activeQuestion.id)}
                      <div className="text-[12px] text-[#5F6368] tabular-nums">
                        {new Date(resp.submittedAt).toLocaleString()}
                        {resp.respondentEmail ? ` · ${resp.respondentEmail}` : ''}
                      </div>
                    </div>
                    {form.settings.isQuiz && grade && renderGradeEditor(resp.id, activeQuestion.id, grade.earnedPoints, grade.maxPoints, grade.feedback)}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        activeResponse && (
          <div className="space-y-4">
            <div className="bg-white rounded-[8px] border border-[#DADCE0] px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeRIdx === 0}
                  onClick={() => setIndividualIdx((i) => Math.max(0, i - 1))}
                  aria-label="Previous response"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="text-[13.5px] font-medium text-[#202124] tabular-nums px-1">
                  {safeRIdx + 1} of {responses.length}
                </span>
                <button
                  type="button"
                  disabled={safeRIdx >= responses.length - 1}
                  onClick={() => setIndividualIdx((i) => Math.min(responses.length - 1, i + 1))}
                  aria-label="Next response"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-center gap-3">
                {activeResponse.grading && (
                  <span className="text-[13px] font-medium text-[#202124] tabular-nums inline-flex items-center gap-1">
                    {activeResponse.grading.released && <CheckCircle2 className="w-4 h-4 text-[#1E8E3E]" />}
                    {activeResponse.grading.totalEarned} / {activeResponse.grading.totalPossible} pts
                  </span>
                )}
                {activeResponse.grading && !activeResponse.grading.released && (
                  <button
                    type="button"
                    onClick={() => onReleaseResponse(activeResponse.id)}
                    data-testid="release-single-grade-btn"
                    className="h-8 px-3 rounded-full text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Release grade</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  title="Print response"
                  aria-label="Print response"
                  data-testid="print-response-btn"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteResponse(activeResponse.id)}
                  title="Delete response"
                  aria-label="Delete response"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#D93025] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-white rounded-[8px] border border-[#DADCE0] p-5 text-[13px] text-[#5F6368] tabular-nums">
              Submitted {new Date(activeResponse.submittedAt).toLocaleString()}
              {activeResponse.respondentEmail && ` · ${activeResponse.respondentEmail}`}
            </div>

            {activeResponse.schemaSnapshot.map((item) => {
              const val = formatAnswerValue(activeResponse.answers[item.id]) || '—';
              const grade = activeResponse.grading?.items[item.id];
              return (
                <div key={item.id} className="bg-white rounded-[8px] border border-[#DADCE0] p-5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-[14.5px] font-medium text-[#202124]">{item.title}</div>
                    {form.settings.isQuiz && grade && renderGradeEditor(activeResponse.id, item.id, grade.earnedPoints, grade.maxPoints, grade.feedback)}
                  </div>
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#F8F9FA] text-[14px] text-[#202124] break-words space-y-1">
                    <div>{val}</div>
                    {renderUploadedFiles(activeResponse, item.id)}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
