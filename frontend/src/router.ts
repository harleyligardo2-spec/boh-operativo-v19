/**
 * Application router — manages view switching and navigation history.
 *
 * All view functions are registered on `window` for backward compatibility
 * with inline onclick handlers in index.html templates.
 */

const viewHistory: string[] = [];

let _currentView: string | null = null;

export function getCurrentView(): string | null {
  return _currentView;
}

export function pushHistory(view: string): void {
  viewHistory.push(view);
}

export function popHistory(): string | undefined {
  return viewHistory.pop();
}

/**
 * Register a view function on window and set up its lifecycle.
 */
export function registerView(
  name: string,
  fn: (...args: any[]) => Promise<void> | void
): void {
  (window as any)[name] = async (...args: any[]) => {
    _currentView = name;
    pushHistory(name);
    await fn(...args);
  };
}

/**
 * Preload content into a container element.
 */
export function renderTemplate(containerId: string, templateId: string): HTMLElement | null {
  const main = document.getElementById(containerId);
  if (!main) return null;
  main.innerHTML = '';
  const tpl = document.getElementById(templateId) as HTMLTemplateElement;
  if (tpl?.content) {
    main.appendChild(tpl.content.cloneNode(true));
  }
  return main;
}

/**
 * Set the page title.
 */
export function setPageTitle(title: string): void {
  const el = document.getElementById('page-title');
  if (el) el.textContent = title;
}

/**
 * Navigate to a view by name with optional arguments.
 */
export function navigateTo(viewName: string, ...args: any[]): void {
  const fn = (window as any)[viewName];
  if (typeof fn === 'function') {
    fn(...args);
  } else {
    console.warn(`View "${viewName}" not registered.`);
  }
}
