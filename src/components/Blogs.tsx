// Tarjetas con enlace: los blogs de los asesores (panel, Enlaces) y la consulta de notas (panel, Consulta de notas).
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  FileText,
  Globe,
  Laptop,
  Rss,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { Featured, FeaturedIcon } from '../../shared/content';
import { useContent } from '../content/ContentContext';
import { linkTo, ownSection } from '../lib/links';
import { SectionHeading } from './ui';

export const FEATURED_ICON: Record<FeaturedIcon, LucideIcon> = {
  laptop: Laptop,
  book: BookOpen,
  globe: Globe,
  file: FileText,
  calendar: CalendarDays,
  video: Video,
  grades: ClipboardList,
};

export function LinkCards({ items }: { items: Featured[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
      {items.map(({ url: href, icon, title, detail }) => {
        const Icon = FEATURED_ICON[icon] ?? Globe;
        return (
          <a
            key={href + title}
            {...linkTo(href)}
            className="group flex w-full items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(15,34,58,0.06),0_4px_12px_-6px_rgba(15,34,58,0.12)] ring-1 ring-slate-200 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(15,34,58,0.06),0_12px_24px_-12px_rgba(13,71,161,0.35)] hover:ring-blue-300"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-snug text-brand-800 sm:text-base">{title}</span>
                <span className="block truncate text-xs text-slate-600 sm:text-sm">{detail}</span>
              </span>
            </span>
            {ownSection(href) ? (
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700" aria-hidden="true" />
            ) : (
              <ExternalLink
                className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-700"
                aria-label="Abre en otra pestaña"
              />
            )}
          </a>
        );
      })}
    </div>
  );
}

export function Blogs() {
  const { content } = useContent();
  if (content.featured.length === 0) return null;
  return (
    <section className="mb-10">
      <SectionHeading Icon={Rss} title="Blogs de los asesores" />
      <LinkCards items={content.featured} />
    </section>
  );
}
