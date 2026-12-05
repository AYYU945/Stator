import React, { useEffect, useState } from 'react';
import { SegmentedControl } from './ui/Primitives.tsx';
import { VoiceRecorderTab } from './audio-lab/VoiceRecorderTab.tsx';
import { PitchLoopTab } from './audio-lab/PitchLoopTab.tsx';
import { SpectrogramEqTab } from './audio-lab/SpectrogramEqTab.tsx';

export type AudioLabTabId = 'recorder' | 'pitch-loop' | 'eq-spectrogram';

export interface AudioLabPanelProps {
  initialTab?: AudioLabTabId;
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const AudioLabPanel: React.FC<AudioLabPanelProps> = ({
  initialTab = 'recorder',
  onOpenFileInStudio,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<AudioLabTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
            Audio Workshop
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Voiceover capture, live spectrogram, BPM detection, 10-band EQ mastering, silence chapter splitting, and pitch/loop tools.
          </p>
        </div>
        <div className="overflow-x-auto pb-0.5 max-w-full">
          <SegmentedControl
            layoutId="stator-audio-lab-tabs"
            ariaLabel="Audio Workshop tool tabs"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'recorder', label: 'Voice Recorder' },
              { value: 'eq-spectrogram', label: 'EQ & Spectrogram' },
              { value: 'pitch-loop', label: 'Pitch & Loop' },
            ]}
          />
        </div>
      </div>

      {activeTab === 'recorder' && (
        <VoiceRecorderTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'eq-spectrogram' && (
        <SpectrogramEqTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'pitch-loop' && (
        <PitchLoopTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
    </div>
  );
};
