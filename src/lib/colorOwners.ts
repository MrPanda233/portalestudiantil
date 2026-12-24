import type { ColorName, SiteContent } from '../../shared/content';

// Qué asesores tienen cada color, sin contar a uno (el que se está editando).
export function colorOwners(content: SiteContent, exceptId?: string) {
  const owners: Partial<Record<ColorName, string[]>> = {};
  for (const a of content.advisors) if (a.color && a.id !== exceptId) (owners[a.color] ??= []).push(a.name);
  return owners;
}
