import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { executeAgentStepApi, planAgentRun } from '../lib/api';
import type { AgentRun, AgentStep, AuthUserProfile } from '../types';
import { EmptyState, triggerBase64Download } from './ui/Primitives';

interface AgentWorkspaceProps {
  selectedModel: string;
  user: AuthUserProfile | null;
  googleConnected: boolean;
  incognito: boolean;
  onRefreshLibrary: () => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

const SAMPLE_GOALS = [
  'Create an executive market analysis PDF on open-source AI agents and save a markdown brief to Library.',
  'Search my Gmail for recent invoices or receipts and produce a clean summary report.',
  'Search my Google Drive for project notes and draft a follow-up email to team@example.com with the status.',
  'Open my desktop terminal and reorganize local files (tests unsupported OS control transparency).',
];

export function AgentWorkspace({
  selectedModel,
  user,
  googleConnected,
  incognito,
  onRefreshLibrary,
  onNotify,
}: AgentWorkspaceProps) {
  const [goalInput, setGoalInput] = useState('');
  const [planning, setPlanning] = useState(false);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [runningStepId, setRunningStepId] = useState<string | null>(null);
  const [editableParams, setEditableParams] = useState<Record<string, Record<string, string>>>({});
  const [lastPdf, setLastPdf] = useState<{ base64: string; filename: string } | null>(null);

  const handlePlan = async (goalText?: string) => {
    const targetGoal = (goalText ?? goalInput).trim();
    if (!targetGoal) return;
    setPlanning(true);
    setRun(null);
    setLastPdf(null);
    setEditableParams({});

    try {
      const planned = await planAgentRun({
        goal: targetGoal,
        connectedGoogle: googleConnected,
        model: selectedModel,
        incognito,
      });
      setRun(planned);
      const paramDrafts: Record<string, Record<string, string>> = {};
      for (const s of planned.steps) {
        if (s.risk === 'requires_approval') {
          paramDrafts[s.id] = Object.fromEntries(
            Object.entries(s.params).map(([k, v]) => [k, String(v ?? '')])
          );
        }
      }
      setEditableParams(paramDrafts);
      onNotify('info', 'Execution plan generated', `${planned.steps.length} steps ready for review.`);
    } catch (err) {
      onNotify(
        'error',
        'Planning failed',
        err instanceof Error ? err.message : 'Unable to create agent plan.'
      );
    } finally {
      setPlanning(false);
    }
  };

  const buildPriorContext = (steps: AgentStep[], upToIndex: number): string => {
    return steps
      .slice(0, upToIndex)
      .filter((s) => s.status === 'completed' && s.output)
      .map((s) => `[Step ${s.index}: ${s.title}]\n${s.output}`)
      .join('\n\n');
  };

  const executeSingleStep = async (
    currentRun: AgentRun,
    stepIndex: number,
    approved: boolean,
    pdfState: { base64: string; filename: string } | null
  ): Promise<{ updatedRun: AgentRun; nextPdf: { base64: string; filename: string } | null }> => {
    const step = currentRun.steps[stepIndex];
    const overriddenParams = editableParams[step.id]
      ? { ...step.params, ...editableParams[step.id] }
      : step.params;

    setRunningStepId(step.id);

    const markRunning: AgentRun = {
      ...currentRun,
      status: 'running',
      steps: currentRun.steps.map((s, idx) =>
        idx === stepIndex ? { ...s, status: 'running', error: undefined, params: overriddenParams } : s
      ),
    };
    setRun(markRunning);

    const priorContext = buildPriorContext(markRunning.steps, stepIndex);
    const result = await executeAgentStepApi({
      step: { ...step, params: overriddenParams },
      priorContext,
      lastPdfBase64: pdfState?.base64,
      lastPdfFilename: pdfState?.filename,
      approved,
      model: selectedModel,
      incognito,
    });

    let nextPdf = pdfState;
    if (result.artifact?.type === 'pdf' && result.artifact.data) {
      const pdfData = result.artifact.data as { base64: string; filename: string };
      nextPdf = { base64: pdfData.base64, filename: pdfData.filename };
      setLastPdf(nextPdf);
      onRefreshLibrary();
    } else if (result.artifact?.type === 'library_item' || step.tool === 'library_delete') {
      onRefreshLibrary();
    }

    const updatedSteps = markRunning.steps.map((s, idx) =>
      idx === stepIndex
        ? {
            ...s,
            status: result.status,
            output: result.output,
            error: result.error,
            artifact: result.artifact,
          }
        : s
    );

    const allDone = updatedSteps.every((s) =>
      ['completed', 'rejected', 'blocked', 'failed'].includes(s.status)
    );
    const anyFailed = updatedSteps.some((s) => s.status === 'failed');

    const updatedRun: AgentRun = {
      ...markRunning,
      steps: updatedSteps,
      status: allDone ? (anyFailed ? 'failed' : 'completed') : 'ready',
    };
    setRun(updatedRun);
    setRunningStepId(null);

    if (result.status === 'failed') {
      onNotify('error', `Step ${step.index} failed`, result.error);
    } else if (result.status === 'completed') {
      onNotify('success', `Step ${step.index} completed`, step.title);
    }

    return { updatedRun, nextPdf };
  };

  const handleRunSafeSequence = async () => {
    if (!run || runningStepId) return;
    let workingRun = run;
    let workingPdf = lastPdf;

    for (let i = 0; i < workingRun.steps.length; i++) {
      const step = workingRun.steps[i];
      if (step.status !== 'pending') continue;

      if (step.risk === 'requires_approval') {
        const paused: AgentRun = {
          ...workingRun,
          status: 'paused_for_approval',
          steps: workingRun.steps.map((s, idx) =>
            idx === i ? { ...s, status: 'awaiting_approval' } : s
          ),
        };
        setRun(paused);
        onNotify(
          'warning',
          'Approval required',
          `Review step ${step.index} (${step.title}) before execution.`
        );
        return;
      }

      if (step.risk === 'unsupported') continue;

      const { updatedRun, nextPdf } = await executeSingleStep(workingRun, i, false, workingPdf);
      workingRun = updatedRun;
      workingPdf = nextPdf;

      if (workingRun.steps[i].status === 'failed') {
        return;
      }
    }
  };

  const handleApproveStep = async (stepIndex: number) => {
    if (!run || runningStepId) return;
    await executeSingleStep(run, stepIndex, true, lastPdf);
  };

  const handleRejectStep = (stepIndex: number) => {
    if (!run) return;
    const updatedSteps = run.steps.map((s, idx) =>
      idx === stepIndex
        ? { ...s, status: 'rejected' as const, error: 'Rejected by user during approval review.' }
        : s
    );
    setRun({ ...run, steps: updatedSteps, status: 'ready' });
    onNotify('info', `Step ${stepIndex + 1} skipped`, 'Action was rejected by user.');
  };

  const completedCount = run?.steps.filter((s) => s.status === 'completed').length || 0;
  const failedCount = run?.steps.filter((s) => s.status === 'failed').length || 0;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header & Goal Composer */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h1 className="text-lg font-display font-semibold text-zinc-950 dark:text-zinc-50">
              Agent Mode
            </h1>
            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>Google Plugins: {googleConnected ? 'Connected' : 'Not connected'}</span>
              <span aria-hidden="true">·</span>
              <span>Approval gate: Enforced</span>
              <span aria-hidden="true">·</span>
              <span>Local OS control: Unavailable</span>
            </div>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-2xl">
            Describe a multi-step goal. NamelessAI breaks it into inspectable tool steps, executes
            read-only steps automatically, and pauses for your explicit approval before sending
            emails, uploading to Drive, or deleting Library items.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handlePlan();
          }}
          className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-3"
        >
          <textarea
            rows={3}
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder="Describe what you want Agent Mode to plan and execute..."
            className="w-full resize-none bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-white/[0.06]">
            <span className="text-[11px] text-zinc-500">
              {user
                ? 'Signed in — Library writes enabled (unless Incognito).'
                : 'Guest mode — safe analysis and PDF export available; sign in for Library & Google tools.'}
            </span>
            <button
              type="submit"
              disabled={planning || !goalInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              {planning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Planning steps...</span>
                </>
              ) : (
                <>
                  <Bot className="w-3.5 h-3.5" />
                  <span>Generate Execution Plan</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Quick Examples when no active run */}
        {!run && !planning && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Example workflows
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAMPLE_GOALS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setGoalInput(sample);
                    handlePlan(sample);
                  }}
                  className="text-left rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-3.5 text-xs text-zinc-700 dark:text-zinc-300 hover:border-violet-500/40 transition-colors cursor-pointer leading-relaxed"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Plan & Step Execution */}
        {run && (
          <div className="space-y-4">
            <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold font-display text-zinc-900 dark:text-zinc-100">
                  {run.summary}
                </p>
                <p className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
                  {completedCount}/{run.steps.length} completed · {failedCount} failed · Status:{' '}
                  {run.status.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRunSafeSequence}
                  disabled={
                    Boolean(runningStepId) ||
                    !run.steps.some((s) => s.status === 'pending')
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Pending Steps</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {run.steps.map((step, idx) => {
                const isApprovalPending =
                  step.risk === 'requires_approval' &&
                  (step.status === 'pending' || step.status === 'awaiting_approval');
                const draftFields = editableParams[step.id] || {};

                return (
                  <div
                    key={step.id}
                    className={`rounded-xl border p-4 bg-white dark:bg-[#111113] transition-colors ${
                      step.status === 'awaiting_approval'
                        ? 'border-amber-500/45'
                        : step.status === 'failed'
                          ? 'border-red-500/35'
                          : step.status === 'completed'
                            ? 'border-emerald-500/25'
                            : 'border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="mt-0.5 shrink-0">
                          {step.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          ) : step.status === 'running' ? (
                            <Loader2 className="w-4 h-4 text-violet-500 animate-spin" />
                          ) : step.status === 'failed' || step.status === 'rejected' ? (
                            <XCircle className="w-4 h-4 text-red-500" />
                          ) : step.risk === 'unsupported' ? (
                            <AlertTriangle className="w-4 h-4 text-zinc-400" />
                          ) : step.risk === 'requires_approval' ? (
                            <ShieldAlert className="w-4 h-4 text-amber-500" />
                          ) : (
                            <Clock className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono text-zinc-400 tabular-nums">
                              0{step.index}.
                            </span>
                            <h3 className="text-xs font-semibold font-display text-zinc-900 dark:text-zinc-100">
                              {step.title}
                            </h3>
                            <span className="text-[11px] font-mono text-zinc-500">
                              · {step.tool}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                            {step.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-[11px]">
                        {step.risk === 'safe' && (
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Safe</span>
                          </span>
                        )}
                        {step.risk === 'requires_approval' && (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Approval Required</span>
                          </span>
                        )}
                        {step.risk === 'unsupported' && (
                          <span className="text-zinc-500 font-medium">Unavailable Runtime</span>
                        )}
                      </div>
                    </div>

                    {/* Explicit Approval Review Panel for Risky Actions */}
                    {isApprovalPending && (
                      <div className="mt-4 pt-3.5 border-t border-zinc-200 dark:border-white/[0.07] space-y-3">
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          <strong>Review before executing:</strong> {step.riskReason}
                        </p>

                        <div className="grid grid-cols-1 gap-2.5">
                          {Object.entries(draftFields).map(([key, val]) => (
                            <label key={key} className="block">
                              <span className="block text-[11px] font-mono text-zinc-500 mb-1">
                                {key}
                              </span>
                              {key === 'body' || val.length > 90 ? (
                                <textarea
                                  rows={4}
                                  value={val}
                                  onChange={(e) =>
                                    setEditableParams((prev) => ({
                                      ...prev,
                                      [step.id]: { ...prev[step.id], [key]: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={val}
                                  onChange={(e) =>
                                    setEditableParams((prev) => ({
                                      ...prev,
                                      [step.id]: { ...prev[step.id], [key]: e.target.value },
                                    }))
                                  }
                                  className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                                />
                              )}
                            </label>
                          ))}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleRejectStep(idx)}
                            disabled={Boolean(runningStepId)}
                            className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                          >
                            Reject Action
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproveStep(idx)}
                            disabled={Boolean(runningStepId)}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium cursor-pointer"
                          >
                            Approve & Execute
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Step Output */}
                    {step.output && (
                      <div className="mt-3.5 pt-3 border-t border-zinc-200 dark:border-white/[0.06]">
                        <pre className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed max-h-60 overflow-y-auto">
                          {step.output}
                        </pre>

                        {step.artifact?.type === 'pdf' && Boolean(step.artifact.data) && (
                          <div className="mt-3">
                            <button
                              type="button"
                              onClick={() => {
                                const d = step.artifact!.data as {
                                  base64: string;
                                  filename: string;
                                };
                                triggerBase64Download(d.base64, d.filename, 'application/pdf');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-500/35 bg-violet-600/10 text-violet-600 dark:text-violet-300 text-xs font-medium hover:bg-violet-600/20 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download {step.artifact.label}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Step Error & Retry Recovery */}
                    {step.error && (
                      <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-red-600 dark:text-red-400">{step.error}</p>
                        {step.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() =>
                              executeSingleStep(
                                run,
                                idx,
                                step.risk === 'requires_approval',
                                lastPdf
                              )
                            }
                            disabled={Boolean(runningStepId)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/10 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry Step</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!run && !planning && (
          <EmptyState
            icon={Bot}
            title="Verified Multi-Step Execution"
            description="Every risky action—sending email, uploading documents, or deleting data—pauses for your explicit review and confirmation."
          />
        )}
      </div>
    </div>
  );
}
