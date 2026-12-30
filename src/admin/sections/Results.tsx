// "Consulta de notas" en el panel: enlaces donde se consultan y listas que entregan los profesores.
import { useRef, useState } from 'react';
import { ExternalLink, FileUp, Loader2, Plus } from 'lucide-react';
import {
  RESULTS_NOTE,
  RESULT_FILES_MAX,
  RESULT_LINKS_MAX,
  caracasToday,
  findSubject,
  type ResultsSettings,
  type SiteContent,
} from '../../../shared/content';
import { FILE_MAX_BYTES } from '../../../shared/files';
import { fileSize } from '../../lib/fileSize';
import { CardList } from '../CardList';
import { DateField } from '../DateField';
import { uploadFile } from '../files';
import { Button, Check, DeleteButton, Empty, LongText, Panel, SectionTitle, Text, useDraft } from '../ui';

const resultsOf = (d: SiteContent): ResultsSettings => (d.results ??= { links: [], files: [] });

const put = (r: ResultsSettings, key: 'intro' | 'note', v: string) => {
  if (v.trim()) r[key] = v;
  else delete r[key];
};

// Del nombre del archivo salen el título y, si trae el código de una asignatura, también el código.
function guess(content: SiteContent, name: string) {
  const title = name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .slice(0, 120);
  const code = title.match(/(?<!\d)\d{3}(?!\d)/g)?.find(c => findSubject(content, c));
  return { title: title || 'Lista de notas', ...(code ? { code } : {}) };
}

function FilesPanel() {
  const { draft, update, notify } = useDraft();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const files = draft.results?.files ?? [];
  const room = RESULT_FILES_MAX - files.length - uploading;

  const add = async (chosen: File[]) => {
    const list = chosen.slice(0, Math.max(0, room));
    if (chosen.length > list.length) notify(`Caben ${RESULT_FILES_MAX} archivos.`, 'error');
    setUploading(n => n + list.length);
    for (const file of list) {
      try {
        const saved = await uploadFile(file);
        update(d => void resultsOf(d).files.unshift({ ...saved, ...guess(d, file.name), date: caracasToday() }));
      } catch (err) {
        notify(err instanceof Error ? err.message : 'No se pudo subir el archivo.', 'error');
      } finally {
        setUploading(n => n - 1);
      }
    }
  };

  return (
    <Panel
      title="Listas de los profesores"
      description={`PDF de hasta ${FILE_MAX_BYTES / 1_000_000} MB o fotos. Cualquiera puede abrirlas: tapa las cédulas antes de subirlas.`}
      actions={
        <Button Icon={FileUp} busy={uploading > 0} disabled={room <= 0} onClick={() => input.current?.click()}>
          {uploading > 0 ? 'Subiendo' : 'Subir archivos'}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={e => {
          const chosen = [...(e.target.files ?? [])];
          e.target.value = '';
          void add(chosen);
        }}
      />
      {uploading > 0 && (
        <p className="flex items-center gap-2 pb-3 text-sm text-slate-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Subiendo{' '}
          {uploading === 1 ? 'un archivo' : `${uploading} archivos`}
        </p>
      )}
      {files.length === 0 ? (
        uploading === 0 && <Empty>No hay listas.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {files.map((f, i) => (
            <li key={f.file} className="grid gap-3 py-4 sm:grid-cols-6">
              <Text
                label="Título"
                className="sm:col-span-6"
                value={f.title}
                maxLength={120}
                onChange={v => update(d => void (resultsOf(d).files[i].title = v))}
              />
              <Text
                label="Código (opcional)"
                className="sm:col-span-3"
                value={f.code}
                maxLength={8}
                inputMode="numeric"
                hint={f.code && findSubject(draft, f.code)?.name}
                onChange={v =>
                  update(d => {
                    const file = resultsOf(d).files[i];
                    if (v.trim()) file.code = v.trim();
                    else delete file.code;
                  })
                }
              />
              <DateField
                label="Fecha"
                className="sm:col-span-3"
                value={f.date}
                onChange={v => update(d => void (resultsOf(d).files[i].date = v))}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-6">
                <a
                  href={`/api/admin/files/${f.file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
                >
                  Abrir {f.kind === 'pdf' ? 'el PDF' : 'la foto'}
                  <span className="font-normal tabular-nums text-slate-600">{fileSize(f.bytes)}</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
                <DeleteButton what="la lista" onConfirm={() => update(d => void resultsOf(d).files.splice(i, 1))} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Results() {
  const { draft, update } = useDraft();
  const r = draft.results ?? { links: [], files: [] };
  return (
    <>
      <SectionTitle
        title="Consulta de notas"
        description="Si no hay enlaces ni listas, la sección no sale en el sitio."
        actions={
          !r.hidden && (
            <a
              href="/#notas"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-brand-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              Ver en el sitio <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )
        }
      />
      <div className="space-y-5">
        <Panel
          title="Enlaces para consultar"
          description={`Tienen que empezar por https://. Máximo ${RESULT_LINKS_MAX}.`}
          actions={
            <Button
              Icon={Plus}
              disabled={r.links.length >= RESULT_LINKS_MAX}
              onClick={() => update(d => void resultsOf(d).links.push({ title: '', detail: '', url: '', icon: 'grades' }))}
            >
              Agregar
            </Button>
          }
        >
          <CardList items={r.links} empty="No hay enlaces." what="el enlace" edit={recipe => update(d => recipe(resultsOf(d).links))} />
        </Panel>
        <FilesPanel />
        <Panel title="Textos">
          <div className="space-y-4">
            <Check
              label="Mostrar esta sección en el sitio"
              checked={!r.hidden}
              onChange={on =>
                update(d => {
                  if (on) delete resultsOf(d).hidden;
                  else resultsOf(d).hidden = true;
                })
              }
            />
            <LongText
              label="Texto de entrada (opcional)"
              rows={2}
              maxLength={300}
              value={r.intro}
              onChange={v => update(d => put(resultsOf(d), 'intro', v))}
            />
            <LongText
              label="Aviso de las listas"
              rows={2}
              maxLength={300}
              value={r.note}
              placeholder={RESULTS_NOTE}
              onChange={v => update(d => put(resultsOf(d), 'note', v))}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
