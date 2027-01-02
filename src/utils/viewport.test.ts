import { describe, expect, it, vi } from 'vitest';
import { APP_HEIGHT_VAR, trackAppHeight } from './viewport';

type Listeners = Map<string, Set<() => void>>;

/**
 * The browser globals the tracker touches, faked: the test environment is node
 * (no jsdom), matching the hand-stubbed globals in tests/mocks/globals.ts.
 */
function fakeScreen(visualHeight: number | null, innerHeight = 800) {
  const viewportListeners: Listeners = new Map();
  const windowListeners: Listeners = new Map();
  const add = (map: Listeners) => (type: string, listener: () => void) => {
    const set = map.get(type) ?? new Set<() => void>();
    set.add(listener);
    map.set(type, set);
  };
  const remove = (map: Listeners) => (type: string, listener: () => void) => {
    map.get(type)?.delete(listener);
  };
  const fire = (map: Listeners, type: string) => {
    for (const listener of [...(map.get(type) ?? [])]) listener();
  };

  const visualViewport =
    visualHeight == null
      ? null
      : {
          height: visualHeight,
          offsetTop: 0,
          addEventListener: vi.fn(add(viewportListeners)),
          removeEventListener: vi.fn(remove(viewportListeners)),
        };

  const screen = {
    innerHeight,
    scrollY: 0,
    scrollTo: vi.fn(function (this: { scrollY: number }, _x: number, y: number) {
      this.scrollY = y;
    }),
    visualViewport,
    addEventListener: vi.fn(add(windowListeners)),
    removeEventListener: vi.fn(remove(windowListeners)),
  };
  vi.stubGlobal('window', screen);
  const setProperty = vi.fn();
  vi.stubGlobal('document', { documentElement: { style: { setProperty } } });

  return {
    screen,
    visualViewport,
    setProperty,
    fireViewport: (type: string) => fire(viewportListeners, type),
    fireWindow: (type: string) => fire(windowListeners, type),
    viewportListenerCount: (type: string) => viewportListeners.get(type)?.size ?? 0,
    windowListenerCount: (type: string) => windowListeners.get(type)?.size ?? 0,
  };
}

describe('trackAppHeight()', () => {
  it('sets the app height from the visual viewport straight away', () => {
    const { setProperty } = fakeScreen(844);
    trackAppHeight();
    expect(setProperty).toHaveBeenCalledWith(APP_HEIGHT_VAR, '844px');
  });

  it('follows the visual viewport as it resizes', () => {
    const { visualViewport, setProperty, fireViewport } = fakeScreen(844);
    trackAppHeight();
    visualViewport!.height = 508;
    fireViewport('resize');
    expect(setProperty).toHaveBeenCalledWith(APP_HEIGHT_VAR, '508px');
  });

  it('follows visual viewport scrolls, where the keyboard pan shows up', () => {
    const { visualViewport, setProperty, fireViewport } = fakeScreen(844);
    trackAppHeight();
    visualViewport!.height = 480;
    fireViewport('scroll');
    expect(setProperty).toHaveBeenCalledWith(APP_HEIGHT_VAR, '480px');
  });

  it('scrolls the page back to the top when the keyboard has panned it', () => {
    const { screen, fireViewport } = fakeScreen(844);
    trackAppHeight();
    screen.scrollY = 310;
    fireViewport('scroll');
    expect(screen.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(screen.scrollY).toBe(0);
  });

  it('leaves the scroll alone when the page is already at the top', () => {
    const { screen } = fakeScreen(844);
    trackAppHeight();
    expect(screen.scrollTo).not.toHaveBeenCalled();
  });

  it('follows window resizes', () => {
    const { visualViewport, setProperty, fireWindow } = fakeScreen(844);
    trackAppHeight();
    visualViewport!.height = 390;
    fireWindow('resize');
    expect(setProperty).toHaveBeenCalledWith(APP_HEIGHT_VAR, '390px');
  });

  it('falls back to the window height when there is no visual viewport', () => {
    const { setProperty } = fakeScreen(null, 700);
    trackAppHeight();
    expect(setProperty).toHaveBeenCalledWith(APP_HEIGHT_VAR, '700px');
  });

  it('stops updating once the returned function is called', () => {
    const { visualViewport, setProperty, fireViewport, viewportListenerCount, windowListenerCount } = fakeScreen(844);
    const stop = trackAppHeight();
    setProperty.mockClear();
    stop();
    visualViewport!.height = 508;
    fireViewport('resize');
    fireViewport('scroll');
    expect(setProperty).not.toHaveBeenCalled();
    expect(viewportListenerCount('resize')).toBe(0);
    expect(viewportListenerCount('scroll')).toBe(0);
    expect(windowListenerCount('resize')).toBe(0);
  });
});
