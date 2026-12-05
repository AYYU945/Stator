import React, { useEffect, useState } from 'react';
import { SegmentedControl } from './ui/Primitives.tsx';
import { BgRemoverTab } from './design-lab/BgRemoverTab.tsx';
import { MockupStudioTab } from './design-lab/MockupStudioTab.tsx';
import { CollageStitcherTab } from './design-lab/CollageStitcherTab.tsx';
import { SvgStudioTab } from './design-lab/SvgStudioTab.tsx';
import { ColorPaletteTab } from './design-lab/ColorPaletteTab.tsx';

export type DesignLabTabId = 'bg-remover' | 'mockup' | 'collage' | 'svg' | 'palette';

export interface DesignLabPanelProps {
  initialTab?: DesignLabTabId;
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const DesignLabPanel: React.FC<DesignLabPanelProps> = ({
  initialTab = 'bg-remover',
  onOpenFileInStudio,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<DesignLabTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
            Design Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            100% local image cutout, device mockups, photo stitching, SVG optimization, and color token extraction.
          </p>
        </div>
        <div className="overflow-x-auto pb-0.5">
          <SegmentedControl
            layoutId="stator-design-lab-tabs"
            ariaLabel="Design Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'bg-remover', label: 'BG Remover' },
              { value: 'mockup', label: 'Mockups' },
              { value: 'collage', label: 'Collage' },
              { value: 'svg', label: 'SVG Studio' },
              { value: 'palette', label: 'Palette' },
            ]}
          />
        </div>
      </div>

      {activeTab === 'bg-remover' && (
        <BgRemoverTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'mockup' && (
        <MockupStudioTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'collage' && <CollageStitcherTab onToast={onToast} />}
      {activeTab === 'svg' && <SvgStudioTab onToast={onToast} />}
      {activeTab === 'palette' && <ColorPaletteTab onToast={onToast} />}
    </div>
  );
};
