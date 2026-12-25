import { Background, Controls, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

const nodeBase = {
  borderRadius: '12px',
  padding: '10px 14px',
  fontSize: '11px',
  fontFamily: 'JetBrains Mono, monospace',
  border: '1px solid rgba(148,163,184,0.25)',
  background: '#0C111C',
  color: '#e2e8f0',
};

const INITIAL_NODES = [
  {
    id: 'supervisor',
    position: { x: 340, y: 10 },
    data: { label: 'Supervisor Router' },
    style: { ...nodeBase, borderColor: 'rgba(34,211,238,0.6)', color: '#22d3ee', fontWeight: 600 },
  },
  { id: 'em', position: { x: 0, y: 120 }, data: { label: 'Eng Manager' }, style: nodeBase },
  { id: 'dev', position: { x: 130, y: 120 }, data: { label: 'Developer' }, style: nodeBase },
  { id: 'review', position: { x: 255, y: 120 }, data: { label: 'Code Review' }, style: nodeBase },
  { id: 'qa', position: { x: 390, y: 120 }, data: { label: 'QA Agent' }, style: nodeBase },
  { id: 'devops', position: { x: 510, y: 120 }, data: { label: 'DevOps' }, style: nodeBase },
  { id: 'sre', position: { x: 630, y: 120 }, data: { label: 'SRE Agent' }, style: nodeBase },
  { id: 'sec', position: { x: 220, y: 215 }, data: { label: 'Security' }, style: nodeBase },
  { id: 'docs', position: { x: 450, y: 215 }, data: { label: 'Documentation' }, style: nodeBase },
  {
    id: 'hitl',
    position: { x: 325, y: 310 },
    data: { label: 'HITL Approval Gate' },
    style: { ...nodeBase, borderColor: 'rgba(245,158,11,0.6)', color: '#fcd34d', fontWeight: 600 },
  },
];

const AGENT_IDS = ['em', 'dev', 'review', 'qa', 'devops', 'sre', 'sec', 'docs'];

const INITIAL_EDGES = [
  ...AGENT_IDS.map((id) => ({
    id: `sup-${id}`,
    source: 'supervisor',
    target: id,
    animated: true,
    style: { stroke: 'rgba(34,211,238,0.45)' },
  })),
  ...['dev', 'sre', 'sec', 'em'].map((id) => ({
    id: `${id}-hitl`,
    source: id,
    target: 'hitl',
    style: { stroke: 'rgba(245,158,11,0.4)' },
  })),
];

export function AgentFlowGraph() {
  return (
    <div className="h-[390px] w-full overflow-hidden rounded-xl border border-border-subtle bg-canvas/80">
      <ReactFlow
        nodes={INITIAL_NODES}
        edges={INITIAL_EDGES}
        fitView
        attributionPosition="bottom-right"
      >
        <Background color="rgba(148,163,184,0.12)" gap={20} />
        <Controls className="!bg-surface !border-border-subtle" />
      </ReactFlow>
    </div>
  );
}
