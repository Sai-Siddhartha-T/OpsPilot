import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuthStore } from '@/store/useAuthStore';
import { JarvisComposer } from './JarvisComposer.jsx';
import { JarvisHeader } from './JarvisHeader.jsx';
import { useJarvisStore } from './JarvisStore.js';
import { JarvisThread } from './JarvisThread.jsx';

/**
 * Persistent, non-modal right-side JARVIS Sheet Drawer.
 * Toggleable anywhere via Cmd/Ctrl+J (preserving Cmd/Ctrl+K for CommandPalette).
 */
export function JarvisDrawer() {
  const open = useAuthStore((s) => s.jarvisOpen);
  const setOpen = useAuthStore((s) => s.setJarvisOpen);
  const width = useJarvisStore((s) => s.width);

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
          className="fixed bottom-0 right-0 top-0 z-50 flex flex-col border-l border-accent-cyan/20 bg-surface/95 backdrop-blur-xl shadow-2xl"
        >
          <JarvisHeader onClose={() => setOpen(false)} />
          <JarvisThread />
          <JarvisComposer />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
