import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Grid,
  Upload,
  Scissors,
  Download,
  Archive,
  Film,
  Code2,
  Trash2,
  Plus,
} from 'lucide-react';
import {
  computeSpriteCutCells,
  cutSpriteSheetToFrames,
  packageFramesToZip,
} from '../../utils/spriteAndFrameTools.ts';
import { generateSpriteSheet } from '../../utils/converter.ts';
import { formatFileSize } from '../../types/queue.ts';
import { SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface SpriteSheetTabProps {
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const SpriteSheetTab: React.FC<SpriteSheetTabProps> = ({ handoff, onToast }) => {
  const [mode, setMode] = useState<'cut' | 'pack'>('cut');

  // --- CUT MODE STATE ---
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [sheetDims, setSheetDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cutMode, setCutMode] = useState<'grid' | 'tileSize'>('grid');
  const [cols, setCols] = useState<number>(4);
  const [rows, setRows] = useState<number>(2);
  const [tileWidth, setTileWidth] = useState<number>(64);
  const [tileHeight, setTileHeight] = useState<number>(64);
  const [marginX, setMarginX] = useState<number>(0);
  const [marginY, setMarginY] = useState<number>(0);
  const [spacingX, setSpacingX] = useState<number>(0);
  const [spacingY, setSpacingY] = useState<number>(0);
  const [skipEmpty, setSkipEmpty] = useState<boolean>(true);
  const [cutFrames, setCutFrames] = useState<Array<{ file: File; previewUrl: string; width: number; height: number }>>([]);
  const [isCutting, setIsCutting] = useState(false);

  // --- PACK MODE STATE ---
  const [packFiles, setPackFiles] = useState<Array<{ id: string; file: File; previewUrl: string }>>([]);
  const [packCols, setPackCols] = useState<number>(4);
  const [packTileSize, setPackTileSize] = useState<number>(128);
  const [packGap, setPackGap] = useState<number>(4);
  const [packedResult, setPackedResult] = useState<{
    url: string;
    width: number;
    height: number;
    filename: string;
    sizeBytes: number;
    metadataJson: string;
  } | null>(null);

  const cutInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const cutFramesRef = useRef(cutFrames);
  cutFramesRef.current = cutFrames;
  const packFilesRef = useRef(packFiles);
  packFilesRef.current = packFiles;
  const packedUrlRef = useRef<string | null>(null);
  packedUrlRef.current = packedResult?.url || null;

  useEffect(() => {
    return () => {
      if (sheetUrl) URL.revokeObjectURL(sheetUrl);
      cutFramesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      packFilesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      if (packedUrlRef.current) URL.revokeObjectURL(packedUrlRef.current);
    };
  }, [sheetUrl]);

  const previewCells = useMemo(() => {
    if (!sheetDims.w || !sheetDims.h) return [];
    return computeSpriteCutCells(sheetDims.w, sheetDims.h, {
      mode: cutMode,
      cols,
      rows,
      tileWidth,
      tileHeight,
      marginX,
      marginY,
      spacingX,
      spacingY,
    });
  }, [sheetDims, cutMode, cols, rows, tileWidth, tileHeight, marginX, marginY, spacingX, spacingY]);

  const handleLoadSheet = (file: File) => {
    setSheetFile(file);
    cutFramesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setCutFrames([]);
    setSheetUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleRunCut = async () => {
    if (!sheetFile) return;
    try {
      playUiSound('click');
      setIsCutting(true);
      cutFramesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      const sliced = await cutSpriteSheetToFrames(
        sheetFile,
        { mode: cutMode, cols, rows, tileWidth, tileHeight, marginX, marginY, spacingX, spacingY },
        'image/png',
        skipEmpty
      );
      setCutFrames(sliced);
      playUiSound('success');
      onToast(`Cut sprite sheet into ${sliced.length} frame${sliced.length === 1 ? '' : 's'}`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || 'Sprite sheet cutting failed');
    } finally {
      setIsCutting(false);
    }
  };

  const handleDownloadCutZip = async () => {
    if (cutFrames.length === 0) return;
    const stem = sheetFile?.name.replace(/\.[^/.]+$/, '') || 'sprites';
    const zip = await packageFramesToZip(
      cutFrames.map((f) => f.file),
      `${stem}_${cutFrames.length}tiles.zip`
    );
    const a = document.createElement('a');
    a.href = zip.url;
    a.download = zip.filename;
    a.click();
    URL.revokeObjectURL(zip.url);
    onToast(`Downloaded ${zip.filename}`);
  };

  const handleAddPackFiles = (list: FileList | File[] | null) => {
    if (!list || list.length === 0) return;
    const imgs = Array.from(list).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    const added = imgs.map((file) => ({
      id: `pack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPackFiles((prev) => [...prev, ...added]);
    setPackedResult(null);
  };

  const handlePackSheet = async () => {
    if (packFiles.length < 2) {
      onToast('Add at least 2 images to pack a sprite sheet.');
      return;
    }
    try {
      playUiSound('click');
      const res = await generateSpriteSheet(
        packFiles.map((f) => f.file),
        packCols,
        packTileSize,
        packGap
      );
      if (packedResult?.url) URL.revokeObjectURL(packedResult.url);
      setPackedResult({
        url: res.url,
        width: res.width,
        height: res.height,
        filename: res.filename,
        sizeBytes: res.blob.size,
        metadataJson: res.metadataJson,
      });
      playUiSound('success');
      onToast(`Packed ${packFiles.length} sprites into ${res.width}×${res.height} sheet`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || 'Sprite packing failed');
    }
  };

  const handleDownloadAtlasJson = () => {
    if (!packedResult) return;
    const blob = new Blob([packedResult.metadataJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = packedResult.filename.replace(/\.png$/i, '.json');
    a.click();
    URL.revokeObjectURL(url);
    onToast('Downloaded JSON sprite atlas');
  };

  return (
    <section className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg)] stator-surface-elevated">
      <input
        ref={cutInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadSheet(f);
          e.target.value = '';
        }}
      />
      <input
        ref={packInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleAddPackFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-[var(--stator-fg)]">
            <Grid className="w-3.5 h-3.5" />
            <span className="font-medium">Sprite Sheet Studio</span>
          </div>
          <SegmentedControl<'cut' | 'pack'>
            layoutId="sprite-studio-mode"
            tone="darkStage"
            size="sm"
            ariaLabel="Sprite sheet tool mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'cut', label: 'Cut Sheet → Frames' },
              { value: 'pack', label: 'Pack Frames → Sheet' },
            ]}
          />
        </div>

        <button
          type="button"
          onClick={() => (mode === 'cut' ? cutInputRef.current?.click() : packInputRef.current?.click())}
          className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
        >
          {mode === 'cut' ? <Upload className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          <span>{mode === 'cut' ? 'Load Sprite Sheet' : 'Add Sprite Frames'}</span>
        </button>
      </div>

      {mode === 'cut' ? (
        <>
          <div className="p-5 space-y-5">
            {!sheetFile ? (
              <div
                onClick={() => cutInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleLoadSheet(f);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    cutInputRef.current?.click();
                  }
                }}
                className="border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] rounded-xl py-14 px-4 text-center cursor-pointer transition-colors bg-[var(--stator-surface-2)]/60"
              >
                <Scissors className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)] mb-2" />
                <p className="text-base font-semibold text-[var(--stator-fg)]">
                  Drop a sprite sheet PNG / WebP to slice into individual frames
                </p>
                <p className="text-xs text-[var(--stator-fg-muted)] mt-1.5 max-w-md mx-auto">
                  Slice by Grid (Columns × Rows) or exact Tile Size (W × H) with live hairline cut guides, then download as ZIP or animate in Maker.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)] mb-2">
                    <span>
                      {sheetFile.name} · {sheetDims.w}×{sheetDims.h}px
                    </span>
                    <span className="text-[var(--stator-fg)]">{previewCells.length} cut cells detected</span>
                  </div>
                  <div className="flex items-center justify-center stator-checkerboard rounded border border-[var(--stator-border)] p-3 overflow-auto max-h-[340px]">
                    {sheetUrl && (
                      <div className="relative inline-block">
                        <img
                          src={sheetUrl}
                          alt="Sprite sheet preview"
                          onLoad={(e) =>
                            setSheetDims({
                              w: e.currentTarget.naturalWidth,
                              h: e.currentTarget.naturalHeight,
                            })
                          }
                          className="max-h-[300px] w-auto block"
                        />
                        {sheetDims.w > 0 && sheetDims.h > 0 && (
                          <svg
                            viewBox={`0 0 ${sheetDims.w} ${sheetDims.h}`}
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          >
                            {previewCells.slice(0, 256).map((c) => (
                              <rect
                                key={c.index}
                                x={c.x}
                                y={c.y}
                                width={c.w}
                                height={c.h}
                                fill="none"
                                stroke="#16A34A"
                                strokeWidth={Math.max(1, sheetDims.w / 350)}
                                strokeOpacity={0.85}
                              />
                            ))}
                          </svg>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {cutFrames.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[var(--stator-success)]">
                        Sliced {cutFrames.length} non-empty tiles
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handoff.sendFramesToMaker(
                              cutFrames.map((f) => ({ file: f.file, durationMs: 80 }))
                            )
                          }
                          className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Film className="w-3 h-3" />
                          <span>Animate in Maker</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadCutZip}
                          className="h-7 px-3 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Archive className="w-3 h-3" />
                          <span>Download ZIP</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-56 overflow-y-auto">
                      {cutFrames.map((f, idx) => (
                        <div
                          key={f.file.name}
                          className="rounded border border-[var(--stator-border)] bg-[var(--stator-surface-2)] p-1 text-center"
                        >
                          <div className="aspect-square stator-checkerboard rounded flex items-center justify-center p-1">
                            <img src={f.previewUrl} alt={`Tile ${idx + 1}`} className="max-w-full max-h-full object-contain" />
                          </div>
                          <p className="text-[10px] font-mono text-[var(--stator-fg-muted)] mt-1">#{idx + 1}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
            <div className="col-span-2 sm:col-span-2">
              <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Cut Method</label>
              <SegmentedControl<'grid' | 'tileSize'>
                layoutId="sprite-cut-method"
                tone="darkStage"
                size="sm"
                fullWidth
                ariaLabel="Sprite cut method"
                value={cutMode}
                onChange={setCutMode}
                options={[
                  { value: 'grid', label: 'Cols × Rows' },
                  { value: 'tileSize', label: 'Tile W × H' },
                ]}
              />
            </div>

            {cutMode === 'grid' ? (
              <>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Columns</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={cols}
                    onChange={(e) => setCols(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Rows</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    value={rows}
                    onChange={(e) => setRows(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Tile W (px)</label>
                  <input
                    type="number"
                    min={4}
                    max={2048}
                    value={tileWidth}
                    onChange={(e) => setTileWidth(Math.max(4, Number(e.target.value) || 32))}
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Tile H (px)</label>
                  <input
                    type="number"
                    min={4}
                    max={2048}
                    value={tileHeight}
                    onChange={(e) => setTileHeight(Math.max(4, Number(e.target.value) || 32))}
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Gap (px)</label>
              <input
                type="number"
                min={0}
                max={128}
                value={spacingX}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setSpacingX(v);
                  setSpacingY(v);
                }}
                className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>

            <div className="flex items-center justify-between h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)]">
              <span className="text-[10px] text-[var(--stator-fg)]">Skip Blank</span>
              <ToggleSwitch checked={skipEmpty} onChange={setSkipEmpty} ariaLabel="Skip empty transparent tiles" />
            </div>

            <button
              type="button"
              disabled={!sheetFile || isCutting}
              onClick={handleRunCut}
              className="h-9 px-3.5 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cut Sheet</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="p-5 space-y-4">
            {packFiles.length === 0 ? (
              <div
                onClick={() => packInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleAddPackFiles(e.dataTransfer.files);
                }}
                role="button"
                tabIndex={0}
                className="border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] rounded-xl py-14 px-4 text-center cursor-pointer bg-[var(--stator-surface-2)]/60"
              >
                <Grid className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)] mb-2" />
                <p className="text-base font-semibold text-[var(--stator-fg)]">
                  Drop 2+ sprite frames to pack into a unified PNG Sprite Sheet + JSON Atlas
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono text-[var(--stator-fg-muted)]">
                  <span>{packFiles.length} sprites queued</span>
                  <button
                    type="button"
                    onClick={() => {
                      packFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
                      setPackFiles([]);
                      setPackedResult(null);
                    }}
                    className="hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-44 overflow-y-auto">
                  {packFiles.map((item, idx) => (
                    <div key={item.id} className="rounded border border-[var(--stator-border)] bg-[var(--stator-surface-2)] p-1 text-center">
                      <div className="aspect-square stator-checkerboard rounded flex items-center justify-center p-1">
                        <img src={item.previewUrl} alt={item.file.name} className="max-w-full max-h-full object-contain" />
                      </div>
                      <p className="text-[10px] font-mono text-[var(--stator-fg-muted)] mt-1">#{idx + 1}</p>
                    </div>
                  ))}
                </div>

                {packedResult && (
                  <div className="p-4 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-24 h-24 rounded stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden shrink-0">
                        <img src={packedResult.url} alt="Packed sprite sheet" className="max-w-full max-h-full object-contain" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[var(--stator-fg)]">{packedResult.filename}</p>
                        <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)] mt-0.5">
                          {packedResult.width} × {packedResult.height} px · {formatFileSize(packedResult.sizeBytes)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleDownloadAtlasJson}
                        className="h-8 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>JSON Atlas</span>
                      </button>
                      <a
                        href={packedResult.url}
                        download={packedResult.filename}
                        className="h-8 px-3.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PNG</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Columns</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={packCols}
                  onChange={(e) => setPackCols(Math.max(1, Math.min(12, Number(e.target.value) || 4)))}
                  className="w-24 h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Cell Size (px)</label>
                <input
                  type="number"
                  min={16}
                  max={1024}
                  step={16}
                  value={packTileSize}
                  onChange={(e) => setPackTileSize(Math.max(16, Math.min(1024, Number(e.target.value) || 128)))}
                  className="w-28 h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Padding (px)</label>
                <input
                  type="number"
                  min={0}
                  max={64}
                  value={packGap}
                  onChange={(e) => setPackGap(Math.max(0, Math.min(64, Number(e.target.value) || 0)))}
                  className="w-24 h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={packFiles.length < 2}
              onClick={handlePackSheet}
              className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Generate Sprite Sheet</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
};
