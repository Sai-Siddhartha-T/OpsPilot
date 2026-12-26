import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuthStore } from '@/store/useAuthStore';
import { JarvisComposer } from './JarvisComposer.jsx';
import { JarvisHeader } from './JarvisHeader.jsx';
import { JarvisRuntimeProvider } from './JarvisRuntimeProvider.jsx';
import { useJarvisStore } from './JarvisStore.js';
import { JarvisThread } from './JarvisThread.jsx';
import { JarvisVoicePanel } from './voice/JarvisVoicePanel.jsx';

/**
 * Persistent, non-modal right-side JARVIS Sheet Drawer.
 * Toggleable anywhere via Cmd/Ctrl+J (preserving Cmd/Ctrl+K for CommandPalette).
 */
export function JarvisDrawer() {
  const open = useAuthStore((s) => s.jarvisOpen);
  const setOpen = useAuthStore((s) => s.setJarvisOpen);
  const orgId = useAuthStore((s) => s.orgId);
  const activeProjectId = useAuthStore((s) => s.activeProjectId);
  const width = useJarvisStore((s) => s.width);
  const resetForTenant = useJarvisStore((s) => s.resetForTenant);

  useEffect(() => {
    resetForTenant(`${orgId || 'none'}:${activeProjectId || 'all'}`);
  }, [orgId, activeProjectId, resetForTenant]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="dialog"
          aria-label="JARVIS Command Center"
          aria-modal="false"
          initial={{ x: '100%', opacity: 0.85 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0.85 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          style={{ width: `min(100vw, ${width}px)` }}
          className="fixed bottom-0 right-0 top-0 z-50 flex flex-col border-l border-line-subtle bg-void/95 backdrop-blur-xl shadow-[inset_1px_0_0_0_rgba(255,255,255,0.05),0_0_60px_-15px_rgba(0,0,0,0.9)]"
        >
          <JarvisRuntimeProvider>
            <JarvisHeader onClose={() => setOpen(false)} />
            <JarvisVoicePanel />
            <JarvisThread />
            <JarvisComposer />
          </JarvisRuntimeProvider>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
