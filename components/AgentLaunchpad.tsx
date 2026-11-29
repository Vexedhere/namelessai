'use client';

const jobs = [
  { id: '01', symbol: '⌕', name: 'Research & report', desc: 'Investigate a subject, compare evidence, and assemble a sourced brief.', tag: 'RESEARCH', prompt: 'Research this subject thoroughly using the available tools. Break it into focused questions, gather evidence, compare sources, separate facts from uncertainty, and produce a structured brief with sources where available.' },
  { id: '02', symbol: '▤', name: 'Plan a project', desc: 'Turn an outcome into milestones, dependencies, and next actions.', tag: 'PLANNING', prompt: 'Act as a project execution agent. Clarify the desired outcome if needed, create milestones and dependencies, then execute the steps that are possible with the available tools. Track what is complete and what is blocked.' },
  { id: '03', symbol: '⌁', name: 'Analyse documents', desc: 'Read files, find patterns, and surface the decisions that matter.', tag: 'DOCUMENTS', prompt: 'Analyse the attached files as source material. Extract key facts, compare documents, identify inconsistencies, calculate useful metrics where possible, and deliver findings with references to filenames. Do not guess when data is missing.' },
  { id: '04', symbol: '↗', name: 'Run a workflow', desc: 'Coordinate multiple steps and verify what was actually completed.', tag: 'EXECUTION', prompt: 'Execute this workflow end to end using only the tools actually available. First identify the outcome and dependencies, then take actions in order, request approval before consequential external actions, verify each result, and report completed, failed, and blocked steps.' },
];

export function AgentLaunchpad({ onLaunch, onVoice }: { onLaunch: (prompt: string) => void; onVoice?: () => void }) {
  return (
    <main className="agent-studio">
      <div className="agent-studio-meta"><span><i /> AGENT WORKSPACE</span><span>PLAN / EXECUTE / VERIFY</span></div>
      <section className="agent-studio-intro">
        <div>
          <p className="agent-studio-kicker">A DIFFERENT WAY TO WORK</p>
          <h1>Give the work<br />a <em>clear outcome.</em></h1>
        </div>
        <div className="agent-studio-description">
          <p>Describe what done looks like. Your agent will break the task into steps, use the tools available to it, and tell you what it could—and could not—complete.</p>
          {onVoice && <button type="button" onClick={onVoice}>Start with voice <span>↗</span></button>}
        </div>
      </section>
      <section className="agent-studio-process" aria-label="How agent mode works">
        <div><span>01</span><b>Understand</b><small>Clarify the desired result</small></div>
        <div><span>02</span><b>Make a plan</b><small>Break work into steps</small></div>
        <div><span>03</span><b>Take action</b><small>Use enabled tools safely</small></div>
        <div><span>04</span><b>Check the result</b><small>Report what happened</small></div>
      </section>
      <section className="agent-studio-missions">
        <div className="agent-studio-heading"><div><span>MISSION STARTERS</span><h2>Choose a kind of work</h2></div><p>These are starting points, not limits.</p></div>
        <div className="agent-studio-grid">
          {jobs.map((job) => <button key={job.id} type="button" onClick={() => onLaunch(job.prompt)}>
            <span className="agent-studio-card-top"><small>{job.id} / {job.tag}</small><i>{job.symbol}</i></span>
            <b>{job.name}</b><p>{job.desc}</p><span className="agent-studio-card-bottom">START MISSION <i>↗</i></span>
          </button>)}
        </div>
      </section>
      <p className="agent-studio-note"><span>NOTE</span> Agent actions depend on the selected model and tools enabled in this workspace. Consequential actions may require your approval.</p>
    </main>
  );
}
