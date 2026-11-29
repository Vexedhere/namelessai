'use client';

const missions = [
  { icon: '⌕', name: 'Research a subject', detail: 'Gather evidence, compare sources, and create a sourced report.', tag: 'RESEARCH', prompt: 'Research this subject thoroughly using the available tools. Break it into focused questions, gather evidence, compare sources, separate facts from uncertainty, and produce a structured brief with sources where available.' },
  { icon: '▤', name: 'Work with files', detail: 'Analyse documents, extract information, and find patterns.', tag: 'ANALYSIS', prompt: 'Analyse the attached files as source material. Extract key facts, compare documents, identify inconsistencies, calculate useful metrics where possible, and deliver findings with references to filenames. Do not guess when data is missing.' },
  { icon: '⌘', name: 'Plan a project', detail: 'Map milestones, dependencies, and the next best actions.', tag: 'PLANNING', prompt: 'Act as a project execution agent. Clarify the desired outcome if needed, create milestones and dependencies, then execute the steps that are possible with the available tools. Track what is complete and what is blocked.' },
  { icon: '↗', name: 'Run a workflow', detail: 'Coordinate multi-step work and verify the outcome.', tag: 'EXECUTION', prompt: 'Execute this workflow end to end using only the tools actually available. First identify the outcome and dependencies, then take actions in order, request approval before consequential external actions, verify each result, and report completed, failed, and blocked steps.' },
];

export function AgentLaunchpad({ onLaunch, onVoice }: { onLaunch: (prompt: string) => void; onVoice?: () => void }) {
  return (
    <main className="nova-agent">
      <div className="nova-agent-head"><span className="nova-agent-live"><i /> AGENT ONLINE</span><span>PLAN <b>→</b> ACT <b>→</b> VERIFY</span></div>
      <section className="nova-agent-hero">
        <div><p className="nova-eyebrow"><span /> AUTONOMOUS WORKSPACE</p><h1>Give it a goal.<br /><em>Move work forward.</em></h1><p>Describe the outcome. NamelessAI can plan the steps, use enabled tools, and show you what was actually completed.</p>
          {onVoice && <button type="button" onClick={onVoice}>◖ &nbsp; Start with voice</button>}
        </div>
        <div className="nova-agent-core"><div className="nova-core-ring"><span>✧</span></div><small>MISSION CONTROL</small><b>READY FOR INPUT</b></div>
      </section>
      <section className="nova-missions"><div className="nova-section-title"><div><span>MISSION TEMPLATES</span><h2>Choose what needs doing</h2></div><small>Every mission can be customized.</small></div>
        <div className="nova-mission-grid">{missions.map((mission, index) => <button type="button" key={mission.name} onClick={() => onLaunch(mission.prompt)}><div className="nova-mission-top"><span>{mission.icon}</span><small>0{index + 1} / {mission.tag}</small><i>↗</i></div><b>{mission.name}</b><p>{mission.detail}</p></button>)}</div>
      </section>
      <p className="nova-agent-foot">You stay in control. Consequential actions can require your approval, and results are reported honestly.</p>
    </main>
  );
}
