// Las animaciones se descargan aparte. Mientras no llegan (o si no llegan), lo que entra con una animación
// quedaría invisible: la clase sin-animacion lo muestra de una vez (ver index.css).
const CLASS = 'sin-animacion';
const WAIT = 1500;

export async function loadMotionFeatures() {
  const root = document.documentElement;
  const timer = setTimeout(() => root.classList.add(CLASS), WAIT);
  for (let attempt = 1; ; attempt++) {
    try {
      const features = (await import('../motion-features')).default;
      clearTimeout(timer);
      root.classList.remove(CLASS);
      return features;
    } catch (error) {
      if (attempt === 4) {
        // Sin animaciones el sitio funciona igual.
        console.error('animaciones', error);
        return new Promise<never>(() => {});
      }
      await new Promise(resolve => setTimeout(resolve, attempt * 3000));
    }
  }
}
