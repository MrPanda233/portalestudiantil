// Lista de tarjetas con enlace que se edita en el panel: blogs de los asesores y consulta de notas.
import { FEATURED_ICONS, type Featured, type FeaturedIcon } from '../../shared/content';
import { FEATURED_ICON } from '../components/Blogs';
import { DeleteButton, Empty, MoveButtons, Select, Text, move } from './ui';

const ICON_LABEL: Record<FeaturedIcon, string> = {
  laptop: 'Computadora',
  book: 'Libro',
  globe: 'Mundo',
  file: 'Documento',
  calendar: 'Calendario',
  video: 'Video',
  grades: 'Notas',
};

export function CardList({
  items,
  empty,
  what,
  edit,
}: {
  items: Featured[];
  empty: string;
  what: string; // cómo se nombra al eliminar una sin título
  edit: (recipe: (items: Featured[]) => void) => void;
}) {
  if (items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((f, i) => (
        <li key={i} className="grid gap-3 py-3 sm:grid-cols-6 sm:items-end">
          <Text
            label="Título"
            className="sm:col-span-2"
            value={f.title}
            maxLength={80}
            onChange={v => edit(list => void (list[i].title = v))}
          />
          <Text
            label="Detalle"
            className="sm:col-span-2"
            value={f.detail}
            maxLength={120}
            onChange={v => edit(list => void (list[i].detail = v))}
          />
          <Select
            label="Icono"
            className="sm:col-span-2"
            value={f.icon}
            onChange={v => edit(list => void (list[i].icon = v as FeaturedIcon))}
            options={FEATURED_ICONS.map(k => ({ value: k, label: ICON_LABEL[k], Icon: FEATURED_ICON[k] }))}
          />
          <Text
            label="Enlace"
            type="url"
            inputMode="url"
            className="sm:col-span-5"
            value={f.url}
            maxLength={500}
            placeholder="https://"
            onChange={v => edit(list => void (list[i].url = v.trim()))}
          />
          <div className="flex justify-end sm:col-span-1">
            <MoveButtons index={i} total={items.length} onMove={(a, b) => edit(list => move(list, a, b))} />
            <DeleteButton what={f.title || what} onConfirm={() => edit(list => void list.splice(i, 1))} />
          </div>
        </li>
      ))}
    </ul>
  );
}
