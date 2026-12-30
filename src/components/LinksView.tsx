import { ArrowRight, ExternalLink, Eye, FileText, FolderOpen, MessageCircle, type LucideIcon } from 'lucide-react';
import type { LinkItem } from '../../shared/content';
import { useContent } from '../content/ContentContext';
import { driveFile, linkTo, ownSection } from '../lib/links';
import { SectionHeading } from './ui';

function LinkList({ links, Icon }: { links: LinkItem[]; Icon: LucideIcon }) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      {links.map(link => (
        <li key={link.url + link.title}>
          <a
            {...linkTo(link.url)}
            data-title={link.title}
            className="group flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-blue-50/60"
          >
            <span className="flex min-w-0 items-center gap-3">
              <Icon className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-bold text-ink group-hover:text-brand-800">{link.title}</span>
                <span className="block truncate text-xs text-slate-500">{link.host}</span>
              </span>
            </span>
            {ownSection(link.url) ? (
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700" aria-hidden="true" />
            ) : driveFile(link.url) ? (
              <Eye className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700" aria-hidden="true" />
            ) : (
              <ExternalLink
                className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700"
                aria-label="Abre en otra pestaña"
              />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function LinksView() {
  const { content } = useContent();
  return (
    <div className="mb-10 space-y-8">
      {content.linkGroups.map(group => {
        const whatsapp = group.kind === 'whatsapp';
        return (
          <section key={group.id}>
            <SectionHeading Icon={whatsapp ? MessageCircle : FolderOpen} title={group.title} />
            {group.intro && <p className="-mt-2 mb-4 max-w-2xl text-sm text-slate-600">{group.intro}</p>}
            {group.items.length > 0 ? (
              <LinkList links={group.items} Icon={whatsapp ? MessageCircle : FileText} />
            ) : (
              <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-600 ring-1 ring-slate-200">Sin enlaces por ahora.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
