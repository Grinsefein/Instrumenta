import { Link2 } from 'lucide-react';
import type { FormSettings } from '../../lib/forms/types';
import { FormSwitch } from './FormBanner';

interface FormSettingsPanelProps {
  settings: FormSettings;
  primaryColor: string;
  onChange: (next: FormSettings) => void;
  onApplyDefaultPoints?: (points: number) => void;
  onOpenPrefill: () => void;
}

export function FormSettingsPanel({
  settings,
  primaryColor,
  onChange,
  onApplyDefaultPoints,
  onOpenPrefill,
}: FormSettingsPanelProps) {
  const update = <K extends keyof FormSettings>(key: K, value: FormSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="max-w-[760px] mx-auto px-3 sm:px-4 py-6 space-y-4">
      <div className="bg-white rounded-[8px] border border-[#DADCE0] divide-y divide-[#E8EAED]">
        <div className="px-5 sm:px-6 py-5">
          <h2 className="text-[20px] font-display font-normal text-[#202124]">Settings</h2>
        </div>

        {/* Quiz settings */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[15px] font-medium text-[#202124]">Make this a quiz</div>
              <div className="text-[12.5px] text-[#5F6368]">
                Assign point values, set answer keys, and automatically provide feedback.
              </div>
            </div>
            <FormSwitch
              testId="setting-is-quiz"
              checked={settings.isQuiz}
              onChange={(v) => update('isQuiz', v)}
              label="Make this a quiz"
              accent={primaryColor}
            />
          </div>

          {settings.isQuiz && (
            <div className="pl-3 sm:pl-5 pt-2 space-y-4 border-l border-[#E0E0E0]">
              <div className="space-y-2">
                <div className="text-[13px] font-medium text-[#202124]">Release grades</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  {(
                    [
                      { value: 'immediate' as const, label: 'Immediately after each submission' },
                      { value: 'manual' as const, label: 'Later, after manual review' },
                    ] as const
                  ).map((opt) => {
                    const active = settings.releaseMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => update('releaseMode', opt.value)}
                        className={`flex-1 px-3.5 py-2.5 rounded-lg border text-left text-[13px] transition-colors cursor-pointer ${
                          active ? 'font-medium text-[#202124]' : 'border-[#DADCE0] text-[#5F6368] hover:bg-[#F8F9FA]'
                        }`}
                        style={active ? { borderColor: primaryColor, backgroundColor: `${primaryColor}10` } : undefined}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-[13px] font-medium text-[#202124]">Respondent settings</div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-[#3C4043]">Missed questions</span>
                  <FormSwitch
                    checked={settings.showMissedQuestions}
                    onChange={(v) => update('showMissedQuestions', v)}
                    label="Show missed questions"
                    accent={primaryColor}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-[#3C4043]">Correct answers</span>
                  <FormSwitch
                    checked={settings.showCorrectAnswers}
                    onChange={(v) => update('showCorrectAnswers', v)}
                    label="Show correct answers"
                    accent={primaryColor}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-[#3C4043]">Point values</span>
                  <FormSwitch
                    checked={settings.showPointValues}
                    onChange={(v) => update('showPointValues', v)}
                    label="Show point values"
                    accent={primaryColor}
                  />
                </div>
                <div className="pt-2 border-t border-[#E8EAED] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13.5px] text-[#3C4043]">Default question point value</div>
                    <div className="text-[12px] text-[#5F6368]">Points assigned automatically to new quiz questions.</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      data-testid="setting-default-points"
                      value={settings.defaultQuestionPoints ?? 10}
                      onChange={(e) =>
                        update(
                          'defaultQuestionPoints',
                          Math.max(0, Math.min(1000, Math.round(Number(e.target.value) || 0))),
                        )
                      }
                      aria-label="Default question point value"
                      className="w-20 h-9 px-2.5 rounded-lg border border-[#DADCE0] bg-white text-[13.5px] text-right tabular-nums outline-none"
                    />
                    <span className="text-[12.5px] text-[#5F6368]">pts</span>
                    {onApplyDefaultPoints && (
                      <button
                        type="button"
                        onClick={() => onApplyDefaultPoints(settings.defaultQuestionPoints ?? 10)}
                        className="px-3 h-9 rounded-full border border-[#DADCE0] text-[12px] font-medium hover:bg-[#F1F3F4] cursor-pointer"
                        style={{ color: primaryColor }}
                      >
                        Apply to all
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Responses settings */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          <h3 className="text-[15px] font-medium text-[#202124]">Responses</h3>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] text-[#202124]">Collect email addresses</div>
              <div className="text-[12px] text-[#5F6368]">Require respondents to enter or confirm a valid email.</div>
            </div>
            <FormSwitch
              checked={settings.collectEmail}
              onChange={(v) => update('collectEmail', v)}
              label="Collect email addresses"
              accent={primaryColor}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] text-[#202124]">Limit to 1 response</div>
              <div className="text-[12px] text-[#5F6368]">Prevent duplicate submissions from the same account or browser session.</div>
            </div>
            <FormSwitch
              checked={settings.limitOneResponse}
              onChange={(v) => update('limitOneResponse', v)}
              label="Limit to 1 response"
              accent={primaryColor}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] text-[#202124]">Allow response editing</div>
              <div className="text-[12px] text-[#5F6368]">Respondents can update their answers after submitting.</div>
            </div>
            <FormSwitch
              checked={settings.allowResponseEdit}
              onChange={(v) => update('allowResponseEdit', v)}
              label="Allow response editing"
              accent={primaryColor}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14px] text-[#202124]">Disable autosave for all respondents</div>
              <div className="text-[12px] text-[#5F6368]">
                Kiosk/exam mode: no drafts are saved on this device, so the next respondent starts with a clean form.
              </div>
            </div>
            <FormSwitch
              testId="setting-disable-autosave"
              checked={Boolean(settings.disableAutosave)}
              onChange={(v) => update('disableAutosave', v)}
              label="Disable autosave for all respondents"
              accent={primaryColor}
            />
          </div>
        </div>

        {/* Presentation settings */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          <h3 className="text-[15px] font-medium text-[#202124]">Presentation</h3>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[14px] text-[#202124]">Show progress bar</span>
            <FormSwitch
              checked={settings.showProgressBar}
              onChange={(v) => update('showProgressBar', v)}
              label="Show progress bar"
              accent={primaryColor}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[14px] text-[#202124]">Shuffle question order</span>
            <FormSwitch
              checked={settings.shuffleQuestions}
              onChange={(v) => update('shuffleQuestions', v)}
              label="Shuffle question order"
              accent={primaryColor}
            />
          </div>
          <div className="space-y-1.5 pt-1">
            <label htmlFor="form-confirm-msg" className="block text-[13.5px] font-medium text-[#202124]">
              Confirmation message
            </label>
            <textarea
              id="form-confirm-msg"
              rows={2}
              value={settings.confirmationMessage}
              onChange={(e) => update('confirmationMessage', e.target.value)}
              placeholder="Your response has been recorded."
              className="w-full px-3 py-2 rounded-lg border border-[#DADCE0] text-[13.5px] text-[#202124] outline-none resize-none focus:border-[#673AB7]"
            />
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenPrefill}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#DADCE0] text-[13.5px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] cursor-pointer"
            >
              <Link2 className="w-4 h-4" style={{ color: primaryColor }} />
              <span>Get pre-filled link</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
