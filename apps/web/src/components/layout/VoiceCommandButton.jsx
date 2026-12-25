import { useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/primitives';

/**
 * Browser-native Web Speech API STT trigger.
 * Populates the prompt input only — NEVER executes consequential actions automatically.
 */
export function VoiceCommandButton({ onTranscript }) {
  const [listening, setListening] = useState(false);

  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  if (!SpeechRecognition) {
    return (
      <Button type="button" variant="ghost" size="icon" disabled title="Voice recognition unsupported in this browser">
        <MicOff className="h-4 w-4 text-slate-600" />
      </Button>
    );
  }

  const toggleListen = () => {
    if (listening) {
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript;
      if (text) onTranscript(text);
    };
    recognition.start();
  };

  return (
    <Button
      type="button"
      variant={listening ? 'danger' : 'secondary'}
      size="icon"
      onClick={toggleListen}
      title={listening ? 'Stop voice capture' : 'Speak a command into JARVIS'}
    >
      <Mic className={`h-4 w-4 ${listening ? 'animate-pulse' : ''}`} />
    </Button>
  );
}
