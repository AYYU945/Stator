import React, { useEffect, useState } from 'react';
import { ScrollableTabStrip, SegmentedControl } from './ui/Primitives.tsx';
import { TabPanelTransition } from './ui/MotionPrimitives.tsx';
import { VoiceRecorderTab } from './audio-lab/VoiceRecorderTab.tsx';
import { PitchLoopTab } from './audio-lab/PitchLoopTab.tsx';
import { SpectrogramEqTab } from './audio-lab/SpectrogramEqTab.tsx';

export type AudioLabTabId = 'recorder' | 'pitch-loop' | 'eq-spectrogram';

const AUDIO_TAB_ORDER: readonly AudioLabTabId[] = [
  'recorder',
  'eq-spectrogram',
  'pitch-loop',
];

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
  const [tabDirection, setTabDirection] = useState(1);

  const handleSelectTab = (next: AudioLabTabId) => {
    const prevIdx = AUDIO_TAB_ORDER.indexOf(activeTab);
    const nextIdx = AUDIO_TAB_ORDER.indexOf(next);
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
            Audio Workshop
          </h2>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Voiceover capture, live spectrogram, BPM detection, 10-band EQ mastering, silence chapter splitting, and pitch/loop tools.
          </p>
        </div>
        <ScrollableTabStrip ariaLabel="Audio Workshop tool tabs">
          <SegmentedControl
            layoutId="stator-audio-lab-tabs"
            ariaLabel="Audio Workshop tool tabs"
            size="sm"
            value={activeTab}
            onChange={handleSelectTab}
            options={[
              { value: 'recorder', label: 'Voice Recorder' },
              { value: 'eq-spectrogram', label: 'EQ & Spectrogram' },
              { value: 'pitch-loop', label: 'Pitch & Loop' },
            ]}
          />
        </ScrollableTabStrip>
      </div>

      <TabPanelTransition activeKey={activeTab} direction={tabDirection}>
        {activeTab === 'recorder' && (
          <VoiceRecorderTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'eq-spectrogram' && (
          <SpectrogramEqTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
        {activeTab === 'pitch-loop' && (
          <PitchLoopTab onOpenFileInStudio={onOpenFileInStudio} onToast={onToast} />
        )}
      </TabPanelTransition>
    </div>
  );
};
