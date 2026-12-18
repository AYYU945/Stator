import React, { useEffect, useState } from 'react';
import { ScrollableTabStrip, SegmentedControl } from './ui/Primitives.tsx';
import { TabPanelTransition } from './ui/MotionPrimitives.tsx';
import { PdfToolkitTab } from './pdf-dev-lab/PdfToolkitTab.tsx';
import { DevAssetsTab } from './pdf-dev-lab/DevAssetsTab.tsx';
import { StreamAnalyzerTab } from './pdf-dev-lab/StreamAnalyzerTab.tsx';
import { ExifPrivacyTab } from './pdf-dev-lab/ExifPrivacyTab.tsx';
import { ImageDiffTab } from './pdf-dev-lab/ImageDiffTab.tsx';

export type PdfDevLabTabId = 'pdf' | 'exif-privacy' | 'image-diff' | 'dev-assets' | 'analyzer';

const PDF_DEV_TAB_ORDER: readonly PdfDevLabTabId[] = [
  'pdf',
  'exif-privacy',
  'image-diff',
  'dev-assets',
  'analyzer',
];

export interface PdfDevLabPanelProps {
  initialTab?: PdfDevLabTabId;
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const PdfDevLabPanel: React.FC<PdfDevLabPanelProps> = ({
  initialTab = 'pdf',
  onOpenFileInStudio,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<PdfDevLabTabId>(initialTab);
  const [tabDirection, setTabDirection] = useState(1);

  const handleSelectTab = (next: PdfDevLabTabId) => {
    const prevIdx = PDF_DEV_TAB_ORDER.indexOf(activeTab);
    const nextIdx = PDF_DEV_TAB_ORDER.indexOf(next);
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
            PDF &amp; Developer Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Merge, split, sign, watermark, and compose PDFs; inspect &amp; scrub EXIF/GPS metadata; run pixel image diffs; and generate Base64/srcset assets.
          </p>
        </div>
        <ScrollableTabStrip ariaLabel="PDF and Developer Lab tool tabs">
          <SegmentedControl
            layoutId="stator-pdf-dev-tabs"
            ariaLabel="PDF and Developer Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={handleSelectTab}
            options={[
              { value: 'pdf', label: 'PDF Toolkit' },
              { value: 'exif-privacy', label: 'EXIF & Privacy' },
              { value: 'image-diff', label: 'Image Diff' },
              { value: 'dev-assets', label: 'Dev Assets' },
              { value: 'analyzer', label: 'Stream Analyzer' },
            ]}
          />
        </ScrollableTabStrip>
      </div>

      <TabPanelTransition activeKey={activeTab} direction={tabDirection}>
        {activeTab === 'pdf' && <PdfToolkitTab onToast={onToast} />}
        {activeTab === 'exif-privacy' && (
          <ExifPrivacyTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'image-diff' && <ImageDiffTab onToast={onToast} />}
        {activeTab === 'dev-assets' && <DevAssetsTab onToast={onToast} />}
        {activeTab === 'analyzer' && <StreamAnalyzerTab onToast={onToast} />}
      </TabPanelTransition>
    </div>
  );
};
