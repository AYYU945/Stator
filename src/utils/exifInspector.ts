import exifr from 'exifr';

export interface ExifTagEntry {
  key: string;
  label: string;
  value: string;
  sensitive?: boolean;
}

export interface ExifInspectionReport {
  fileName: string;
  fileSize: number;
  mimeType: string;
  hasAnyMetadata: boolean;
  hasGps: boolean;
  gps?: {
    latitude: number;
    longitude: number;
    altitude?: number;
  };
  groups: {
    privacy: ExifTagEntry[];
    camera: ExifTagEntry[];
    exposure: ExifTagEntry[];
    color: ExifTagEntry[];
    other: ExifTagEntry[];
  };
  rawTagCount: number;
}

const inspectionCache = new WeakMap<File, ExifInspectionReport>();

function formatTagValue(key: string, val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return val.toISOString().replace('T', ' ').slice(0, 19);
  }
  if (key === 'ExposureTime' && typeof val === 'number' && val > 0) {
    if (val < 1) {
      return `1/${Math.round(1 / val)} s`;
    }
    return `${val.toFixed(2)} s`;
  }
  if (key === 'FNumber' && typeof val === 'number') {
    return `f/${val.toFixed(1).replace(/\.0$/, '')}`;
  }
  if (key === 'FocalLength' && typeof val === 'number') {
    return `${Math.round(val)} mm`;
  }
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : val.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }
  if (Array.isArray(val)) {
    return val.slice(0, 6).join(', ');
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val).slice(0, 120);
    } catch {
      return '[Binary Object]';
    }
  }
  return String(val).trim();
}

/**
 * Pure tag categorization helper so unit tests can validate privacy/EXIF grouping deterministically.
 */
export function categorizeExifTags(
  raw: Record<string, unknown> | null | undefined,
  fileMeta: { name: string; size: number; type: string }
): ExifInspectionReport {
  const report: ExifInspectionReport = {
    fileName: fileMeta.name,
    fileSize: fileMeta.size,
    mimeType: fileMeta.type || 'application/octet-stream',
    hasAnyMetadata: false,
    hasGps: false,
    groups: {
      privacy: [],
      camera: [],
      exposure: [],
      color: [],
      other: [],
    },
    rawTagCount: 0,
  };

  if (!raw || typeof raw !== 'object') {
    return report;
  }

  const lat = typeof raw.latitude === 'number' ? raw.latitude : undefined;
  const lon = typeof raw.longitude === 'number' ? raw.longitude : undefined;
  const alt = typeof raw.GPSAltitude === 'number' ? raw.GPSAltitude : undefined;

  if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)) {
    report.hasGps = true;
    report.gps = { latitude: lat, longitude: lon, altitude: alt };
    report.groups.privacy.push({
      key: 'GPS',
      label: 'GPS Coordinates',
      value: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
      sensitive: true,
    });
    if (typeof alt === 'number') {
      report.groups.privacy.push({
        key: 'GPSAltitude',
        label: 'GPS Altitude',
        value: `${alt.toFixed(1)} m`,
        sensitive: true,
      });
    }
  }

  const privacyKeys: Array<[string, string]> = [
    ['Artist', 'Author / Artist'],
    ['Copyright', 'Copyright'],
    ['OwnerName', 'Device Owner'],
    ['SerialNumber', 'Camera Serial'],
    ['BodySerialNumber', 'Body Serial'],
    ['LensSerialNumber', 'Lens Serial'],
    ['HostComputer', 'Host Device'],
    ['Software', 'Software / OS'],
  ];
  const cameraKeys: Array<[string, string]> = [
    ['Make', 'Camera Make'],
    ['Model', 'Camera Model'],
    ['LensMake', 'Lens Make'],
    ['LensModel', 'Lens Model'],
    ['DateTimeOriginal', 'Captured At'],
    ['CreateDate', 'Created At'],
    ['ModifyDate', 'Modified At'],
  ];
  const exposureKeys: Array<[string, string]> = [
    ['ExposureTime', 'Shutter Speed'],
    ['FNumber', 'Aperture'],
    ['ISO', 'ISO'],
    ['FocalLength', 'Focal Length'],
    ['FocalLengthIn35mmFormat', '35mm Equiv.'],
    ['ExposureCompensation', 'Exposure Bias'],
    ['Flash', 'Flash'],
    ['WhiteBalance', 'White Balance'],
    ['MeteringMode', 'Metering Mode'],
  ];
  const colorKeys: Array<[string, string]> = [
    ['ColorSpace', 'Color Space'],
    ['ProfileDescription', 'ICC Profile'],
    ['Orientation', 'EXIF Orientation'],
    ['ExifImageWidth', 'EXIF Width'],
    ['ExifImageHeight', 'EXIF Height'],
    ['XResolution', 'DPI (X)'],
    ['YResolution', 'DPI (Y)'],
  ];

  const consumed = new Set<string>([
    'latitude',
    'longitude',
    'GPSLatitude',
    'GPSLongitude',
    'GPSLatitudeRef',
    'GPSLongitudeRef',
    'GPSAltitude',
    'GPSAltitudeRef',
  ]);

  const pushMapped = (
    keys: Array<[string, string]>,
    target: ExifTagEntry[],
    sensitive = false
  ) => {
    for (const [k, label] of keys) {
      if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') {
        const formatted = formatTagValue(k, raw[k]);
        if (formatted) {
          target.push({ key: k, label, value: formatted, sensitive });
          consumed.add(k);
        }
      }
    }
  };

  pushMapped(privacyKeys, report.groups.privacy, true);
  pushMapped(cameraKeys, report.groups.camera);
  pushMapped(exposureKeys, report.groups.exposure);
  pushMapped(colorKeys, report.groups.color);

  const entries = Object.entries(raw);
  report.rawTagCount = entries.length;

  for (const [key, value] of entries) {
    if (consumed.has(key)) continue;
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) continue;
    const formatted = formatTagValue(key, value);
    if (!formatted) continue;
    if (report.groups.other.length < 24) {
      report.groups.other.push({ key, label: key, value: formatted });
    }
  }

  report.hasAnyMetadata =
    report.groups.privacy.length > 0 ||
    report.groups.camera.length > 0 ||
    report.groups.exposure.length > 0 ||
    report.groups.color.length > 0 ||
    report.groups.other.length > 0;

  return report;
}

/**
 * Reads EXIF, GPS, IPTC, XMP, and ICC header metadata directly from a local File in browser memory.
 */
export async function inspectImageExif(file: File): Promise<ExifInspectionReport> {
  const cached = inspectionCache.get(file);
  if (cached) return cached;

  try {
    const parsed = await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      icc: true,
      iptc: true,
      xmp: true,
      translateValues: true,
      mergeOutput: true,
    });
    const report = categorizeExifTags(parsed as Record<string, unknown> | undefined, {
      name: file.name,
      size: file.size,
      type: file.type,
    });
    inspectionCache.set(file, report);
    return report;
  } catch {
    const empty = categorizeExifTags(null, {
      name: file.name,
      size: file.size,
      type: file.type,
    });
    inspectionCache.set(file, empty);
    return empty;
  }
}
