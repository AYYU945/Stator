import React, { useEffect, useState } from 'react';
import { SegmentedControl } from './ui/Primitives.tsx';
import { PdfToolkitTab } from './pdf-dev-lab/PdfToolkitTab.tsx';
import { DevAssetsTab } from './pdf-dev-lab/DevAssetsTab.tsx';
import { StreamAnalyzerTab } from './pdf-dev-lab/StreamAnalyzerTab.tsx';

export type PdfDevLabTabId = 'pdf' | 'dev-assets' | 'analyzer';

export interface PdfDevLabPanelProps {
  initialTab?: PdfDevLabTabId;
  onToast: (msg: string) => void;
}

export const PdfDevLabPanel: React.FC<PdfDevLabPanelProps> = ({
  initialTab = 'pdf',
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<PdfDevLabTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
            PDF &amp; Developer Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Merge, split, rotate, and rasterize PDFs; generate Base64/LQIP/srcset assets; and inspect stream &amp; EBU R128 loudness specs.
          </p>
        </div>
        <div className="overflow-x-auto pb-0.5">
          <SegmentedControl
            layoutId="stator-pdf-dev-tabs"
            ariaLabel="PDF and Developer Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'pdf', label: 'PDF Toolkit' },
              { value: 'dev-assets', label: 'Dev Assets' },
              { value: 'analyzer', label: 'Stream Analyzer' },
            ]}
          />
        </div>
      </div>

      {activeTab === 'pdf' && <PdfToolkitTab onToast={onToast} />}
      {activeTab === 'dev-assets' && <DevAssetsTab onToast={onToast} />}
      {activeTab === 'analyzer' && <StreamAnalyzerTab onToast={onToast} />}
    </div>
  );
};
