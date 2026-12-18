import React, { useEffect, useState } from 'react';
import { ScrollableTabStrip, SegmentedControl } from './ui/Primitives.tsx';
import { TabPanelTransition } from './ui/MotionPrimitives.tsx';
import { BgRemoverTab } from './design-lab/BgRemoverTab.tsx';
import { MockupStudioTab } from './design-lab/MockupStudioTab.tsx';
import { CollageStitcherTab } from './design-lab/CollageStitcherTab.tsx';
import { SvgStudioTab } from './design-lab/SvgStudioTab.tsx';
import { ColorPaletteTab } from './design-lab/ColorPaletteTab.tsx';
import { MarkupStudioTab } from './design-lab/MarkupStudioTab.tsx';
import { ColorGradeTab } from './design-lab/ColorGradeTab.tsx';
import { VectorQrTab } from './design-lab/VectorQrTab.tsx';

export type DesignLabTabId =
  | 'bg-remover'
  | 'markup'
  | 'color-grade'
  | 'trace-qr'
  | 'mockup'
  | 'collage'
  | 'svg'
  | 'palette';

const DESIGN_TAB_ORDER: readonly DesignLabTabId[] = [
  'bg-remover',
  'markup',
  'color-grade',
  'trace-qr',
  'mockup',
  'collage',
  'svg',
  'palette',
];

export interface DesignLabPanelProps {
  initialTab?: DesignLabTabId;
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
}

export const DesignLabPanel: React.FC<DesignLabPanelProps> = ({
  initialTab = 'bg-remover',
  onOpenFileInStudio,
  onToast,
  onShowUndoToast,
}) => {
  const [activeTab, setActiveTab] = useState<DesignLabTabId>(initialTab);
  const [tabDirection, setTabDirection] = useState(1);

  const handleSelectTab = (next: DesignLabTabId) => {
    const prevIdx = DESIGN_TAB_ORDER.indexOf(activeTab);
    const nextIdx = DESIGN_TAB_ORDER.indexOf(next);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      setTabDirection(nextIdx > prevIdx ? 1 : -1);
    }
    setActiveTab(next);
  };

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="space-y-0.5">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
            Design Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            100% local image cutout, screenshot markup, color grading &amp; curves, vector tracing, QR codes, mockups, collages, SVG studio, and color palettes.
          </p>
        </div>
        <ScrollableTabStrip ariaLabel="Design Lab tool tabs">
          <SegmentedControl
            layoutId="stator-design-lab-tabs"
            ariaLabel="Design Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={handleSelectTab}
            options={[
              { value: 'bg-remover', label: 'BG Remover' },
              { value: 'markup', label: 'Markup' },
              { value: 'color-grade', label: 'Color Grade' },
              { value: 'trace-qr', label: 'Trace & QR' },
              { value: 'mockup', label: 'Mockups' },
              { value: 'collage', label: 'Collage' },
              { value: 'svg', label: 'SVG Studio' },
              { value: 'palette', label: 'Palette' },
            ]}
          />
        </ScrollableTabStrip>
      </div>

      <TabPanelTransition activeKey={activeTab} direction={tabDirection}>
        {activeTab === 'bg-remover' && (
          <BgRemoverTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'markup' && (
          <MarkupStudioTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'color-grade' && (
          <ColorGradeTab
            onOpenFileInStudio={onOpenFileInStudio}
            onToast={onToast}
            onShowUndoToast={onShowUndoToast}
          />
        )}
        {activeTab === 'trace-qr' && <VectorQrTab onToast={onToast} />}
        {activeTab === 'mockup' && (
          <MockupStudioTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'collage' && <CollageStitcherTab onToast={onToast} />}
        {activeTab === 'svg' && <SvgStudioTab onToast={onToast} />}
        {activeTab === 'palette' && <ColorPaletteTab onToast={onToast} />}
      </TabPanelTransition>
    </div>
  );
};
