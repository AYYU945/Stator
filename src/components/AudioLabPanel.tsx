import React, { useEffect, useState } from 'react';
import { SegmentedControl } from './ui/Primitives.tsx';
import { VoiceRecorderTab } from './audio-lab/VoiceRecorderTab.tsx';
import { PitchLoopTab } from './audio-lab/PitchLoopTab.tsx';

export type AudioLabTabId = 'recorder' | 'pitch-loop';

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
            Local microphone voiceover capture, independent pitch and tempo shifting, seamless crossfade loops, and ringtone exports.
          </p>
        </div>
        <SegmentedControl
          layoutId="stator-audio-lab-tabs"
          ariaLabel="Audio Workshop tool tabs"
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: 'recorder', label: 'Voice Recorder' },
            { value: 'pitch-loop', label: 'Pitch & Loop' },
          ]}
        />
      </div>

      {activeTab === 'recorder' && (
        <VoiceRecorderTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
      {activeTab === 'pitch-loop' && (
        <PitchLoopTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
      )}
    </div>
  );
};
