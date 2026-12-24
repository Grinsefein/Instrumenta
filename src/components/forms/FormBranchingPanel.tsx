import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  GitBranch,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FormBranchCondition,
  FormBranchOperator,
  FormBranchRule,
  FormBranchingIssue,
  FormDefinition,
  FormQuestion,
  FormSection,
} from '../../lib/forms/types';
import {
  SUBMIT_SENTINEL,
  deriveSoftTint,
  getBranchOperatorsForType,
  isChoiceType,
  makeFormId,
} from '../../lib/forms/engine';
import { ExpressiveSelect } from '../expressive/ExpressiveSelect';

interface SectionBranchRulesEditorProps {
  section: FormSection;
  sectionIndex: number;
  sections: FormSection[];
  questions: FormQuestion[];
  primaryColor: string;
  onChange: (rules: FormBranchRule[]) => void;
}

function defaultOperatorForQuestion(q: FormQuestion | undefined): FormBranchOperator {
  if (!q) return 'equals';
  if (q.type === 'checkboxes') return 'includes_any';
  if (q.type === 'mc_grid' || q.type === 'checkbox_grid') return 'contains';
  return 'equals';
}

function needsNoValue(op: FormBranchOperator): boolean {
  return op === 'is_answered' || op === 'is_empty';
}

function needsMultiValue(op: FormBranchOperator): boolean {
  return op === 'includes_any' || op === 'includes_all';
}

function describeTarget(targetId: string | null | undefined, sections: FormSection[]): string {
  if (!targetId) return 'Next section';
  if (targetId === SUBMIT_SENTINEL) return 'Submit form';
  const idx = sections.findIndex((s) => s.id === targetId);
  if (idx < 0) return 'Missing section';
  return sections[idx].title || `Section ${idx + 1}`;
}

export function SectionBranchRulesEditor({
  section,
  sectionIndex,
  sections,
  questions,
  primaryColor,
  onChange,
}: SectionBranchRulesEditorProps) {
  const softTint = deriveSoftTint(primaryColor);
  const rules = section.branchRules ?? [];

  // Questions from this section and all earlier sections can drive branching rules
  const allowedSectionIds = new Set(sections.slice(0, sectionIndex + 1).map((s) => s.id));
  const candidateQuestions = questions.filter((q) => allowedSectionIds.has(q.sectionId));
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  const questionOptions = candidateQuestions.map((q) => ({
    value: q.id,
    label: q.title ? q.title.slice(0, 64) : 'Untitled question',
  }));

  const targetOptions = [
    ...sections
      .filter((s) => s.id !== section.id)
      .map((s, idx) => ({
        value: s.id,
        label: `Go to: ${s.title || `Section ${idx + 1}`}`,
      })),
    { value: SUBMIT_SENTINEL, label: 'Submit form' },
  ];

  const addRule = () => {
    const firstQ = candidateQuestions[0];
    const defaultTarget =
      sections.find((s, idx) => idx > sectionIndex)?.id ??
      sections.find((s) => s.id !== section.id)?.id ??
      SUBMIT_SENTINEL;
    const newRule: FormBranchRule = {
      id: makeFormId('rule'),
      match: 'all',
      conditions: firstQ
        ? [
            {
              questionId: firstQ.id,
              operator: defaultOperatorForQuestion(firstQ),
              value: firstQ.options?.[0]?.label ?? '',
              values: firstQ.type === 'checkboxes' && firstQ.options?.[0] ? [firstQ.options[0].label] : undefined,
            },
          ]
        : [],
      goToSectionId: defaultTarget,
    };
    onChange([...rules, newRule]);
  };

  const updateRule = (ruleId: string, updater: (r: FormBranchRule) => FormBranchRule) => {
    onChange(rules.map((r) => (r.id === ruleId ? updater(r) : r)));
  };

  const removeRule = (ruleId: string) => {
    onChange(rules.filter((r) => r.id !== ruleId));
  };

  const moveRule = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= rules.length) return;
    const next = [...rules];
    const [moved] = next.splice(idx, 1);
    next.splice(nextIdx, 0, moved);
    onChange(next);
  };

  return (
    <div className="pt-3 border-t border-[#E8EAED] space-y-2.5" data-testid={`section-branch-rules-${section.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#3C4043]">
          <GitBranch className="w-3.5 h-3.5" style={{ color: primaryColor }} />
          <span>Conditional branching rules</span>
          {rules.length > 0 && (
            <span
              className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums"
              style={{ backgroundColor: softTint, color: primaryColor }}
            >
              {rules.length}
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid={`add-branch-rule-${section.id}`}
          disabled={candidateQuestions.length === 0}
          onClick={addRule}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-medium border border-[#DADCE0] hover:bg-[#F8F9FA] disabled:opacity-40 cursor-pointer"
          style={{ color: primaryColor }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add rule</span>
        </button>
      </div>

      {rules.length === 0 ? (
        <p className="text-[12px] text-[#5F6368]">
          No custom rules yet. Add rules to jump to a section based on AND/OR answer conditions (evaluated top to bottom).
        </p>
      ) : (
        <div className="space-y-2.5">
          {rules.map((rule, rIdx) => (
            <div
              key={rule.id}
              data-testid={`branch-rule-${rule.id}`}
              className="rounded-lg border border-[#DADCE0] bg-[#FAF8FD] p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#3C4043]">
                  <span className="font-semibold text-[#5F6368] tabular-nums">#{rIdx + 1}</span>
                  <span>If</span>
                  <div className="min-w-[132px]">
                    <ExpressiveSelect<'all' | 'any'>
                      value={rule.match}
                      options={[
                        { value: 'all', label: 'all (AND)' },
                        { value: 'any', label: 'any (OR)' },
                      ]}
                      onChange={(match) => updateRule(rule.id, (prev) => ({ ...prev, match }))}
                      ariaLabel="Rule match logic"
                      compact
                      fullWidth
                      accent={primaryColor}
                      accentTint={softTint}
                    />
                  </div>
                  <span>match:</span>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={rIdx === 0}
                    onClick={() => moveRule(rIdx, -1)}
                    aria-label="Move rule up"
                    title="Higher priority"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={rIdx === rules.length - 1}
                    onClick={() => moveRule(rIdx, 1)}
                    aria-label="Move rule down"
                    title="Lower priority"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRule(rule.id)}
                    aria-label="Delete rule"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#D93025] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {rule.conditions.map((cond, cIdx) => {
                  const q = questionMap.get(cond.questionId);
                  const ops = q ? getBranchOperatorsForType(q.type) : getBranchOperatorsForType('short_text');
                  const updateCond = (patch: Partial<FormBranchCondition>) =>
                    updateRule(rule.id, (prev) => ({
                      ...prev,
                      conditions: prev.conditions.map((c, i) => (i === cIdx ? { ...c, ...patch } : c)),
                    }));
                  const optLabels = (q?.options ?? []).map((o) => o.label);
                  const scaleValues =
                    q?.type === 'linear_scale'
                      ? Array.from(
                          { length: (q.scaleMax ?? 5) - (q.scaleMin ?? 1) + 1 },
                          (_, i) => String((q.scaleMin ?? 1) + i),
                        )
                      : [];

                  return (
                    <div key={cIdx} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_150px_minmax(0,1fr)_auto] gap-2 items-center">
                      <ExpressiveSelect
                        value={cond.questionId}
                        options={questionOptions}
                        onChange={(nextQId) => {
                          const nq = questionMap.get(nextQId);
                          updateCond({
                            questionId: nextQId,
                            operator: defaultOperatorForQuestion(nq),
                            value: nq?.options?.[0]?.label ?? '',
                            valueMax: undefined,
                            values: nq?.type === 'checkboxes' && nq.options?.[0] ? [nq.options[0].label] : undefined,
                          });
                        }}
                        ariaLabel="Condition question"
                        compact
                        fullWidth
                        accent={primaryColor}
                        accentTint={softTint}
                      />

                      <ExpressiveSelect<FormBranchOperator>
                        value={cond.operator}
                        options={ops}
                        onChange={(op) =>
                          updateCond({
                            operator: op,
                            values: needsMultiValue(op)
                              ? cond.values ?? (cond.value ? [cond.value] : [])
                              : undefined,
                          })
                        }
                        ariaLabel="Condition operator"
                        compact
                        fullWidth
                        accent={primaryColor}
                        accentTint={softTint}
                      />

                      {/* Value input tailored to question type & operator */}
                      {needsNoValue(cond.operator) ? (
                        <div className="text-[12px] text-[#80868B] italic px-1">No value needed</div>
                      ) : needsMultiValue(cond.operator) && q && isChoiceType(q.type) ? (
                        <div className="flex flex-wrap gap-1">
                          {optLabels.map((lbl) => {
                            const selected = (cond.values ?? []).includes(lbl);
                            return (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() => {
                                  const curr = cond.values ?? [];
                                  const next = selected ? curr.filter((x) => x !== lbl) : [...curr, lbl];
                                  updateCond({ values: next, value: undefined });
                                }}
                                className={`px-2 py-1 rounded-md border text-[11.5px] transition-colors cursor-pointer ${
                                  selected
                                    ? 'text-white border-transparent font-medium'
                                    : 'bg-white border-[#DADCE0] text-[#3C4043] hover:bg-[#F1F3F4]'
                                }`}
                                style={selected ? { backgroundColor: primaryColor } : undefined}
                              >
                                {lbl}
                              </button>
                            );
                          })}
                        </div>
                      ) : cond.operator === 'between' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type={q?.type === 'date' ? 'date' : q?.type === 'time' ? 'time' : 'text'}
                            value={cond.value ?? ''}
                            onChange={(e) => updateCond({ value: e.target.value })}
                            placeholder="Min"
                            className="w-full h-8 px-2 rounded-md border border-[#DADCE0] bg-white text-[12.5px] outline-none"
                          />
                          <span className="text-[11px] text-[#5F6368]">–</span>
                          <input
                            type={q?.type === 'date' ? 'date' : q?.type === 'time' ? 'time' : 'text'}
                            value={cond.valueMax ?? ''}
                            onChange={(e) => updateCond({ valueMax: e.target.value })}
                            placeholder="Max"
                            className="w-full h-8 px-2 rounded-md border border-[#DADCE0] bg-white text-[12.5px] outline-none"
                          />
                        </div>
                      ) : (q?.type === 'multiple_choice' || q?.type === 'dropdown') && optLabels.length > 0 ? (
                        <ExpressiveSelect
                          value={cond.value ?? ''}
                          options={[
                            { value: '', label: 'Select option…' },
                            ...optLabels.map((lbl) => ({ value: lbl, label: lbl })),
                          ]}
                          onChange={(val) => updateCond({ value: val })}
                          ariaLabel="Condition answer value"
                          compact
                          fullWidth
                          accent={primaryColor}
                          accentTint={softTint}
                        />
                      ) : q?.type === 'linear_scale' && scaleValues.length > 0 ? (
                        <ExpressiveSelect
                          value={cond.value ?? ''}
                          options={[
                            { value: '', label: 'Select score…' },
                            ...scaleValues.map((v) => ({ value: v, label: v })),
                          ]}
                          onChange={(val) => updateCond({ value: val })}
                          ariaLabel="Condition scale value"
                          compact
                          fullWidth
                          accent={primaryColor}
                          accentTint={softTint}
                        />
                      ) : (
                        <input
                          type={q?.type === 'date' ? 'date' : q?.type === 'time' ? 'time' : 'text'}
                          value={cond.value ?? ''}
                          onChange={(e) => updateCond({ value: e.target.value })}
                          placeholder={needsMultiValue(cond.operator) ? 'Comma-separated values' : 'Value'}
                          className="w-full h-8 px-2.5 rounded-md border border-[#DADCE0] bg-white text-[12.5px] outline-none"
                        />
                      )}

                      {rule.conditions.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateRule(rule.id, (prev) => ({
                              ...prev,
                              conditions: prev.conditions.filter((_, i) => i !== cIdx),
                            }))
                          }
                          aria-label="Remove condition"
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="w-7" aria-hidden="true" />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E8EAED]">
                <button
                  type="button"
                  onClick={() => {
                    const firstQ = candidateQuestions[0];
                    if (!firstQ) return;
                    updateRule(rule.id, (prev) => ({
                      ...prev,
                      conditions: [
                        ...prev.conditions,
                        {
                          questionId: firstQ.id,
                          operator: defaultOperatorForQuestion(firstQ),
                          value: firstQ.options?.[0]?.label ?? '',
                        },
                      ],
                    }));
                  }}
                  className="text-[12px] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: primaryColor }}
                >
                  <Plus className="w-3 h-3" /> Add condition
                </button>

                <div className="flex items-center gap-2 text-[12.5px] text-[#3C4043]">
                  <ArrowRight className="w-3.5 h-3.5 text-[#5F6368]" />
                  <span>Then:</span>
                  <div className="w-64 max-w-full">
                    <ExpressiveSelect
                      value={rule.goToSectionId}
                      options={targetOptions}
                      onChange={(goToSectionId) =>
                        updateRule(rule.id, (prev) => ({ ...prev, goToSectionId }))
                      }
                      ariaLabel="Rule destination"
                      compact
                      fullWidth
                      accent={primaryColor}
                      accentTint={softTint}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface FormBranchFlowMapProps {
  form: FormDefinition;
  issues: FormBranchingIssue[];
  primaryColor: string;
}

export function FormBranchFlowMap({ form, issues, primaryColor }: FormBranchFlowMapProps) {
  const questionMap = new Map(form.questions.map((q) => [q.id, q]));

  return (
    <div
      data-testid="form-branch-flow-map"
      className="bg-white rounded-[8px] border border-[#DADCE0] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[15px] font-medium text-[#202124]">
          <GitBranch className="w-4 h-4" style={{ color: primaryColor }} />
          <span>Logic flow overview</span>
        </div>
        <span className="text-[12px] text-[#5F6368] tabular-nums">
          {form.sections.length} {form.sections.length === 1 ? 'section' : 'sections'}
        </span>
      </div>

      {issues.length > 0 && (
        <div className="rounded-lg border border-[#FAD2CF] bg-[#FCE8E6]/60 p-3 space-y-1.5">
          {issues.map((issue, idx) => (
            <div key={idx} className="flex items-start gap-2 text-[12.5px] text-[#A50E0E]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{issue.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        {form.sections.map((sec, idx) => {
          const secRules = sec.branchRules ?? [];
          const optionRoutes = form.questions
            .filter((q) => q.sectionId === sec.id && (q.type === 'multiple_choice' || q.type === 'dropdown'))
            .flatMap((q) =>
              (q.options ?? [])
                .filter((o) => Boolean(o.goToSectionId))
                .map((o) => ({ qTitle: q.title || 'Untitled', label: o.label, target: o.goToSectionId! })),
            );
          const fallbackTarget =
            sec.goToSectionId ?? (form.sections[idx + 1]?.id ?? SUBMIT_SENTINEL);

          return (
            <div key={sec.id} className="rounded-lg border border-[#E8EAED] bg-[#F8F9FA] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[13.5px] font-medium text-[#202124]">
                <span>
                  {idx + 1}. {sec.title || `Section ${idx + 1}`}
                </span>
                <span className="text-[11.5px] text-[#5F6368] font-normal">
                  Default → {describeTarget(fallbackTarget, form.sections)}
                </span>
              </div>
              {secRules.map((rule, rIdx) => (
                <div key={rule.id} className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#3C4043] pl-3 border-l-2" style={{ borderLeftColor: primaryColor }}>
                  <span className="font-semibold text-[#5F6368]">Rule {rIdx + 1}:</span>
                  <span>
                    {rule.conditions
                      .map((c) => {
                        const qt = questionMap.get(c.questionId)?.title || 'Question';
                        const valText = needsNoValue(c.operator)
                          ? ''
                          : needsMultiValue(c.operator)
                            ? ` [${(c.values ?? []).join(', ') || c.value || ''}]`
                            : c.operator === 'between'
                              ? ` ${c.value ?? ''}–${c.valueMax ?? ''}`
                              : ` "${c.value ?? ''}"`;
                        return `${qt} ${c.operator.replace(/_/g, ' ')}${valText}`;
                      })
                      .join(rule.match === 'any' ? ' OR ' : ' AND ')}
                  </span>
                  <ArrowRight className="w-3 h-3 text-[#5F6368]" />
                  <span className="font-medium" style={{ color: primaryColor }}>
                    {describeTarget(rule.goToSectionId, form.sections)}
                  </span>
                </div>
              ))}
              {optionRoutes.map((route, oIdx) => (
                <div key={oIdx} className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#5F6368] pl-3">
                  <span>
                    {route.qTitle}: <strong>{route.label}</strong>
                  </span>
                  <ArrowRight className="w-3 h-3" />
                  <span className="text-[#202124] font-medium">
                    {describeTarget(route.target, form.sections)}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
