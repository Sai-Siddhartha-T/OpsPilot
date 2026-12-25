import { Bot, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';

export function JarvisAgentStatus({ streaming, statusText, agentTitle }) {
  if (streaming) {
    return (
      <Badge className="border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan font-mono text-[10px]">
        <Loader2 className="h-3 w-3 animate-spin" />
        {statusText || 'Running...'}
      </Badge>
    );
  }
  return (
    <Badge className="font-mono text-[10px]">
      <Bot className="h-3 w-3 text-accent-cyan" />
      {agentTitle || 'Supervisor Ready'}
    </Badge>
  );
}
