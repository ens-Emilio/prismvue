import { ref, computed, onMounted, getCurrentInstance } from 'vue';

export type Locale = 'en' | 'pt-BR' | 'es';

export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'pt-BR', 'es'] as const;

export const I18N_MESSAGES: Record<Locale, Record<string, string>> = {
  en: {
    'app.name': 'PrismVue',
    'app.run': 'Run',
    'app.share': 'Share',
    'app.fork': 'Fork',
    'app.download': 'Download',
    'app.settings': 'Settings',
    'app.commandPalette': 'Command Palette',
    'app.search': 'Search',
    'files.title': 'Explorer',
    'files.newFile': 'New File',
    'files.newFolder': 'New Folder',
    'files.rename': 'Rename',
    'files.delete': 'Delete',
    'files.empty': 'No files in this workspace.',
    'files.searchPlaceholder': 'Filter files...',
    'editor.unsaved': 'Unsaved changes',
    'editor.format': 'Format Document',
    'editor.wordWrap': 'Word Wrap',
    'editor.lineNumbers': 'Line Numbers',
    'editor.readOnly': 'Read Only',
    'editor.cursorPosition': 'Ln {line}, Col {column}',
    'preview.title': 'Preview',
    'preview.reload': 'Reload Preview',
    'preview.openExternal': 'Open in New Tab',
    'preview.responsive': 'Responsive Mode',
    'preview.console': 'Console',
    'preview.empty': 'Preview will appear here once compiled.',
    'tests.title': 'Tests',
    'tests.runAll': 'Run All Tests',
    'tests.running': 'Running tests...',
    'tests.passed': '{count} passed',
    'tests.failed': '{count} failed',
    'tests.summary': '{passed}/{total} tests passed',
    'build.compiling': 'Compiling...',
    'build.ready': 'Ready in {ms}ms',
    'build.failed': 'Compilation failed',
    'diagnostics.errors': '{count} errors',
    'diagnostics.warnings': '{count} warnings',
    'diagnostics.none': 'No problems detected',
    'settings.theme': 'Color Theme',
    'settings.density': 'UI Density',
    'settings.language': 'Language',
    'settings.reducedMotion': 'Reduce Motion',
    'density.compact': 'Compact',
    'density.comfortable': 'Comfortable',
    'density.spacious': 'Spacious',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
    'common.close': 'Close',
    'common.save': 'Save',
    'common.undo': 'Undo',
    'common.reload': 'Reload',
    'common.viewDetails': 'View Details',
    'common.loading': 'Loading...',
    'common.copied': 'Copied to clipboard',
  },
  'pt-BR': {
    'app.name': 'PrismVue',
    'app.run': 'Executar',
    'app.share': 'Compartilhar',
    'app.fork': 'Clonar',
    'app.download': 'Baixar',
    'app.settings': 'Configurações',
    'app.commandPalette': 'Paleta de Comandos',
    'app.search': 'Buscar',
    'files.title': 'Explorador',
    'files.newFile': 'Novo Arquivo',
    'files.newFolder': 'Nova Pasta',
    'files.rename': 'Renomear',
    'files.delete': 'Excluir',
    'files.empty': 'Nenhum arquivo neste workspace.',
    'files.searchPlaceholder': 'Filtrar arquivos...',
    'editor.unsaved': 'Alterações não salvas',
    'editor.format': 'Formatar Documento',
    'editor.wordWrap': 'Quebra de Linha',
    'editor.lineNumbers': 'Números de Linha',
    'editor.readOnly': 'Somente Leitura',
    'editor.cursorPosition': 'Lin {line}, Col {column}',
    'preview.title': 'Pré-visualização',
    'preview.reload': 'Recarregar Pré-visualização',
    'preview.openExternal': 'Abrir em Nova Aba',
    'preview.responsive': 'Modo Responsivo',
    'preview.console': 'Console',
    'preview.empty': 'A pré-visualização aparecerá aqui após a compilação.',
    'tests.title': 'Testes',
    'tests.runAll': 'Executar Todos os Testes',
    'tests.running': 'Executando testes...',
    'tests.passed': '{count} aprovados',
    'tests.failed': '{count} falharam',
    'tests.summary': '{passed}/{total} testes aprovados',
    'build.compiling': 'Compilando...',
    'build.ready': 'Pronto em {ms}ms',
    'build.failed': 'Falha na compilação',
    'diagnostics.errors': '{count} erros',
    'diagnostics.warnings': '{count} avisos',
    'diagnostics.none': 'Nenhum problema encontrado',
    'settings.theme': 'Tema de Cores',
    'settings.density': 'Densidade da Interface',
    'settings.language': 'Idioma',
    'settings.reducedMotion': 'Reduzir Movimento',
    'density.compact': 'Compacta',
    'density.comfortable': 'Confortável',
    'density.spacious': 'Espaçosa',
    'common.cancel': 'Cancelar',
    'common.confirm': 'Confirmar',
    'common.close': 'Fechar',
    'common.save': 'Salvar',
    'common.undo': 'Desfazer',
    'common.reload': 'Recarregar',
    'common.viewDetails': 'Ver Detalhes',
    'common.loading': 'Carregando...',
    'common.copied': 'Copiado para a área de transferência',
  },
  es: {
    'app.name': 'PrismVue',
    'app.run': 'Ejecutar',
    'app.share': 'Compartir',
    'app.fork': 'Bifurcar',
    'app.download': 'Descargar',
    'app.settings': 'Configuración',
    'app.commandPalette': 'Paleta de Comandos',
    'app.search': 'Buscar',
    'files.title': 'Explorador',
    'files.newFile': 'Nuevo Archivo',
    'files.newFolder': 'Nueva Carpeta',
    'files.rename': 'Renombrar',
    'files.delete': 'Eliminar',
    'files.empty': 'No hay archivos en este espacio de trabajo.',
    'files.searchPlaceholder': 'Filtrar archivos...',
    'editor.unsaved': 'Cambios sin guardar',
    'editor.format': 'Formatear Documento',
    'editor.wordWrap': 'Ajuste de Línea',
    'editor.lineNumbers': 'Números de Línea',
    'editor.readOnly': 'Solo Lectura',
    'editor.cursorPosition': 'Lín {line}, Col {column}',
    'preview.title': 'Vista Previa',
    'preview.reload': 'Recargar Vista Previa',
    'preview.openExternal': 'Abrir en Nueva Pestaña',
    'preview.responsive': 'Modo Responsivo',
    'preview.console': 'Consola',
    'preview.empty': 'La vista previa aparecerá aquí una vez compilada.',
    'tests.title': 'Pruebas',
    'tests.runAll': 'Ejecutar Todas las Pruebas',
    'tests.running': 'Ejecutando pruebas...',
    'tests.passed': '{count} aprobadas',
    'tests.failed': '{count} fallidas',
    'tests.summary': '{passed}/{total} pruebas aprobadas',
    'build.compiling': 'Compilando...',
    'build.ready': 'Listo en {ms}ms',
    'build.failed': 'Error de compilación',
    'diagnostics.errors': '{count} errores',
    'diagnostics.warnings': '{count} advertencias',
    'diagnostics.none': 'No se detectaron problemas',
    'settings.theme': 'Tema de Color',
    'settings.density': 'Densidad de Interfaz',
    'settings.language': 'Idioma',
    'settings.reducedMotion': 'Reducir Movimiento',
    'density.compact': 'Compacta',
    'density.comfortable': 'Cómoda',
    'density.spacious': 'Espaciosa',
    'common.cancel': 'Cancelar',
    'common.confirm': 'Confirmar',
    'common.close': 'Cerrar',
    'common.save': 'Guardar',
    'common.undo': 'Deshacer',
    'common.reload': 'Recargar',
    'common.viewDetails': 'Ver Detalles',
    'common.loading': 'Cargando...',
    'common.copied': 'Copiado al portapapeles',
  },
};

export type I18nParams = Record<string, string | number>;

const STORAGE_KEY = 'prismvue_locale_v1';
const currentLocale = ref<Locale>('en');
let initialized = false;

export function isSupportedLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'pt-BR' || value === 'es';
}

export function translate(locale: Locale, key: string, params?: I18nParams): string {
  const dict = I18N_MESSAGES[locale] ?? I18N_MESSAGES.en;
  const template = dict[key] ?? I18N_MESSAGES.en[key] ?? key;

  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const val = params[token];
    return val === undefined ? match : String(val);
  });
}

export function t(key: string, params?: I18nParams): string {
  return translate(currentLocale.value, key, params);
}

function applyLocale(next: Locale) {
  currentLocale.value = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // ignore storage errors
  }
}

function initLocale(defaultLocale: Locale) {
  if (initialized) return;
  initialized = true;
  let initial: Locale = defaultLocale;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (isSupportedLocale(stored)) {
        initial = stored;
      }
    }
  } catch {
    initial = defaultLocale;
  }
  applyLocale(initial);
}

export function useI18n(defaultLocale: Locale = 'en') {
  if (getCurrentInstance()) {
    onMounted(() => {
      initLocale(defaultLocale);
    });
  } else if (!initialized) {
    initLocale(defaultLocale);
  }

  function setLocale(next: Locale) {
    if (!isSupportedLocale(next)) return;
    applyLocale(next);
  }

  const messages = computed(() => I18N_MESSAGES[currentLocale.value]);

  return {
    locale: currentLocale,
    messages,
    availableLocales: SUPPORTED_LOCALES,
    setLocale,
    t,
  };
}
