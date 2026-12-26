import React from 'react';
import { MermaidDiagram as LumenMermaidDiagram, type MermaidDiagramProps } from '@omnitron-dev/lumen-ui';
import { resolveLocale, type SiteLocale } from './i18n.ts';

type DiagramMessages = NonNullable<MermaidDiagramProps['messages']>;

const DIAGRAM_MESSAGE_OVERRIDES: Partial<Record<SiteLocale, DiagramMessages>> = {
  'pt-br': {
    diagram: 'Diagrama',
    source: 'Código-fonte do diagrama',
    loading: 'Renderizando diagrama…',
    unavailable: 'Diagrama indisponível',
    fit: 'Ajustar diagrama',
    readable: 'Tamanho legível',
  },
  ko: {
    diagram: '다이어그램',
    source: '다이어그램 소스',
    loading: '다이어그램 렌더링 중…',
    unavailable: '다이어그램을 표시할 수 없습니다',
    fit: '다이어그램 맞추기',
    readable: '읽기 좋은 크기',
  },
  'zh-tw': {
    diagram: '圖表',
    source: '圖表原始碼',
    loading: '正在轉譯圖表…',
    unavailable: '無法顯示圖表',
    fit: '顯示完整圖表',
    readable: '適合閱讀的大小',
  },
  pl: {
    diagram: 'Schemat',
    source: 'Źródło schematu',
    loading: 'Renderowanie schematu…',
    unavailable: 'Schemat niedostępny',
    fit: 'Dopasuj schemat',
    readable: 'Czytelny rozmiar',
  },
  it: {
    diagram: 'Diagramma',
    source: 'Sorgente del diagramma',
    loading: 'Rendering del diagramma…',
    unavailable: 'Diagramma non disponibile',
    fit: 'Adatta diagramma',
    readable: 'Dimensione leggibile',
  },
  tr: {
    diagram: 'Diyagram',
    source: 'Diyagram kaynağı',
    loading: 'Diyagram işleniyor…',
    unavailable: 'Diyagram kullanılamıyor',
    fit: 'Diyagramı sığdır',
    readable: 'Okunabilir boyut',
  },
  vi: {
    diagram: 'Sơ đồ',
    source: 'Mã nguồn sơ đồ',
    loading: 'Đang kết xuất sơ đồ…',
    unavailable: 'Sơ đồ không khả dụng',
    fit: 'Vừa khung sơ đồ',
    readable: 'Kích thước dễ đọc',
  },
  id: {
    diagram: 'Bagan',
    source: 'Kode sumber bagan',
    loading: 'Merender bagan…',
    unavailable: 'Bagan tidak tersedia',
    fit: 'Sesuaikan bagan',
    readable: 'Ukuran mudah dibaca',
  },
};

export function MermaidDiagram(props: MermaidDiagramProps) {
  const rawLocale = props.locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'en');
  const locale = resolveLocale(rawLocale);
  const overrides = DIAGRAM_MESSAGE_OVERRIDES[locale];
  return React.createElement(LumenMermaidDiagram, {
    ...props,
    messages: overrides ? { ...overrides, ...props.messages } : props.messages,
  });
}
