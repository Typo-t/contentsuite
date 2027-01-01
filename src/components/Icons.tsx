import type { NodeKind } from '../types/workflow';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string) => ({
  xmlns: 'http://www.w3.org/2000/svg',
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  className,
});

export function BrandMarkIcon({ size = 24, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
      <path d="M10 6.5h4" />
      <path d="M6.5 10v5.5a2 2 0 0 0 2 2H14" />
    </svg>
  );
}

export function TextNodeIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M4 7V4h16v3" />
      <path d="M9 20h6" />
      <path d="M12 4v16" />
    </svg>
  );
}

export function ImageUploadIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-4.5-4.5L6 21" />
    </svg>
  );
}

export function GlobeSearchIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M4 11h14" />
      <path d="M11 4a11 11 0 0 1 0 14a11 11 0 0 1 0-14" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export function SparkTextIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z" />
      <path d="M5 19h14" />
    </svg>
  );
}

export function ImageGenIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="m7 16 3.5-4 2.5 2.5 2.5-3 3.5 4.5" />
      <path d="M16.5 7.5h.01" />
    </svg>
  );
}

export function OutputBoxIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

export function FigmaIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M9 3h3a2.5 2.5 0 0 1 0 5H9V3z" />
      <path d="M9 3H6.5a2.5 2.5 0 0 0 0 5H9V3z" />
      <path d="M9 8H6.5a2.5 2.5 0 0 0 0 5H9V8z" />
      <path d="M9 13H6.5a2.5 2.5 0 1 0 2.5 2.5V13z" />
      <circle cx="11.5" cy="10.5" r="2.5" />
    </svg>
  );
}

export function LayersBatchIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="7" width="14" height="14" rx="2" />
      <path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
    </svg>
  );
}

export function ReviewEyeIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

export function StarPickerIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <polygon points="12 3 14.8 8.6 21 9.5 16.5 13.8 17.6 20 12 17 6.4 20 7.5 13.8 3 9.5 9.2 8.6 12 3" />
    </svg>
  );
}

export function FilmFramesIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="2" y="5" width="8" height="14" rx="1.5" />
      <rect x="14" y="5" width="8" height="14" rx="1.5" />
      <path d="M10 12h4" />
    </svg>
  );
}

export function GroupFrameIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <rect x="3" y="3" width="18" height="18" rx="2.5" strokeDasharray="4 3" />
      <path d="M7 8h10" />
    </svg>
  );
}

export function ChevronIcon({ open, size = 14 }: { open: boolean; size?: number }) {
  return (
    <svg
      {...baseProps(size)}
      style={{
        transform: open ? 'rotate(90deg)' : 'rotate(0deg)',
        transition: 'transform 150ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function SlidersIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
      <path d="M2 14h4M10 8h4M18 16h4" />
    </svg>
  );
}

export function FaceScanIcon({ size = 18, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <circle cx="9" cy="10" r="1" />
      <circle cx="15" cy="10" r="1" />
      <path d="M9.5 15a3.5 3.5 0 0 0 5 0" />
    </svg>
  );
}

export function NodeKindIcon({ kind, size = 18 }: { kind: NodeKind; size?: number }) {
  switch (kind) {
    case 'textInput':
      return <TextNodeIcon size={size} />;
    case 'imageInput':
      return <ImageUploadIcon size={size} />;
    case 'imageBatch':
      return <LayersBatchIcon size={size} />;
    case 'faceLock':
      return <FaceScanIcon size={size} />;
    case 'realismControl':
      return <SlidersIcon size={size} />;
    case 'webResearch':
      return <GlobeSearchIcon size={size} />;
    case 'llmText':
      return <SparkTextIcon size={size} />;
    case 'imageGenerate':
      return <ImageGenIcon size={size} />;
    case 'styleReview':
      return <ReviewEyeIcon size={size} />;
    case 'videoReview':
      return <FilmFramesIcon size={size} />;
    case 'aiSelector':
      return <StarPickerIcon size={size} />;
    case 'frameSequence':
      return <FilmFramesIcon size={size} />;
    case 'outputGallery':
      return <OutputBoxIcon size={size} />;
    case 'figmaPush':
      return <FigmaIcon size={size} />;
    case 'groupBox':
      return <GroupFrameIcon size={size} />;
  }
}

export function UndoIcon({ size = 18 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

export function RedoIcon({ size = 18 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </svg>
  );
}

export function PlayApproveIcon({ size = 18 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...baseProps(size, className)}>
      <path d="M5 12.5 9.5 17 19 7.5" />
    </svg>
  );
}

export function CloseIcon({ size = 18 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function TrashIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 14h10l1-14" />
    </svg>
  );
}

export function CopyIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function SunMoonIcon({ theme, size = 18 }: { theme: 'dark' | 'light'; size?: number }) {
  if (theme === 'dark') {
    return (
      <svg {...baseProps(size)}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
      </svg>
    );
  }
  return (
    <svg {...baseProps(size)}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export function PlusIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ResetIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function SearchIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function FolderIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    </svg>
  );
}

export function TagIcon({ size = 14 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <circle cx="7" cy="7" r="1.2" />
    </svg>
  );
}

export function KeyIcon({ size = 17 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="m21 2-9.6 9.6" />
      <path d="m15.5 7.5 3 3L22 7l-3-3" />
    </svg>
  );
}

export function LinkIcon({ size = 15 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function InstallAppIcon({ size = 16 }: IconProps) {
  return (
    <svg {...baseProps(size)}>
      <path d="M12 3v11" />
      <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

