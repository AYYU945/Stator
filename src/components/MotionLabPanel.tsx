import React, { useEffect, useState } from 'react';
import { ScrollableTabStrip, SegmentedControl } from './ui/Primitives.tsx';
import { TabPanelTransition } from './ui/MotionPrimitives.tsx';
import { TimedTextTab } from './motion-lab/TimedTextTab.tsx';
import { StoryboardTab } from './motion-lab/StoryboardTab.tsx';
import { PipSplitTab } from './motion-lab/PipSplitTab.tsx';
import { WaveformVideoTab } from './motion-lab/WaveformVideoTab.tsx';
import { ClipMergerTab } from './motion-lab/ClipMergerTab.tsx';
import { SrtEditorTab } from './motion-lab/SrtEditorTab.tsx';

export type MotionLabTabId =
  | 'timed-text'
  | 'clip-merger'
  | 'srt-editor'
  | 'storyboard'
  | 'pip-split'
  | 'waveform-video';

const MOTION_TAB_ORDER: readonly MotionLabTabId[] = [
  'timed-text',
  'clip-merger',
  'srt-editor',
  'storyboard',
  'pip-split',
  'waveform-video',
];

export interface MotionLabPanelProps {
  initialTab?: MotionLabTabId;
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const MotionLabPanel: React.FC<MotionLabPanelProps> = ({
  initialTab = 'timed-text',
  onOpenFileInStudio,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<MotionLabTabId>(initialTab);
  const [tabDirection, setTabDirection] = useState(1);

  const handleSelectTab = (next: MotionLabTabId) => {
    const prevIdx = MOTION_TAB_ORDER.indexOf(activeTab);
    const nextIdx = MOTION_TAB_ORDER.indexOf(next);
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
            Motion Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Multi-clip video stitching, SRT/VTT subtitling, timed caption burn-in, contact sheets, PiP compositing, and audiograms.
          </p>
        </div>
        <ScrollableTabStrip ariaLabel="Motion Lab tool tabs">
          <SegmentedControl
            layoutId="stator-motion-lab-tabs"
            ariaLabel="Motion Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={handleSelectTab}
            options={[
              { value: 'timed-text', label: 'Timed Captions' },
              { value: 'clip-merger', label: 'Clip Merger' },
              { value: 'srt-editor', label: 'SRT Editor' },
              { value: 'storyboard', label: 'Storyboard' },
              { value: 'pip-split', label: 'PiP & Split' },
              { value: 'waveform-video', label: 'Waveform MP4' },
            ]}
          />
        </ScrollableTabStrip>
      </div>

      <TabPanelTransition activeKey={activeTab} direction={tabDirection}>
        {activeTab === 'timed-text' && (
          <TimedTextTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'clip-merger' && (
          <ClipMergerTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'srt-editor' && (
          <SrtEditorTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'storyboard' && <StoryboardTab onToast={onToast} />}
        {activeTab === 'pip-split' && (
          <PipSplitTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'waveform-video' && <WaveformVideoTab onToast={onToast} />}
      </TabPanelTransition>
    </div>
  );
};
