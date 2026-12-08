'use client';

import type { ReactNode } from 'react';
import { Icon, type IconName } from './ds/Icon';

const jobs: { id: string; icon: IconName; name: string; desc: string; prompt: string }[] = [
  { id: 'research', icon: 'search', name: 'Research a subject', desc: 'Gather evidence, compare sources and produce a useful brief.', prompt: 'Research this subject thoroughly using the available tools. Break it into focused questions, gather evidence, compare sources, separate facts from uncertainty, and produce a structured brief with sources where available.' },
  { id: 'plan', icon: 'listCheck', name: 'Plan a project', desc: 'Turn an outcome into milestones, dependencies and next actions.', prompt: 'Act as a project execution agent. Clarify the desired outcome if needed, create milestones and dependencies, then execute the steps that are possible with the available tools. Track what is complete and what is blocked.' },
  { id: 'analyse', icon: 'fileText', name: 'Analyse files', desc: 'Read documents and turn raw information into decisions.', prompt: 'Analyse the attached files as source material. Extract key facts, compare documents, identify inconsistencies, calculate useful metrics where possible, and deliver findings with references to filenames. Do not guess when data is missing.' },
  { id: 'workflow', icon: 'zap', name: 'Run a workflow', desc: 'Coordinate a multi-step task and verify each action.', prompt: 'Execute this workflow end to end using only the tools actually available. First identify the outcome and dependencies, then take actions in order, request approval before consequential external actions, verify each result, and report completed, failed, and blocked steps.' },
];

/** The Agent workspace landing page: deliberately different from chat (outcome-first, plan → act → verify). */
export function AgentLaunchpad({ onLaunch, onVoice, composer }: { onLaunch: (prompt: string) => void; onVoice?: () => void; composer: ReactNode }) {
  return (
    <div className="ds-col ds-agent">
      <header className="ds-agent-hero ds-rise">
        <div>
          <span className="ds-badge"><Icon name="agent" size={13} style={{ marginRight: 6 }} /> Agent workspace</span>
          <h1>Give it a <em>mission.</em></h1>
          <p>Describe the outcome, not the steps. The agent plans the work, uses the tools that are enabled, asks before anything risky and checks what it actually completed.</p>
        </div>
        <div className="ds-agent-art" aria-hidden><i /><i /><b><Icon name="agent" size={30} /></b></div>
      </header>

      <div className="ds-home-composer ds-rise" style={{ animationDelay: '60ms' }}>{composer}</div>

      <div className="ds-steps ds-rise" style={{ animationDelay: '110ms' }}>
        <div className="ds-step"><small>01</small><b><Icon name="listCheck" size={17} /> Plan</b><p>Breaks the outcome into clear steps.</p></div>
        <div className="ds-step"><small>02</small><b><Icon name="wrench" size={17} /> Act</b><p>Runs enabled tools and asks before sensitive actions.</p></div>
        <div className="ds-step"><small>03</small><b><Icon name="shieldCheck" size={17} /> Verify</b><p>Checks each result before it reports back.</p></div>
      </div>

      <section className="ds-section ds-rise" style={{ animationDelay: '150ms' }} aria-label="Mission templates">
        <div className="ds-section-head"><h2>Start from a template</h2></div>
        <div className="ds-grid-2">
          {jobs.map((job) => (
            <button type="button" key={job.id} className="ds-card" onClick={() => onLaunch(job.prompt)}>
              <span className="ds-card-icon"><Icon name={job.icon} size={20} /></span>
              <span>
                <h3>{job.name}</h3>
                <p>{job.desc}</p>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="ds-agent-note ds-rise" style={{ animationDelay: '190ms' }}>
        <Icon name="shield" size={17} />
        <span><b>Execution with guardrails.</b> The agent only uses the tools configured for this app, asks for confirmation where required, and reports unavailable capabilities instead of pretending.</span>
      </div>
      {onVoice && (
        <div style={{ marginTop: 16 }}>
          <button type="button" className="ds-btn ds-btn-outline" onClick={onVoice}><Icon name="mic" size={16} /> Start a voice mission</button>
        </div>
      )}
    </div>
  );
}
