// Ramas del menú de carreras: crear, nombrar, ordenar, poner icono y decir qué carreras van en cada una.
import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { BRANCHES_MAX, branchList, branchOf, type Branch, type SiteContent } from '../../shared/content';
import { careerIcon } from '../lib/icons';
import { IconPicker } from './IconPicker';
import { Button, DeleteButton, MoveButtons, Panel, Select, Text, move, slugify, useDraft } from './ui';

// La primera vez que se toca algo, las ramas de arranque pasan al contenido.
const own = (d: SiteContent): Branch[] => (d.branches ??= structuredClone(branchList(d)));

export function Branches() {
  const { draft, update } = useDraft();
  const branches = branchList(draft);
  const [openId, setOpenId] = useState<string | null>(null);

  const add = () => {
    const id = slugify(
      'rama',
      branches.map(b => b.id),
    );
    update(d => void own(d).push({ id, label: 'Rama nueva', icon: 'book' }));
    setOpenId(id);
  };

  return (
    <Panel
      title="Ramas del menú"
      description="Así se reparten las carreras en el menú del sitio. Una rama sin carreras no sale."
      actions={
        <Button Icon={Plus} disabled={branches.length >= BRANCHES_MAX} onClick={add}>
          Agregar rama
        </Button>
      }
    >
      <ul className="divide-y divide-slate-100">
        {branches.map((b, i) => {
          const Icon = careerIcon(b.icon);
          const isOpen = openId === b.id;
          const mine = draft.careers.filter(c => branchOf(c, branches) === b.id);
          const others = draft.careers.filter(c => !mine.includes(c));
          return (
            <li key={b.id} className="py-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : b.id)}
                  aria-expanded={isOpen}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                >
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  <Icon className="h-[18px] w-[18px] shrink-0 text-brand-700" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink">{b.label || 'Sin nombre'}</span>
                    <span className="block truncate text-xs tabular-nums text-slate-500">
                      {mine.length ? mine.map(c => c.id).join(', ') : 'Sin carreras todavía'}
                    </span>
                  </span>
                </button>
                <MoveButtons index={i} total={branches.length} onMove={(from, to) => update(d => move(own(d), from, to))} />
                <DeleteButton
                  what={`la rama ${b.label}`}
                  disabled={mine.length > 0 || branches.length === 1}
                  reason={mine.length > 0 ? 'Primero pasa sus carreras a otra rama' : 'Debe quedar al menos una rama'}
                  onConfirm={() => update(d => void own(d).splice(i, 1))}
                />
              </div>
              {isOpen && (
                <div className="grid gap-4 pb-4 pt-2 sm:grid-cols-2 sm:pl-7">
                  <Text label="Nombre" value={b.label} maxLength={40} onChange={v => update(d => void (own(d)[i].label = v))} />
                  {others.length > 0 && (
                    <Select
                      label="Traer una carrera"
                      value=""
                      placeholder="Elegir carrera"
                      onChange={v =>
                        update(d => {
                          const c = d.careers.find(x => x.id === v);
                          if (c) c.group = b.id;
                        })
                      }
                      options={others.map(c => ({
                        value: c.id,
                        label: `${c.name} (${c.id})`,
                        hint: `Ahora en ${branches.find(x => x.id === branchOf(c, branches))?.label}`,
                      }))}
                    />
                  )}
                  <div className="sm:col-span-2">
                    <p className="mb-1 text-sm font-bold text-slate-800">Carreras de esta rama</p>
                    {mine.length === 0 ? (
                      <p className="text-sm text-slate-600">Ninguna. Trae una de las otras ramas.</p>
                    ) : (
                      <ul className="space-y-1 text-sm text-slate-700">
                        {mine.map(c => (
                          <li key={c.id}>
                            <span className="font-bold tabular-nums text-ink">{c.id}</span> {c.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <IconPicker
                    className="sm:col-span-2"
                    value={b.icon}
                    name={b.label}
                    onChange={icon => update(d => void (own(d)[i].icon = icon))}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
