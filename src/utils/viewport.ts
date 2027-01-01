export const APP_HEIGHT_VAR = '--app-height';

export function trackAppHeight(): () => void {
  const root = document.documentElement;
  const viewport = window.visualViewport;

  const update = () => {
    root.style.setProperty(APP_HEIGHT_VAR, `${viewport?.height ?? window.innerHeight}px`);
  };

  viewport?.addEventListener('resize', update);
  viewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  update();

  return () => {
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
  };
}
