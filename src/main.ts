import './styles.css';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { AudienceApp } from './app/audience.ts';
import { PresenterApp } from './app/presenter.ts';
import { TEXT_FONT_URL } from './core/text.ts';
import { ensureAnnotationFont } from './ink/canvas-render.ts';
import { BrowserPlatform } from './platform/browser.ts';
import { isTauri, type Platform } from './platform/platform.ts';
import { TauriPlatform } from './platform/tauri.ts';
import { loadSettings } from './ui/settings.ts';
import { applyTheme } from './ui/theme.ts';

/** Browser shortcuts that would reload, print or search the page instead of presenting. */
function blockBrowserDefaults(): void {
  document.addEventListener(
    'keydown',
    (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'F5' || e.key === 'F3' || e.key === 'F7' || (ctrl && ['r', 'p', 'f', 'g', 'u', 'j', 'h', 'n', 't', 'w'].includes(k))) {
        e.preventDefault();
      }
    },
    true,
  );
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest('textarea, input')) e.preventDefault();
  });
  // Ctrl+wheel would zoom the whole UI.
  document.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) e.preventDefault();
    },
    { passive: false },
  );
}

async function boot(): Promise<void> {
  const tauri = isTauri();
  const audience = tauri ? getCurrentWebviewWindow().label === 'audience' : new URLSearchParams(location.search).get('view') === 'audience';
  const role = audience ? 'audience' : 'presenter';
  // Theme first, so the first frame already has the right colours. The projector stays dark.
  applyTheme(audience ? 'dark' : loadSettings().theme);
  const platform: Platform = tauri ? new TauriPlatform(role) : new BrowserPlatform(role);
  blockBrowserDefaults();
  await ensureAnnotationFont(TEXT_FONT_URL).catch((e) => console.warn('annotation font unavailable', e));
  const mount = document.getElementById('app')!;
  if (audience) {
    new AudienceApp(platform, mount).init();
  } else {
    const app = new PresenterApp(platform, mount);
    await app.init();
    (window as unknown as { inkprez: PresenterApp }).inkprez = app; // handy for debugging and UI tests
  }
}

void boot();
