import { appUrlFrom, urlFor, type AppUrl } from '../utils/route';

type Listener = (url: AppUrl) => void;

const listeners = new Set<Listener>();

function notify() {
  const url = appUrlFrom(location);
  for (const listener of listeners) listener(url);
}

export function currentAppUrl(): AppUrl {
  return appUrlFrom(location);
}

export function navigate(url: AppUrl, options: { replace?: boolean } = {}) {
  const target = urlFor(url, location);
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (options.replace) history.replaceState(history.state, '', target);
  else if (target !== current) history.pushState({ appNav: true }, '', target);
  notify();
}

export function onAppUrlChange(listener: Listener) {
  listeners.add(listener);
}

window.addEventListener('popstate', notify);
window.addEventListener('hashchange', notify);
