import React, { useEffect, useState } from 'react';
import { SegmentedControl } from './ui/Primitives.tsx';
import { TimedTextTab } from './motion-lab/TimedTextTab.tsx';
import { StoryboardTab } from './motion-lab/StoryboardTab.tsx';
import { PipSplitTab } from './motion-lab/PipSplitTab.tsx';
import { WaveformVideoTab } from './motion-lab/WaveformVideoTab.tsx';

export type MotionLabTabId = 'timed-text' | 'storyboard' | 'pip-split' | 'waveform-video';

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

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
            Motion Lab
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Timed caption burn-in, video contact sheets, picture-in-picture compositing, and audiogram video rendering.
          </p>
        </div>
        <div className="overflow-x-auto pb-0.5">
          <SegmentedControl
            layoutId="stator-motion-lab-tabs"
            ariaLabel="Motion Lab tool tabs"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'timed-text', label: 'Timed Captions' },
              { value: 'storyboard', label: 'Storyboard' },
              { value: 'pip-split', label: 'PiP & Split' },
              { value: 'waveform-video', label: 'Waveform MP4' },
            ]}
          />
        </div>
      </div>

      {activeTab === 'timed-text' && (
        <TimedTextTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'storyboard' && <StoryboardTab onToast={onToast} />}
      {activeTab === 'pip-split' && (
        <PipSplitTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'waveform-video' && <WaveformVideoTab onToast={onToast} />}
    </div>
  );
};
