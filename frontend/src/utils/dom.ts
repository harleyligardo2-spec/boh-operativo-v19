export function setLoader(state: boolean, msg = 'Procesando...'): void {
  const text = document.getElementById('loader-text');
  const loader = document.getElementById('global-loader');
  if (text) text.textContent = msg;
  if (loader) {
    loader.classList.toggle('hidden', !state);
    loader.classList.toggle('flex', state);
  }
}

export function showToast(msg: string, type: 'success' | 'error' | 'warn' = 'success'): void {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const el = document.createElement('div');
  const colors: Record<string, string> = {
    success: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    error: 'bg-red-50 border-red-300 text-red-800',
    warn: 'bg-amber-50 border-amber-300 text-amber-800',
  };
  const icons: Record<string, string> = {
    success: 'fa-check-circle',
    error: 'fa-exclamation-circle',
    warn: 'fa-exclamation-triangle',
  };

  el.className = `flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-semibold transition-all duration-300 ${colors[type] || colors.success}`;
  el.innerHTML = `<i class="fas ${icons[type] || icons.success}"></i> ${msg}`;
  container.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(40px)';
    setTimeout(() => el.remove(), 400);
  }, 3000);
}

export function cerrarModal(): void {
  const m = document.getElementById('sys-modal');
  if (m) m.classList.add('hidden');
}

export function cerrarModalAI(): void {
  const m = document.getElementById('ai-modal');
  if (m) m.classList.add('hidden');
  (window as any).tempDataAI = null;
}

export function toggleSidebar(): void {
  const sidebar = document.getElementById('main-sidebar');
  if (!sidebar) return;
  const collapsed = sidebar.classList.contains('sidebar-collapsed');
  if (collapsed) {
    sidebar.classList.remove('sidebar-collapsed');
    localStorage.setItem('sidebarCompact', 'false');
  } else {
    sidebar.classList.add('sidebar-collapsed');
    localStorage.setItem('sidebarCompact', 'true');
  }
}

export function toggleDarkMode(): void {
  const html = document.documentElement;
  const icon = document.getElementById('dark-mode-icon');
  const isDark = html.classList.toggle('dark');
  localStorage.setItem('darkMode', isDark ? 'true' : 'false');
  if (icon) {
    icon.className = isDark ? 'fas fa-sun text-amber-400' : 'fas fa-moon text-slate-600';
  }
  document.dispatchEvent(new CustomEvent('darkmodeChange', { detail: { dark: isDark } }));
}

export function initDarkMode(): void {
  const saved = localStorage.getItem('darkMode');
  const html = document.documentElement;
  const icon = document.getElementById('dark-mode-icon');
  if (saved === 'true') {
    html.classList.add('dark');
    if (icon) icon.className = 'fas fa-sun text-amber-400';
  } else {
    html.classList.remove('dark');
    if (icon) icon.className = 'fas fa-moon text-slate-600';
  }
}

export function markFormDirty(): void {
  (window as any)._formDirty = true;
}

export function markFormClean(): void {
  (window as any)._formDirty = false;
}

export function confirmBeforeLeave(msg?: string): void {
  (window as any).confirmExitMsg = msg || 'Hay cambios sin guardar. ¿Salir?';
}

export function safeInnerHTML(id: string, html: string): void {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
