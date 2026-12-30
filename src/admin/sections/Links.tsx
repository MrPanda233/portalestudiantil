// Blogs de los asesores (salen en la sección Asesores) y grupos de la pestaña Enlaces.
import { Plus } from 'lucide-react';
import { CardList } from '../CardList';
import { Button, DeleteButton, Empty, MoveButtons, Panel, SectionTitle, Select, Text, move, slugify, useDraft } from '../ui';

export default function Links() {
  const { draft, update } = useDraft();

  return (
    <>
      <SectionTitle title="Enlaces" description="Tienen que empezar por https://." />
      <div className="space-y-5">
        <Panel
          title="Blogs de los asesores"
          description="Salen al inicio de Asesores. Máximo 6."
          actions={
            <Button
              Icon={Plus}
              disabled={draft.featured.length >= 6}
              onClick={() =>
                update(d => {
                  d.featured.push({ title: '', detail: '', url: '', icon: 'globe' });
                })
              }
            >
              Agregar
            </Button>
          }
        >
          <CardList items={draft.featured} empty="No hay blogs." what="el blog" edit={recipe => update(d => recipe(d.featured))} />
        </Panel>

        {draft.linkGroups.map((g, gi) => (
          <Panel
            key={gi}
            title={g.title || 'Grupo sin título'}
            actions={
              <>
                <MoveButtons index={gi} total={draft.linkGroups.length} onMove={(a, b) => update(d => move(d.linkGroups, a, b))} />
                <DeleteButton
                  what={`el grupo ${g.title} y sus ${g.items.length} enlaces`}
                  onConfirm={() =>
                    update(d => {
                      d.linkGroups.splice(gi, 1);
                    })
                  }
                />
              </>
            }
          >
            <div className="mb-4 grid gap-3 sm:grid-cols-6">
              <Text
                label="Título del grupo"
                className="sm:col-span-3"
                value={g.title}
                maxLength={80}
                onChange={v =>
                  update(d => {
                    d.linkGroups[gi].title = v;
                  })
                }
              />
              <Select
                label="Tipo"
                className="sm:col-span-3"
                value={g.kind}
                onChange={v =>
                  update(d => {
                    d.linkGroups[gi].kind = v as 'doc' | 'whatsapp';
                  })
                }
                options={[
                  { value: 'doc', label: 'Documentos y páginas' },
                  { value: 'whatsapp', label: 'Canales de WhatsApp' },
                ]}
              />
              <Text
                label="Descripción (opcional)"
                className="sm:col-span-6"
                value={g.intro}
                maxLength={300}
                onChange={v =>
                  update(d => {
                    if (v) d.linkGroups[gi].intro = v;
                    else delete d.linkGroups[gi].intro;
                  })
                }
              />
            </div>
            {g.items.length === 0 ? (
              <Empty>Este grupo no tiene enlaces.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                {g.items.map((item, i) => (
                  <li key={i} className="grid gap-3 p-3 sm:grid-cols-6 sm:items-end">
                    <Text
                      label="Título"
                      className="sm:col-span-3"
                      value={item.title}
                      maxLength={120}
                      onChange={v =>
                        update(d => {
                          d.linkGroups[gi].items[i].title = v;
                        })
                      }
                    />
                    <Text
                      label="Fuente"
                      className="sm:col-span-3"
                      value={item.host}
                      maxLength={80}
                      onChange={v =>
                        update(d => {
                          d.linkGroups[gi].items[i].host = v;
                        })
                      }
                    />
                    <Text
                      label="Enlace"
                      type="url"
                      inputMode="url"
                      className="sm:col-span-5"
                      value={item.url}
                      maxLength={500}
                      placeholder="https://"
                      onChange={v =>
                        update(d => {
                          d.linkGroups[gi].items[i].url = v.trim();
                        })
                      }
                    />
                    <div className="flex justify-end sm:col-span-1">
                      <MoveButtons index={i} total={g.items.length} onMove={(a, b) => update(d => move(d.linkGroups[gi].items, a, b))} />
                      <DeleteButton
                        what={item.title || 'el enlace'}
                        onConfirm={() =>
                          update(d => {
                            d.linkGroups[gi].items.splice(i, 1);
                          })
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Button
              className="mt-3"
              Icon={Plus}
              onClick={() =>
                update(d => {
                  d.linkGroups[gi].items.push({ title: '', url: '', host: '' });
                })
              }
            >
              Agregar enlace
            </Button>
          </Panel>
        ))}

        <Button
          Icon={Plus}
          disabled={draft.linkGroups.length >= 10}
          onClick={() =>
            update(d => {
              d.linkGroups.push({
                id: slugify(
                  'grupo',
                  d.linkGroups.map(g => g.id),
                ),
                title: 'Grupo nuevo',
                kind: 'doc',
                items: [],
              });
            })
          }
        >
          Agregar grupo de enlaces
        </Button>
      </div>
    </>
  );
}
