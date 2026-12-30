import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyPage } from './lib/lazy';
import { AnimatePresence, LazyMotion, MotionConfig, m } from 'motion/react';
import {
  Backpack,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Clock,
  GraduationCap,
  Info,
  ClipboardCheck,
  ListChecks,
  Mail,
  Megaphone,
  Menu,
  MessagesSquare,
  NotebookPen,
  ScrollText,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { branchList, branchOf, currentItems, groupCareers, type Career } from '../shared/content';
import { BackToTop } from './components/BackToTop';
import { DrivePreview } from './components/DrivePreview';
import { Carousel } from './components/Carousel';
import { CareerMenu } from './components/CareerMenu';
import { CareerView } from './components/CareerView';
import { Drawer, DrawerGroup, DrawerItem } from './components/Drawer';
import { careerIcon } from './lib/icons';
import { Ahead, hasAhead } from './components/Ahead';
import { Enroll } from './components/Enroll';
import { Grade } from './components/Grade';
import { Directory } from './components/Directory';
import { LinksView } from './components/LinksView';
import { TabMenu } from './components/TabMenu';
import { News, useNews } from './components/News';
import { Recover } from './components/Recover';
import { Results, hasResults } from './components/Results';
import { ScheduleView } from './components/Schedule';
import { Strip } from './components/Strip';
import { CopyButton, EASE_OUT, UiContext } from './components/ui';
import { useContent } from './content/ContentContext';
import { getCaracasDateKey } from './lib/dates';
import { trackSection } from './lib/metrics';
import { loadMotionFeatures } from './lib/motionFeatures';

type FixedTab =
  'cronograma' | 'inscribir' | 'adelantar' | 'nota' | 'notas' | 'novedades' | 'asesores' | 'ayuda' | 'enlaces' | 'comentarios';
// Una carrera se abre como #carrera-281.
type Tab = FixedTab | `carrera-${string}`;

// En la barra de computadora, las secciones con `group` van dentro de "Mi semestre".
type TabGroup = 'semestre';

const TABS: { id: FixedTab; label: string; bar?: string; short: string; toast: string; Icon: LucideIcon; group?: TabGroup }[] = [
  { id: 'cronograma', label: 'Cronograma general', short: 'Cronograma', toast: 'Cronograma general', Icon: CalendarDays },
  {
    id: 'inscribir',
    label: '¿Qué puedo inscribir?',
    bar: 'Qué inscribir',
    short: 'Inscribir',
    toast: 'Qué puedo inscribir',
    Icon: ListChecks,
    group: 'semestre',
  },
  { id: 'adelantar', label: 'Para adelantar', short: 'Adelantar', toast: 'Para adelantar', Icon: NotebookPen, group: 'semestre' },
  { id: 'nota', label: 'Nota final', short: 'Nota final', toast: 'Nota final', Icon: ClipboardCheck, group: 'semestre' },
  { id: 'notas', label: 'Consulta de notas', bar: 'Notas', short: 'Notas', toast: 'Consulta de notas', Icon: ScrollText },
  { id: 'novedades', label: 'Novedades', short: 'Novedades', toast: 'Novedades', Icon: Megaphone },
  { id: 'asesores', label: 'Asesores', short: 'Asesores', toast: 'Directorio de asesores', Icon: Users },
  { id: 'ayuda', label: 'Ayuda', short: 'Ayuda', toast: 'Ayuda y preguntas', Icon: CircleHelp },
  { id: 'enlaces', label: 'Enlaces', short: 'Enlaces', toast: 'Enlaces oficiales', Icon: BookOpen },
  { id: 'comentarios', label: 'Comentarios', short: 'Comentarios', toast: 'Comentarios', Icon: MessagesSquare },
];

const tabFromHash = (): Tab => {
  let hash = window.location.hash.slice(1);
  try {
    hash = decodeURIComponent(hash);
  } catch {
    // Dirección mal escrita: se deja como está y abre el cronograma.
  }
  if (TABS.some(t => t.id === hash)) return hash as FixedTab;
  if (/^carrera-[0-9A-Za-z-]{1,10}$/.test(hash)) return hash as Tab;
  // Enlaces viejos: #281 y #280.
  if (/^[0-9]{3}$/.test(hash)) return `carrera-${hash}`;
  return 'cronograma';
};

const careerTabId = (tab: Tab) => (tab.startsWith('carrera-') ? tab.slice('carrera-'.length) : null);

const listFormat = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

// Secciones grandes: se descargan solo cuando alguien las abre.
const Help = lazyPage(() => import('./components/Help').then(mod => ({ default: mod.Help })));
const Comments = lazyPage(() => import('./components/Comments').then(mod => ({ default: mod.Comments })));

// Reloj aislado: se actualiza cada segundo sin volver a dibujar toda la página.
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const text = new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: true,
  }).format(now);
  return <time className="tabular-nums">{text}</time>;
}

export default function App() {
  const api = useContent();
  const { content, careers } = api;
  const [today, setToday] = useState(() => getCaracasDateKey(new Date()));
  const [activeTab, setActiveTab] = useState<Tab>(tabFromHash);
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; title: string; subtitle: string } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const news = useNews();

  // La fecha de referencia cambia a medianoche (hora de Venezuela).
  useEffect(() => {
    const timer = setInterval(() => setToday(getCaracasDateKey(new Date())), 60000);
    return () => clearInterval(timer);
  }, []);

  // En celular las pestañas se deslizan: la activa siempre queda a la vista.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [activeTab]);

  useEffect(() => {
    // Un enlace a otra sección la abre desde arriba, no a la altura donde se estaba.
    const onHashChange = () => {
      setActiveTab(tabFromHash());
      const nav = navRef.current;
      if (nav && window.scrollY > nav.offsetTop) window.scrollTo({ top: nav.offsetTop });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((title: string, subtitle: string) => {
    setToast({ id: Date.now(), title, subtitle });
  }, []);

  const copy = useCallback(
    async (text: string, label = 'Correo copiado exitosamente', detail = text) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(text);
        notify(label, detail);
        setTimeout(() => setCopied(null), 2000);
      } catch {
        notify('No se pudo copiar, selecciónalo a mano', text);
      }
    },
    [notify],
  );

  const ui = useMemo(() => ({ notify, copy, copied }), [notify, copy, copied]);

  const goTo = (id: Tab, title: string, text: string) => {
    setActiveTab(id);
    setMenuOpen(false);
    notify(title, text);
    window.history.replaceState(null, '', `#${id}`);
    const nav = navRef.current;
    if (nav && window.scrollY > nav.offsetTop) window.scrollTo({ top: nav.offsetTop });
  };
  // "Para adelantar" sale en la barra solo si hay alguna asignatura marcada y la consulta de notas si tiene algo;
  // las otras, si no se ocultaron en el panel.
  const results = content.results;
  const hiddenTabs: Partial<Record<Tab, boolean>> = {
    inscribir: content.enroll?.hidden,
    nota: content.grades?.hidden,
    notas: !hasResults(results),
  };
  const infoTabs = TABS.slice(1).filter(t => (t.id === 'adelantar' ? hasAhead(careers) : !hiddenTabs[t.id]));
  const selectTab = (tab: (typeof TABS)[number]) => goTo(tab.id, 'Pestaña seleccionada', tab.toast);
  const selectCareer = (career: Career) => goTo(`carrera-${career.id}`, 'Carrera seleccionada', `${career.name} (${career.id})`);

  // Si la carrera del enlace no existe (o se borró), se muestra el cronograma general.
  const careerId = careerTabId(activeTab);
  const openCareer = careerId ? api.career(careerId) : undefined;
  const shownTab: Tab = (careerId && !openCareer) || hiddenTabs[activeTab] ? 'cronograma' : activeTab;

  const groups = groupCareers(content);
  // En el menú del teléfono, el grupo abierto. Al abrir una carrera queda el suyo.
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const openCareerGroup = openCareer ? branchOf(openCareer, branchList(content)) : null;
  useEffect(() => setOpenGroup(openCareerGroup), [openCareerGroup]);

  const slides = currentItems(content.slides, today);

  // El nombre de la pestaña es el título que se edita en Datos generales.
  const siteTitle = content.site.title.trim();
  useEffect(() => {
    if (siteTitle) document.title = siteTitle;
  }, [siteTitle]);

  const careerLine =
    content.site.careersLine?.trim() ||
    (careers.length <= 3 ? listFormat.format(careers.map(c => `${c.name} (${c.id})`)) : `${careers.length} carreras`);

  const underline = (
    <m.span
      layoutId="tab-underline"
      className="absolute inset-x-1.5 -bottom-px h-[3px] rounded-full bg-brand-800"
      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
    />
  );

  const unreadBadge = (
    <span className="news-badge inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[0.6875rem] font-bold tabular-nums text-white">
      {news.unread > 9 ? '9+' : news.unread}
      <span className="sr-only"> {news.unread === 1 ? 'aviso nuevo' : 'avisos nuevos'}</span>
    </span>
  );

  // Lo que se ve en la barra del teléfono: ícono y nombre de la sección abierta.
  const currentFixed = TABS.find(t => t.id === shownTab);
  const CurrentIcon = openCareer ? careerIcon(openCareer.icon) : (currentFixed?.Icon ?? CalendarDays);
  const currentLabel = openCareer ? `${openCareer.short} (${openCareer.id})` : (currentFixed?.label ?? 'Cronograma general');

  useEffect(() => trackSection(currentLabel), [currentLabel]);

  // Con una sola sección visible, el grupo sobra y la sección va suelta.
  const renderGroup = (group: TabGroup, label: string, Icon: LucideIcon) => {
    const items = infoTabs.filter(t => t.group === group);
    if (items.length < 2) return items.map(renderTab);
    return <TabMenu label={label} Icon={Icon} items={items} activeId={shownTab} onSelect={selectTab} underline={underline} />;
  };

  const renderTab = (tab: (typeof TABS)[number]) => {
    const active = shownTab === tab.id;
    const { Icon } = tab;
    return (
      <button
        key={tab.id}
        onClick={() => selectTab(tab)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex min-h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm font-bold transition-colors sm:px-3 ${active ? 'text-brand-800' : 'text-slate-500 hover:text-slate-900'}`}
      >
        <Icon className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden="true" />
        <span className="lg:hidden">{tab.short}</span>
        <span className="hidden lg:inline">{tab.bar ?? tab.label}</span>
        {tab.id === 'novedades' && news.unread > 0 && !active && (
          <span
            key={news.unread}
            className="news-badge ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[0.6875rem] font-bold tabular-nums text-white"
          >
            {news.unread > 9 ? '9+' : news.unread}
            <span className="sr-only"> {news.unread === 1 ? 'aviso nuevo' : 'avisos nuevos'}</span>
          </span>
        )}
        {active && underline}
      </button>
    );
  };

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
        <UiContext.Provider value={ui}>
          <div className="relative min-h-screen w-full max-w-full overflow-x-hidden bg-canvas font-sans text-ink antialiased">
            {/* NOTIFICACIÓN FLOTANTE */}
            <div
              className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[100] flex justify-end sm:inset-x-auto sm:right-5 sm:top-5"
              aria-live="polite"
            >
              <AnimatePresence>
                {toast && (
                  <m.div
                    key={toast.id}
                    initial={{ opacity: 0, x: 80 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 80, transition: { duration: 0.2 } }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="flex max-w-sm items-center gap-3.5 rounded-2xl border border-blue-600/40 bg-brand-950 px-5 py-3 text-white shadow-[0_16px_40px_-12px_rgba(8,34,56,0.6)]"
                  >
                    <m.span
                      initial={{ scale: 0.6 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 22, delay: 0.08 }}
                      className="flex shrink-0 items-center justify-center rounded-full bg-emerald-500/20 p-2 text-emerald-400"
                    >
                      <Check className="h-5 w-5 stroke-[3]" aria-hidden="true" />
                    </m.span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs font-medium text-gray-300">{toast.title}</span>
                      <span className="truncate text-sm font-bold uppercase tracking-wide text-white">{toast.subtitle}</span>
                    </span>
                  </m.div>
                )}
              </AnimatePresence>
            </div>

            {/* CABECERA */}
            <header className="w-full bg-gradient-to-br from-brand-800 to-brand-600 px-4 pb-8 pt-7 text-center text-white sm:px-6 md:pb-10 md:pt-9">
              <GraduationCap className="mx-auto mb-3 h-9 w-9 text-blue-100" strokeWidth={1.75} aria-hidden="true" />
              <h1 className="text-balance text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-4xl">{content.site.title}</h1>
              <p className="mt-1 text-base font-bold text-blue-100 sm:text-lg">
                {(content.site.lapsoLine?.trim() || 'Lapso {lapso}').replaceAll('{lapso}', content.lapso.id)}
              </p>
              <p className="mx-auto mt-3 max-w-xl text-balance text-sm text-blue-50 sm:text-base">{content.site.tagline}</p>
              <p className="mx-auto mt-1 max-w-xl text-balance text-xs text-blue-100/90 sm:text-sm">{careerLine}</p>

              <div className="mt-5 flex flex-col items-center justify-center gap-2 sm:flex-row sm:flex-wrap">
                <div className="inline-flex items-center gap-2 rounded-full bg-brand-950/30 px-3.5 py-1.5 text-xs font-bold text-cyan-100 ring-1 ring-inset ring-white/15 sm:text-sm">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" /> <LiveClock />
                </div>
                <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3.5 py-1.5 text-xs text-amber-50 ring-1 ring-inset ring-amber-200/30 sm:text-sm">
                  <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="text-balance">
                    Atención: <strong>{content.site.attention}</strong>
                  </span>
                </div>
              </div>
            </header>

            {/* AVISO DE SITIO NO OFICIAL */}
            <div className="w-full border-b border-amber-200 bg-amber-50 text-amber-950" role="note">
              <div className="mx-auto flex max-w-6xl items-start justify-center gap-2 px-4 py-2.5 text-xs leading-relaxed sm:items-center sm:px-6">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 sm:mt-0" aria-hidden="true" />
                <p>
                  <strong>Sitio no oficial.</strong> {content.site.disclaimer}
                </p>
              </div>
            </div>

            {/* PESTAÑAS */}
            <nav
              ref={navRef}
              className="sticky top-0 z-30 w-full border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85"
              aria-label="Secciones"
            >
              {/* Teléfono: botón de menú y la sección abierta. */}
              <div className="flex h-14 items-center gap-1 px-2 md:hidden">
                <button
                  ref={menuButton}
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  aria-label={news.unread > 0 ? `Abrir el menú. ${news.unread} avisos nuevos en Novedades` : 'Abrir el menú'}
                  aria-expanded={menuOpen}
                  aria-controls="menu-sitio"
                  className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                  {news.unread > 0 && shownTab !== 'novedades' && (
                    <span
                      key={news.unread}
                      className="news-badge absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white"
                      aria-hidden="true"
                    />
                  )}
                </button>
                <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-brand-800">
                  <CurrentIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{currentLabel}</span>
                </p>
              </div>
              <div
                data-scroll-x
                className="scrollbar-none mx-auto hidden max-w-6xl justify-between md:flex gap-0.5 overflow-x-auto overscroll-x-contain px-2 [mask-image:linear-gradient(to_right,transparent,black_10px,black_calc(100%-22px),transparent)] sm:justify-center-safe lg:gap-2 sm:px-4 sm:[mask-image:none]"
              >
                {renderTab(TABS[0])}
                <CareerMenu content={content} activeId={openCareer?.id ?? null} onSelect={selectCareer} underline={underline} />
                {renderGroup('semestre', 'Mi semestre', Backpack)}
                {infoTabs.filter(t => !t.group).map(renderTab)}
              </div>
            </nav>

            <Strip items={currentItems(content.strip, today)} speed={content.strip?.speed} />

            <Drawer
              id="menu-sitio"
              open={menuOpen}
              onClose={closeMenu}
              label="Secciones"
              returnFocus={menuButton}
              closeFrom={768}
              header={
                <div className="leading-tight">
                  <p className="truncate text-sm font-extrabold text-ink">Cronograma {content.lapso.id}</p>
                  <p className="truncate text-xs text-slate-500">Portal Estudiantil Táchira</p>
                </div>
              }
            >
              <DrawerGroup>
                <DrawerItem
                  active={shownTab === 'cronograma'}
                  onClick={() => selectTab(TABS[0])}
                  icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                >
                  {TABS[0].label}
                </DrawerItem>
              </DrawerGroup>
              <DrawerGroup title="Carreras">
                {groups.map(g => {
                  const isOpen = groups.length === 1 || openGroup === g.id;
                  const GroupIcon = careerIcon(g.icon);
                  return (
                    <div key={g.id}>
                      {groups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOpenGroup(isOpen ? null : g.id)}
                          aria-expanded={isOpen}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-bold text-slate-700 hover:bg-white/70"
                        >
                          <GroupIcon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                          <span className="min-w-0 flex-1">{g.label}</span>
                          <span className="text-xs font-normal tabular-nums text-slate-500">{g.careers.length}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                      {isOpen && (
                        <div className={groups.length > 1 ? 'pb-2 pl-4' : ''}>
                          {g.careers.map(c => {
                            const Icon = careerIcon(c.icon);
                            return (
                              <DrawerItem
                                key={c.id}
                                active={openCareer?.id === c.id}
                                onClick={() => selectCareer(c)}
                                icon={<Icon className="h-4 w-4" aria-hidden="true" />}
                              >
                                <span className="block truncate">{c.short}</span>
                                <span className="block truncate text-xs font-normal text-slate-500">
                                  {c.id} · {c.name}
                                </span>
                              </DrawerItem>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </DrawerGroup>
              <DrawerGroup title="Información">
                {infoTabs.map(tab => (
                  <DrawerItem
                    key={tab.id}
                    active={shownTab === tab.id}
                    onClick={() => selectTab(tab)}
                    icon={<tab.Icon className="h-4 w-4" aria-hidden="true" />}
                    badge={tab.id === 'novedades' && news.unread > 0 && shownTab !== 'novedades' ? unreadBadge : undefined}
                  >
                    {tab.label}
                  </DrawerItem>
                ))}
              </DrawerGroup>
            </Drawer>

            <main className="mx-auto box-border w-full max-w-6xl px-4 py-6 sm:px-6 md:py-8">
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  // Va con la pestaña pedida: si el panel oculta la que está abierta, cambia el contenido sin animar la salida.
                  key={activeTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.22, ease: EASE_OUT }}
                >
                  <Recover section>
                    {shownTab === 'cronograma' && (
                      <>
                        {slides.length > 0 && <Carousel slides={slides} />}
                        <ScheduleView today={today} />
                      </>
                    )}
                    {openCareer && <CareerView key={openCareer.id} career={openCareer} today={today} />}
                    {shownTab === 'inscribir' && <Enroll />}
                    {shownTab === 'adelantar' && <Ahead today={today} />}
                    {shownTab === 'nota' && <Grade />}
                    {shownTab === 'notas' && <Results />}
                    {shownTab === 'novedades' && <News news={news} today={today} />}
                    {shownTab === 'asesores' && <Directory />}
                    <Suspense fallback={<p className="py-10 text-center text-sm text-slate-600">Cargando</p>}>
                      {shownTab === 'ayuda' && <Help />}
                      {shownTab === 'comentarios' && <Comments />}
                    </Suspense>
                    {shownTab === 'enlaces' && <LinksView />}
                  </Recover>
                </m.div>
              </AnimatePresence>
            </main>

            <BackToTop />
            <DrivePreview />

            {/* PIE DE PÁGINA */}
            <footer className="mt-4 w-full bg-brand-950 text-blue-100/80">
              <div className="mx-auto max-w-6xl px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-8 md:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
                <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                  <div className="max-w-xl space-y-2 text-sm leading-relaxed">
                    <p className="text-base font-bold text-white">
                      {content.site.title}, lapso {content.lapso.id}
                    </p>
                    <p className="whitespace-pre-line">{content.site.footer}</p>
                  </div>
                  <div className="space-y-1 text-sm md:text-right">
                    <p>Envía copia de cada entrega al correo de la sede:</p>
                    <div className="flex items-center gap-1 md:justify-end">
                      <a
                        href={`mailto:${content.site.sedeEmail}`}
                        className="inline-flex items-center gap-1.5 font-bold text-white underline decoration-blue-300/50 underline-offset-4 [overflow-wrap:anywhere] hover:decoration-white"
                      >
                        <Mail className="h-4 w-4 shrink-0" aria-hidden="true" /> {content.site.sedeEmail}
                      </a>
                      <CopyButton text={content.site.sedeEmail} tone="dark" />
                    </div>
                  </div>
                </div>
                <div className="mt-6 flex flex-col gap-2 border-t border-white/10 pt-4 text-xs text-blue-100/75 sm:flex-row sm:items-center sm:justify-between">
                  <p>Sitio no oficial. Emojis: Twemoji, CC-BY 4.0.</p>
                  <p className="shrink-0">© 2026 Portal Estudiantil Táchira</p>
                </div>
              </div>
            </footer>
          </div>
        </UiContext.Provider>
      </MotionConfig>
    </LazyMotion>
  );
}
