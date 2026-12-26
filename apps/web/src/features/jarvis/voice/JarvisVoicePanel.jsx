import { Mic, MicOff, PhoneOff, Square } from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import { useJarvisVoice } from './useJarvisVoice.js';

export function JarvisVoicePanel({ onTranscript }) {
  const {
    status,
    error,
    transcript,
    sessionSeconds,
    sessionInfo,
    connect,
    disconnect,
    interrupt,
  } = useJarvisVoice({ onTranscript });

  const isActive = status !== 'idle' && status !== 'error';
  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="border-b border-border-subtle bg-canvas/70 px-4 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge
            className={
              status === 'listening'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : status === 'speaking'
                  ? 'border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan'
                  : status === 'connecting'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : status === 'error'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                      : 'text-slate-400'
            }
          >
            Voice: {status}
          </Badge>
          {isActive && (
            <span className="font-mono text-[10px] text-slate-400">{formatTime(sessionSeconds)}</span>
          )}
          {sessionInfo?.model && (
            <span className="hidden sm:inline font-mono text-[9px] text-slate-500">
              {sessionInfo.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {status === 'speaking' && (
            <Button type="button" size="sm" variant="secondary" onClick={interrupt}>
              <Square className="h-3 w-3" />
              Interrupt
            </Button>
          )}
          {isActive ? (
            <Button type="button" size="sm" variant="danger" onClick={disconnect}>
              <PhoneOff className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          ) : (
            <Button type="button" size="sm" variant="cyan" onClick={() => void connect()}>
              {status === 'error' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              Live Voice
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
          {error}
        </p>
      )}
      {transcript && <p className="text-[11px] text-slate-300 italic">{transcript}</p>}
    </div>
  );
}
