// Pestaña Ayuda: conceptos (TP, TSP, MR...), preguntas frecuentes y errores comunes.
import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Button, DeleteButton, Empty, LongText, MoveButtons, Panel, SectionTitle, Text, move, slugify, useDraft } from '../ui';

function Concepts() {
  const { draft, update } = useDraft();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Panel
      title="Conceptos"
      description="Los botones TP, TSP, MR y Plan de curso de la Ayuda."
      actions={
        <Button
          Icon={Plus}
          disabled={draft.concepts.length >= 8}
          onClick={() => {
            update(d => {
              d.concepts.push({
                id: slugify(
                  'concepto',
                  d.concepts.map(c => c.id),
                ),
                short: 'Nuevo',
                name: 'Concepto nuevo',
                what: '',
                example: '',
                steps: [{ title: '', detail: '' }],
              });
            });
            setOpen(draft.concepts.length);
          }}
        >
          Agregar
        </Button>
      }
    >
      {draft.concepts.length === 0 ? (
        <Empty>Sin conceptos.</Empty>
      ) : (
        <ul className="space-y-2">
          {draft.concepts.map((c, i) => (
            <li key={i} className="rounded-xl ring-1 ring-slate-200">
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setOpen(open === i ? null : i)}
                  aria-expanded={open === i}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open === i ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-bold text-ink">
                    {c.short}: {c.name}
                  </span>
                </button>
                <MoveButtons
                  index={i}
                  total={draft.concepts.length}
                  onMove={(a, b) => {
                    update(d => move(d.concepts, a, b));
                    setOpen(null);
                  }}
                />
                <DeleteButton
                  what={c.short}
                  onConfirm={() => {
                    update(d => {
                      d.concepts.splice(i, 1);
                    });
                    setOpen(null);
                  }}
                />
              </div>
              {open === i && (
                <div className="grid gap-4 border-t border-slate-100 p-4 sm:grid-cols-6">
                  <Text
                    label="Sigla"
                    className="sm:col-span-2"
                    value={c.short}
                    maxLength={20}
                    onChange={v =>
                      update(d => {
                        d.concepts[i].short = v;
                      })
                    }
                  />
                  <Text
                    label="Nombre"
                    className="sm:col-span-4"
                    value={c.name}
                    maxLength={80}
                    onChange={v =>
                      update(d => {
                        d.concepts[i].name = v;
                      })
                    }
                  />
                  <LongText
                    label="¿Qué es?"
                    className="sm:col-span-6"
                    value={c.what}
                    maxLength={600}
                    onChange={v =>
                      update(d => {
                        d.concepts[i].what = v;
                      })
                    }
                  />
                  <LongText
                    label="Ejemplo"
                    className="sm:col-span-6"
                    value={c.example}
                    maxLength={600}
                    onChange={v =>
                      update(d => {
                        d.concepts[i].example = v;
                      })
                    }
                  />
                  <fieldset className="sm:col-span-6">
                    <legend className="mb-2 text-sm font-bold text-slate-800">Pasos</legend>
                    <ol className="space-y-3">
                      {c.steps.map((step, si) => (
                        <li
                          key={si}
                          className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end"
                        >
                          <span className="hidden h-11 items-center text-sm font-bold tabular-nums text-slate-500 sm:flex">{si + 1}.</span>
                          <Text
                            label="Título del paso"
                            value={step.title}
                            maxLength={60}
                            onChange={v =>
                              update(d => {
                                d.concepts[i].steps[si].title = v;
                              })
                            }
                          />
                          <Text
                            label="Detalle"
                            value={step.detail}
                            maxLength={300}
                            onChange={v =>
                              update(d => {
                                d.concepts[i].steps[si].detail = v;
                              })
                            }
                          />
                          <div className="flex">
                            <MoveButtons
                              index={si}
                              total={c.steps.length}
                              onMove={(a, b) => update(d => move(d.concepts[i].steps, a, b))}
                            />
                            <DeleteButton
                              what={`el paso ${si + 1}`}
                              disabled={c.steps.length === 1}
                              reason="Debe quedar al menos un paso"
                              onConfirm={() =>
                                update(d => {
                                  d.concepts[i].steps.splice(si, 1);
                                })
                              }
                            />
                          </div>
                        </li>
                      ))}
                    </ol>
                    <Button
                      className="mt-3"
                      Icon={Plus}
                      disabled={c.steps.length >= 8}
                      onClick={() =>
                        update(d => {
                          d.concepts[i].steps.push({ title: '', detail: '' });
                        })
                      }
                    >
                      Agregar paso
                    </Button>
                  </fieldset>
                  {c.id === 'mr' && (
                    <p className="text-xs text-slate-500 sm:col-span-6">Aquí también sale el ejemplo "Comparar con el MR".</p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Faq() {
  const { draft, update } = useDraft();
  return (
    <Panel
      title="Preguntas frecuentes"
      description={
        <>
          Para poner un enlace: <code className="rounded bg-slate-100 px-1 text-xs">[texto](https://...)</code>
        </>
      }
      actions={
        <Button
          Icon={Plus}
          onClick={() =>
            update(d => {
              d.faq.unshift({ q: '', a: '' });
            })
          }
        >
          Agregar
        </Button>
      }
    >
      {draft.faq.length === 0 ? (
        <Empty>No hay preguntas. La sección no se muestra.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {draft.faq.map((item, i) => (
            <li key={i} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="space-y-3">
                <Text
                  label="Pregunta"
                  value={item.q}
                  maxLength={160}
                  onChange={v =>
                    update(d => {
                      d.faq[i].q = v;
                    })
                  }
                />
                <LongText
                  label="Respuesta"
                  value={item.a}
                  maxLength={1200}
                  rows={3}
                  onChange={v =>
                    update(d => {
                      d.faq[i].a = v;
                    })
                  }
                />
              </div>
              <div className="flex items-start sm:pt-6">
                <MoveButtons index={i} total={draft.faq.length} onMove={(a, b) => update(d => move(d.faq, a, b))} />
                <DeleteButton
                  what="la pregunta"
                  onConfirm={() =>
                    update(d => {
                      d.faq.splice(i, 1);
                    })
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Mistakes() {
  const { draft, update } = useDraft();
  return (
    <Panel
      title="Errores que debes evitar"
      description="Sale debajo de «Arma tu correo de entrega»."
      actions={
        <Button
          Icon={Plus}
          disabled={draft.mistakes.length >= 12}
          onClick={() =>
            update(d => {
              d.mistakes.push('');
            })
          }
        >
          Agregar
        </Button>
      }
    >
      {draft.mistakes.length === 0 ? (
        <Empty>Lista vacía.</Empty>
      ) : (
        <ul className="space-y-2">
          {draft.mistakes.map((text, i) => (
            <li key={i} className="flex items-end gap-2">
              <Text
                label={`Error ${i + 1}`}
                className="flex-1"
                value={text}
                maxLength={200}
                onChange={v =>
                  update(d => {
                    d.mistakes[i] = v;
                  })
                }
              />
              <MoveButtons index={i} total={draft.mistakes.length} onMove={(a, b) => update(d => move(d.mistakes, a, b))} />
              <DeleteButton
                what="el error"
                onConfirm={() =>
                  update(d => {
                    d.mistakes.splice(i, 1);
                  })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function HelpEditor() {
  return (
    <>
      <SectionTitle title="Ayuda y preguntas" description="El correo de entrega no se edita aquí, se llena solo." />
      <div className="space-y-5">
        <Concepts />
        <Faq />
        <Mistakes />
      </div>
    </>
  );
}
