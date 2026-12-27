// "Nota final" en el panel: mostrarla o no y sus textos. La tabla es la de la universidad y no se edita.
import { ExternalLink } from 'lucide-react';
import type { GradesSettings, SiteContent } from '../../../shared/content';
import { GRADES_INTRO, GRADES_NOTE } from '../../../shared/grades';
import { Check, LongText, Panel, SectionTitle, useDraft } from '../ui';

// Si no queda nada cambiado, no se guarda la sección.
const edit = (d: SiteContent, recipe: (g: GradesSettings) => void) => {
  const g = { ...d.grades };
  recipe(g);
  if (Object.keys(g).length) d.grades = g;
  else delete d.grades;
};

export default function Grades() {
  const { draft, update } = useDraft();
  const g = draft.grades ?? {};
  const put = (key: 'intro' | 'note', v: string) =>
    update(d =>
      edit(d, x => {
        if (v.trim()) x[key] = v;
        else delete x[key];
      }),
    );
  return (
    <>
      <SectionTitle
        title="Nota final"
        description="La tabla de calificación definitiva. Las notas son las de la UNA y no se cambian aquí."
        actions={
          !g.hidden && (
            <a
              href="/#nota"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              Ver en el sitio <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )
        }
      />
      <Panel>
        <div className="space-y-4">
          <Check
            label="Mostrar esta sección en el sitio"
            checked={!g.hidden}
            onChange={on =>
              update(d =>
                edit(d, x => {
                  if (on) delete x.hidden;
                  else x.hidden = true;
                }),
              )
            }
          />
          <LongText
            label="Texto de entrada"
            rows={2}
            maxLength={300}
            value={g.intro}
            placeholder={GRADES_INTRO}
            onChange={v => put('intro', v)}
          />
          <LongText label="Aviso" rows={3} maxLength={400} value={g.note} placeholder={GRADES_NOTE} onChange={v => put('note', v)} />
        </div>
      </Panel>
    </>
  );
}
