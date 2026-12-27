import { JarvisToolActivity } from '../JarvisToolActivity.jsx';

export function AgentStatusToolUI({ events, evidence, replanningCount }) {
  return <JarvisToolActivity events={events} evidence={evidence} replanningCount={replanningCount} />;
}
