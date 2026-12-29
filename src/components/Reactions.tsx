// Reacciones de los comentarios y de las novedades. Una por persona: otra la reemplaza y la misma la quita.
import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { SmilePlus } from 'lucide-react';
import { REACTIONS } from '../../shared/comments';
import { Emoji } from './Emoji';
import { EASE_OUT, useUi } from './ui';
import { trackUse } from '../lib/metrics';

export function ReactionBar({
  url,
  reactions,
  mine: chosen,
  onChange,
}: {
  url: string;
  reactions: Record<string, number>;
  mine: string | null;
  onChange: (reactions: Record<string, number>, mine: string | null) => void;
}) {
  const { notify } = useUi();
  const [open, setOpen] = useState(false);

  const toggle = async (emoji: string) => {
    setOpen(false);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ emoji }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        reactions: Record<string, number>;
        mine: string | null;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? 'Inténtalo otra vez.');
      onChange(result.reactions, result.mine);
      if (result.mine) trackUse('Reacción');
    } catch (reason) {
      notify('No se pudo reaccionar', reason instanceof Error ? reason.message : '');
    }
  };

  const used = REACTIONS.filter(emoji => reactions[emoji]);

  return (
    <>
      <AnimatePresence initial={false}>
        {used.map(emoji => {
          const mine = chosen === emoji;
          return (
            <m.button
              key={emoji}
              layout
              type="button"
              onClick={() => void toggle(emoji)}
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              whileTap={{ scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              aria-pressed={mine}
              data-m={`Reacción ${emoji}`}
              aria-label={`${emoji} ${reactions[emoji]} ${reactions[emoji] === 1 ? 'reacción' : 'reacciones'}`}
              className={`inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 text-sm tabular-nums transition-colors ${mine ? 'bg-blue-100 font-bold text-brand-800 ring-1 ring-inset ring-blue-300' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              <Emoji char={emoji} className="h-[1.15rem] w-[1.15rem]" /> {reactions[emoji]}
            </m.button>
          );
        })}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-label="Reaccionar"
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-slate-100 hover:text-brand-700 ${open ? 'bg-blue-50 text-brand-700' : 'text-slate-500'}`}
      >
        <SmilePlus className="h-5 w-5" aria-hidden="true" />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="reacciones"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="order-last basis-full overflow-hidden"
          >
            <div className="flex flex-wrap gap-0.5 rounded-2xl bg-slate-50 p-1">
              {REACTIONS.map((emoji, index) => (
                <m.button
                  key={emoji}
                  type="button"
                  onClick={() => void toggle(emoji)}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  whileHover={{ scale: 1.2, y: -2 }}
                  whileTap={{ scale: 0.85 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 20, delay: index * 0.02 }}
                  data-m={`Reacción ${emoji}`}
                  aria-label={`Reaccionar con ${emoji}`}
                  aria-pressed={chosen === emoji}
                  className={`flex h-11 w-11 items-center justify-center rounded-full ${chosen === emoji ? 'bg-blue-100 ring-1 ring-inset ring-blue-300' : ''}`}
                >
                  <Emoji char={emoji} className="h-7 w-7" />
                </m.button>
              ))}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}
