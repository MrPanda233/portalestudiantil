// Portada: la cinta de avisos que corre bajo el menú y el carrusel de imágenes del cronograma general.
import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus } from 'lucide-react';
import {
  SLIDES_MAX,
  STRIP_ICONS,
  STRIP_MAX,
  caracasToday,
  currentItems,
  mediaUrl,
  type SiteContent,
  type StripIcon,
  type StripSpeed,
} from '../../../shared/content';
import { Carousel } from '../../components/Carousel';
import { Strip, STRIP_ICON } from '../../components/Strip';
import { DateField } from '../DateField';
import { uploadPhoto } from '../photos';
import {
  Badge,
  Button,
  Check,
  DeleteButton,
  Empty,
  MoveButtons,
  Panel,
  SectionTitle,
  Segmented,
  Select,
  Text,
  move,
  useDraft,
} from '../ui';

const stripOf = (d: SiteContent) => (d.strip ??= { items: [] });
const slidesOf = (d: SiteContent) => (d.slides ??= { items: [] });

// Cambia o quita un campo opcional.
function put<T extends object, K extends keyof T>(item: T, key: K, value: T[K] | '') {
  if (value) item[key] = value as T[K];
  else delete item[key];
}

function StripPanel({ today }: { today: string }) {
  const { draft, update } = useDraft();
  const items = draft.strip?.items ?? [];
  const speed = draft.strip?.speed ?? 'normal';
  const ready = currentItems(draft.strip, today).filter(i => i.text.trim());

  return (
    <Panel
      title="Cinta de avisos"
      description="Corre bajo el menú, en todas las secciones. Frases cortas: se leen de paso."
      actions={
        <Button
          Icon={Plus}
          disabled={items.length >= STRIP_MAX}
          onClick={() => update(d => void stripOf(d).items.push({ text: '', icon: 'megaphone' }))}
        >
          Agregar aviso
        </Button>
      }
    >
      {items.length === 0 ? (
        <Empty>Sin avisos: la cinta no sale en el sitio.</Empty>
      ) : (
        <>
          {ready.length > 0 && (
            <div className="mb-4 overflow-hidden rounded-xl">
              <Strip items={ready} speed={speed} />
            </div>
          )}
          <ul className="divide-y divide-slate-100">
            {items.map((item, i) => (
              <li key={i} className="grid gap-3 py-4 first:pt-0 sm:grid-cols-6 sm:items-end">
                <Text
                  label="Aviso"
                  className="sm:col-span-4"
                  value={item.text}
                  maxLength={160}
                  placeholder="Inscripciones abiertas hasta el viernes"
                  onChange={v => update(d => void (stripOf(d).items[i].text = v))}
                />
                <Select
                  label="Icono"
                  className="sm:col-span-2"
                  value={item.icon}
                  onChange={v => update(d => void (stripOf(d).items[i].icon = v as StripIcon))}
                  options={STRIP_ICONS.map(k => ({ value: k, label: STRIP_ICON[k].label }))}
                />
                <Text
                  label="Enlace (opcional)"
                  type="url"
                  inputMode="url"
                  className="sm:col-span-3"
                  value={item.url}
                  maxLength={500}
                  placeholder="https://"
                  onChange={v => update(d => put(stripOf(d).items[i], 'url', v.trim()))}
                />
                <DateField
                  label="Mostrar hasta (opcional)"
                  className="sm:col-span-2"
                  clearable
                  value={item.until}
                  onChange={v => update(d => put(stripOf(d).items[i], 'until', v))}
                />
                <div className="flex items-center justify-end sm:col-span-1">
                  <MoveButtons index={i} total={items.length} onMove={(a, b) => update(d => move(stripOf(d).items, a, b))} />
                  <DeleteButton what="el aviso" onConfirm={() => update(d => void stripOf(d).items.splice(i, 1))} />
                </div>
                {item.until && item.until < today && (
                  <p className="sm:col-span-6">
                    <Badge tone="amber">Ya venció: no se muestra</Badge>
                  </p>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4 border-t border-slate-100 pt-4">
            <div>
              <p className="mb-1 text-sm font-bold text-slate-800">Velocidad</p>
              <Segmented<StripSpeed>
                label="Velocidad de la cinta"
                value={speed}
                onChange={v => update(d => put(stripOf(d), 'speed', v === 'normal' ? '' : v))}
                options={[
                  { id: 'slow', label: 'Lenta' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'fast', label: 'Rápida' },
                ]}
              />
            </div>
            <Check
              label="Ocultar la cinta"
              hint="Los avisos quedan guardados aquí."
              checked={Boolean(draft.strip?.hidden)}
              onChange={v => update(d => put(stripOf(d), 'hidden', v || ''))}
            />
          </div>
        </>
      )}
    </Panel>
  );
}

function SlidesPanel({ today }: { today: string }) {
  const { draft, update, notify } = useDraft();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const items = draft.slides?.items ?? [];
  const room = SLIDES_MAX - items.length - uploading;
  const ready = currentItems(draft.slides, today);

  const add = async (files: File[]) => {
    const chosen = files.slice(0, Math.max(0, room));
    if (files.length > chosen.length) notify(`Caben ${SLIDES_MAX} imágenes en el carrusel.`, 'error');
    setUploading(n => n + chosen.length);
    // De una en una, para que queden en el orden en que se eligieron.
    for (const file of chosen) {
      try {
        const { id, w, h } = await uploadPhoto(file, 'media');
        update(d => void slidesOf(d).items.push({ media: id, w, h, alt: '' }));
      } catch (err) {
        notify(err instanceof Error ? err.message : 'No se pudo subir la imagen.', 'error');
      } finally {
        setUploading(n => n - 1);
      }
    }
  };

  return (
    <Panel
      title="Carrusel"
      description={`Imágenes que pasan solas al inicio del cronograma general. Hasta ${SLIDES_MAX}; las anchas se ven mejor en computadora.`}
      actions={
        <Button Icon={ImagePlus} busy={uploading > 0} disabled={room <= 0} onClick={() => input.current?.click()}>
          {uploading > 0 ? 'Subiendo' : 'Agregar imágenes'}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={e => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void add(files);
        }}
      />
      {items.length === 0 && uploading === 0 ? (
        <Empty>Sin imágenes: el carrusel no sale en el sitio.</Empty>
      ) : (
        <>
          {ready.length > 0 && <Carousel slides={ready} />}
          <ul className="divide-y divide-slate-100">
            {items.map((s, i) => (
              <li key={s.media} className="flex flex-col gap-3 py-4 sm:flex-row">
                <img
                  src={mediaUrl(s.media)}
                  alt=""
                  className="h-28 w-full shrink-0 rounded-xl bg-slate-100 object-contain ring-1 ring-slate-200 sm:w-44"
                />
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-6 sm:items-end">
                  <Text
                    label="Qué dice la imagen"
                    className="sm:col-span-6"
                    value={s.alt}
                    maxLength={200}
                    placeholder="Afiche de la jornada de inscripción, 15 de enero"
                    hint={s.alt.trim() ? undefined : 'Hace falta para guardar. La escucha quien no puede ver la imagen.'}
                    onChange={v => update(d => void (slidesOf(d).items[i].alt = v))}
                  />
                  <Text
                    label="Enlace (opcional)"
                    type="url"
                    inputMode="url"
                    className="sm:col-span-3"
                    value={s.url}
                    maxLength={500}
                    placeholder="https://"
                    onChange={v => update(d => put(slidesOf(d).items[i], 'url', v.trim()))}
                  />
                  <DateField
                    label="Mostrar hasta (opcional)"
                    className="sm:col-span-3"
                    clearable
                    value={s.until}
                    onChange={v => update(d => put(slidesOf(d).items[i], 'until', v))}
                  />
                  <div className="flex items-center justify-between sm:col-span-6">
                    <span>{s.until && s.until < today && <Badge tone="amber">Ya venció: no se muestra</Badge>}</span>
                    <span className="flex">
                      <MoveButtons index={i} total={items.length} onMove={(a, b) => update(d => move(slidesOf(d).items, a, b))} />
                      <DeleteButton what="la imagen" onConfirm={() => update(d => void slidesOf(d).items.splice(i, 1))} />
                    </span>
                  </div>
                </div>
              </li>
            ))}
            {uploading > 0 && (
              <li className="flex items-center gap-2 py-4 text-sm text-slate-600" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Subiendo{' '}
                {uploading === 1 ? 'una imagen' : `${uploading} imágenes`}
              </li>
            )}
          </ul>
          <div className="border-t border-slate-100 pt-2">
            <Check
              label="Ocultar el carrusel"
              hint="Las imágenes quedan guardadas aquí."
              checked={Boolean(draft.slides?.hidden)}
              onChange={v => update(d => put(slidesOf(d), 'hidden', v || ''))}
            />
          </div>
        </>
      )}
    </Panel>
  );
}

export default function Front() {
  const today = caracasToday();
  return (
    <>
      <SectionTitle
        title="Cinta y carrusel"
        description="Lo que se mueve en la portada. Si están vacíos, el sitio se ve igual que siempre."
      />
      <div className="space-y-5">
        <StripPanel today={today} />
        <SlidesPanel today={today} />
      </div>
    </>
  );
}
